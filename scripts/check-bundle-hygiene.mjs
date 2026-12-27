#!/usr/bin/env node
/**
 * Production bundle hygiene check. Run after `pnpm build`:
 *   pnpm check:hygiene                          static checks on the build output
 *   pnpm check:hygiene http://localhost:3000    plus header checks on a running `pnpm start`
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const staticDir = path.join(root, '.next', 'static');
const failures = [];
const fail = (message) => failures.push(message);

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

if (!existsSync(staticDir)) {
  console.error('No build output found. Run `pnpm build` first.');
  process.exit(2);
}
if (!existsSync(path.join(root, 'public', 'sw.js')))
  fail('public/sw.js is missing (build with --webpack)');

const SECRET = /sb_secret_[A-Za-z0-9_-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

const files = [...walk(staticDir), path.join(root, 'public', 'sw.js')].filter(existsSync);
for (const file of files) {
  const name = path.relative(root, file).split(path.sep).join('/');
  if (name.endsWith('.map')) fail(`source map in output: ${name}`);
  if (!name.endsWith('.js')) continue;
  const text = readFileSync(file, 'utf8');
  if (text.includes('//# sourceMappingURL=')) fail(`source map reference: ${name}`);
  if (/(^|\/)src\/(app|lib|components)\//.test(text)) fail(`original source path leaked: ${name}`);
  // Framework chunks may log warnings; our own route code must not log at all.
  if (name.includes('/chunks/app/') && /console\.(log|debug|info)\(/.test(text)) {
    fail(`console logging in application chunk: ${name}`);
  }
  if (SECRET.test(text)) fail(`secret-looking value: ${name}`);
  for (const match of text.matchAll(JWT)) {
    if (Buffer.from(match[1], 'base64url').toString().includes('service_role')) {
      fail(`service_role token: ${name}`);
    }
  }
}

/* The 3D scene is large and every visitor with WebGL 2 runs it, so it must stay out of the landing
   page's first load (the page paints before it arrives) and out of the service worker's install-time
   cache. */
const THREE_CODE = /THREE\.|WebGLRenderer/;
const sceneChunks = files
  .filter((file) => file.startsWith(staticDir) && file.endsWith('.js'))
  .filter((file) => THREE_CODE.test(readFileSync(file, 'utf8')))
  .map((file) => `/_next/static/${path.relative(staticDir, file).split(path.sep).join('/')}`);
if (sceneChunks.length === 0) fail('no 3D chunk found: the checks below would prove nothing');

const landing = path.join(root, '.next', 'server', 'app', 'en.html');
if (!existsSync(landing)) fail('the prerendered /en page was not found');
else {
  const html = decodeURIComponent(
    readFileSync(landing, 'utf8').replace(/%(?![0-9a-f]{2})/gi, '%25'),
  );
  for (const url of sceneChunks) {
    if (html.includes(url.slice('/_next/'.length)))
      fail(`3D code in the first load of /en: ${url}`);
  }
}
const worker = path.join(root, 'public', 'sw.js');
if (existsSync(worker)) {
  const precache = readFileSync(worker, 'utf8');
  for (const url of sceneChunks) {
    if (precache.includes(url) || precache.includes(encodeURI(url))) {
      fail(`3D chunk in the service worker precache: ${url}`);
    }
  }
}

const baseUrl = process.argv[2]?.replace(/\/$/, '');
if (baseUrl) {
  const get = (url) => fetch(url, { redirect: 'manual' });
  const page = await get(`${baseUrl}/en`);
  const expected = {
    'strict-transport-security': /max-age=/,
    'x-content-type-options': /^nosniff$/,
    'x-frame-options': /^DENY$/,
    'referrer-policy': /^strict-origin-when-cross-origin$/,
    'permissions-policy': /camera=\(\)/,
    'content-security-policy': /frame-ancestors 'none'/,
  };
  for (const [header, pattern] of Object.entries(expected)) {
    if (!pattern.test(page.headers.get(header) ?? '')) fail(`/en: missing or wrong ${header}`);
  }
  if (page.headers.has('x-powered-by')) fail('/en: X-Powered-By header present');

  const html = await page.text();
  const chunk = html.match(/\/_next\/static\/[^"']+\.js/)?.[0];
  if (!chunk) fail('/en: no script chunk found');
  else if ((await get(`${baseUrl}${chunk}.map`)).status !== 404) fail(`${chunk}.map is served`);

  const admin = await get(`${baseUrl}/en/admin`);
  if (!/'nonce-/.test(admin.headers.get('content-security-policy') ?? '')) {
    fail('/en/admin: no nonce-based CSP');
  }
  if (!/no-store/.test(admin.headers.get('cache-control') ?? '')) fail('/en/admin: cacheable');

  const gate = await get(`${baseUrl}/en/gate`);
  if (!/camera=\(self\)/.test(gate.headers.get('permissions-policy') ?? '')) {
    fail('/en/gate: camera not allowed for the gate app');
  }
}

if (failures.length) {
  console.error(`Bundle hygiene FAILED (${failures.length}):\n - ${failures.join('\n - ')}`);
  process.exit(1);
}
console.log(
  `Bundle hygiene OK: ${files.length} files checked${baseUrl ? ', headers checked' : ''}.`,
);
