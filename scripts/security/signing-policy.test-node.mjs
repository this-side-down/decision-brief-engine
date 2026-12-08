import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_POLICY_SHA256, AUTHORITY_URL, verifySigningPolicy } from './signing-policy.mjs';

const script = fileURLToPath(new URL('./signing-policy.mjs', import.meta.url));
const approved = readFileSync(new URL('../../.chainguard/source.yaml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const canary = 'SYNTHETIC_POLICY_CONTENT_MUST_NOT_APPEAR';

function fixture(t, contents) {
  const root = mkdtempSync(join(tmpdir(), 'dbe-signing-policy-'));
  t.after(() => {
    assert.equal(dirname(root), resolve(tmpdir()));
    assert.ok(basename(root).startsWith('dbe-signing-policy-'));
    rmSync(root, { recursive: true, force: true });
  });
  if (contents !== undefined) {
    mkdirSync(join(root, '.chainguard'));
    writeFileSync(join(root, '.chainguard/source.yaml'), contents);
  }
  return root;
}

function cli(root, args = []) {
  return spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
}

function rejects(root, message) {
  assert.throws(() => verifySigningPolicy(root), message);
  const result = cli(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^signing-policy: FAIL /);
  assert.match(result.stderr, message);
  assert.ok(!result.stderr.includes(canary));
  assert.ok(!result.stderr.includes(root));
}

test('the reviewed repository policy and a CRLF checkout pass without dependencies', (t) => {
  for (const contents of [approved, approved.replaceAll('\n', '\r\n')]) {
    const root = fixture(t, contents);
    assert.deepEqual(verifySigningPolicy(root), { sha256: APPROVED_POLICY_SHA256, authority: AUTHORITY_URL });
    const result = cli(root);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, 'signing-policy: PASS (approved GitHub platform authority)\n');
    assert.equal(result.stderr, '');
  }
});

test('a missing signing policy fails the real CLI instead of producing a neutral verdict', (t) => {
  rejects(fixture(t), /missing or unreadable/);
});

test('a different signing authority fails without printing policy contents', (t) => {
  rejects(fixture(t, approved.replace(AUTHORITY_URL, `https://example.invalid/${canary}`)), /differs from the reviewed policy/);
});

test('adding a permissive authority fails even when the approved key remains', (t) => {
  rejects(fixture(t, `${approved}    - keyless:\n        identities:\n          - subjectRegExp: .* # ${canary}\n`), /differs from the reviewed policy/);
});

test('empty, malformed, and truncated policies fail closed', (t) => {
  for (const contents of ['', 'spec: [', 'spec:\n  authorities: []\n', approved.trimEnd()]) {
    rejects(fixture(t, contents), /differs from the reviewed policy/);
  }
});

test('a directory cannot replace the policy file', (t) => {
  const root = fixture(t);
  mkdirSync(join(root, '.chainguard/source.yaml'), { recursive: true });
  rejects(root, /regular file/);
});

test('a linked configuration directory cannot substitute policy bytes', (t) => {
  const root = fixture(t);
  const target = join(root, 'policy-source');
  mkdirSync(target);
  writeFileSync(join(target, 'source.yaml'), approved);
  symlinkSync(target, join(root, '.chainguard'), 'junction');
  rejects(root, /regular file/);
});

test('unexpected CLI arguments fail without echoing their contents', (t) => {
  const result = cli(fixture(t, approved), [canary]);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'signing-policy: FAIL (No arguments are accepted.)\n');
});
