import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

export const ARCHIVE = 'decision-brief-engine-mock.tar.gz';
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_FILES = 4096;
const LICENSE_ENTRY = 'dist/LICENSE.txt';
const STATIC_NAME = /^dist\/(?:index\.html|LICENSE\.txt|favicon\.svg|og-image\.png|assets\/[A-Za-z0-9_-][A-Za-z0-9_./-]*\.(?:js|css|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|wasm))$/;
const fail = (message) => { throw new Error(message); };
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function safeName(name) {
  if (!STATIC_NAME.test(name) || name.split('/').some((part) => !part || part.startsWith('.') || part === '..') || Buffer.byteLength(name) > 100) {
    fail(`Not an allowed compiled static asset: ${name}`);
  }
}

function projectLicense(root) {
  const path = join(root, 'LICENSE');
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0 || stat.size > MAX_BYTES) fail('Unsafe or empty project LICENSE');
  const bytes = readFileSync(path);
  // Match the committed LF notice even when a checkout materializes CRLF.
  // Keep every other byte unchanged; never normalize the downloaded archive.
  return bytes.filter((byte, index) => byte !== 13 || bytes[index + 1] !== 10);
}

function collect(dist) {
  if (!lstatSync(dist).isDirectory() || lstatSync(dist).isSymbolicLink()) fail('dist must be a real directory');
  const files = [];
  let total = 0;
  function visit(directory, prefix) {
    for (const entry of readdirSync(directory).sort()) {
      const path = join(directory, entry);
      const name = `${prefix}/${entry}`;
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) fail('Symbolic links are forbidden');
      if (stat.isDirectory()) {
        if (!/^dist\/assets(?:\/[A-Za-z0-9_-][A-Za-z0-9_-]*)*$/.test(name)) fail('Unexpected output directory');
        visit(path, name);
      } else {
        if (!stat.isFile()) fail('Only regular files are permitted');
        safeName(name);
        total += stat.size;
        if (total > MAX_BYTES || files.length >= MAX_FILES) fail('Bundle exceeds bounded archive limits');
        files.push({ name, bytes: readFileSync(path) });
      }
    }
  }
  visit(dist, 'dist');
  if (!files.some(({ name, bytes }) => name === 'dist/index.html' && bytes.length > 0)) fail('Missing nonempty compiled index.html');
  if (!files.some(({ name }) => /^dist\/assets\/.*\.js$/.test(name))) fail('Missing compiled JavaScript asset');
  return files.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

// Deliberately bounded POSIX ustar subset: regular files, canonical metadata,
// no links, executable modes, extended headers, filesystem extraction or tools.
function header(name, size) {
  safeName(name);
  const block = Buffer.alloc(512);
  const field = (value, offset, length) => block.write(value, offset, length, 'ascii');
  const octal = (value, offset, length) => field(value.toString(8).padStart(length - 1, '0') + '\0', offset, length);
  field(name, 0, 100);
  octal(0o644, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(0, 136, 12);
  block.fill(32, 148, 156);
  field('0', 156, 1);
  field('ustar\0', 257, 6);
  field('00', 263, 2);
  const checksum = block.reduce((sum, byte) => sum + byte, 0);
  field(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return block;
}

function outputDirectory(root, create = false) {
  for (const path of [join(root, '.local'), join(root, '.local', 'release')]) {
    let stat;
    try { stat = lstatSync(path); } catch (error) {
      if (error.code !== 'ENOENT' || !create) throw error;
      mkdirSync(path);
      stat = lstatSync(path);
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail('Unsafe release directory');
  }
  return join(root, '.local', 'release');
}

export function packBundle(root = process.cwd()) {
  const files = collect(join(root, 'dist'));
  const license = projectLicense(root);
  const existing = files.find(({ name }) => name === LICENSE_ENTRY);
  if (existing && !existing.bytes.equals(license)) fail('Project license notice differs from LICENSE');
  if (!existing) files.push({ name: LICENSE_ENTRY, bytes: license });
  if (files.length > MAX_FILES || files.reduce((total, { bytes }) => total + bytes.length, 0) > MAX_BYTES) fail('Bundle exceeds bounded archive limits');
  files.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const blocks = files.flatMap(({ name, bytes }) => [header(name, bytes.length), bytes, Buffer.alloc((512 - bytes.length % 512) % 512)]);
  blocks.push(Buffer.alloc(1024));
  const archive = gzipSync(Buffer.concat(blocks), { level: 9 });
  const output = outputDirectory(root, true);
  for (const name of [ARCHIVE, 'SHA256SUMS']) {
    try {
      if (!lstatSync(join(output, name)).isFile() || lstatSync(join(output, name)).isSymbolicLink()) fail('Unsafe output path');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const sha256 = digest(archive);
  writeFileSync(join(output, ARCHIVE), archive);
  writeFileSync(join(output, 'SHA256SUMS'), `${sha256}  ${ARCHIVE}\n`);
  return { sha256, files: files.map(({ name }) => name) };
}

export function readValidatedBundle(root = process.cwd()) {
  const output = outputDirectory(root);
  for (const name of [ARCHIVE, 'SHA256SUMS']) {
    const stat = lstatSync(join(output, name));
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) fail('Unsafe release input');
  }
  const archive = readFileSync(join(output, ARCHIVE));
  const sha256 = digest(archive);
  if (readFileSync(join(output, 'SHA256SUMS'), 'utf8') !== `${sha256}  ${ARCHIVE}\n`) fail('Archive SHA-256 mismatch');
  const tar = gunzipSync(archive, { maxOutputLength: MAX_BYTES + MAX_FILES * 1024 + 1024 });
  const files = [];
  const entries = [];
  let offset = 0;
  let total = 0;
  while (offset + 512 <= tar.length && !tar.subarray(offset, offset + 512).equals(Buffer.alloc(512))) {
    const block = tar.subarray(offset, offset + 512);
    const name = block.subarray(0, 100).toString('ascii').split('\0')[0];
    safeName(name);
    const sizeField = block.subarray(124, 136).toString('ascii');
    if (!/^[0-7]{11}\0$/.test(sizeField)) fail('Invalid archive size');
    const size = Number.parseInt(sizeField, 8);
    if (!block.equals(header(name, size))) fail('Noncanonical or unsafe archive header');
    if (files.includes(name) || files.length >= MAX_FILES || (total += size) > MAX_BYTES) fail('Invalid archive inventory');
    const next = offset + 512 + Math.ceil(size / 512) * 512;
    if (next > tar.length || !tar.subarray(offset + 512 + size, next).equals(Buffer.alloc(next - offset - 512 - size))) fail('Truncated or invalid file padding');
    if (name === 'dist/index.html' && size === 0) fail('Empty compiled index.html');
    if (name === LICENSE_ENTRY && !tar.subarray(offset + 512, offset + 512 + size).equals(projectLicense(root))) fail('Project license notice differs from LICENSE');
    files.push(name);
    entries.push({ name, bytes: Buffer.from(tar.subarray(offset + 512, offset + 512 + size)) });
    offset = next;
  }
  if (tar.length !== offset + 1024 || !tar.subarray(offset).equals(Buffer.alloc(1024))) fail('Invalid archive terminator');
  if (!files.includes('dist/index.html') || !files.some((name) => /^dist\/assets\/.*\.js$/.test(name))) fail('Missing compiled web output');
  if (!files.includes(LICENSE_ENTRY)) fail('Missing project license notice');
  return { sha256, files, entries };
}

export function checkBundle(root = process.cwd()) {
  const { sha256, files } = readValidatedBundle(root);
  return { sha256, files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const command = process.argv[2];
    if (!['pack', 'check'].includes(command) || process.argv.length !== 3) fail('Usage: node scripts/release/bundle.mjs pack|check');
    const result = command === 'pack' ? packBundle() : checkBundle();
    console.log(JSON.stringify(result));
    if (command === 'pack' && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `sha256=${result.sha256}\n`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
