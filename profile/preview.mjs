// Local preview: the README laid out at GitHub's width, in light and dark, side by side.
// Run `node profile/render.mjs` first, then `node profile/preview.mjs` and open the printed link.
// The page is rebuilt from README.md on every load, so a re-render shows up on refresh.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const DIR = import.meta.dirname;
const ROOT = join(DIR, '..');
const PORT = Number(process.env.PORT ?? 4173);

// Reuse the README's own markup, pointing each column at one theme's cards.
async function page() {
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8');
  const inner = readme.replace(/<!--.*?-->/s, '').replace(/<\/?div[^>]*>/g, '').replace(/<source[^>]*>/g, '').trim();
  const body = `<div align="center">${inner.split(/\n\s*\n/).map((b) => `<p>${b}</p>`).join('')}</div>`;
  const column = (mode, bg, fg) =>
    `<section style="background:${bg};color:${fg}"><h2>${mode}</h2><article>${body.replaceAll('profile/cards/light/', `profile/cards/${mode}/`)}</article></section>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile preview</title>
<style>
  body { margin: 0; background: #888; font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { display: flex; flex-wrap: wrap; gap: 24px; padding: 24px; justify-content: center; }
  section { width: 840px; max-width: 100%; padding: 16px 24px 32px; border-radius: 12px; box-sizing: border-box; }
  h2 { margin: 0 0 12px; font-size: 13px; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
  article p { margin: 0 0 16px; }
  img { vertical-align: top; }
</style></head>
<body><main>
${column('light', '#ffffff', '#1f2328')}
${column('dark', '#0d1117', '#e6edf3')}
</main></body></html>`;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    if (path === '/') return res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(await page());
    const file = join(ROOT, path);
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    const buf = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(buf);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, () => console.log(`preview: http://localhost:${PORT}/`));
