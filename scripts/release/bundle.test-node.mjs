import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ARCHIVE, checkBundle, digest, packBundle } from './bundle.mjs';
import { verifyProvenance } from './verify.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'dbe-release-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true });
  writeFileSync(join(root, 'dist', 'index.html'), '<script src="/assets/app-123.js"></script>');
  writeFileSync(join(root, 'dist', 'assets', 'app-123.js'), 'console.log("synthetic compiled output");');
  return root;
}

test('canonical archive contains only compiled static files; digest covers compressed bytes', (t) => {
  const root = fixture(t);
  const first = packBundle(root);
  assert.deepEqual(checkBundle(root), first);
  assert.deepEqual(first.files, ['dist/assets/app-123.js', 'dist/index.html']);
  assert.equal(first.sha256, digest(readFileSync(join(root, '.local', 'release', ARCHIVE))));
  utimesSync(join(root, 'dist', 'index.html'), new Date(), new Date());
  assert.deepEqual(packBundle(root), first, 'filesystem times do not change archive bytes');
});

for (const forbidden of ['.env', 'source.ts', 'app.js.map', 'id_rsa', 'model.bin']) {
  test(`pack refuses unexpected or sensitive output: ${forbidden}`, (t) => {
    const root = fixture(t);
    writeFileSync(join(root, 'dist', 'assets', forbidden), 'must never be published');
    assert.throws(() => packBundle(root), /allowed compiled/);
  });
}

test('pack refuses absent compiled output', (t) => {
  const root = fixture(t);
  rmSync(join(root, 'dist', 'index.html'));
  assert.throws(() => packBundle(root), /index.html/);
});

function linkOrSkip(t, target, path) {
  try { symlinkSync(target, path, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(error.code)) throw error;
    t.skip('Host disallows creating links; execute this case on the hosted Linux runner');
    return false;
  }
  return true;
}

test('pack refuses symbolic links inside dist', (t) => {
  const root = fixture(t);
  if (!linkOrSkip(t, join(root, 'dist', 'assets'), join(root, 'dist', 'linked'))) return;
  assert.throws(() => packBundle(root), /links are forbidden/);
});

test('pack and check refuse redirected release directories', (t) => {
  const root = fixture(t);
  if (!linkOrSkip(t, join(root, 'dist'), join(root, '.local'))) return;
  assert.throws(() => packBundle(root), /Unsafe release directory/);
  assert.throws(() => checkBundle(root), /Unsafe release directory/);
});

test('pack refuses non-directory output parents', (t) => {
  const root = fixture(t);
  writeFileSync(join(root, '.local'), 'must be a directory');
  assert.throws(() => packBundle(root), /Unsafe release directory/);
});

test('check rejects changed archive bytes and changed checksum manifests', (t) => {
  const root = fixture(t);
  packBundle(root);
  const archivePath = join(root, '.local', 'release', ARCHIVE);
  const bytes = readFileSync(archivePath);
  bytes[20] ^= 1;
  writeFileSync(archivePath, bytes);
  assert.throws(() => checkBundle(root), /SHA-256 mismatch/);
  packBundle(root);
  writeFileSync(join(root, '.local', 'release', 'SHA256SUMS'), `${'0'.repeat(64)}  ${ARCHIVE}\n`);
  assert.throws(() => checkBundle(root), /SHA-256 mismatch/);
});

test('check inspects archive structure even when an attacker rewrites the checksum', (t) => {
  const root = fixture(t);
  packBundle(root);
  const archivePath = join(root, '.local', 'release', ARCHIVE);
  const tar = gunzipSync(readFileSync(archivePath));
  tar[156] = '2'.charCodeAt(0); // A link entry cannot become a trusted static file.
  const changed = gzipSync(tar);
  writeFileSync(archivePath, changed);
  writeFileSync(join(root, '.local', 'release', 'SHA256SUMS'), `${digest(changed)}  ${ARCHIVE}\n`);
  assert.throws(() => checkBundle(root), /unsafe archive header/);
});

test('CLI fails closed on missing output and invalid commands', (t) => {
  const root = fixture(t);
  const script = fileURLToPath(new URL('./bundle.mjs', import.meta.url));
  const missing = spawnSync(process.execPath, [script, 'check'], { cwd: root });
  assert.equal(missing.status, 1);
  const invalid = spawnSync(process.execPath, [script, 'publish'], { cwd: root });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr.toString(), /Usage/);
});

const SOURCE = 'a'.repeat(40);
const BUILDER = 'this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml';

// Policy test doubles exercise gh argument constraints and failure propagation.
// They do not create, sign, or cryptographically verify any attestation.
function policyDouble({ source = SOURCE, builder = BUILDER, sha256, calls = [] } = {}) {
  return (command, args, options) => {
    calls.push({ command, args, options });
    assert.equal(command, 'gh');
    assert.equal(options.shell, false);
    const value = (flag) => args[args.indexOf(flag) + 1];
    const matches = args.slice(0, 2).join(' ') === 'attestation verify' &&
      value('--repo') === 'this-side-down/decision-brief-engine' &&
      value('--signer-workflow') === builder &&
      value('--signer-digest') === source && value('--source-digest') === source &&
      value('--source-ref') === 'refs/heads/main' && args.includes('--deny-self-hosted-runners') &&
      digest(readFileSync(args[2])) === sha256;
    return { status: matches ? 0 : 1 };
  };
}

test('POLICY DOUBLE: fixed repository, reusable builder, source/ref and hosted-runner constraints', (t) => {
  const root = fixture(t);
  const { sha256 } = packBundle(root);
  const calls = [];
  verifyProvenance({ root, source: SOURCE, run: policyDouble({ sha256, calls }) });
  assert.equal(calls.length, 1);
});

for (const [label, metadata] of [['wrong source', { source: 'b'.repeat(40) }], ['wrong builder', { builder: 'other/repo/.github/workflows/other.yml' }]]) {
  test(`POLICY DOUBLE: ${label} is rejected; cryptographic verification UNOBSERVED`, (t) => {
    const root = fixture(t);
    const { sha256 } = packBundle(root);
    assert.throws(() => verifyProvenance({ root, source: SOURCE, run: policyDouble({ ...metadata, sha256 }) }), /verification failed/);
  });
}

test('POLICY DOUBLE: tampered bytes are rejected before gh, and gh errors never pass', (t) => {
  const root = fixture(t);
  const { sha256 } = packBundle(root);
  writeFileSync(join(root, '.local', 'release', ARCHIVE), 'tampered');
  assert.throws(() => verifyProvenance({ root, source: SOURCE, run: () => assert.fail('must not invoke gh') }), /SHA-256 mismatch/);
  packBundle(root);
  assert.throws(() => verifyProvenance({ root, source: SOURCE, run: () => ({ error: new Error('offline'), status: null }) }), /verification failed/);
  assert.throws(() => verifyProvenance({ root, source: '--repo=other', run: policyDouble({ sha256 }) }), /full lowercase/);
});
