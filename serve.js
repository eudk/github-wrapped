// Local preview server. The app is plain static files, so any static host works;
// this exists because browsers refuse to load ES modules from file:// URLs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT) || 5183;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function resolveFile(url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const hidden = pathname.split('/').some((part) => part.startsWith('.'));
  const file = resolve(root, `.${pathname}`);
  if (hidden || !file.startsWith(root + sep) || !TYPES[extname(file)]) return null;
  return file;
}

const server = createServer(async (request, response) => {
  const file = resolveFile(request.url);
  try {
    if (!file) throw new Error('not served');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)], 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

server.on('error', (error) => {
  const reason = error.code === 'EADDRINUSE'
    ? `Port ${port} is already in use. Set the PORT environment variable to another port.`
    : `Could not start the server: ${error.message}`;
  console.error(reason);
  process.exitCode = 1;
});

server.listen(port, '127.0.0.1', () => {
  console.log(`GitHub Wrapped is running at http://localhost:${port}`);
});
