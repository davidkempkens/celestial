import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { FIT, REGIONS, SHOW_SECONDS, fitScale, fittedRadius, ladder, levelAt, minorName, reach, contextLevel, regionInView, suggestionFor, systemReach, timeSuggestions, zoomLevels } from '../../src/levels.js';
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
    for (const name of ['Inner planets', 'All planets', 'Out to Proxima Centauri', 'Heliosphere', 'Milky Way', 'Observable Universe']) {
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

test('the panels list everything once, region by region out from the Sun', () => {
    const tos = REGIONS.map(region => region.to);
    assert.deepEqual(tos, [...tos].sort((a, b) => a - b));
    assert.equal(tos.at(-1), Infinity);
    const { sun, planets, dwarfs, craft, stars, blackHoles, structures, god } = universe.groups;
    const regions = ladder(universe);
    assert.deepEqual(regions.map(({ region }) => region), REGIONS);
    const listed = regions.flatMap(({ rows, minor, bands }) => [...rows.map(row => row.body), ...minor, ...bands.flatMap(item => item.stars)]);
    const all = [sun, ...planets, ...dwarfs, ...craft, ...stars, ...blackHoles, ...structures, god];
    assert.equal(listed.length, all.length);
    assert.equal(new Set(listed).size, all.length);
    assert.ok(all.every(body => listed.includes(body)));

    const regionOf = body => regions.find(({ rows, minor, bands }) =>
        rows.some(row => row.body === body) || minor.includes(body) || bands.some(item => item.stars.includes(body))).region.name;
    assert.equal(regions[0].rows[0].body, sun);
    assert.equal(regionOf(get('Earth')), 'Inner planets');
    assert.equal(regionOf(get('Ceres')), 'Asteroid belt');
    assert.equal(regionOf(get('Jupiter')), 'Outer planets');
    assert.equal(regionOf(get('Pluto')), 'Kuiper belt');
    // Probes by how far they have come: Voyager 1 past the heliopause, New Horizons not yet
    assert.equal(regionOf(get('Voyager 1')), 'Oort cloud');
    assert.equal(regionOf(get('New Horizons')), 'Kuiper belt');
    assert.equal(regionOf(get('C')), 'Oort cloud');
    assert.equal(regionOf(get('Hill Sphere')), 'Oort cloud');
    assert.equal(regionOf(get('Betelgeuse')), 'Solar neighborhood');
    assert.equal(regionOf(get('Andromeda')), 'Local Group');
    assert.equal(regionOf(god), 'Observable Universe');

    // A structure the Sun is in comes first, and a black hole right under the galaxy it is the heart of
    const milkyWay = regions.find(({ region }) => region.name === 'Milky Way').rows;
    const at = milkyWay.findIndex(row => row.body === get('Milky Way'));
    assert.deepEqual(milkyWay[at + 1], { body: get('Sagittarius A*'), inner: true });
    assert.equal(regionOf(get('Sagittarius A*')), 'Milky Way');
});

test('a body with moons is framed with all of them, but not with its satellites', () => {
    const farthest = body => Math.max(...universe.groups.moons.filter(moon => moon.parent === body).map(reach));
    assert.equal(systemReach(universe, get('Jupiter')), farthest(get('Jupiter')));
    assert.equal(systemReach(universe, get('Earth')), reach(get('Moon')));
    assert.equal(systemReach(universe, get('Mercury')), 0);
    // The Sun is framed by itself, not by the planets
    assert.equal(systemReach(universe, universe.groups.sun), 0);
    // A star with planets is framed with them
    assert.ok(systemReach(universe, get('Proxima Centauri')) > 0);
});

test('choosing a body again shows it in its context: its orbit, or it and the Sun', () => {
    const sun = universe.groups.sun;
    // A moon, around its planet; a planet, around the Sun
    const europa = contextLevel(universe, get('Europa'), 1e7);
    assert.equal(europa.around, get('Jupiter'));
    assert.equal(europa.radius, 1.05 * reach(get('Europa')));
    assert.equal(europa.label, "Europa's orbit");
    const jupiter = contextLevel(universe, get('Jupiter'), 1.1 * reach(get('Callisto')));
    assert.equal(jupiter.around, sun);
    assert.equal(jupiter.label, "Jupiter's orbit");
    // A satellite around its planet, JWST at L2 too
    assert.equal(contextLevel(universe, get('ISS'), 100).around, get('Earth'));
    assert.equal(contextLevel(universe, get('JWST'), 100).around, get('Earth'));
    // A star far away, with the Sun: around the point between them
    const barnard = get("Barnard's Star");
    const far = contextLevel(universe, barnard, 1e10);
    assert.equal(far.label, "Barnard's Star and the Sun");
    assert.deepEqual(far.around, { x: (barnard.x + sun.x) / 2, y: (barnard.y + sun.y) / 2 });
    assert.equal(contextLevel(universe, get('Voyager 1'), 1e8).label, 'Voyager 1 and the Sun');
    // A structure the Sun is in: all of it; the Sun: the inner planets around it
    const heliosphere = contextLevel(universe, get('Heliosphere'), get('Heliosphere').radius / 10);
    assert.equal(heliosphere.label, 'All of Heliosphere');
    assert.equal(heliosphere.around, null);
    const home = contextLevel(universe, sun, 10 * sun.radius);
    assert.equal(home.label, 'Inner planets');
    assert.equal(home.around, null);
    // Nothing larger enough: no context
    assert.equal(contextLevel(universe, get('Europa'), reach(get('Europa'))), null);
});

test('small bodies and spacecraft are listed apart, under a name that says what they are', () => {
    const regions = ladder(universe);
    const region = name => regions.find(({ region }) => region.name === name);
    for (const { rows, minor } of regions) {
        assert.ok(rows.every(({ body }) => !body.minor));
        assert.ok(minor.every(body => body.minor));
    }
    const inner = region('Inner planets');
    assert.ok(inner.minor.includes(get('Parker Solar Probe')) && inner.minor.includes(get('Apophis')));
    assert.equal(minorName(inner.minor), 'Asteroids & spacecraft');
    assert.equal(minorName(region('Asteroid belt').minor), 'Asteroids & comets');
    assert.equal(minorName(region('Outer planets').minor), 'Comets');
    assert.equal(minorName(region('Oort cloud').minor), 'Comets, small worlds & spacecraft');
    // Light is not a spacecraft, and the planets and dwarf planets stay in the list
    assert.ok(region('Oort cloud').rows.some(({ body }) => body.name === 'C'));
    assert.ok(region('Kuiper belt').rows.some(({ body }) => body.name === 'Pluto'));
});

test('the stars of a region come in bands by distance, nearest first, none empty', () => {
    const { sun } = universe.groups;
    const regions = ladder(universe);
    const nearest = regions.find(({ region }) => region.name === 'Nearest stars');
    assert.equal(nearest.bands[0].band.label, 'Within 10 ly');
    assert.equal(nearest.bands[0].stars[0], get('Proxima Centauri'));
    for (const { region, from, rows, bands } of regions) {
        if (!region.bands) {
            assert.equal(bands.length, 0, region.name);
            continue;
        }
        assert.ok(rows.every(row => row.body.type !== 'Star'), region.name);
        for (const { band, stars } of bands) {
            assert.ok(stars.length > 0, band.label);
            const inner = region.bands[region.bands.indexOf(band) - 1]?.to ?? from;
            const distances = stars.map(star => star.distanceTo(sun));
            assert.deepEqual(distances, [...distances].sort((a, b) => a - b), band.label);
            assert.ok(distances.every(d => d > inner && d <= band.to), band.label);
        }
    }
    const neighborhood = regions.find(({ region }) => region.name === 'Solar neighborhood');
    assert.ok(neighborhood.bands.find(item => item.band.label === '100–1,000 ly').stars.includes(get('Betelgeuse')));
});

test('the region in view is the largest one the view reaches well into', () => {
    assert.equal(REGIONS[regionInView(0)].name, 'Inner planets');
    assert.equal(REGIONS[regionInView(1.5 * AU)].name, 'Inner planets');
    assert.equal(REGIONS[regionInView(2.5 * AU)].name, 'Inner planets');
    assert.equal(REGIONS[regionInView(10 * AU)].name, 'Outer planets');
    assert.equal(REGIONS[regionInView(100 * LY)].name, 'Solar neighborhood');
    assert.equal(REGIONS[regionInView(1e12 * LY)].name, 'Observable Universe');
    // From the inner planets out, every view is in some region, and a larger view never in a smaller one
    let last = 0;
    for (let radius = AU; radius < 1e12 * LY; radius *= 1.3) {
        const index = regionInView(radius);
        assert.ok(index >= last);
        last = index;
    }
});

test('the regions are scale levels around the Sun where no other level is about as large', () => {
    const levels = zoomLevels(universe);
    for (const name of ['Asteroid belt', 'Solar neighborhood', 'Superclusters']) {
        const item = level(levels, name);
        assert.ok(item, name);
        assert.equal(item.radius, REGIONS.find(region => region.name === name).to);
        assert.equal(item.target, get('Sun'));
    }
    // Not twice, and not where a structure is about as large
    assert.equal(labels(levels).filter(label => label === 'Inner planets').length, 1);
    assert.equal(level(levels, 'Milky Way').target, get('Milky Way'));
    assert.equal(level(levels, 'Observable Universe').target, get('Observable Universe'));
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
    // Its quickest and slowest moon
    assert.deepEqual(labels(list), ["Amalthea's orbit", "Callisto's orbit", 'A year on Jupiter']);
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

test('the focus card suggests the speed that fits the view: what moves up close, its own orbit in context', () => {
    const pick = (name, inContext) => suggestionFor(timeSuggestions(universe, get(name)), inContext)?.label;
    // Jupiter with its moons: the quickest of them; its whole orbit: a year on it
    assert.equal(pick('Jupiter', false), "Amalthea's orbit");
    assert.equal(pick('Jupiter', true), 'A year on Jupiter');
    // Nothing goes around Europa: its own orbit either way
    assert.equal(pick('Europa', false), "Europa's orbit");
    assert.equal(pick('Europa', true), "Europa's orbit");
    // The Sun has no orbit: its quickest planet
    assert.equal(pick('Sun', true), 'A year on Mercury');
    // Light and probes: how far they get
    assert.equal(pick('C', true), 'Light crosses 1 AU');
    assert.equal(pick('Voyager 1', false), 'Voyager 1 flies 1 AU');
    assert.equal(pick('Sirius A', true), 'Its light on the way to us');
    assert.equal(suggestionFor([]), null);
    for (const item of timeSuggestions(universe, get('Jupiter'))) assert.ok(['orbit', 'quickest', 'child'].includes(item.kind), item.kind);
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
