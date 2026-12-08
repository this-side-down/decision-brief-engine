import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const AUTHORITY_URL = 'https://github.com/web-flow.gpg';
export const APPROVED_POLICY_SHA256 = '05322d2d21cdc9be777496e1c38bfb8c63925e24b98891fd1d83f88f386e6e8b';

// Pin the complete reviewed policy; accepting another authority requires review.
// CRLF is normalized so a Windows checkout has the same verdict as CI.
export function verifySigningPolicy(root = process.cwd()) {
  const directory = join(root, '.chainguard');
  const path = join(directory, 'source.yaml');
  let directoryStat;
  let policyStat;
  try {
    directoryStat = lstatSync(directory);
    policyStat = lstatSync(path);
  } catch {
    throw new Error('Signing policy is missing or unreadable.');
  }
  if (!directoryStat.isDirectory() || !policyStat.isFile()) {
    throw new Error('Signing policy must be a regular file in a regular directory.');
  }
  let contents;
  try {
    contents = readFileSync(path, 'utf8');
  } catch {
    throw new Error('Signing policy is unreadable.');
  }
  const sha256 = createHash('sha256').update(contents.replaceAll('\r\n', '\n')).digest('hex');
  if (sha256 !== APPROVED_POLICY_SHA256) {
    throw new Error('Signing policy differs from the reviewed policy.');
  }
  return { sha256, authority: AUTHORITY_URL };
}

export function main(args = process.argv.slice(2)) {
  try {
    if (args.length) throw new Error('No arguments are accepted.');
    verifySigningPolicy();
    process.stdout.write('signing-policy: PASS (approved GitHub platform authority)\n');
    return 0;
  } catch (error) {
    process.stderr.write(`signing-policy: FAIL (${error.message})\n`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
