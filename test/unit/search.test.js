import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { findBodies, simplify } from '../../src/search.js';

const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));

// Deterministic random numbers (mulberry32)
function seeded(seed = 1) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const universe = createUniverse(data, { random: seeded(), date: Date.UTC(2026, 11, 6) });
const names = query => findBodies(universe, query).map(body => body.name);

test('names are compared without case, accents and punctuation', () => {
    assert.equal(simplify("Barnard's Star"), 'barnards star');
    assert.equal(simplify('  Bételgeuse '), 'betelgeuse');
    assert.equal(simplify('Gliese 667  C'), 'gliese 667 c');
    assert.equal(simplify('M87*'), 'm87*');
    assert.equal(simplify(), '');
});

test('a body is found by its name, best match first', () => {
    assert.deepEqual(names(''), []);
    assert.deepEqual(names('   '), []);
    assert.equal(names('earth')[0], 'Earth');
    assert.equal(names('BETELGEUSE')[0], 'Betelgeuse');
    assert.equal(names('barnards')[0], "Barnard's Star");
    assert.deepEqual(names('sirius').slice(0, 2), ['Sirius A', 'Sirius B']);
    // A word of the name: the nearest Centauri first
    assert.equal(names('centauri')[0], 'Proxima Centauri');
    assert.deepEqual(names('m87').slice(0, 2), ['M87', 'M87*']);   // the galaxy, then its black hole
    assert.deepEqual(names('no such star'), []);
});

test('a star is found by another name, its cluster and its constellation', () => {
    assert.equal(names('rigil')[0], 'Alpha Centauri A');
    const pleiades = findBodies(universe, 'pleiades');
    assert.ok(pleiades.length >= 7);
    assert.ok(pleiades.every(body => body.group === 'Pleiades'));
    assert.ok(names('pleiades').includes('Alcyone'));
    // Orion's stars come before names that only have "ori" inside a word (Ursae Majoris)
    const ori = findBodies(universe, 'ori');
    const firstInside = ori.findIndex(body => !/\bori/i.test(body.name) && body.constellation !== 'Orion');
    const lastOrion = ori.findLastIndex(body => body.constellation === 'Orion');
    assert.ok(ori.some(body => body.name === 'Betelgeuse'));
    assert.ok(firstInside === -1 || lastOrion < firstInside, `${ori.map(body => body.name)}`);
});

test('results are capped and each body comes once', () => {
    assert.equal(findBodies(universe, 'a', 5).length, 5);
    const all = findBodies(universe, 'a', 1000);
    assert.equal(new Set(all).size, all.length);
});
