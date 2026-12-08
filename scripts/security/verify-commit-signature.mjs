import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUTHORITY_URL, verifySigningPolicy } from './signing-policy.mjs';

const newline = Buffer.from('\n');
const limit = 1024 * 1024;
class AuditFailure extends Error {}
const fail = (reason) => { throw new AuditFailure(reason); };

// Keep the signed payload as bytes; decoding/re-encoding a commit changes its signature.
export function extractOpenPgpSignature(raw) {
  const boundary = raw.indexOf(Buffer.from('\n\n'));
  if (boundary < 0) fail('invalid commit headers');
  const lines = [];
  for (let offset = 0; offset <= boundary;) {
    const end = raw.indexOf(10, offset);
    if (end < 0) fail('invalid commit headers');
    lines.push({ start: offset, end: end + 1, bytes: raw.subarray(offset, end) });
    offset = end + 1;
  }
  const headers = lines.filter(({ bytes }) => bytes.subarray(0, 6).equals(Buffer.from('gpgsig')));
  if (headers.length !== 1 || !headers[0].bytes.subarray(0, 7).equals(Buffer.from('gpgsig '))) fail('one OpenPGP commit signature is required');
  const first = lines.indexOf(headers[0]);
  const parts = [lines[first].bytes.subarray(7)];
  let last = first;
  while (last + 1 < lines.length && lines[last + 1].bytes[0] === 32) parts.push(lines[++last].bytes.subarray(1));
  const signature = Buffer.concat(parts.flatMap((part) => [part, newline]));
  const armor = signature.toString('ascii');
  if (!armor.startsWith('-----BEGIN PGP SIGNATURE-----\n') ||
      (armor.match(/-----BEGIN PGP SIGNATURE-----/g) ?? []).length !== 1 ||
      (armor.match(/-----END PGP SIGNATURE-----/g) ?? []).length !== 1 ||
      !armor.trimEnd().endsWith('-----END PGP SIGNATURE-----')) fail('one OpenPGP commit signature is required');
  return {
    signature,
    payload: Buffer.concat([raw.subarray(0, lines[first].start), raw.subarray(lines[last].end)]),
  };
}

export async function downloadAuthorityKey(fetchImpl = fetch) {
  try {
    const response = await fetchImpl(AUTHORITY_URL, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!response.ok || !response.body) fail('trusted public-key retrieval failed');
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); fail('trusted public-key retrieval failed'); }
      chunks.push(Buffer.from(value));
    }
    const key = Buffer.concat(chunks);
    if (!key.length || !key.includes(Buffer.from('-----BEGIN PGP PUBLIC KEY BLOCK-----')) || key.includes(Buffer.from('PRIVATE KEY BLOCK'))) fail('trusted public-key retrieval failed');
    return key;
  } catch { fail('trusted public-key retrieval failed'); }
}

const execute = (program, args, options) => spawnSync(program, args, { ...options, shell: false, timeout: 30_000, maxBuffer: 4 * limit });

function childEnvironment(source, home) {
  const allowed = new Set(['path', 'pathext', 'systemroot', 'windir', 'comspec', 'temp', 'tmp', 'home', 'userprofile', 'appdata', 'localappdata', 'systemdrive']);
  const env = Object.fromEntries(Object.entries(source).filter(([name]) => allowed.has(name.toLowerCase())));
  return { ...env, GNUPGHOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, 'empty-gitconfig'), GIT_NO_REPLACE_OBJECTS: '1' };
}

function toolPath(path, program) {
  // Git for Windows bundles an MSYS GPG; native Windows GPG accepts ordinary paths.
  if (process.platform === 'win32' && /[/\\]usr[/\\]bin[/\\]gpg(?:\.exe)?$/i.test(program)) return `/${path[0].toLowerCase()}${path.slice(2).replaceAll('\\', '/')}`;
  return path;
}

export async function auditCommitSignature({ root = process.cwd(), revision = process.env.EXPECTED_COMMIT_SHA, env = process.env, fetchImpl = fetch, run = execute } = {}) {
  if (!/^[0-9a-f]{40}$/.test(revision ?? '')) fail('EXPECTED_COMMIT_SHA must be a full commit SHA');
  let policy;
  try { policy = verifySigningPolicy(root); } catch { fail('signing policy is missing or changed'); }
  if (policy.authority !== AUTHORITY_URL) fail('signing policy is missing or changed');
  const directory = mkdtempSync(join(tmpdir(), 'dbe-signature-'));
  const gpg = env.GPG_PROGRAM || 'gpg';
  const options = { cwd: root, env: childEnvironment(env, directory) };
  const call = (program, args, reason) => {
    let result;
    try { result = run(program, args, options); } catch { fail(reason); }
    if (result.error || result.status !== 0 || result.signal) fail(reason);
    return result;
  };
  try {
    writeFileSync(join(directory, 'empty-gitconfig'), '');
    const head = call('git', ['rev-parse', '--verify', 'HEAD'], 'exact checkout verification failed').stdout.toString('ascii').trim();
    if (head !== revision) fail('requested commit does not match checkout HEAD');
    const raw = call('git', ['cat-file', 'commit', revision], 'commit object could not be read').stdout;
    const { signature, payload } = extractOpenPgpSignature(raw);
    const key = await downloadAuthorityKey(fetchImpl);
    const paths = Object.fromEntries(['key', 'signature', 'payload'].map((name) => [name, join(directory, name)]));
    writeFileSync(paths.key, key);
    writeFileSync(paths.signature, signature);
    writeFileSync(paths.payload, payload);
    const flags = ['--batch', '--no-options', '--no-autostart', '--no-auto-key-retrieve', '--no-auto-key-import', '--auto-key-locate', 'clear', '--homedir', toolPath(directory, gpg)];
    call(gpg, [...flags, '--import', toolPath(paths.key, gpg)], 'trusted public-key import failed');
    const result = call(gpg, [...flags, '--status-fd', '1', '--verify', toolPath(paths.signature, gpg), toolPath(paths.payload, gpg)], 'commit signature verification failed');
    if (!/^\[GNUPG:\] VALIDSIG [0-9A-F]{40,64} /m.test(result.stdout.toString('ascii'))) fail('commit signature verification failed');
    return { commit: revision, authority: policy.authority, policySha256: policy.sha256 };
  } finally {
    if (dirname(resolve(directory)) === resolve(tmpdir()) && basename(directory).startsWith('dbe-signature-')) rmSync(directory, { recursive: true, force: true });
  }
}

export async function main(args = process.argv.slice(2), { stdout = process.stdout, stderr = process.stderr, ...options } = {}) {
  try {
    if (args.length) fail('no command-line arguments are accepted');
    const env = options.env ?? process.env;
    const result = await auditCommitSignature({ ...options, revision: env.EXPECTED_COMMIT_SHA });
    stdout.write(`commit-signature: PASS ${result.commit} authority=github-web-flow\n`);
    return 0;
  } catch (error) {
    stderr.write(`commit-signature: FAIL ${error instanceof AuditFailure ? error.message : 'verification could not complete'}\n`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
