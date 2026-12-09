import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { FIT, SHOW_SECONDS, STAR_BANDS, fitScale, fittedRadius, levelAt, reach, starBands, timeSuggestions, zoomLevels } from '../../src/levels.js';
import { AU, C, LY } from '../../src/constants.js';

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
const get = name => universe.get(name);
const labels = list => list.map(item => item.label);
const level = (levels, label) => levels.find(item => item.label === label);

test('a scale fits a circle into the free part of the screen, and back', () => {
    const view = { width: 400, height: 300 };
    const scale = fitScale(AU, view);
    assert.equal(scale, FIT * 150 / AU);
    assert.equal(fittedRadius(scale, view), AU);
});

test('the scale levels run along the universe from the inner planets out, largest first', () => {
    const levels = zoomLevels(universe);
    const names = labels(levels);
    for (const name of ['Inner planets', 'All planets', 'Nearest stars', 'Heliosphere', 'Milky Way', 'Observable Universe']) {
        assert.ok(names.includes(name), name);
    }
    // Only structures the Sun is in: not Andromeda
    assert.ok(!names.includes('Andromeda'));
    const radii = levels.map(item => item.radius);
    assert.deepEqual(radii, [...radii].sort((a, b) => b - a));
    assert.ok(levels.every(item => !item.own));
    assert.equal(level(levels, 'All planets').target, get('Sun'));
    assert.ok(Math.abs(level(levels, 'All planets').radius / reach(get('Neptune')) - 1.05) < 1e-9);
});

test('the stars come in bands by distance, nearest first, each star in one', () => {
    const tos = STAR_BANDS.map(band => band.to);
    assert.deepEqual(tos, [...tos].sort((a, b) => a - b));
    assert.equal(tos.at(-1), Infinity);
    const { stars, sun } = universe.groups;
    const bands = starBands(stars, sun);
    const banded = bands.flatMap(item => item.stars);
    assert.equal(banded.length, stars.length);
    assert.equal(new Set(banded).size, stars.length);
    assert.equal(bands[0].band.label, 'Within 10 ly');
    assert.equal(bands[0].stars[0], get('Proxima Centauri'));
    for (const { band, stars: inBand } of bands) {
        assert.ok(inBand.length > 0, band.label);
        const from = STAR_BANDS[STAR_BANDS.indexOf(band) - 1]?.to ?? 0;
        const distances = inBand.map(star => star.distanceTo(sun));
        assert.deepEqual(distances, [...distances].sort((a, b) => a - b), band.label);
        assert.ok(distances.every(d => d >= from && d < band.to), band.label);
    }
    assert.ok(bands.find(item => item.band.label === '100 to 1,000 ly').stars.includes(get('Betelgeuse')));
});

test('some bands of stars are scale levels around the Sun', () => {
    const levels = zoomLevels(universe);
    for (const band of STAR_BANDS.filter(item => item.level)) {
        const item = level(levels, band.level);
        assert.ok(item, band.level);
        assert.equal(item.radius, band.to);
        assert.equal(item.target, get('Sun'));
    }
    assert.ok(level(levels, 'Stars within 20 ly'));
    assert.ok(level(levels, 'Stars within 1,000 ly'));
});

test('the followed body adds its own levels: up close, out to its moons, its orbit', () => {
    const jupiter = get('Jupiter');
    const own = zoomLevels(universe, jupiter).filter(item => item.own);
    assert.deepEqual(labels(own), ["Jupiter's orbit", 'Jupiter out to Callisto', 'Jupiter out to Io', 'Jupiter up close']);
    assert.ok(own.every(item => item.target === (item.label === "Jupiter's orbit" ? get('Sun') : jupiter)));
    assert.equal(level(own, "Jupiter's orbit").detail, 'around the Sun');
    assert.equal(level(own, 'Jupiter up close').radius, 1.4 * jupiter.extent);

    // A moon: its orbit around its planet
    const moon = level(zoomLevels(universe, get('Moon')), "Moon's orbit");
    assert.equal(moon.detail, 'around Earth');
    assert.equal(moon.target, get('Earth'));
});

test('far away bodies get a level with the Sun, centered between them', () => {
    const proxima = get('Proxima Centauri');
    const both = level(zoomLevels(universe, proxima), 'Proxima Centauri and the Sun');
    assert.ok(both && !both.target);
    assert.equal(both.x, proxima.x / 2);
    assert.equal(both.y, proxima.y / 2);
    assert.ok(level(zoomLevels(universe, get('Voyager 1')), 'Voyager 1 and the Sun'));
    // Not for a structure the Sun is in
    assert.ok(!zoomLevels(universe, get('Milky Way')).some(item => item.label.endsWith('and the Sun')));
    assert.ok(level(zoomLevels(universe, get('Milky Way')), 'All of Milky Way'));
});

test('levelAt finds the nearest level within a factor', () => {
    const levels = zoomLevels(universe);
    const planets = level(levels, 'All planets');
    assert.equal(levelAt(levels, planets.radius * 1.2), planets);
    assert.equal(levelAt(levels, planets.radius * 1.2, 1.1), null);
    assert.equal(levelAt(levels, 1), null);
});

test('suggested speeds show an orbit of the followed body, or of what goes around it, in a few seconds', () => {
    const jupiter = get('Jupiter');
    const list = timeSuggestions(universe, jupiter);
    assert.deepEqual(labels(list), ["Io's orbit", "Callisto's orbit", 'A year on Jupiter']);
    const year = level(list, 'A year on Jupiter');
    assert.equal(year.rate, jupiter.orbit.period / SHOW_SECONDS);
    assert.equal(year.detail, 'in 10 s · 1.19 years / s');
    // Slowest first
    const rates = list.map(item => item.rate);
    assert.deepEqual(rates, [...rates].sort((a, b) => a - b));

    // Nothing followed: the planets of the Sun, the quickest, the Earth and the slowest
    assert.deepEqual(labels(timeSuggestions(universe)), ['A year on Mercury', 'A year on Earth', 'A year on Neptune']);
});

test('suggested speeds for light, probes and far away bodies', () => {
    const light = timeSuggestions(universe, get('C'));
    assert.equal(level(light, 'Light crosses 1 AU').rate, AU / C / SHOW_SECONDS);
    assert.ok(level(light, 'Light crosses a light-year'));
    assert.ok(level(timeSuggestions(universe, get('Voyager 1')), 'Voyager 1 flies 1 AU'));

    const sirius = get('Sirius A');
    const way = level(timeSuggestions(universe, sirius), 'Its light on the way to us');
    assert.ok(Math.abs(way.rate - sirius.distanceTo(get('Sun')) / C / SHOW_SECONDS) < 1);
    assert.ok(way.rate > 8 * LY / C / SHOW_SECONDS);
    // The Milky Way holds the Sun: only the light crossing it
    assert.deepEqual(labels(timeSuggestions(universe, get('Milky Way'))), ['Light crosses Milky Way']);
});

test('with stellar evolution, a star suggests its life and its next stage', () => {
    const evolving = createUniverse(data, { random: seeded(), date: Date.UTC(2026, 11, 6) });
    const sun = evolving.get('Sun');
    assert.ok(!timeSuggestions(evolving, sun).some(item => item.label === 'The life of the Sun'));
    evolving.evolution.buildAll();
    evolving.setEvolution({ enabled: true });
    const names = labels(timeSuggestions(evolving, sun, { evolution: true }));
    assert.ok(names.includes('The life of the Sun'), names.join());
    assert.ok(names.some(name => name.startsWith('Until it is a ')), names.join());
});
