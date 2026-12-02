import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ARCHIVE, checkBundle } from './bundle.mjs';

const REPO = 'this-side-down/decision-brief-engine';
const SIGNER = `${REPO}/.github/workflows/release-provenance.yml`;

// The signing/verification runners use inline fixed commands and never execute
// this repository script. This helper is for consumers and local policy tests.
export function verifyProvenance({ root = process.cwd(), source, run = spawnSync }) {
  if (!/^[0-9a-f]{40}$/.test(source ?? '')) throw new Error('Expected full lowercase main source commit');
  checkBundle(root);
  const result = run('gh', [
    'attestation', 'verify', join(root, '.local', 'release', ARCHIVE),
    '--repo', REPO,
    '--cert-oidc-issuer', 'https://token.actions.githubusercontent.com',
    '--signer-workflow', SIGNER,
    '--signer-digest', source,
    '--source-digest', source,
    '--source-ref', 'refs/heads/main',
    '--deny-self-hosted-runners',
  ], { stdio: 'inherit', shell: false });
  if (result.error || result.status !== 0) throw new Error('Constrained provenance verification failed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/release/verify.mjs <full-main-commit>');
    verifyProvenance({ source: process.argv[2] });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
