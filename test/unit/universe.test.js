import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { distanceFromSun, reachLines, subtitle, stats, detailLines, typeLabel, wikiLink } from '../../src/describe.js';
import { TIME_SPEEDS } from '../../src/clock.js';
import { AU, C, G, SOLAR_MASS } from '../../src/constants.js';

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

const build = date => createUniverse(data, { random: seeded(), date });
const countOf = type => data.filter(entry => entry.type === type).length;

// Every moving thing
function everything(universe) {
    return universe.bodies;
}

test('groups match the data', () => {
    const { groups } = build();
    assert.equal(groups.sun.name, 'Sun');
    assert.equal(groups.planets.length, countOf('Planet'));
    assert.equal(groups.dwarfs.length, countOf('Dwarf'));
    assert.equal(groups.moons.length, countOf('Moon'));
    assert.equal(groups.exoplanets.length, countOf('Exoplanet'));
    assert.equal(groups.stars.length, countOf('Star') - 1);
    assert.equal(groups.blackHoles.length, countOf('Black Hole'));
    assert.equal(groups.structures.length, countOf('Galaxy'));
    assert.equal(groups.god.name, 'God');
    // Spacecraft around the Sun or leaving it, and light; spacecraft around planets
    assert.deepEqual(groups.craft.map(b => b.name), ['Parker Solar Probe', 'Voyager 1', 'Voyager 2', 'Pioneer 10', 'Pioneer 11', 'New Horizons', 'C']);
    assert.deepEqual(groups.satellites.map(b => b.name), ['ISS', 'Tiangong', 'Hubble', 'GPS', 'GOES-16', 'JWST', 'MRO']);
    assert.equal(groups.belts.main.length + groups.belts.kuiper.length + groups.belts.oort.length, 2200);
});

test('parents are updated before their children', () => {
    const universe = build();
    const order = new Map(universe.bodies.map((body, i) => [body, i]));
    for (const body of universe.bodies) {
        if (order.has(body.parent)) assert.ok(order.get(body.parent) < order.get(body), `${body.parent.name} before ${body.name}`);
    }
});

test('distances come out right', () => {
    const universe = build();
    const sun = universe.get('Sun');
    const earth = universe.get('Earth');
    const moon = universe.get('Moon');
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    assert.ok(Math.abs(distance(earth, sun) / AU - 1) < .02);
    // Today's distance, so anywhere between its nearest and farthest point (km)
    const moonAway = distance(moon, earth) / 1e3;
    assert.ok(moonAway > 363000 && moonAway < 406500, `Moon at ${moonAway} km`);
    // The event horizon of Sagittarius A*
    const sgrA = universe.get('Sagittarius A*');
    assert.ok(Math.abs(sgrA.radius - 2 * G * 4.154e6 * SOLAR_MASS / C ** 2) < 1);
    // God sits straight above everything
    assert.ok(universe.groups.god.y < 0 && Math.abs(universe.groups.god.x) < Math.abs(universe.groups.god.y) * 1e-9);
});

test('positions stay finite at every time speed', () => {
    const universe = build();
    for (const speed of TIME_SPEEDS) {
        for (let frame = 0; frame < 30; frame++) universe.update(speed.seconds / 60);
        for (const body of everything(universe)) {
            assert.ok(Number.isFinite(body.x) && Number.isFinite(body.y), `${body.name} at ${speed.label}`);
            assert.ok(Number.isFinite(body.speed), `speed of ${body.name} at ${speed.label}`);
        }
    }
});

test('orbits are periodic and go counterclockwise on screen', () => {
    const universe = build();
    const earth = universe.get('Earth');
    const start = { x: earth.x, y: earth.y, angle: earth.angle };

    universe.update(86400);
    // Counterclockwise on a screen whose y axis points down: the angle decreases
    const turned = Math.atan2(Math.sin(earth.angle - start.angle), Math.cos(earth.angle - start.angle));
    assert.ok(turned < 0, `turned ${turned}`);

    universe.update(earth.orbit.period - 86400);
    assert.ok(Math.hypot(earth.x - start.x, earth.y - start.y) < 1e6, 'back where it started after one period');
});

// Ecliptic longitude of a body in degrees, seen from its parent
const longitude = body => (360 - Math.atan2(body.y - body.parent.y, body.x - body.parent.x) * 180 / Math.PI) % 360;

function assertLongitudes(universe, expected, tolerance) {
    for (const [name, degrees] of Object.entries(expected)) {
        const actual = longitude(universe.get(name));
        const off = Math.abs((actual - degrees + 540) % 360 - 180);
        assert.ok(off <= tolerance, `${name}: ${actual}° instead of ${degrees}°`);
    }
}

// From NASA JPL Horizons
const POSITIONS = {
    '2026-12-04': { Mercury: 196.6, Venus: 96, Earth: 71.5, Mars: 115.8, Jupiter: 136.2, Saturn: 13, Uranus: 63.4, Neptune: 3, Pluto: 304.5 },
    '2030-06-01': { Mercury: 328.8, Venus: 338.9, Earth: 250.2, Mars: 67.4, Jupiter: 233.8, Saturn: 58.4, Uranus: 78.1, Neptune: 10.8, Pluto: 310.1 }
};

test('the Moon is where it really is', () => assertLongitudes(build(Date.parse('2026-12-04')), { Moon: 194.6 }, 1));

test('the planets are where they really are', () => {
    for (const [date, positions] of Object.entries(POSITIONS)) assertLongitudes(build(Date.parse(date)), positions, .5);
});

test('they get there too when time runs, or jumps', () => {
    const [from, to] = Object.keys(POSITIONS).map(date => Date.parse(date));
    const universe = build(from);
    universe.update((to - from) / 1000);
    assertLongitudes(universe, Object.values(POSITIONS)[1], .6);
    universe.seek(0);
    assertLongitudes(universe, Object.values(POSITIONS)[0], .5);
});

test('moons move with their planet', () => {
    const universe = build();
    const jupiter = universe.get('Jupiter');
    const io = universe.get('Io');
    for (let i = 0; i < 100; i++) {
        universe.update(86400 * 7);
        const r = Math.hypot(io.x - jupiter.x, io.y - jupiter.y);
        assert.ok(r > 420e6 && r < 424e6, `Io is ${r} m from Jupiter`);
    }
});

test('what orbits a body', () => {
    const universe = build();
    const names = body => universe.orbitersOf(universe.get(body)).map(b => b.name);
    assert.deepEqual(names('Jupiter'), ['Io', 'Europa', 'Ganymede', 'Callisto', 'Amalthea']);
    assert.deepEqual(names('Earth'), ['Moon', 'ISS', 'Tiangong', 'Hubble', 'GPS', 'GOES-16', 'JWST']);
    assert.deepEqual(names('Mars'), ['Phobos', 'Deimos', 'MRO']);
    assert.deepEqual(names('Mercury'), []);
});

test('only named bodies are pickable', () => {
    const universe = build();
    const types = new Set(universe.pickable.map(b => b.type));
    for (const type of ['Galaxy', 'God', 'Asteroid', 'Root']) assert.ok(!types.has(type), type);
    assert.ok(universe.pickable.includes(universe.get('ISS')));
});

test('only Saturn has rings', () => {
    const universe = build();
    assert.deepEqual(universe.bodies.filter(b => b.rings).map(b => b.name), ['Saturn']);
});

test('bad data is reported', () => {
    const sun = data[0];
    assert.throws(() => createUniverse([sun, { ...data[1], type: 'Comet' }]), /Unknown type "Comet"/);
    assert.throws(() => createUniverse([{ ...data[1] }, sun]), /Unknown center "Sun"/);
    assert.throws(() => createUniverse([sun, sun]), /Duplicate body "Sun"/);
    assert.throws(() => createUniverse(data.filter(e => e.name !== 'Earth' && e.center !== 'Earth')), /"Earth"/);
});

test('descriptions', () => {
    const universe = build();
    const get = name => universe.get(name);
    assert.equal(subtitle(get('Earth')), 'Planet · orbits the Sun');
    assert.equal(subtitle(get('Io')), 'Moon · orbits Jupiter');
    assert.equal(subtitle(get('Pluto')), 'Dwarf planet · orbits the Sun');
    assert.equal(subtitle(get('Alpha Centauri B')), 'Orange dwarf · orbits Alpha Centauri A');
    assert.equal(subtitle(get('Sirius A')), 'White main-sequence star');
    assert.equal(subtitle(get('Sirius B')), 'White dwarf · orbits Sirius A');
    assert.equal(subtitle(get('Betelgeuse')), 'Red supergiant');
    assert.equal(subtitle(get('Voyager 1')), 'Space probe');
    // A structure says what kind of thing it is, and what that means
    assert.equal(subtitle(get('Milky Way')), 'Barred spiral galaxy');
    assert.equal(subtitle(get('Heliosphere')), 'Bubble of the solar wind');
    assert.match(get('Heliosphere').about, /heliopause/);
    assert.match(get('Hill Sphere').about, /gravity/);
    for (const structure of universe.groups.structures) {
        assert.ok(structure.kind && structure.about.length > 100, structure.name);
    }
    assert.equal(get('Earth').about, undefined);
    assert.equal(typeLabel(get('M87*')), 'Black hole');

    assert.deepEqual(stats(get('Voyager 1')).map(([label]) => label), ['Mass', 'Distance', 'Speed']);
    assert.deepEqual(stats(get('Earth')).map(([label]) => label), ['Diameter', 'Mass', 'Distance', 'Speed']);
    assert.deepEqual(stats(get('Sun')).map(([label]) => label), ['Diameter', 'Mass', 'Luminosity', 'Temperature']);
    // A star: how bright and hot it is, from its size and temperature, and where to look for it
    const betelgeuse = Object.fromEntries(stats(get('Betelgeuse')).map(([label, value, note]) => [label, [value, note]]));
    assert.deepEqual(Object.keys(betelgeuse), ['Diameter', 'Mass', 'Luminosity', 'Temperature', 'Distance', 'Moving', 'Nearest', 'Seen in']);
    // How a star near us moves, and when it is nearest
    const barnard = Object.fromEntries(stats(get("Barnard's Star")).map(([label, value, note]) => [label, [value, note]]));
    assert.deepEqual(barnard['Moving'], ['143 km/s', 'toward us at 111 km/s']);
    assert.equal(barnard['Nearest'][0], '3.77 ly');
    assert.match(barnard['Nearest'][1], /^in 9\.\d+ thousand years$/);
    assert.deepEqual(betelgeuse['Temperature'], ['3,600 K', 'type M2Ib']);
    assert.equal(betelgeuse['Seen in'][0], 'Orion');
    assert.ok(get('Betelgeuse').luminosity > 5e4 && get('Betelgeuse').luminosity < 1.5e5);
    assert.ok(Math.abs(get('Sun').luminosity - 1) < 1e-3);
    // One of a system: how far it is from its star, and from us
    const siriusB = Object.fromEntries(stats(get('Sirius B')));
    assert.match(siriusB['Distance'], /AU$/);
    assert.equal(siriusB['From the Sun'], '8.6 ly');
    assert.equal(Object.fromEntries(stats(get('Alpha Centauri A')))['Also called'], 'Rigil Kentaurus');
    assert.equal(detailLines(get('Earth'))[0], 'Earth 🜨 Planet');

    assert.equal(distanceFromSun(get('Proxima Centauri'), get('Sun')), '4.25 ly');
    assert.equal(distanceFromSun(get('Andromeda'), get('Sun')), '2.5M ly');
    assert.equal(distanceFromSun(get('Milky Way'), get('Sun')), '', 'the Sun is in it');
    assert.deepEqual(reachLines(get('Heliosphere')), ['Heliosphere', '120 AU from the Sun']);
    assert.deepEqual(reachLines(get('Milky Way')), ['Milky Way', '⌀ 200 thousand ly']);
});

test('asteroids work out their position only when it is read, and get it right', async () => {
    const { Asteroid } = await import('../../src/bodies/Asteroid.js');
    const { OrbitingBody } = await import('../../src/bodies/OrbitingBody.js');
    const { Body } = await import('../../src/bodies/Body.js');
    const sun = new Body({ name: 'Sun', type: 'Star', mass: SOLAR_MASS });
    const props = { name: 'Rock', type: 'Asteroid', parent: sun, radius: 1e5, periapsis: 2 * AU, apoapsis: 3 * AU, angle: 1, mass: 1e12 };
    const lazy = new Asteroid(props);
    const eager = new OrbitingBody(props);
    for (const dt of [1e5, 3e7, 0, 1e6, 7.7e7]) {
        lazy.update(dt);
        eager.update(dt);
        assert.equal(lazy.x, eager.x);
        assert.equal(lazy.y, eager.y);
        assert.equal(lazy.angle, eager.angle);
        assert.equal(lazy.distance, eager.distance);
    }
    // Several updates between reads add up the same
    for (let i = 0; i < 10; i++) {
        lazy.update(1e6);
        eager.update(1e6);
    }
    assert.ok(Math.abs(lazy.x - eager.x) <= Math.abs(eager.x) * 1e-12);
    assert.ok(Math.abs(lazy.y - eager.y) <= Math.abs(eager.y) * 1e-12);
});

test('a body links its article on Wikipedia: its name, or the title the data gives', () => {
    const universe = createUniverse(data, { random: () => .5 });
    const link = name => wikiLink(universe.get(name));
    assert.equal(link('Jupiter'), 'https://en.wikipedia.org/wiki/Jupiter');
    assert.equal(link('Io'), 'https://en.wikipedia.org/wiki/Io_(moon)');
    assert.equal(link('Peacock'), 'https://en.wikipedia.org/wiki/Alpha_Pavonis');
    assert.equal(link("Barnard's Star"), "https://en.wikipedia.org/wiki/Barnard's_Star");
    assert.equal(link('Sagittarius A*'), 'https://en.wikipedia.org/wiki/Sagittarius_A*');
    assert.equal(wikiLink({ wiki: '67P/Churyumov–Gerasimenko' }), 'https://en.wikipedia.org/wiki/67P/Churyumov%E2%80%93Gerasimenko');
    assert.equal(link('C'), 'https://en.wikipedia.org/wiki/Speed_of_light');
    // Made up, or without an article of its own
    for (const name of ['Elisabeth', 'Rosalie', 'God', 'Gliese 300']) assert.equal(link(name), null, name);
    // Every other body that can be followed has one
    const without = universe.pickable.filter(body => !wikiLink(body)).map(body => body.name);
    assert.deepEqual(without.sort(), ['Elisabeth', 'Gliese 300', 'Rosalie']);
});
