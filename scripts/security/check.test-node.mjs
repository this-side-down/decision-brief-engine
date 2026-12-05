import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditVerdict, childEnvironment, executor, main, policy, preparePublicMount, publicSummary, sourceVerdict } from './check.mjs';

const canary = 'SYNTHETIC_PRIVATE_FINDING_MUST_NOT_APPEAR';
const auditReport = (count = 0) => JSON.stringify({
  auditReportVersion: 2, vulnerabilities: count ? { [canary]: { title: canary } } : {},
  metadata: { vulnerabilities: { info: 0, low: count, moderate: 0, high: 0, critical: 0, total: count } },
});
const finding = (exception = policy.exceptions[0]) => ({
  check_id: exception.rule, path: `/src/${exception.path}`, start: exception.start, end: exception.end,
  extra: { message: canary, lines: canary, metadata: { secret: canary } },
});
const sourceReport = (results = [], errors = []) => JSON.stringify({
  version: policy.semgrep.version, results, errors,
  paths: { scanned: [...policy.exceptions.map((exception) => `/src/${exception.path}`), '/src/example.js'] },
});
const blobs = Object.fromEntries(policy.exceptions.map((exception) => [exception.path, exception.blob]));
const reviewDate = new Date('2026-12-05T00:00:00Z');
const cleanAudit = auditVerdict(0, auditReport());
const cleanSource = sourceVerdict(0, sourceReport(), blobs, reviewDate);

test('all dependency advisories fail, including low severity, without retaining names or details', () => {
  assert.deepEqual(cleanAudit, { status: 'pass', nativeExit: 0, count: 0 });
  const result = auditVerdict(1, auditReport(1));
  assert.deepEqual(result, { status: 'findings', nativeExit: 1, count: 1 });
  const summary = publicSummary({ phase: 'complete', audit: result, source: cleanSource });
  assert.equal(summary.exit, 1);
  assert.ok(!JSON.stringify(summary).includes(canary));
});

test('audit errors and incomplete or contradictory JSON fail closed', () => {
  const hiddenFinding = JSON.parse(auditReport()); hiddenFinding.vulnerabilities[canary] = { title: canary };
  const missingFinding = JSON.parse(auditReport(1)); missingFinding.vulnerabilities = {};
  for (const [exit, text] of [
    [0, ''], [0, `{${canary}`], [0, '{}'], [1, auditReport()], [0, auditReport(1)],
    [2, auditReport()], [null, auditReport()], [0, JSON.stringify({ error: canary })],
    [0, JSON.stringify({ auditReportVersion: 2, metadata: { vulnerabilities: { total: 0 } }, vulnerabilities: {} })],
    [0, JSON.stringify(hiddenFinding)], [1, JSON.stringify(missingFinding)],
  ]) assert.equal(auditVerdict(exit, text).status, 'error');
});

test('source findings are active by default at any confidence or severity', () => {
  const raw = finding({ ...policy.exceptions[0], rule: 'unreviewed-rule', path: 'example.js' });
  const result = sourceVerdict(1, sourceReport([raw]), blobs, reviewDate);
  assert.equal(result.status, 'findings');
  assert.equal(result.active, 1);
  assert.equal(result.triaged, 0);
  assert.equal(publicSummary({ phase: 'complete', audit: cleanAudit, source: result }).exit, 1);
});

test('only the three exact reviewed fixture occurrences are triaged; native exit remains one', () => {
  const result = sourceVerdict(1, sourceReport(policy.exceptions.map(finding)), blobs, reviewDate);
  assert.equal(result.status, 'pass');
  assert.equal(result.nativeExit, 1);
  assert.equal(result.count, 3);
  assert.equal(result.triaged, 3);
  assert.equal(result.active, 0);
  const summary = publicSummary({ phase: 'complete', audit: cleanAudit, source: result });
  assert.equal(summary.exit, 0);
  assert.equal(summary.source.nativeExit, 1);
  assert.equal(summary.source.findings, 3);
});

test('changed content, paths, rules, locations and expired exceptions do not mute findings', () => {
  const raw = finding();
  const variants = [
    [{ ...raw, path: '/src/different.js' }, blobs, reviewDate],
    [{ ...raw, check_id: 'different-rule' }, blobs, reviewDate],
    [{ ...raw, start: { ...raw.start, line: raw.start.line + 1 } }, blobs, reviewDate],
    [{ ...raw, end: { ...raw.end, col: raw.end.col + 1 } }, blobs, reviewDate],
    [raw, { ...blobs, [policy.exceptions[0].path]: '0'.repeat(40) }, reviewDate],
    [raw, blobs, new Date('2027-03-05T00:00:00Z')],
  ];
  for (const [item, identities, now] of variants) {
    const result = sourceVerdict(1, sourceReport([item]), identities, now);
    assert.equal(result.status, 'findings'); assert.equal(result.active, 1);
  }
});

test('an exception never mutes an additional occurrence or a different finding', () => {
  const raw = finding();
  const result = sourceVerdict(1, sourceReport([raw, { ...raw, start: { ...raw.start, col: 1 } }]), blobs, reviewDate);
  assert.equal(result.triaged, 1); assert.equal(result.active, 1); assert.equal(result.status, 'findings');
});

test('engine crashes, partial/error reports, wrong versions and missing paths are errors', () => {
  const reports = [
    '', `{${canary}`, '{}', sourceReport([], [{ message: canary }]),
    JSON.stringify({ version: '0.0.0', results: [], errors: [], paths: { scanned: ['example.js'] } }),
    JSON.stringify({ version: policy.semgrep.version, results: [], errors: [], paths: { scanned: [] } }),
    JSON.stringify({ version: policy.semgrep.version, results: [], errors: [], paths: { scanned: ['example.js'] } }),
  ];
  for (const text of reports) assert.equal(sourceVerdict(0, text, blobs, reviewDate).status, 'error');
  for (const exit of [null, 2, 139]) assert.equal(sourceVerdict(exit, sourceReport(), blobs, reviewDate).status, 'error');
  assert.equal(sourceVerdict(0, sourceReport([finding()]), blobs, reviewDate).status, 'error');
  assert.equal(sourceVerdict(1, sourceReport(), blobs, reviewDate).status, 'error');
});

test('every expected JavaScript/TypeScript target must be scanned, including application and test files', () => {
  const targets = { ...blobs, 'src/App.tsx': 'a'.repeat(40), 'scripts/example.mjs': 'b'.repeat(40) };
  const report = JSON.parse(sourceReport());
  assert.equal(sourceVerdict(0, JSON.stringify(report), targets, reviewDate).status, 'error');
  report.paths.scanned.push('/src/src/App.tsx', '/src/scripts/example.mjs');
  assert.equal(sourceVerdict(0, JSON.stringify(report), targets, reviewDate).status, 'pass');
  report.paths.skipped = [{ path: '/src/src/App.tsx', reason: canary }];
  assert.equal(sourceVerdict(0, JSON.stringify(report), targets, reviewDate).status, 'error');
});

test('only local Git receives host-home configuration; Docker and npm receive private empty homes', () => {
  const output = resolve('private-output');
  const host = { PATH: 'synthetic-path', HOME: '/synthetic-host-home', USERPROFILE: 'synthetic-profile', GITHUB_TOKEN: canary, ANTHROPIC_API_KEY: canary, DOCKER_CONFIG: canary, DOCKER_HOST: canary, NPM_CONFIG_USERCONFIG: canary };
  const git = childEnvironment('git', output, host);
  assert.equal(git.HOME, host.HOME); assert.equal(git.USERPROFILE, host.USERPROFILE);
  for (const command of ['git', 'docker', process.execPath]) assert.ok(!JSON.stringify(childEnvironment(command, output, host)).includes(canary));
  const docker = childEnvironment('docker', output, host);
  assert.equal(docker.HOME, join(output, 'process-home'));
  assert.equal(docker.USERPROFILE, join(output, 'process-home'));
  assert.equal(docker.DOCKER_CONFIG, join(output, 'process-home', 'docker-config'));
  assert.equal(docker.DOCKER_HOST, undefined);
});

test('only public mount copies receive container-readable modes; private reports and parents keep their modes', () => {
  const parent = mkdtempSync(join(tmpdir(), 'dbe-security-mode-'));
  assert.equal(dirname(parent), resolve(tmpdir()));
  try {
    const mount = join(parent, 'public-copy'); mkdirSync(mount, { mode: 0o700 });
    const nested = join(mount, 'nested'); mkdirSync(nested, { mode: 0o700 });
    const file = join(nested, 'example.js'); writeFileSync(file, 'export const answer = 42;\n', { mode: 0o600 });
    const raw = join(parent, 'report.private'); writeFileSync(raw, canary, { mode: 0o600 });
    const beforeParent = statSync(parent).mode; const beforeRaw = statSync(raw).mode;
    assert.deepEqual(preparePublicMount(mount), { directories: 2, files: 1, directoryMode: 0o755, fileMode: 0o644 });
    assert.equal(statSync(parent).mode, beforeParent); assert.equal(statSync(raw).mode, beforeRaw);
    if (process.platform !== 'win32') {
      assert.equal(statSync(mount).mode & 0o777, 0o755); assert.equal(statSync(nested).mode & 0o777, 0o755);
      assert.equal(statSync(file).mode & 0o777, 0o644); assert.equal(statSync(raw).mode & 0o777, 0o600);
    }
  } finally { rmSync(parent, { recursive: true, force: true }); }
});

test('actual failing and timed-out subprocesses retain canaries privately, without exposing native errors', () => {
  const output = mkdtempSync(join(tmpdir(), 'dbe-security-executor-'));
  assert.equal(dirname(output), resolve(tmpdir()));
  try {
    const run = executor(output);
    const program = `process.stdout.write(${JSON.stringify(canary)}); process.stderr.write(${JSON.stringify(canary)}); process.exit(2);`;
    assert.throws(() => run(process.execPath, ['-e', program]), /Security check did not complete/);
    assert.equal(readFileSync(join(output, '01.stdout.private'), 'utf8'), canary);
    assert.equal(readFileSync(join(output, '01.stderr.private'), 'utf8'), canary);
    assert.deepEqual(JSON.parse(readFileSync(join(output, '01.status.private.json'), 'utf8')), { nativeExit: 2, signal: null, timedOut: false, errorCode: null });
    assert.throws(() => run(process.execPath, ['-e', `process.stdout.write(${JSON.stringify(canary)}); setInterval(() => {}, 1000);`], { timeout: 500 }), /Security check did not complete/);
    assert.equal(readFileSync(join(output, '02.stdout.private'), 'utf8'), canary);
    const timedOut = JSON.parse(readFileSync(join(output, '02.status.private.json'), 'utf8'));
    assert.equal(timedOut.nativeExit, null); assert.equal(timedOut.timedOut, true); assert.equal(timedOut.errorCode, 'ETIMEDOUT');
    assert.ok(!JSON.stringify(timedOut).includes(canary));
    assert.ok(!JSON.stringify(publicSummary({ phase: 'source' })).includes(canary));
    assert.throws(() => run('git', ['fetch', canary]), /Security check did not complete/);
    assert.throws(() => run('git', ['-c', `credential.helper=${canary}`, 'status']), /Security check did not complete/);
    assert.throws(() => run('git', ['archive', `--remote=${canary}`]), /Security check did not complete/);
  } finally { rmSync(output, { recursive: true, force: true }); }
});

test('canonical archive preserves committed blob bytes even when the host checkout uses autocrlf', () => {
  const parent = mkdtempSync(join(tmpdir(), 'dbe-security-archive-'));
  assert.equal(dirname(parent), resolve(tmpdir()));
  try {
    const repository = join(parent, 'repo'); mkdirSync(repository);
    const emptyConfig = join(parent, 'git-empty.conf'); writeFileSync(emptyConfig, '');
    const git = (args) => {
      const result = spawnSync('git', args, { cwd: repository, windowsHide: true, env: { ...process.env, GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1' } });
      assert.equal(result.status, 0, 'Temporary Git fixture operation must complete');
      return result.stdout;
    };
    git(['init', '--initial-branch=main']);
    git(['config', 'core.autocrlf', 'true']);
    git(['config', 'core.safecrlf', 'false']);
    writeFileSync(join(repository, 'fixture.js'), 'export const answer = 42;\n');
    git(['add', '--', 'fixture.js']);
    git(['-c', 'user.name=Security check fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'fixture']);
    const committed = git(['show', 'HEAD:fixture.js']);
    const expectedBlob = git(['rev-parse', 'HEAD:fixture.js']).toString('utf8').trim();
    const output = join(parent, 'private-output'); mkdirSync(output, { mode: 0o700 });
    const archive = join(output, 'source.tar');
    executor(output)('git', ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', `--output=${archive}`, 'HEAD'], { cwd: repository });
    const extracted = spawnSync('tar', ['-xOf', archive, 'fixture.js'], { windowsHide: true });
    assert.equal(extracted.status, 0);
    assert.deepEqual(extracted.stdout, committed);
    assert.equal(createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${extracted.stdout.length}\0`), extracted.stdout])).digest('hex'), expectedBlob);
  } finally { rmSync(parent, { recursive: true, force: true }); }
});

test('tool errors take precedence over findings and incomplete work is never a pass', () => {
  const active = sourceVerdict(1, sourceReport([{ ...finding(), check_id: 'unreviewed' }]), blobs, reviewDate);
  assert.equal(publicSummary({ phase: 'complete', audit: auditVerdict(2, canary), source: active }).exit, 2);
  assert.equal(publicSummary({ phase: 'complete', audit: cleanAudit }).exit, 2);
  assert.equal(publicSummary({ phase: 'complete' }).exit, 2);
  assert.equal(publicSummary({ phase: 'source', audit: cleanAudit, source: cleanSource }).exit, 2);
});

test('public summaries are allowlisted even when tool reports and exception strings contain canaries', () => {
  const summary = publicSummary({
    sourceCommit: canary, phase: canary,
    audit: { status: 'error', nativeExit: 2, count: null, stdout: canary, error: canary },
    source: { status: 'findings', nativeExit: 1, count: 1, triaged: 0, active: 1, scanned: 10, results: [canary] },
  });
  assert.equal(summary.exit, 2); assert.equal(summary.sourceCommit, null); assert.equal(summary.phase, 'preflight');
  assert.ok(!JSON.stringify(summary).includes(canary));
  assert.deepEqual(Object.keys(summary.source), ['status', 'nativeExit', 'findings', 'triaged', 'active', 'scanned']);
});

test('CLI argument failures emit one fixed JSON summary and no error text or paths', async () => {
  const path = fileURLToPath(new URL('./check.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [path, `--${canary}`], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 2); assert.equal(result.stderr, '');
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.phase, 'arguments'); assert.equal(summary.exit, 2);
  assert.ok(!result.stdout.includes(canary));
  assert.equal((await main(['--private-output', canary])).exit, 2);
  const failedSelfTest = await main(['--self-test', `--${canary}`]);
  assert.equal(failedSelfTest.exit, 2); assert.equal(failedSelfTest.mode, 'self-test');
  assert.ok(!JSON.stringify(failedSelfTest).includes(canary));
});

test('controlled-finding harness results do not claim an npm audit or a clean seeded scan', () => {
  const summary = publicSummary({ phase: 'complete', selfTest: { cleanNativeExit: 0, cleanPolicyExit: 0, findingNativeExit: 1, findingPolicyExit: 1 } });
  assert.equal(summary.mode, 'self-test'); assert.equal(summary.exit, 0);
  assert.equal(summary.audit, null); assert.equal(summary.source, null);
  assert.equal(summary.selfTest.findingPolicyExit, 1);
  assert.equal(publicSummary({ phase: 'complete', selfTest: { cleanNativeExit: 0, cleanPolicyExit: 0, findingNativeExit: 0, findingPolicyExit: 0 } }).exit, 2);
});

test('scanner and rule pins are complete, immutable and separately licensed', () => {
  assert.match(policy.semgrep.image, /^semgrep\/semgrep@sha256:[a-f0-9]{64}$/);
  assert.match(policy.rules.revision, /^[a-f0-9]{40}$/); assert.match(policy.rules.sha256, /^[a-f0-9]{64}$/);
  assert.equal(policy.rules.url, `https://codeload.github.com/semgrep/semgrep-rules/tar.gz/${policy.rules.revision}`);
  assert.equal(policy.rules.files.length, 60); assert.equal(new Set(policy.rules.files.map((rule) => rule.path)).size, 60);
  for (const rule of policy.rules.files) { assert.match(rule.sha256, /^[a-f0-9]{64}$/); assert.ok(!rule.path.includes('..')); }
  assert.equal(policy.exceptions.length, 3);
});

test('workflow confines real scans to main schedule/manual and never uploads finding-bearing data', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/security-checks.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.match(workflow, /workflow_dispatch:/); assert.match(workflow, /schedule:/); assert.match(workflow, /pull_request:/);
  const scan = workflow.split('\n  scan:\n')[1]; assert.ok(scan);
  assert.match(scan, /github.ref == 'refs\/heads\/main'/);
  assert.match(scan, /github.event_name == 'workflow_dispatch' \|\| github.event_name == 'schedule'/);
  assert.match(scan, /github.repository == 'this-side-down\/decision-brief-engine'/);
  assert.match(workflow, /contents: read/);
  assert.doesNotMatch(workflow, /pull_request_target|upload-artifact|upload-sarif|secrets\.|id-token:|contents: write|issues: write|npm ci|continue-on-error/);
  assert.equal((workflow.match(/persist-credentials: false/g) ?? []).length, 2);
  assert.equal((workflow.match(/package-manager-cache: false/g) ?? []).length, 2);
  for (const action of workflow.matchAll(/uses: ([^\s]+) #/g)) assert.match(action[1], /^actions\/(checkout|setup-node)@[a-f0-9]{40}$/);
  assert.match(workflow, /run: node --test scripts\/security\/check.test-node.mjs/);
  assert.match(workflow, /--self-test --private-output/);
  assert.doesNotMatch(workflow.split('\n  scan:\n')[0], /check\.mjs --private-output/);
});
