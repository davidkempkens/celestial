import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

// Every module main.js imports, directly or not
function imports(file, found = new Set()) {
    for (const [, spec] of read(file).matchAll(/^import [^;]* from '(\.[^']+)';/gm)) {
        const path = join(dirname(file), spec);
        if (!found.has(path)) {
            found.add(path);
            imports(path, found);
        }
    }
    return found;
}

test('index.html preloads exactly the modules the app imports', () => {
    const html = read('index.html');
    const preloaded = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]).sort();
    assert.deepEqual(preloaded, [...imports('src/main.js')].sort());
});
