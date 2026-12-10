import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { Drift, GALACTIC_NORTH } from '../../src/drift.js';
import { AU, LY } from '../../src/constants.js';

const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));
const universe = createUniverse(data, { random: () => .5, date: Date.UTC(2026, 11, 10) });
const YEAR = 365.25 * 86400;
const distance = (body, t) => Math.hypot(...body.drift.at(t));

test('over a few thousand years a star moves in a straight line', () => {
    const star = universe.get("Barnard's Star");
    const t = 1000 * YEAR;
    const [p0, p1, v] = [star.drift.at(0), star.drift.at(t), star.drift.velocityAt(0)];
    const off = Math.hypot(...p1.map((c, i) => c - p0[i] - v[i] * t));
    assert.ok(off < 1e-3 * Math.hypot(...p1.map((c, i) => c - p0[i])));
    assert.ok(Math.abs(star.speed / 1e3 - 142.6) < .5, `${star.speed / 1e3} km/s`);
});

test('the nearest stars come and go as measured', () => {
    // [star, how near (ly), when (years), give or take]
    const cases = [
        ["Barnard's Star", 3.75, 9800, .05],
        ['Proxima Centauri', 3.11, 26700, .05],
        ['Alpha Centauri A', 3.2, 28000, .05],
        ['Ross 248', 3.02, 36000, .05],
        ['Gliese 710', .17, 1.29e6, .1]
    ];
    for (const [name, near, when, slack] of cases) {
        const closest = universe.get(name).drift.closest(0, 5e6 * YEAR);
        assert.ok(Math.abs(closest.distance / LY / near - 1) < slack + .02 / near, `${name}: ${closest.distance / LY} ly`);
        assert.ok(Math.abs(closest.time / YEAR / when - 1) < slack, `${name}: in ${closest.time / YEAR} years`);
    }
    assert.ok(universe.get('Gliese 710').drift.closest(0, 5e6 * YEAR).distance < 15000 * AU);
});

test('the Milky Way keeps a star near the Sun from flying off in a straight line', () => {
    // Bobbing through the disc: a star moving straight up comes back down
    const up = new Drift([0, 0, 0], GALACTIC_NORTH.map(c => 20e3 * c));
    let highest = 0;
    for (let t = 0; t < 200e6 * YEAR; t += 1e6 * YEAR) highest = Math.max(highest, Math.hypot(...up.at(t)));
    const NU = 73.5 * 1e3 / 3.0857e19;
    assert.ok(Math.abs(highest / (20e3 / NU) - 1) < .02, `${highest / LY} ly`);
    // Where it started, a period later
    const back = Math.hypot(...up.at(2 * Math.PI / NU));
    assert.ok(back < LY, `${back / LY} ly`);
    // Not moving relative to the Sun, it stays with it
    assert.deepEqual(new Drift([0, 0, 0], [0, 0, 0]).at(1e9 * YEAR).map(Math.abs), [0, 0, 0]);
});

test('stars move with the time, the same whether it runs or jumps', () => {
    const star = universe.get('Sirius A');
    const before = star.distance;
    universe.seek(50000 * YEAR);
    const jumped = [star.x, star.y];
    assert.ok(star.distance < before - .5 * LY, 'Sirius comes nearer');
    universe.seek(0);
    for (let i = 0; i < 50; i++) universe.update(1000 * YEAR);
    assert.ok(Math.abs(star.x - jumped[0]) < 1e-6 * LY && Math.abs(star.y - jumped[1]) < 1e-6 * LY);
    universe.seek(0);
    assert.ok(Math.abs(star.distance - before) < 1e3);
    // A star of a system goes along with the one it belongs to
    const b = universe.get('Alpha Centauri B');
    assert.equal(b.drift, null);
    assert.ok(Math.abs(b.distanceTo(universe.get('Alpha Centauri A')) - b.distance) < 1e3);
});
