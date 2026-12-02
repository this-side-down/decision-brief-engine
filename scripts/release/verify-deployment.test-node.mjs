import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { gzipSync } from 'node:zlib';
import { ARCHIVE, packBundle } from './bundle.mjs';
import { prepareVercelOutput } from './prepare-vercel-output.mjs';
import { verifyDeployment } from './verify-deployment.mjs';

const SOURCE = 'a'.repeat(40);
const ORIGIN = 'https://synthetic-123456789-example.vercel.app';
const REPOSITORY = 'https://github.com/this-side-down/decision-brief-engine';
const BUILDER = `${REPOSITORY}/.github/workflows/release-provenance.yml@refs/heads/main`;

// Synthetic native-result and transport fixtures are local policy tests, never
// evidence that a signed release or real Vercel deployment was verified.
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'dbe-served-policy-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, 'source');
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true });
  writeFileSync(join(root, 'dist', 'index.html'), '<script src="/assets/app.js"></script>');
  writeFileSync(join(root, 'dist', 'assets', 'app.js'), Buffer.from([0, 255, 1, 10]));
  writeFileSync(join(root, 'LICENSE'), 'Synthetic permission notice\n');
  const { sha256 } = packBundle(root);
  writeFileSync(join(root, '.local', 'release', 'decision-brief-engine-mock.sigstore.jsonl'), 'synthetic placeholder\n');
  const invocation = `${REPOSITORY}/actions/runs/123/attempts/1`;
  const verified = [{ verificationResult: {
    signature: { certificate: {
      issuer: 'https://token.actions.githubusercontent.com', subjectAlternativeName: BUILDER,
      buildSignerURI: BUILDER, buildSignerDigest: SOURCE, sourceRepositoryURI: REPOSITORY,
      sourceRepositoryDigest: SOURCE, sourceRepositoryRef: 'refs/heads/main', runnerEnvironment: 'github-hosted',
      buildConfigURI: `${REPOSITORY}/.github/workflows/release.yml@refs/heads/main`, buildConfigDigest: SOURCE, runInvocationURI: invocation,
    } }, verifiedTimestamps: [{ type: 'Tlog', uri: 'https://rekor.sigstore.dev' }],
    statement: {
      _type: 'https://in-toto.io/Statement/v1', predicateType: 'https://slsa.dev/provenance/v1', subject: [{ name: ARCHIVE, digest: { sha256 } }],
      predicate: {
        buildDefinition: { buildType: 'https://actions.github.io/buildtypes/workflow/v1',
          externalParameters: { workflow: { path: '.github/workflows/release.yml', ref: 'refs/heads/main', repository: REPOSITORY } },
          internalParameters: { github: { runner_environment: 'github-hosted' } },
          resolvedDependencies: [{ uri: `git+${REPOSITORY}@refs/heads/main`, digest: { gitCommit: SOURCE } }],
        }, runDetails: { builder: { id: BUILDER }, metadata: { invocationId: invocation } },
      },
    },
  } }];
  const options = { root, source: SOURCE, sha256, output: join(directory, 'delivery'), origin: ORIGIN,
    run: () => ({ status: 0, stdout: JSON.stringify(verified) }) };
  prepareVercelOutput(options);
  const calls = [];
  const transport = async (url, init) => {
    calls.push({ url, init });
    const path = new URL(url).pathname;
    const bytes = readFileSync(join(options.output, '.vercel', 'output', 'static', path === '/' ? 'index.html' : path.slice(1)));
    return { status: 200, url, redirected: false, type: 'basic', body: new Response(bytes).body };
  };
  return { options, calls, transport };
}

test('LOCAL TRANSPORT: checks root, index, binary assets and license with a deterministic sanitized summary', async (t) => {
  const { options, transport, calls } = fixture(t);
  const first = await verifyDeployment(options, { transport });
  assert.deepEqual(first, await verifyDeployment(options, { transport }));
  assert.deepEqual(first.checked.map((file) => file.path), ['/', '/assets/app.js', '/index.html', '/LICENSE.txt']);
  assert.equal(first.origin, ORIGIN);
  assert.ok(!JSON.stringify(first).includes(options.root));
  for (const { init } of calls) {
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    assert.ok(init.signal instanceof AbortSignal);
  }
});

for (const origin of [
  'http://synthetic.vercel.app', 'https://example.com', 'https://vercel.app',
  'https://synthetic.vercel.app.evil.example', 'https://user:pass@synthetic.vercel.app',
  'https://synthetic.vercel.app:8443', 'https://synthetic.vercel.app/path',
  'https://synthetic.vercel.app?token=value', 'https://synthetic.vercel.app/#fragment',
  'https://synthetic.vercel.app:443', 'HTTPS://SYNTHETIC.VERCEL.APP',
]) {
  test(`origin policy rejects unsafe or noncanonical origin: ${origin}`, async () => {
    await assert.rejects(verifyDeployment({ origin }, { transport: () => assert.fail('must not request') }), /HTTPS Vercel deployment origin/);
  });
}

for (const [label, change] of [
  ['redirect', (response) => ({ ...response, status: 307 })],
  ['followed redirect', (response) => ({ ...response, redirected: true })],
  ['cross-origin response', (response) => ({ ...response, url: 'https://other.vercel.app/' })],
  ['missing response', (response) => ({ ...response, status: 404 })],
  ['wrong bytes', (response) => ({ ...response, body: new Response('different').body })],
  ['oversized body', (response) => ({ ...response, body: new Response(Buffer.alloc(1024)).body })],
  ['no body', (response) => ({ ...response, body: null })],
]) {
  test(`LOCAL TRANSPORT: rejects ${label} before checking later paths`, async (t) => {
    const { options, transport, calls } = fixture(t);
    await assert.rejects(verifyDeployment(options, { transport: async (...args) => change(await transport(...args)) }), /Unexpected deployment response|Deployment bytes differ|Oversized deployment response|Missing deployment response/);
    assert.equal(calls.length, 1);
  });
}

test('LOCAL TRANSPORT: one wrong asset fails after matching root, and manifest tampering fails before network', async (t) => {
  const { options, transport } = fixture(t);
  await assert.rejects(verifyDeployment(options, { transport: async (url, init) => {
    const response = await transport(url, init);
    return url.endsWith('/assets/app.js') ? { ...response, body: new Response(Buffer.alloc(4)).body } : response;
  } }), /Deployment bytes differ/);
  writeFileSync(join(options.output, 'release-manifest.json'), '{}\n');
  await assert.rejects(verifyDeployment(options, { transport: () => assert.fail('manifest must fail before network') }), /manifest differs/);
});

test('LOCAL HTTP FIXTURE: hashes native-fetch decoded gzip bytes without allowing localhost through origin policy', async (t) => {
  const { options } = fixture(t);
  const server = createServer((request, response) => {
    const path = request.url === '/' ? 'index.html' : request.url.slice(1);
    const bytes = readFileSync(join(options.output, '.vercel', 'output', 'static', path));
    response.writeHead(200, { 'content-encoding': 'gzip' });
    response.end(gzipSync(bytes));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  const result = await verifyDeployment(options, { transport: async (url, init) => {
    const response = await fetch(`http://127.0.0.1:${port}${new URL(url).pathname}`, init);
    return { status: response.status, redirected: response.redirected, url, type: response.type, body: response.body };
  } });
  assert.equal(result.checked.length, 4);
});

test('LOCAL TRANSPORT: body failure and native verification failure propagate without a success summary', async (t) => {
  const { options, transport } = fixture(t);
  await assert.rejects(verifyDeployment(options, { transport: async (url, init) => ({
    ...await transport(url, init), body: new ReadableStream({ start(controller) { controller.error(new Error('interrupted body')); } }),
  }) }), /interrupted body/);
  options.run = () => ({ status: 1, stdout: '' });
  await assert.rejects(verifyDeployment(options, { transport: () => assert.fail('signature must fail before network') }), /verification failed/);
});
