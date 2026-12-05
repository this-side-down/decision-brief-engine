import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const policy = (() => {
  try { return JSON.parse(readFileSync(new URL('./policy.json', import.meta.url), 'utf8')); }
  catch { return null; }
})();
const phases = new Set(['arguments', 'preflight', 'snapshot', 'rules', 'audit', 'source', 'self-test', 'complete']);
const integer = (n) => Number.isSafeInteger(n) && n >= 0;
const hash = (data, algorithm = 'sha256') => createHash(algorithm).update(data).digest('hex');
const verdict = (status, nativeExit, count = null) => ({ status, nativeExit: integer(nativeExit) && nativeExit <= 255 ? nativeExit : null, count });
export const childEnvironment = (command, output, host = process.env) => {
  const allowed = new Set(['path', 'pathext', 'systemroot', 'windir', 'comspec', 'temp', 'tmp', 'systemdrive']);
  if (command === 'git') for (const name of ['home', 'userprofile', 'homedrive', 'homepath']) allowed.add(name);
  const env = Object.fromEntries(Object.entries(host).filter(([name]) => allowed.has(name.toLowerCase())));
  if (command !== 'git') Object.assign(env, { HOME: join(output, 'process-home'), USERPROFILE: join(output, 'process-home') });
  if (command === 'docker') env.DOCKER_CONFIG = join(output, 'process-home', 'docker-config');
  return env;
};

// Untrusted tool output is parsed here, never forwarded to a public log.
export function auditVerdict(nativeExit, text) {
  try {
    const report = JSON.parse(text);
    const counts = report.metadata?.vulnerabilities;
    if (report.error || report.auditReportVersion !== 2 || !counts || !integer(counts.total)
      || !['info', 'low', 'moderate', 'high', 'critical'].every((key) => integer(counts[key]))
      || ['info', 'low', 'moderate', 'high', 'critical'].reduce((n, key) => n + counts[key], 0) !== counts.total
      || !report.vulnerabilities || typeof report.vulnerabilities !== 'object' || Array.isArray(report.vulnerabilities)
      || Object.keys(report.vulnerabilities).length !== counts.total
      || nativeExit !== (counts.total ? 1 : 0)) return verdict('error', nativeExit);
    return verdict(counts.total ? 'findings' : 'pass', nativeExit, counts.total);
  } catch { return verdict('error', nativeExit); }
}

const sourcePath = (path) => typeof path === 'string' ? path.replaceAll('\\', '/').replace(/^\/src\//, '') : '';

export function sourceVerdict(nativeExit, text, blobs = {}, now = new Date()) {
  try {
    const report = JSON.parse(text);
    if (report.version !== policy.semgrep.version || !Array.isArray(report.results)
      || !Array.isArray(report.errors) || report.errors.length || !Array.isArray(report.paths?.scanned)
      || !report.paths.scanned.length || report.paths.scanned.some((path) => !sourcePath(path))
      || nativeExit !== (report.results.length ? 1 : 0)) return verdict('error', nativeExit);
    const scanned = new Set(report.paths.scanned.map(sourcePath));
    const required = Object.keys(blobs).filter((path) => /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/i.test(path));
    if (required.some((path) => !scanned.has(path)) || (report.paths.skipped !== undefined && !Array.isArray(report.paths.skipped))
      || report.paths.skipped?.some((entry) => required.includes(sourcePath(entry?.path)))) return verdict('error', nativeExit);
    let triaged = 0;
    for (const finding of report.results) {
      if (typeof finding.check_id !== 'string' || !sourcePath(finding.path)
        || !integer(finding.start?.line) || !integer(finding.start?.col)
        || !integer(finding.end?.line) || !integer(finding.end?.col)) return verdict('error', nativeExit);
      if (policy.exceptions.some((exception) => exception.rule === finding.check_id
        && exception.path === sourcePath(finding.path) && exception.blob === blobs[exception.path]
        && now.getTime() < Date.parse(`${exception.expires}T00:00:00Z`)
        && finding.start.line === exception.start.line && finding.start.col === exception.start.col
        && finding.end.line === exception.end.line && finding.end.col === exception.end.col)) triaged++;
    }
    if (Object.keys(blobs).some((path) => policy.exceptions.some((exception) => exception.path === path) && !scanned.has(path))) return verdict('error', nativeExit);
    return { ...verdict(report.results.length === triaged ? 'pass' : 'findings', nativeExit, report.results.length), triaged, active: report.results.length - triaged, scanned: scanned.size };
  } catch { return verdict('error', nativeExit); }
}

export function publicSummary({ sourceCommit = null, phase = 'preflight', audit, source, selfTest } = {}) {
  const clean = (value) => value && ['pass', 'findings', 'error'].includes(value.status) ? {
    status: value.status,
    nativeExit: integer(value.nativeExit) && value.nativeExit <= 255 ? value.nativeExit : null,
    findings: integer(value.count) ? value.count : null,
  } : null;
  const npm = clean(audit);
  const semgrep = clean(source);
  if (semgrep) for (const name of ['triaged', 'active', 'scanned']) semgrep[name] = integer(source[name]) ? source[name] : null;
  const selfTestPassed = selfTest && selfTest.cleanNativeExit === 0 && selfTest.cleanPolicyExit === 0
    && selfTest.findingNativeExit === 1 && selfTest.findingPolicyExit === 1;
  const status = phase !== 'complete' || (selfTest ? !selfTestPassed : !npm || !semgrep || audit.status === 'error' || source.status === 'error')
    ? 'error' : !selfTest && (audit.status === 'findings' || source.status === 'findings') ? 'findings' : 'pass';
  const result = {
    schemaVersion: 1, mode: selfTest ? 'self-test' : 'scan', status, exit: status === 'error' ? 2 : status === 'findings' ? 1 : 0,
    phase: phases.has(phase) ? phase : 'preflight',
    sourceCommit: /^[a-f0-9]{40}$/.test(sourceCommit ?? '') ? sourceCommit : null,
    tools: {
      node: /^\d+\.\d+\.\d+$/.test(policy?.node ?? '') ? policy.node : null,
      npm: /^\d+\.\d+\.\d+$/.test(policy?.npm ?? '') ? policy.npm : null,
      semgrep: /^\d+\.\d+\.\d+$/.test(policy?.semgrep?.version ?? '') ? policy.semgrep.version : null,
      rulesRevision: /^[a-f0-9]{40}$/.test(policy?.rules?.revision ?? '') ? policy.rules.revision : null,
    },
    audit: npm, source: semgrep,
  };
  if (selfTest) result.selfTest = {
    cleanNativeExit: integer(selfTest.cleanNativeExit) ? selfTest.cleanNativeExit : null,
    cleanPolicyExit: integer(selfTest.cleanPolicyExit) ? selfTest.cleanPolicyExit : null,
    findingNativeExit: integer(selfTest.findingNativeExit) ? selfTest.findingNativeExit : null,
    findingPolicyExit: integer(selfTest.findingPolicyExit) ? selfTest.findingPolicyExit : null,
  };
  return result;
}

function ensure(condition) { if (!condition) throw new Error('Security check did not complete'); }

function safePath(path) {
  return typeof path === 'string' && path.length < 500 && !path.includes('\\') && !path.includes('\0')
    && !path.startsWith('/') && !path.split('/').some((part) => !part || part === '.' || part === '..' || part === '.git');
}

function privateDirectory(path) {
  ensure(isAbsolute(path) && !existsSync(path));
  const parent = realpathSync(dirname(path));
  let ancestor = parent;
  while (true) {
    ensure(!existsSync(join(ancestor, '.git')));
    const next = dirname(ancestor);
    if (next === ancestor) break;
    ancestor = next;
  }
  const directory = join(parent, relative(dirname(path), path));
  mkdirSync(directory, { mode: 0o700 });
  return directory;
}

export function executor(output) {
  let sequence = 0;
  mkdirSync(join(output, 'process-home'), { mode: 0o700 });
  mkdirSync(join(output, 'process-home', 'docker-config'), { mode: 0o700 });
  return (command, args, { cwd = root, timeout = 120_000, accept = [0], env = {} } = {}) => {
    // Status uses normal host EOL semantics; archive alone forces committed LF bytes.
    if (command === 'git') {
      const canonicalArchive = ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive'];
      const canonical = canonicalArchive.every((part, index) => args[index] === part);
      const local = canonical ? args.slice(4) : args;
      ensure(['status', 'rev-parse', 'ls-tree', 'archive'].includes(local[0])
        && !local.some((arg) => arg === '-c' || /^--(?:remote|exec)(?:=|$)/.test(arg)));
    }
    const result = spawnSync(command, args, { cwd, timeout, maxBuffer: 32 * 1024 * 1024, env: { ...childEnvironment(command, output), ...env }, windowsHide: true });
    const name = String(++sequence).padStart(2, '0');
    writeFileSync(join(output, `${name}.stdout.private`), result.stdout ?? '', { mode: 0o600 });
    writeFileSync(join(output, `${name}.stderr.private`), result.stderr ?? '', { mode: 0o600 });
    const code = result.error?.code;
    writeFileSync(join(output, `${name}.status.private.json`), `${JSON.stringify({
      nativeExit: Number.isInteger(result.status) ? result.status : null,
      signal: result.signal ?? null,
      timedOut: code === 'ETIMEDOUT',
      errorCode: code ? ['ETIMEDOUT', 'ENOENT', 'EACCES', 'EPERM', 'ENOBUFS'].includes(code) ? code : 'PROCESS_ERROR' : null,
    })}\n`, { mode: 0o600 });
    ensure(!result.error && !result.signal && accept.includes(result.status));
    return { exit: result.status, text: result.stdout.toString('utf8') };
  };
}

// Only these already-public copies become readable by the unprivileged container.
// Their enclosing evidence directory and raw reports remain private.
export function preparePublicMount(directory) {
  let directories = 0; let files = 0;
  const visit = (path) => {
    const info = lstatSync(path); ensure(!info.isSymbolicLink());
    if (info.isDirectory()) {
      chmodSync(path, 0o755); directories++;
      for (const name of readdirSync(path)) visit(join(path, name));
    } else { ensure(info.isFile()); chmodSync(path, 0o644); files++; }
  };
  visit(directory);
  return { directories, files, directoryMode: 0o755, fileMode: 0o644 };
}

function snapshot(run, output) {
  ensure(!run('git', ['status', '--porcelain=v1']).text.trim());
  const sourceCommit = run('git', ['rev-parse', 'HEAD']).text.trim();
  ensure(/^[a-f0-9]{40}$/.test(sourceCommit));
  const tree = run('git', ['ls-tree', '-r', '-z', '--full-tree', 'HEAD']).text;
  const blobs = {};
  for (const entry of tree.split('\0').filter(Boolean)) {
    const match = /^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(entry);
    ensure(match && safePath(match[3]));
    ensure(!match[3].split('/').some((part) => part === '.aws' || part === '.npmrc' || part === '.env' || (part.startsWith('.env.') && part !== '.env.example')));
    blobs[match[3]] = match[2];
  }
  ensure(Object.keys(blobs).length > 0 && Object.keys(blobs).length <= 4096);
  const archive = join(output, 'source.tar');
  run('git', ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', `--output=${archive}`, sourceCommit]);
  ensure(statSync(archive).size <= 64 * 1024 * 1024);
  const directory = join(output, 'source');
  mkdirSync(directory, { mode: 0o700 });
  run('tar', ['-xf', archive, '-C', directory, '--no-same-owner', '--no-same-permissions']);
  const actual = [];
  const walk = (parent) => {
    for (const name of readdirSync(parent)) {
      const path = join(parent, name); const info = lstatSync(path);
      ensure(!info.isSymbolicLink());
      if (info.isDirectory()) walk(path);
      else { ensure(info.isFile()); actual.push(relative(directory, path).split(sep).join('/')); }
    }
  };
  walk(directory);
  ensure(actual.length === Object.keys(blobs).length);
  for (const path of actual) {
    ensure(blobs[path] && statSync(join(directory, path)).size <= 16 * 1024 * 1024);
    const data = readFileSync(join(directory, path));
    ensure(hash(Buffer.concat([Buffer.from(`blob ${data.length}\0`), data]), 'sha1') === blobs[path]);
  }
  // Override Semgrep's default ignore template in the private snapshot, not the checkout.
  writeFileSync(join(directory, '.semgrepignore'), '', { flag: 'wx', mode: 0o600 });
  preparePublicMount(directory);
  return { sourceCommit, blobs, directory };
}

async function rules(run, output) {
  ensure(policy.rules.files.length === 60 && new Set(policy.rules.files.map((file) => file.path)).size === 60);
  ensure(/^[a-f0-9]{40}$/.test(policy.rules.revision));
  const expectedURL = `https://codeload.github.com/semgrep/semgrep-rules/tar.gz/${policy.rules.revision}`;
  ensure(policy.rules.url === expectedURL && policy.rules.files.every((file) => safePath(file.path) && /^[a-f0-9]{64}$/.test(file.sha256)));
  const response = await fetch(expectedURL, { redirect: 'error', signal: AbortSignal.timeout(60_000) });
  ensure(response.ok && response.body);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) { size += chunk.length; ensure(size <= 4 * 1024 * 1024); chunks.push(chunk); }
  const data = Buffer.concat(chunks);
  ensure(data.length === policy.rules.bytes && hash(data) === policy.rules.sha256);
  const archive = join(output, 'rules.tar.gz'); writeFileSync(archive, data, { mode: 0o600 });
  const directory = join(output, 'rules'); mkdirSync(directory, { mode: 0o700 });
  const prefix = `semgrep-rules-${policy.rules.revision}/`;
  run('tar', ['-xzf', archive, '-C', directory, '--strip-components=1', '--no-same-owner', '--no-same-permissions', ...['LICENSE', ...policy.rules.files.map((file) => file.path)].map((path) => prefix + path)]);
  ensure(lstatSync(join(directory, 'LICENSE')).isFile());
  for (const file of policy.rules.files) ensure(lstatSync(join(directory, file.path)).isFile() && hash(readFileSync(join(directory, file.path))) === file.sha256);
  preparePublicMount(directory);
  run('docker', ['pull', '--platform', 'linux/amd64', policy.semgrep.image], { timeout: 180_000 });
  return directory;
}

function scan(run, source, rulesDirectory) {
  const args = ['run', '--rm', '--pull=never', '--platform', 'linux/amd64', '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--user', '65532:65532', '--cpus', '2', '--memory', '3g', '--tmpfs', '/tmp:rw,nosuid,nodev,size=768m', '--tmpfs', '/.semgrep:rw,nosuid,nodev,mode=1777,size=16m', '--mount', `type=bind,source=${source},target=/src,readonly`, '--mount', `type=bind,source=${rulesDirectory},target=/rules,readonly`, '-w', '/src', '--env', 'SEMGREP_SEND_METRICS=off', '--env', 'SEMGREP_ENABLE_VERSION_CHECK=0', '--env', 'SEMGREP_SETTINGS_FILE=/tmp/semgrep-settings.yml', policy.semgrep.image, 'semgrep', 'scan', '--oss-only', '--metrics=off', '--disable-version-check', '--json', '--error', '--strict', '--no-git-ignore', '--max-target-bytes', '16777216', '--jobs', '2', '--timeout', '20'];
  for (const file of policy.rules.files) args.push('--config', `/rules/${file.path}`);
  args.push('/src');
  return run('docker', args, { timeout: 300_000, accept: [0, 1] });
}

function audit(run, snapshotDirectory, output) {
  const candidates = [join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), resolve(dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')];
  const npm = candidates.find(existsSync); ensure(npm);
  const directory = join(output, 'audit'); mkdirSync(directory, { mode: 0o700 });
  for (const file of ['package.json', 'package-lock.json']) writeFileSync(join(directory, file), readFileSync(join(snapshotDirectory, file)), { mode: 0o600 });
  const user = join(output, 'npm-user.conf'); const global = join(output, 'npm-global.conf');
  writeFileSync(user, '', { mode: 0o600 }); writeFileSync(global, '', { mode: 0o600 });
  const configuration = [`--userconfig=${user}`, `--globalconfig=${global}`, `--cache=${join(output, 'npm-cache')}`];
  ensure(run(process.execPath, [npm, '--version', ...configuration], { cwd: directory }).text.trim() === policy.npm);
  const args = [npm, 'audit', '--json', '--package-lock-only', '--ignore-scripts', '--include=dev', '--include=optional', '--include=peer', '--registry=https://registry.npmjs.org', ...configuration];
  const result = run(process.execPath, args, { cwd: directory, accept: [0, 1] });
  return auditVerdict(result.exit, result.text);
}

export async function main(argv = process.argv.slice(2)) {
  let phase = 'arguments'; let sourceCommit = null; let npm; let source; let selfTest = false;
  try {
    selfTest = argv[0] === '--self-test';
    const args = selfTest ? argv.slice(1) : argv;
    ensure(args.length === 2 && args[0] === '--private-output');
    phase = 'preflight';
    ensure(policy && policy.schemaVersion === 1 && process.versions.node === policy.node
      && /^semgrep\/semgrep@sha256:[a-f0-9]{64}$/.test(policy.semgrep.image));
    const output = privateDirectory(args[1]); const run = executor(output);
    phase = 'snapshot'; const captured = snapshot(run, output); sourceCommit = captured.sourceCommit;
    phase = 'rules'; const rulesDirectory = await rules(run, output);
    if (selfTest) {
      phase = 'self-test';
      const fixture = join(output, 'fixture'); mkdirSync(fixture, { mode: 0o700 });
      writeFileSync(join(fixture, 'fixture.js'), 'export const answer = 42;\n', { mode: 0o600 });
      preparePublicMount(fixture);
      const clean = scan(run, fixture, rulesDirectory); const cleanResult = sourceVerdict(clean.exit, clean.text);
      writeFileSync(join(fixture, 'fixture.js'), 'eval(location.search);\n', { mode: 0o600 });
      const found = scan(run, fixture, rulesDirectory); const findingResult = sourceVerdict(found.exit, found.text);
      ensure(cleanResult.status === 'pass' && findingResult.status === 'findings' && findingResult.active > 0);
      return publicSummary({ sourceCommit, phase: 'complete', selfTest: { cleanNativeExit: clean.exit, cleanPolicyExit: 0, findingNativeExit: found.exit, findingPolicyExit: 1 } });
    }
    phase = 'audit'; npm = audit(run, captured.directory, output); ensure(npm.status !== 'error');
    phase = 'source'; const result = scan(run, captured.directory, rulesDirectory); source = sourceVerdict(result.exit, result.text, captured.blobs);
    return publicSummary({ sourceCommit, phase: 'complete', audit: npm, source });
  } catch { return publicSummary({ sourceCommit, phase, audit: npm, source, ...(selfTest ? { selfTest: {} } : {}) }); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().then((result) => { process.stdout.write(`${JSON.stringify(result)}\n`); process.exitCode = result.exit; }, () => {
    process.stdout.write(`${JSON.stringify(publicSummary())}\n`); process.exitCode = 2;
  });
}
