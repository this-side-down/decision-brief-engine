import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest } from './bundle.mjs';
import { inspectVercelOutput, releaseArguments } from './prepare-vercel-output.mjs';

const MAX_REQUESTS = 4097;
const MAX_BYTES = 256 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const fail = (message) => { throw new Error(message); };

function deploymentOrigin(value) {
  let url;
  try { url = new URL(value); } catch { fail('Expected an explicit immutable HTTPS Vercel deployment origin'); }
  if (url.protocol !== 'https:' || !/^[a-z0-9]+(?:-[a-z0-9]+)*\.vercel\.app$/.test(url.hostname) ||
      url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash ||
      (value !== url.origin && value !== `${url.origin}/`)) fail('Expected an explicit immutable HTTPS Vercel deployment origin');
  return url.origin;
}

// Native fetch decodes HTTP content encodings. Hash those decoded binary body
// bytes, never response.text(). The deadline covers headers and the whole body.
// Transport injection is solely for local tests; the CLI always uses fetch.
export async function verifyDeployment(options, { transport = fetch } = {}) {
  const origin = deploymentOrigin(options.origin);
  const { manifest, manifestSha256 } = inspectVercelOutput(options);
  const index = manifest.files.find((file) => file.path === '/index.html');
  const requests = [{ ...index, path: '/' }, ...manifest.files];
  if (requests.length > MAX_REQUESTS || requests.reduce((total, file) => total + file.size, 0) > MAX_BYTES) fail('Deployment verification exceeds bounded limits');
  const checked = [];
  for (const file of requests) {
    const url = `${origin}${file.path}`;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let reader;
    try {
      const response = await transport(url, { redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: controller.signal });
      if (response.status !== 200 || response.redirected || response.url !== url || response.type === 'opaqueredirect') fail(`Unexpected deployment response: ${file.path}`);
      if (!response.body) fail(`Missing deployment response body: ${file.path}`);
      reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > file.size) fail(`Oversized deployment response: ${file.path}`);
        chunks.push(Buffer.from(value));
      }
      if (size !== file.size || digest(Buffer.concat(chunks, size)) !== file.sha256) fail(`Deployment bytes differ from signed archive: ${file.path}`);
      checked.push({ path: file.path, size, sha256: file.sha256 });
    } finally {
      clearTimeout(deadline);
      if (reader) await reader.cancel().catch(() => {});
      controller.abort();
    }
  }
  return {
    schemaVersion: 1, origin, sourceCommit: manifest.release.sourceCommit,
    archiveSha256: manifest.release.archiveSha256, manifestSha256,
    configSha256: manifest.config.sha256, checked,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await verifyDeployment(releaseArguments(process.argv.slice(2), true)))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
