import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { subtitle, stats, detailLines, typeLabel } from '../../src/describe.js';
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

const build = () => createUniverse(data, { random: seeded() });
const countOf = type => data.filter(entry => entry.type === type).length;

// Every moving thing, including particles and galaxy stars
function everything(universe) {
    const { blackHoles, god, structures } = universe.groups;
    return [
        ...universe.bodies,
        ...[...blackHoles, god].flatMap(b => b.particles),
        ...structures.flatMap(s => s.stars)
    ];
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
    assert.deepEqual(groups.craft.map(b => b.name), ['Voyager 1', 'C']);
    assert.deepEqual(groups.satellites.map(b => b.name), ['ISS', 'GOES-16']);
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
    assert.ok(Math.abs(distance(moon, earth) / 1e3 - 395000) < 11000);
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
    assert.deepEqual(names('Jupiter'), ['Io', 'Europa', 'Ganymede', 'Callisto']);
    assert.deepEqual(names('Earth'), ['Moon', 'ISS', 'GOES-16']);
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
    assert.equal(subtitle(get('Alpha Centauri B')), 'Star · orbits Alpha Centauri A');
    assert.equal(subtitle(get('Sirius A')), 'Star');
    assert.equal(subtitle(get('Voyager 1')), 'Space probe');
    assert.equal(subtitle(get('Milky Way')), '');
    assert.equal(typeLabel(get('M87*')), 'Black hole');

    assert.deepEqual(stats(get('Voyager 1')).map(([label]) => label), ['Mass', 'Distance', 'Speed']);
    assert.deepEqual(stats(get('Earth')).map(([label]) => label), ['Diameter', 'Mass', 'Distance', 'Speed']);
    assert.deepEqual(stats(get('Sun')).map(([label]) => label), ['Diameter', 'Mass']);
    assert.equal(detailLines(get('Earth'))[0], 'Earth 🜨 Planet');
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
