import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { MYR, SOLAR_CONSTANT, describeChange, equilibriumTemperature, habitableZone, irradiance } from '../../src/evolution.js';
import { createModel } from '../../src/stellar.js';
import { lifeText, stats, subtitle } from '../../src/describe.js';
import { formatAge, formatDate } from '../../src/format.js';
import { AU, SOLAR_MASS, SOLAR_RADIUS } from '../../src/constants.js';

const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));

// The same seeded random numbers as universe.test.js (mulberry32)
function seeded(seed = 1) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function evolving() {
    const universe = createUniverse(data, { random: seeded(), date: Date.UTC(2026, 11, 6) });
    universe.evolution.buildAll();
    universe.setEvolution({ enabled: true });
    return universe;
}

// The universe when the Sun is `age` Myr old
function atSunAge(universe, age) {
    universe.seek((age - universe.get('Sun').life.ageNow) * MYR);
    return universe;
}

const close = (actual, expected, tolerance, what) =>
    assert.ok(Math.abs(actual - expected) <= tolerance * Math.abs(expected), `${what}: ${actual}, not ${expected}`);

test('the model matches the SSE reference values', () => {
    const model = createModel(.02);
    for (const [mass, r] of [[1, .8882494502], [2, 1.610210385], [3, 1.979134445]]) close(model.evolve(mass, 1).r[0], r, 1e-9, `R(${mass})`);
    close(model.star(1, 1).tm, 11003.130245837505, 1e-12, 'main sequence of the Sun');
    const track = model.evolve(5);
    assert.deepEqual(track.phases.map(p => p.kw), [1, 2, 3, 4, 5, 6, 11]);
    close(track.at(121.5).mass, .997, 1e-3, 'white dwarf of a 5 M☉ star');
});

test('every star has an age, and today the model has it about as big as bodies.json does', () => {
    const universe = evolving();
    const stars = [universe.groups.sun, ...universe.groups.stars];
    assert.ok(stars.every(star => star.life));
    for (const { life } of stars) {
        const model = life.track.at(life.ageNow);
        // Heavier than the model goes, R136a1 follows a 100 M☉ star, which is smaller
        const within = life.beyondModel ? 2.5 : 2;
        assert.ok(Math.abs(Math.log(life.base.radius / SOLAR_RADIUS / model.r)) < Math.log(within), `${life.star.name}: ${model.r} R☉`);
        assert.ok(Math.abs(Math.log(life.massNow * SOLAR_MASS / life.base.mass)) < Math.log(2) || life.star.name === 'Stephenson 2-18', `${life.star.name}: ${life.massNow} M☉`);
    }
});

test('turning evolution on leaves today as it is, and turning it off brings bodies.json back', () => {
    const plain = createUniverse(data, { random: seeded(), date: Date.UTC(2026, 11, 6) });
    const universe = evolving();
    for (const name of ['Sun', 'Sirius A', 'Gacrux', 'Proxima Centauri', 'Stephenson 2-18']) {
        close(universe.get(name).radius, plain.get(name).radius, 1e-9, `radius of ${name}`);
        assert.equal(universe.get(name).color, plain.get(name).color, `color of ${name}`);
    }
    close(universe.get('Sun').mass, SOLAR_MASS, 1e-3, 'mass of the Sun');
    for (const name of ['Mercury', 'Earth', 'Neptune', 'Moon', 'Proxima Centauri b']) {
        const [a, b] = [universe.get(name), plain.get(name)];
        assert.ok(!a.hidden);
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6 * a.distance, `${name} moved`);
    }

    atSunAge(universe, 12500);
    universe.setEvolution({ enabled: false });
    for (const name of ['Sun', 'Sirius A', 'Rho Cassiopeiae']) {
        const [a, b] = [universe.get(name), plain.get(name)];
        assert.deepEqual([a.radius, a.mass, a.color, a.hidden], [b.radius, b.mass, b.color, false]);
    }
    assert.ok(!universe.get('Mercury').hidden);
    assert.equal(universe.get('Earth').orbit.a, plain.get('Earth').orbit.a);
});

test('the Sun swells, swallows Mercury, and leaves a white dwarf with the planets farther out', () => {
    const universe = evolving();
    const sun = universe.get('Sun');
    const earth = universe.get('Earth');
    const a0 = earth.orbit.a;
    const period0 = earth.orbit.period;

    atSunAge(universe, 12320);
    assert.equal(sun.life.state.kw, 3);
    assert.ok(sun.radius > 50 * SOLAR_RADIUS, `red giant of ${sun.radius / SOLAR_RADIUS} R☉`);
    assert.match(subtitle(sun), /Red giant/);

    atSunAge(universe, 12500);
    const { state } = sun.life;
    assert.equal(state.kw, 11);
    assert.ok(state.mass > .5 && state.mass < .6, `white dwarf of ${state.mass} M☉`);
    assert.ok(sun.radius < .02 * SOLAR_RADIUS);
    // The orbits widened as the Sun lost mass: a·M stays the same, and Kepler's third law holds
    close(earth.orbit.a * sun.mass, a0 * SOLAR_MASS, 2e-3, 'a·M of the Earth');
    close(earth.orbit.period, period0 * (a0 / earth.orbit.a) ** -2, 1e-9, 'year of the Earth');
    close(earth.distanceTo(sun), earth.orbit.a, .02, 'distance of the Earth');
    assert.equal(universe.get('Mercury').hidden, true);
    assert.equal(universe.get('Venus').hidden, false);
    assert.equal(earth.hidden, false);
    assert.match(subtitle(universe.get('Mercury')), /swallowed by the Sun/);
    // What orbits the Earth stays with it
    assert.equal(universe.get('Moon').hidden, false);

    // The planets get much less light and freeze
    const flux = irradiance(earth, sun);
    assert.ok(flux < .05 * SOLAR_CONSTANT);
    assert.ok(stats(earth).some(([label]) => label === 'Sunlight'));
    assert.ok(stats(earth).some(([label]) => label === 'Year'));
    assert.ok(equilibriumTemperature(flux) < 150);

    // and back to today
    universe.seek(0);
    assert.equal(sun.life.state.kw, 1);
    assert.equal(universe.get('Mercury').hidden, false);
    close(earth.orbit.a, a0, 1e-6, 'orbit of the Earth today');
});

test('before a star is born it is not there, nor is what orbits it', () => {
    const universe = evolving();
    atSunAge(universe, -10);
    for (const name of ['Sun', 'Earth', 'Moon', 'ISS', 'Sirius A', 'Voyager 1']) assert.equal(universe.get(name).hidden, true, name);
    assert.equal(universe.get('Sagittarius A*').hidden, false);
    assert.match(subtitle(universe.get('Sirius A')), /not born yet/);
    assert.match(lifeText(universe.get('Sirius A').life).born, /^born in /);
    atSunAge(universe, 300);
    assert.equal(universe.get('Sun').hidden, false);
    assert.equal(universe.get('Sirius A').hidden, true, 'Sirius is younger than the Sun by billions of years');
});

test('massive stars die within millions of years, in supernovae that are told', () => {
    const universe = evolving();
    for (let i = 0; i < 400; i++) universe.update(.05 * MYR);
    const events = universe.evolution.takeEvents();
    const deaths = events.filter(event => describeChange(event).effect === 'supernova').map(event => event.star.name);
    for (const name of ['R136a1', 'Pistol Star', 'Rho Cassiopeiae', 'Stephenson 2-18', 'Beta Centauri']) assert.ok(deaths.includes(name), `${name} died`);
    assert.equal(universe.get('Rho Cassiopeiae').life.state.kw, 14);
    assert.equal(universe.get('Beta Centauri').life.state.kw, 13);
    assert.match(describeChange(events.find(e => e.star.name === 'Beta Centauri' && e.to === 13)).text, /neutron star/);
    // Gacrux, an asymptotic giant today, leaves a white dwarf
    assert.ok(events.some(e => e.star.name === 'Gacrux' && e.to === 11 && describeChange(e).effect === 'nebula'));
});

test('slow motion holds time back only while the star in focus changes fast', () => {
    const universe = evolving();
    const { evolution } = universe;
    const sun = universe.get('Sun').life;
    const want = 1e9 * 365.25 * 86400 / 60;   // a frame at 1 billion years per second
    assert.equal(evolution.maxStep(sun, 0, want), want, 'on the main sequence');
    const tip = sun.track.phases.find(p => p.kw === 3).end;
    const elapsed = (tip - 5 - sun.ageNow) * MYR;
    assert.ok(evolution.maxStep(sun, elapsed, want) < want / 100, 'near the tip of the red giant branch');
    // It stops at the next change of type, just past it
    const end = sun.track.phases[0].end;
    const step = evolution.maxStep(sun, (end - 1 - sun.ageNow) * MYR, want);
    assert.ok(step / MYR > 1 && step / MYR < 1.001);
    evolution.slowMotion = false;
    assert.equal(evolution.maxStep(sun, elapsed, want), want);
});

test('stronger winds leave a lighter white dwarf and push the planets farther out', () => {
    const results = [0, 4].map(wind => {
        const universe = createUniverse(data, { random: seeded(), date: Date.UTC(2026, 11, 6) });
        universe.setEvolution({ enabled: true, wind });
        atSunAge(universe, 13000);
        return [universe.get('Sun').life.state.mass, universe.get('Earth').orbit.a];
    });
    assert.ok(results[1][0] <= results[0][0], `${results[1][0]} vs ${results[0][0]} M☉`);
    assert.ok(results[1][1] >= results[0][1]);
});

test('the habitable zone of the Sun today holds the Earth', () => {
    const { inner, outer } = habitableZone(1);
    assert.ok(inner < AU && outer > AU);
    close(equilibriumTemperature(SOLAR_CONSTANT), 255, .01, 'temperature of the Earth without air');
});

test('times far in the past and future, and ages, read well', () => {
    const YEAR = 365.25 * 86400;
    assert.deepEqual(formatDate(Date.UTC(2026, 11, 4), -4.57e9 * YEAR, 1e9 * YEAR), ['5B years', 'ago']);
    assert.deepEqual(formatDate(Date.UTC(2026, 11, 4), -4.57e9 * YEAR, 1e6 * YEAR), ['4.57B years', 'ago']);
    assert.equal(formatAge(4570), '4.57 billion years');
    assert.equal(formatAge(.0188), '18.8 thousand years');
});
