// serve.ts — a tiny static server for game/ (Node 22, standard library
// only): `node serve.ts [--port N]` serves game/ on http://localhost:8080.
// A development convenience, not a web server for the internet.

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const args = process.argv.slice(2);
const portIndex = args.indexOf('--port');
const requested = portIndex === -1 ? 8080 : Number(args[portIndex + 1]);
const port = Number.isInteger(requested) && requested > 0 && requested < 65536 ? requested : 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  const path = resolve(join(root, normalize(url).replace(/^(\.\.[/\\])+/, '')));
  if (!path.startsWith(root + sep) && path !== root) { res.writeHead(403); res.end(); return; }
  let file = path;
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
  } catch { res.writeHead(404); res.end('not found'); return; }
  try {
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log(`Serving game/ on http://localhost:${port}`));
