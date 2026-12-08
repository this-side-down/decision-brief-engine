import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = (name) => readFileSync(new URL(`../../.github/workflows/${name}.yml`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const validation = workflow('release-validation');
const manual = workflow('release');
const build = workflow('release-build');
const provenance = workflow('release-provenance');
const ci = workflow('ci');

test('required CI preserves its status and validates quality without release authority', () => {
  assert.match(ci, /on:\n  pull_request:\n  push:\n    branches:\n      - main\n/);
  assert.match(ci, /\n  typecheck-and-build:\n    name: typecheck-and-build\n/);
  assert.match(ci, /permissions:\n  contents: read\n/);
  for (const required of ['node-version: 22.23.5', 'persist-credentials: false', 'package-manager-cache: false']) assert.ok(ci.includes(required), required);
  for (const [, action] of ci.matchAll(/uses: (\S+)/g)) assert.match(action, /^actions\/(checkout|setup-node)@[0-9a-f]{40}$/);
  const policyGuard = ci.indexOf('run: node scripts/security/signing-policy.mjs');
  const toolTests = ci.indexOf('run: node --test scripts/release/*.test-node.mjs scripts/security/*.test-node.mjs');
  const install = ci.indexOf('run: npm ci');
  const quality = ci.indexOf('npm run --silent eval:pipeline -- --mode=mock --fixture=platform-rearchitecture-review --json --fail-on-quality > "$RUNNER_TEMP/dbe-evaluator.json"');
  const parse = ci.indexOf('JSON.parse(require(\'node:fs\').readFileSync(process.argv[1], \'utf8\'))" "$RUNNER_TEMP/dbe-evaluator.json"');
  const check = ci.indexOf('run: npm run check');
  assert.ok(policyGuard >= 0 && policyGuard < toolTests && toolTests < install && install < quality && quality < parse && parse < check, 'Policy guard, tool tests, locked install, strict Mock verdict, JSON parse and full check must all run in order');
  assert.match(ci, /shell: bash\n        run: \|/);
  assert.doesNotMatch(ci, /continue-on-error|\|\|\s*true|id-token|attestations|contents: write|secrets|\n\s+cache:|upload-artifact|release-provenance|gh release|git tag|npm publish|vercel|gitlab|self-hosted|pull_request_target/i);
});

test('PR validation cannot reach signing authority; manual mode defaults to validation', () => {
  assert.match(validation, /on:\n  pull_request:\n/);
  assert.match(validation, /uses: \.\/\.github\/workflows\/release-build\.yml/);
  assert.doesNotMatch(validation, /release-provenance|id-token|attestations|pull_request_target|secrets/);
  assert.match(manual, /default: validate/);
  assert.match(manual, /inputs.mode == 'attest' &&/);
  assert.match(manual, /github.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(manual, /\n  (push|pull_request|release|schedule):/);
});

test('reusable build has fixed source, commands, profile and no signing, secrets or caches', () => {
  assert.match(build, /ref: \$\{\{ github.sha \}\}/);
  for (const required of ['persist-credentials: false', 'node-version: 22.23.5', 'package-manager-cache: false', 'run: npm ci', '--mode=mock --fixture=platform-rearchitecture-review --json --fail-on-quality', 'run: npm run check']) assert.ok(build.includes(required), required);
  const profileEntries = [...build.matchAll(/^      (VITE_[A-Z_]+): (.+)$/gm)].map(([, name, value]) => [name, value]);
  assert.equal(profileEntries.length, 5, 'Only the five fixed profile values are permitted');
  const fixedProfile = Object.fromEntries(profileEntries);
  assert.deepEqual(fixedProfile, {
    VITE_GENERATION_MODE: 'mock',
    VITE_ENABLE_WEBGPU_INFERENCE: "'true'",
    VITE_WEBGPU_MODEL_ID: 'Qwen3.5-4B-q4f16_1-MLC',
    VITE_WEBGPU_SPLIT_STAGE: "'true'",
    VITE_BROWSER_GENERATION_DIAGNOSTICS: "'false'",
  });
  assert.doesNotMatch(build, /id-token|attestations:|secrets|\n\s+cache:|\$\{\{ inputs\.|self-hosted/);
  const uploadPaths = build.split('          path: |\n')[1].split('          include-hidden-files:')[0];
  assert.deepEqual(uploadPaths.trim().split('\n').map((line) => line.trim()), ['.local/release/decision-brief-engine-mock.tar.gz', '.local/release/SHA256SUMS']);
  assert.match(build, /include-hidden-files: true/);
});

test('trusted orchestrator owns the build and consumes only its internal artifact ID', () => {
  assert.match(provenance, /github.event_name == 'workflow_dispatch'/);
  assert.match(provenance, /github.event.inputs.mode == 'attest'/);
  assert.match(provenance, /github.repository == 'this-side-down\/decision-brief-engine'/);
  assert.match(provenance, /github.ref == 'refs\/heads\/main'/);
  assert.match(provenance, /uses: \.\/\.github\/workflows\/release-build\.yml/);
  assert.equal((provenance.match(/artifact-ids: \$\{\{ needs.build.outputs.artifact-id \}\}/g) ?? []).length, 2);
  assert.doesNotMatch(provenance, /\n\s+inputs:|github.workflow_ref|\n\s+(run-id|github-token):|pull_request_target|secrets: inherit/);
  const sign = provenance.split('\n  sign:\n')[1].split('\n  verify:\n')[0];
  assert.match(sign, /id-token: write/);
  assert.match(sign, /attestations: write/);
  assert.doesNotMatch(sign, /actions\/checkout|npm |node |\.\/scripts|tar -|unzip/);
  assert.match(sign, /sha256sum --check --strict SHA256SUMS/);
  assert.ok(sign.indexOf('[[ "$ARTIFACT_ID" =~ ^[1-9][0-9]*$ ]]') < sign.indexOf('uses: actions/download-artifact@'));
  assert.match(sign, /subject-path: \$\{\{ runner.temp \}\}\/release-input\/decision-brief-engine-mock.tar.gz/);
  const verify = provenance.split('\n  verify:\n')[1];
  assert.doesNotMatch(verify, /id-token:|attestations: write|actions\/checkout|npm |node /);
  for (const flag of ['--repo this-side-down/decision-brief-engine', '--cert-oidc-issuer https://token.actions.githubusercontent.com', '--signer-workflow this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml', '--signer-digest "$EXPECTED_SOURCE"', '--source-digest "$EXPECTED_SOURCE"', '--source-ref "$EXPECTED_REF"', '--deny-self-hosted-runners']) assert.ok(verify.includes(flag), flag);
});

test('all external release actions are immutable official pins; no release/deploy operation', () => {
  for (const text of [validation, manual, build, provenance]) {
    for (const [, action] of text.matchAll(/uses: (\S+)/g)) {
      if (!action.startsWith('./')) assert.match(action, /^actions\/[a-z-]+@[0-9a-f]{40}$/);
    }
    assert.doesNotMatch(text, /gh release|git tag|npm publish|vercel|docker push|runs-on:.*self-hosted|secrets: inherit/);
  }
});


test('main signature audit binds the exact commit without merge or release authority', () => {
  const audit = workflow('commit-signing');
  assert.match(audit, /on:\n  push:\n    branches:\n      - main\n  pull_request:\n  workflow_dispatch:\n/);
  assert.match(audit, /github\.event_name != 'workflow_dispatch' \|\| github\.ref == 'refs\/heads\/main'/);
  assert.match(audit, /permissions:\n  contents: read\n/);
  const exactRevision = '${{ github.event.pull_request.head.sha || github.sha }}';
  assert.ok(audit.includes('ref: ' + exactRevision));
  assert.ok(audit.includes('EXPECTED_COMMIT_SHA: ' + exactRevision));
  for (const required of ['persist-credentials: false', 'node-version: 22.23.5', 'package-manager-cache: false', 'run: node scripts/security/verify-commit-signature.mjs', 'scripts/security/signing-policy.test-node.mjs', 'scripts/security/verify-commit-signature.test-node.mjs']) assert.ok(audit.includes(required), required);
  for (const [, action] of audit.matchAll(/uses: (\S+)/g)) assert.match(action, /^actions\/(checkout|setup-node)@[0-9a-f]{40}$/);
  assert.doesNotMatch(audit, /continue-on-error|\|\|\s*true|id-token|attestations|contents: write|secrets|upload-artifact|npm |gh release|git tag|vercel|self-hosted|pull_request_target/i);
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  assert.match(readme, /commit-signing\.yml\/badge\.svg\?branch=main&event=push/);
});
