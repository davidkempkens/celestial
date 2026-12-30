// Development server: serves the static site on PORT (default 3000). Node alone does it, no packages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = process.env.PORT || 3000;

// Only the files the site is made of
const DIRS = ['src', 'style', 'data', 'img'];
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon'
};

// The file a request asks for, relative to the root, or null if it is not part of the site
function wanted(url) {
    let path;
    try {
        path = normalize(decodeURIComponent(url.split('?')[0]));
    } catch {
        return null;
    }
    if (path === sep || path === `${sep}index.html`) return 'index.html';
    // normalize() has resolved every '..', so the first folder is the one the file lies in
    return DIRS.includes(path.split(sep)[1]) ? path : null;
}

createServer(async (req, res) => {
    const file = wanted(req.url);
    try {
        if (!file) throw new Error('not part of the site');
        const body = await readFile(join(root, file));
        res.writeHead(200, {
            'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
            'Content-Length': body.length,
            'Cache-Control': 'no-cache'
        });
        res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
    }
}).listen(port, () => {
    console.log(`Celestial is running at http://localhost:${port}`);
});
