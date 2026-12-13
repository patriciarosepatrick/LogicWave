import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from './api/index.js';

const assets = { '/': ['index.html', 'text/html'], '/resource-client.js': ['resource-client.js', 'text/javascript'], '/industry-types.js': ['industry-types.js', 'text/javascript'], '/app.js': ['resource-client.js', 'text/javascript'], '/styles.css': ['styles.css', 'text/css'], '/resource-logo.png': ['resource-logo.png', 'image/png'], '/resource-emblem.svg': ['resource-emblem.svg', 'image/svg+xml'] };
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) return handler(req, res);
  const asset = assets[path];
  if (!asset) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': asset[1].startsWith('image/') ? asset[1] : asset[1] + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(await readFile(new URL('./public/' + asset[0], import.meta.url)));
}).listen(Number(process.env.PORT || 3000), '127.0.0.1', () => console.log('ReSource is running on localhost'));


