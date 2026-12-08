import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { auditCommitSignature, downloadAuthorityKey, extractOpenPgpSignature, main } from './verify-commit-signature.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const revision = 'a'.repeat(40);
const canary = 'SYNTHETIC_PRIVATE_DIAGNOSTIC_MUST_NOT_APPEAR';
const key = '-----BEGIN PGP PUBLIC KEY BLOCK-----\nfixture\n-----END PGP PUBLIC KEY BLOCK-----\n';
const signature = '-----BEGIN PGP SIGNATURE-----\n\nfixture\n-----END PGP SIGNATURE-----\n';
const headers = Buffer.from(`tree ${'b'.repeat(40)}\nauthor Public Fixture <fixture@example.test> 0 +0000\ncommitter Public Fixture <fixture@example.test> 0 +0000\n`);
const body = Buffer.from([10, 0x80, 0xff, 13, 10, ...Buffer.from('literal body\r\n')]);
const signed = Buffer.concat([headers, Buffer.from(`gpgsig ${signature.trimEnd().replaceAll('\n', '\n ')}\n`), body]);
const success = (stdout = '') => ({ status: 0, signal: null, stdout: Buffer.from(stdout), stderr: Buffer.from(canary) });
const publicKey = async () => new Response(key);

function mockRun({ head = revision, commit = signed, importStatus = 0, verification = success(`[GNUPG:] VALIDSIG ${'A'.repeat(40)} 0 0 0 0 0 0 0 0\n`), calls = [] } = {}) {
  return (program, args, options) => {
    calls.push({ program, args, options });
    if (program === 'git') return success(args[0] === 'rev-parse' ? head + '\n' : commit);
    if (args.includes('--import')) return { ...success(), status: importStatus };
    return verification;
  };
}

test('signature extraction preserves exact non-UTF8 and CRLF payload bytes', () => {
  const result = extractOpenPgpSignature(signed);
  assert.deepEqual(result.payload, Buffer.concat([headers, body]));
  assert.equal(result.signature.toString(), signature);
});

test('unsigned, multiple and unsupported signature headers are rejected', () => {
  const duplicate = Buffer.concat([headers, Buffer.from(`gpgsig ${signature.trimEnd().replaceAll('\n', '\n ')}\n`.repeat(2)), body]);
  for (const raw of [Buffer.from('no headers'), Buffer.concat([headers, body]), duplicate, Buffer.from(signed.toString('latin1').replace('gpgsig ', 'gpgsig-sha256 '), 'latin1'), Buffer.from(signed.toString('latin1').replaceAll('PGP SIGNATURE', 'SSH SIGNATURE'), 'latin1')]) assert.throws(() => extractOpenPgpSignature(raw));
});

test('full exact SHA and matching HEAD are required before public-key retrieval', async () => {
  let downloads = 0;
  const fetchImpl = async () => { downloads++; return new Response(key); };
  for (const invalid of [undefined, 'main', 'a'.repeat(7), `--${canary}`, 'g'.repeat(40)]) await assert.rejects(auditCommitSignature({ root, revision: invalid, fetchImpl, run: mockRun() }));
  await assert.rejects(auditCommitSignature({ root, revision, fetchImpl, run: mockRun({ head: 'c'.repeat(40) }) }), /does not match/);
  assert.equal(downloads, 0);
});

test('authority retrieval uses only the configured HTTPS URL without redirects and bounds data', async () => {
  const result = await downloadAuthorityKey(async (url, options) => {
    assert.equal(url, 'https://github.com/web-flow.gpg');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(key);
  });
  assert.equal(result.toString(), key);
  for (const response of [new Response('', { status: 503 }), new Response('not a public key'), new Response('-----BEGIN PGP PRIVATE KEY BLOCK-----'), new Response(key + 'x'.repeat(1024 * 1024))]) await assert.rejects(downloadAuthorityKey(async () => response), /public-key retrieval failed/);
  await assert.rejects(downloadAuthorityKey(async () => { throw new Error(canary); }), /public-key retrieval failed/);
});

test('verification is isolated, public-key-only and rejects native failure or missing VALIDSIG', async () => {
  const calls = [];
  const result = await auditCommitSignature({ root, revision, fetchImpl: publicKey, env: { PATH: process.env.PATH, PRIVATE_SECRET: canary }, run: mockRun({ calls }) });
  assert.equal(result.commit, revision);
  assert.equal(result.authority, 'https://github.com/web-flow.gpg');
  assert.ok(calls.every(({ options }) => options.env.PRIVATE_SECRET === undefined && options.env.GIT_NO_REPLACE_OBJECTS === '1'));
  const gpg = calls.filter(({ program }) => program !== 'git');
  for (const { args } of gpg) for (const required of ['--no-options', '--no-auto-key-retrieve', '--no-auto-key-import', '--no-autostart', '--homedir']) assert.ok(args.includes(required));
  assert.equal(gpg.filter(({ args }) => args.includes('--import')).length, 1);
  assert.equal(gpg.filter(({ args }) => args.includes('--verify')).length, 1);
  assert.equal(gpg.some(({ args }) => args.some((x) => ['--sign', '--detach-sign', '--generate-key', '--list-secret-keys', '--export-secret-keys'].includes(x))), false);
  for (const run of [mockRun({ importStatus: 2 }), mockRun({ verification: { ...success(), status: 1 } }), mockRun({ verification: success('GOODSIG only') }), mockRun({ verification: { ...success(), error: new Error(canary) } })]) await assert.rejects(auditCommitSignature({ root, revision, fetchImpl: publicKey, run }));
});

test('CLI emits only a bounded public verdict; failures never expose raw command diagnostics', async () => {
  let output = ''; let errors = '';
  const streams = { stdout: { write: (text) => { output += text; } }, stderr: { write: (text) => { errors += text; } } };
  const code = await main([], { ...streams, root, env: { EXPECTED_COMMIT_SHA: revision }, run: mockRun(), fetchImpl: publicKey });
  assert.equal(code, 0); assert.equal(output, `commit-signature: PASS ${revision} authority=github-web-flow\n`); assert.equal(errors, '');
  output = ''; errors = '';
  assert.equal(await main([], { ...streams, root, env: { EXPECTED_COMMIT_SHA: revision }, run: () => { throw new Error(canary); }, fetchImpl: publicKey }), 1);
  assert.equal(output, ''); assert.ok(errors.startsWith('commit-signature: FAIL ')); assert.ok(!errors.includes(canary));
  assert.equal(await main([canary], { ...streams }), 1); assert.ok(!errors.includes(canary));
});
