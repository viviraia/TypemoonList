// Small local server for trying the site: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff': 'font/woff' };
const port = Number(process.argv[2]) || 8128;

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path));
    // Only the site itself is served, never anything outside the folder or hidden files.
    if (!file.startsWith(root + sep) || !TYPES[extname(file)] || /[\\/]\./.test(file.slice(root.length))) throw new Error('not served');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] + (extname(file) === '.woff' ? '' : '; charset=utf-8'), 'cache-control': 'no-store' }).end(body);
  } catch (e) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
