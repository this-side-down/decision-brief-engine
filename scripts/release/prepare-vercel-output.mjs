import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ARCHIVE, digest, readValidatedBundle } from './bundle.mjs';

const REPO = 'this-side-down/decision-brief-engine';
const REPOSITORY = `https://github.com/${REPO}`;
const SIGNER = `${REPO}/.github/workflows/release-provenance.yml`;
const BUILDER = `https://github.com/${SIGNER}@refs/heads/main`;
const ISSUER = 'https://token.actions.githubusercontent.com';
const BUNDLE = 'decision-brief-engine-mock.sigstore.jsonl';
export const CONFIG = Buffer.from('{"version":3}\n');
const MANIFEST = 'release-manifest.json';
const MAX_METADATA = 4 * 1024 * 1024;
const fail = (message) => { throw new Error(message); };
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

function statOrAbsent(path) {
  try { return lstatSync(path); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}

// Check every component, including ancestors outside the reviewed checkout.
// A fresh delivery root must have an existing parent and no Git ancestry.
function safeDirectory(path, outsideGit = false) {
  let current = resolve(path);
  for (;;) {
    const stat = lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail('Unsafe directory or symbolic-link ancestor');
    if (outsideGit && statOrAbsent(join(current, '.git'))) fail('Delivery output must be outside Git ancestry');
    const parent = dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

function boundedFile(path, max = MAX_METADATA) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0 || stat.size > max) fail('Unsafe or oversized release metadata');
  return readFileSync(path);
}

function checkVerifiedStatement(stdout, source, sha256) {
  let results;
  try { results = JSON.parse(stdout); } catch { fail('Missing native verified-statement JSON'); }
  if (!Array.isArray(results) || results.length !== 1) fail('Expected exactly one verified provenance statement');
  const verified = results[0]?.verificationResult;
  const certificate = verified?.signature?.certificate;
  const statement = verified?.statement;
  const definition = statement?.predicate?.buildDefinition;
  const run = statement?.predicate?.runDetails;
  const invocation = run?.metadata?.invocationId;
  const invocationPrefix = `${REPOSITORY}/actions/runs/`;
  const expectedWorkflow = { path: '.github/workflows/release.yml', ref: 'refs/heads/main', repository: REPOSITORY };
  const workflow = definition?.externalParameters?.workflow;
  const dependency = definition?.resolvedDependencies;
  const subject = statement?.subject;
  if (certificate?.issuer !== ISSUER || certificate.subjectAlternativeName !== BUILDER ||
      certificate.buildSignerURI !== BUILDER || certificate.buildSignerDigest !== source ||
      certificate.sourceRepositoryURI !== REPOSITORY || certificate.sourceRepositoryDigest !== source ||
      certificate.sourceRepositoryRef !== 'refs/heads/main' || certificate.runnerEnvironment !== 'github-hosted' ||
      certificate.buildConfigURI !== `${REPOSITORY}/.github/workflows/release.yml@refs/heads/main` || certificate.buildConfigDigest !== source ||
      statement?._type !== 'https://in-toto.io/Statement/v1' || statement.predicateType !== 'https://slsa.dev/provenance/v1' ||
      !Array.isArray(subject) || subject.length !== 1 || subject[0].name !== ARCHIVE || subject[0].digest?.sha256 !== sha256 ||
      definition?.buildType !== 'https://actions.github.io/buildtypes/workflow/v1' ||
      !workflow || Object.keys(workflow).length !== 3 || Object.entries(expectedWorkflow).some(([key, value]) => workflow[key] !== value) ||
      Object.keys(definition.externalParameters).length !== 1 ||
      definition.internalParameters?.github?.runner_environment !== 'github-hosted' ||
      !Array.isArray(dependency) || dependency.length !== 1 || dependency[0].digest?.gitCommit !== source ||
      dependency[0].uri !== `git+${REPOSITORY}@refs/heads/main` || run?.builder?.id !== BUILDER ||
      typeof invocation !== 'string' || !invocation.startsWith(invocationPrefix) || !/^[1-9][0-9]*\/attempts\/[1-9][0-9]*$/.test(invocation.slice(invocationPrefix.length)) ||
      certificate.runInvocationURI !== invocation ||
      !verified?.verifiedTimestamps?.some((entry) => entry.type === 'Tlog' && entry.uri === 'https://rekor.sigstore.dev')) {
    fail('Verified provenance does not match the expected release policy');
  }
}

// Injection is for local policy tests only; the CLI always invokes native gh.
export function verifiedRelease({ root = process.cwd(), source, sha256, run = spawnSync }) {
  if (!/^[0-9a-f]{40}$/.test(source ?? '')) fail('Expected full lowercase signed source commit');
  if (!/^[0-9a-f]{64}$/.test(sha256 ?? '')) fail('Expected lowercase archive SHA-256');
  root = resolve(root);
  safeDirectory(root);
  safeDirectory(join(root, '.local', 'release'));
  const release = readValidatedBundle(root);
  if (release.sha256 !== sha256) fail('Archive differs from the expected SHA-256');
  const bundle = join(root, '.local', 'release', BUNDLE);
  boundedFile(bundle);
  const result = run('gh', [
    'attestation', 'verify', join(root, '.local', 'release', ARCHIVE),
    '--bundle', bundle, '--repo', REPO, '--cert-oidc-issuer', ISSUER,
    '--signer-workflow', SIGNER, '--signer-digest', source, '--source-digest', source,
    '--source-ref', 'refs/heads/main', '--deny-self-hosted-runners', '--format', 'json',
  ], { shell: false, encoding: 'utf8', maxBuffer: MAX_METADATA, timeout: 60_000 });
  if (result.error || result.status !== 0 || typeof result.stdout !== 'string' || Buffer.byteLength(result.stdout) > MAX_METADATA) fail('Constrained native bundle verification failed');
  checkVerifiedStatement(result.stdout, source, sha256);
  const paths = new Set();
  const spellings = new Map();
  for (const { name } of release.entries) {
    const path = name.slice('dist'.length);
    const folded = path.toLowerCase();
    if (paths.has(folded)) fail('Static file paths collide on a case-insensitive filesystem');
    paths.add(folded);
    const parts = path.slice(1).split('/');
    for (let index = 0; index < parts.length; index++) {
      if (parts[index].endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(parts[index])) fail('Static path is not portable to Windows');
      const prefix = parts.slice(0, index + 1).join('/');
      const previous = spellings.get(prefix.toLowerCase());
      if (previous && previous !== prefix) fail('Static directory paths collide on a case-insensitive filesystem');
      spellings.set(prefix.toLowerCase(), prefix);
    }
  }
  const manifest = {
    schemaVersion: 1,
    release: { sourceCommit: source, archive: ARCHIVE, archiveSha256: sha256 },
    adapter: { path: 'scripts/release/prepare-vercel-output.mjs', sha256: digest(readFileSync(fileURLToPath(import.meta.url))) },
    config: { path: 'config.json', sha256: digest(CONFIG) },
    files: release.entries.map(({ name, bytes }) => ({ archivePath: name, path: name.slice('dist'.length), size: bytes.length, sha256: digest(bytes) })),
  };
  return { entries: release.entries, manifest, manifestBytes: Buffer.from(json(manifest)) };
}

export function prepareVercelOutput(options) {
  const { entries, manifest, manifestBytes } = verifiedRelease(options);
  if (typeof options.output !== 'string' || !options.output || options.output.includes('\0')) fail('Expected a fresh delivery output directory');
  const output = resolve(options.output);
  if (output === parse(output).root || statOrAbsent(output)) fail('Delivery output already exists');
  safeDirectory(dirname(output), true);
  // All input, signature, policy and destination checks finish before writes.
  mkdirSync(output);
  mkdirSync(join(output, '.vercel', 'output', 'static'), { recursive: true });
  for (const { name, bytes } of entries) {
    const destination = join(output, '.vercel', 'output', 'static', ...name.split('/').slice(1));
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, bytes, { flag: 'wx' });
  }
  writeFileSync(join(output, '.vercel', 'output', 'config.json'), CONFIG, { flag: 'wx' });
  writeFileSync(join(output, MANIFEST), manifestBytes, { flag: 'wx' });
  return { archiveSha256: manifest.release.archiveSha256, manifestSha256: digest(manifestBytes), files: entries.length };
}

export function inspectVercelOutput(options) {
  const { manifest, manifestBytes } = verifiedRelease(options);
  const output = resolve(options.output);
  safeDirectory(output, true);
  const buildOutput = join(output, '.vercel', 'output');
  safeDirectory(buildOutput);
  if (readdirSync(output).sort().join('\n') !== `.vercel\n${MANIFEST}` ||
      readdirSync(join(output, '.vercel')).join('\n') !== 'output') fail('Unexpected delivery root metadata');
  if (!boundedFile(join(output, MANIFEST)).equals(manifestBytes)) fail('Release manifest differs from the verified archive or adapter');
  if (!boundedFile(join(buildOutput, 'config.json')).equals(CONFIG)) fail('Unexpected Vercel output configuration');
  const expected = new Map(manifest.files.map((file) => [`static${file.path}`, file]));
  expected.set('config.json', { size: CONFIG.length, sha256: digest(CONFIG) });
  function visit(directory, prefix = '') {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      const relative = prefix + name;
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) fail('Symbolic links are forbidden in delivery output');
      if (stat.isDirectory()) {
        if (![...expected.keys()].some((file) => file.startsWith(`${relative}/`))) fail('Unexpected delivery directory');
        visit(path, `${relative}/`);
      } else {
        const file = expected.get(relative);
        if (!stat.isFile() || !file || stat.size !== file.size || digest(readFileSync(path)) !== file.sha256) fail('Unexpected or changed delivery file');
        expected.delete(relative);
      }
    }
  }
  visit(buildOutput);
  if (expected.size) fail('Missing expected delivery file');
  return { manifest, manifestSha256: digest(manifestBytes) };
}

export function releaseArguments(args, served = false) {
  const allowed = ['root', 'source', 'sha256', 'output', ...(served ? ['origin'] : [])];
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]?.slice(2);
    if (!args[index]?.startsWith('--') || !allowed.includes(key) || Object.hasOwn(options, key) || !args[index + 1] || args[index + 1].startsWith('--')) fail('Invalid or duplicate delivery argument');
    options[key] = args[index + 1];
  }
  if (!options.source || !options.sha256 || !options.output || (served && !options.origin)) fail('Required: --source <full-commit> --sha256 <archive-sha256> --output <delivery-directory>' + (served ? ' --origin <immutable-https-deployment-origin>' : '') + ' [--root <reviewed-source-checkout>]');
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(prepareVercelOutput(releaseArguments(process.argv.slice(2))))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
