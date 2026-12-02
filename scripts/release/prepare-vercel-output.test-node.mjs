import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ARCHIVE, digest, packBundle, readValidatedBundle } from './bundle.mjs';
import { CONFIG, inspectVercelOutput, prepareVercelOutput, releaseArguments } from './prepare-vercel-output.mjs';

const SOURCE = 'a'.repeat(40);
const REPOSITORY = 'https://github.com/this-side-down/decision-brief-engine';
const BUILDER = `${REPOSITORY}/.github/workflows/release-provenance.yml@refs/heads/main`;

// Synthetic verified-result and process doubles test policy only. These tests
// never sign or cryptographically verify an attestation.
function verifiedJson(sha256) {
  const invocation = `${REPOSITORY}/actions/runs/123/attempts/1`;
  return [{ verificationResult: {
    signature: { certificate: {
      issuer: 'https://token.actions.githubusercontent.com', subjectAlternativeName: BUILDER,
      buildSignerURI: BUILDER, buildSignerDigest: SOURCE, sourceRepositoryURI: REPOSITORY,
      sourceRepositoryDigest: SOURCE, sourceRepositoryRef: 'refs/heads/main', runnerEnvironment: 'github-hosted',
      buildConfigURI: `${REPOSITORY}/.github/workflows/release.yml@refs/heads/main`, buildConfigDigest: SOURCE, runInvocationURI: invocation,
    } },
    verifiedTimestamps: [{ type: 'Tlog', uri: 'https://rekor.sigstore.dev' }],
    statement: {
      _type: 'https://in-toto.io/Statement/v1', predicateType: 'https://slsa.dev/provenance/v1',
      subject: [{ name: ARCHIVE, digest: { sha256 } }],
      predicate: {
        buildDefinition: {
          buildType: 'https://actions.github.io/buildtypes/workflow/v1',
          externalParameters: { workflow: { path: '.github/workflows/release.yml', ref: 'refs/heads/main', repository: REPOSITORY } },
          internalParameters: { github: { runner_environment: 'github-hosted' } },
          resolvedDependencies: [{ uri: `git+${REPOSITORY}@refs/heads/main`, digest: { gitCommit: SOURCE } }],
        },
        runDetails: { builder: { id: BUILDER }, metadata: { invocationId: invocation } },
      },
    },
  } }];
}

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'dbe-delivery-policy-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, 'reviewed-source');
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true });
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, 'dist', 'index.html'), '<script src="/assets/app.js"></script>');
  writeFileSync(join(root, 'dist', 'assets', 'app.js'), Buffer.from([0, 255, 1, 10]));
  writeFileSync(join(root, 'LICENSE'), 'Synthetic permission notice\n');
  writeFileSync(join(root, 'package.json'), '{"version":"0.4.0"}\n');
  const { sha256 } = packBundle(root);
  writeFileSync(join(root, '.local', 'release', 'decision-brief-engine-mock.sigstore.jsonl'), 'synthetic bundle placeholder\n');
  const result = verifiedJson(sha256);
  const calls = [];
  const run = (command, args, options) => { calls.push({ command, args, options }); return { status: 0, stdout: JSON.stringify(result) }; };
  return { root, source: SOURCE, sha256, output: join(directory, 'delivery'), run, result, calls, directory };
}

test('POLICY DOUBLE: native bundle verification precedes exact byte-preserving delivery and manifest checks', (t) => {
  const options = fixture(t);
  const prepared = prepareVercelOutput(options);
  const inspected = inspectVercelOutput(options);
  assert.equal(prepared.manifestSha256, inspected.manifestSha256);
  for (const { name, bytes } of readValidatedBundle(options.root).entries) {
    assert.deepEqual(readFileSync(join(options.output, '.vercel', 'output', 'static', name.slice(5))), bytes);
  }
  assert.deepEqual(readFileSync(join(options.output, '.vercel', 'output', 'config.json')), CONFIG);
  assert.equal(existsSync(join(options.output, '.vercel', 'output', 'release-manifest.json')), false);
  const call = options.calls[0];
  assert.equal(call.command, 'gh');
  assert.equal(call.options.shell, false);
  const value = (flag) => call.args[call.args.indexOf(flag) + 1];
  assert.equal(value('--repo'), 'this-side-down/decision-brief-engine');
  assert.equal(value('--cert-oidc-issuer'), 'https://token.actions.githubusercontent.com');
  assert.equal(value('--signer-workflow'), 'this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml');
  assert.equal(value('--signer-digest'), SOURCE);
  assert.equal(value('--source-digest'), SOURCE);
  assert.equal(value('--source-ref'), 'refs/heads/main');
  assert.equal(value('--format'), 'json');
  assert.equal(value('--bundle'), join(options.root, '.local', 'release', 'decision-brief-engine-mock.sigstore.jsonl'));
  assert.ok(call.args.includes('--deny-self-hosted-runners'));
  const text = readFileSync(join(options.output, 'release-manifest.json'), 'utf8');
  assert.ok(!text.includes(options.root));
  assert.equal(JSON.parse(text).release.sourceCommit, SOURCE);
});

test('POLICY DOUBLE: rejected signature, absent verified JSON and wrong signed identities create no output', (t) => {
  for (const change of [
    (options) => { options.run = () => ({ status: 1, stdout: '' }); },
    (options) => { options.run = () => ({ status: 0, stdout: '{}' }); },
    (options) => { options.result[0].verificationResult.signature.certificate.issuer = 'https://invalid.example'; },
    (options) => { options.result[0].verificationResult.statement.subject[0].digest.sha256 = '0'.repeat(64); },
    (options) => { options.result[0].verificationResult.statement.predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit = 'b'.repeat(40); },
    (options) => { options.result[0].verificationResult.statement.predicate.runDetails.builder.id = `${REPOSITORY}/other.yml`; },
  ]) {
    const options = fixture(t);
    change(options);
    assert.throws(() => prepareVercelOutput(options), /verification failed|verified provenance statement|expected release policy/);
    assert.equal(existsSync(options.output), false);
  }
});

test('archive digest and downloaded native bundle are mandatory before any writes', (t) => {
  const options = fixture(t);
  assert.throws(() => prepareVercelOutput({ ...options, sha256: '0'.repeat(64) }), /expected SHA-256/);
  assert.equal(options.calls.length, 0);
  rmSync(join(options.root, '.local', 'release', 'decision-brief-engine-mock.sigstore.jsonl'));
  assert.throws(() => prepareVercelOutput(options), /ENOENT/);
  assert.equal(existsSync(options.output), false);
});

test('archive traversal is rejected even if its checksum is rewritten', (t) => {
  const options = fixture(t);
  const path = join(options.root, '.local', 'release', ARCHIVE);
  const tar = gunzipSync(readFileSync(path));
  tar.fill(0, 0, 100);
  tar.write('dist/assets/../../escape.js');
  const archive = gzipSync(tar);
  options.sha256 = digest(archive);
  writeFileSync(path, archive);
  writeFileSync(join(options.root, '.local', 'release', 'SHA256SUMS'), `${options.sha256}  ${ARCHIVE}\n`);
  assert.throws(() => prepareVercelOutput(options), /allowed compiled/);
  assert.equal(options.calls.length, 0);
  assert.equal(existsSync(options.output), false);
});

test('case-insensitive file collisions fail before output writes on every platform', (t) => {
  const options = fixture(t);
  writeFileSync(join(options.root, 'dist', 'assets', 'bpp.js'), 'different asset');
  packBundle(options.root);
  const tar = gunzipSync(readFileSync(join(options.root, '.local', 'release', ARCHIVE)));
  // Synthesize both canonical case variants without requiring a case-sensitive host.
  const start = tar.indexOf(Buffer.from('dist/assets/bpp.js'));
  const header = tar.subarray(start, start + 512);
  header.write('dist/assets/App.js');
  header.fill(32, 148, 156);
  header.write(header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  const archive = gzipSync(tar);
  const sha256 = digest(archive);
  writeFileSync(join(options.root, '.local', 'release', ARCHIVE), archive);
  writeFileSync(join(options.root, '.local', 'release', 'SHA256SUMS'), `${sha256}  ${ARCHIVE}\n`);
  options.sha256 = sha256;
  options.result[0].verificationResult.statement.subject[0].digest.sha256 = sha256;
  assert.throws(() => prepareVercelOutput(options), /paths collide/);
  assert.equal(existsSync(options.output), false);
});

test('fresh output must have a real existing parent outside all Git ancestry', (t) => {
  const options = fixture(t);
  mkdirSync(options.output);
  writeFileSync(join(options.output, 'keep.txt'), 'retained');
  assert.throws(() => prepareVercelOutput(options), /already exists/);
  assert.equal(readFileSync(join(options.output, 'keep.txt'), 'utf8'), 'retained');
  assert.throws(() => prepareVercelOutput({ ...options, output: join(options.root, 'nested') }), /outside Git ancestry/);
  assert.throws(() => prepareVercelOutput({ ...options, output: join(options.directory, 'missing', 'nested') }), /ENOENT/);
});

test('output parent links are rejected before creation', (t) => {
  const options = fixture(t);
  const link = join(options.directory, 'linked');
  try { symlinkSync(options.directory, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(error.code)) throw error;
    t.skip('Host disallows links; hosted Linux must exercise this case'); return;
  }
  assert.throws(() => prepareVercelOutput({ ...options, output: join(link, 'new-output') }), /symbolic-link ancestor/);
  assert.equal(existsSync(options.output), false);
});

test('output file links are rejected during inspection', (t) => {
  const options = fixture(t);
  prepareVercelOutput(options);
  const destination = join(options.output, '.vercel', 'output', 'static', 'index.html');
  rmSync(destination);
  try { symlinkSync(join(options.root, 'dist', 'index.html'), destination, 'file'); }
  catch (error) {
    if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(error.code)) throw error;
    t.skip('Host disallows links; hosted Linux must exercise this case'); return;
  }
  assert.throws(() => inspectVercelOutput(options), /Symbolic links are forbidden/);
});

for (const [label, mutate] of [
  ['manifest', (path) => writeFileSync(join(path, 'release-manifest.json'), '{}\n')],
  ['configuration', (path) => writeFileSync(join(path, '.vercel', 'output', 'config.json'), '{"version":3,"routes":[]}\n')],
  ['missing file', (path) => rmSync(join(path, '.vercel', 'output', 'static', 'index.html'))],
  ['changed file', (path) => writeFileSync(join(path, '.vercel', 'output', 'static', 'index.html'), 'wrong content')],
  ['extra file', (path) => writeFileSync(join(path, '.vercel', 'output', 'static', 'unexpected.txt'), 'stale')],
  ['extra directory', (path) => mkdirSync(join(path, '.vercel', 'output', 'functions'))],
  ['root config', (path) => writeFileSync(join(path, 'vercel.json'), '{}')],
  ['routes metadata', (path) => writeFileSync(join(path, '.vercel', 'routes.json'), '[]')],
]) {
  test(`POLICY DOUBLE: inspection rejects ${label}`, (t) => {
    const options = fixture(t);
    prepareVercelOutput(options);
    mutate(options.output);
    assert.throws(() => inspectVercelOutput(options), /manifest differs|configuration|delivery file|delivery directory|delivery root metadata/);
  });
}

test('CLI parsing exposes no signature, origin, overwrite or transport bypass', () => {
  assert.throws(() => releaseArguments(['--skip-verification', 'true']), /Invalid/);
  assert.throws(() => releaseArguments(['--source', SOURCE, '--source', SOURCE]), /duplicate/);
  assert.throws(() => releaseArguments(['--source', SOURCE]), /Required/);
});
