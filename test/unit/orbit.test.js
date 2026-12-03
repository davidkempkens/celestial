import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeplerOrbit, solveKepler } from '../../src/orbit.js';
import { G, SOLAR_MASS } from '../../src/constants.js';

const close = (actual, expected, tolerance, message) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ''} expected ${expected} ± ${tolerance}, got ${actual}`);

const earth = new KeplerOrbit(147.095e9, 152.1e9, G * (SOLAR_MASS + 5.97e24));

test("Earth's orbit has the right shape, period and speeds", () => {
    close(earth.e, .0167, .0001, 'eccentricity');
    close(earth.period / 86400, 365.25, 1, 'period in days');
    close(earth.speedAt(147.095e9), 30290, 50, 'speed at perihelion');
    close(earth.speedAt(152.1e9), 29290, 50, 'speed at aphelion');
});

test('periapsis is at true anomaly 0 and apoapsis at π', () => {
    close(earth.radiusAt(0), 147.095e9, 1);
    close(earth.radiusAt(Math.PI), 152.1e9, 1);
});

test('the order of the apsides does not matter', () => {
    const swapped = new KeplerOrbit(152.1e9, 147.095e9, earth.mu);
    assert.deepEqual(swapped, earth);
});

test('a circular orbit has no NaN', () => {
    const circle = new KeplerOrbit(1e9, 1e9, 1e20);
    assert.equal(circle.e, 0);
    assert.equal(circle.b, circle.a);
    for (const M of [0, 1, 3, 6]) {
        const nu = circle.trueFromMean(M);
        assert.ok(Number.isFinite(nu));
        close(circle.radiusAt(nu), 1e9, 1e-3);
    }
});

test("solveKepler solves Kepler's equation, even for Halley-like eccentricities", () => {
    for (const e of [0, .1, .5, .81, .9, .967, .99, .999]) {
        // Bodies start at negative mean anomalies too, and run on for many turns
        for (let M = -4 * Math.PI; M < 4 * Math.PI; M += .01) {
            const E = solveKepler(M, e);
            close(E - e * Math.sin(E), M, 1e-9, `e=${e} M=${M}`);
            assert.ok(Math.abs(E - M) <= e + 1e-12, `e=${e} M=${M}: E=${E} is in another turn`);
        }
    }
});

test('a very eccentric orbit moves smoothly', () => {
    const orbit = new KeplerOrbit(88.7e9, 5257e9, G * SOLAR_MASS);   // Halley's comet
    const step = orbit.period / 20000;
    let previous = null;
    // From just past aphelion, as Halley starts, through two perihelion passages
    for (let M = orbit.meanFromTrue(-Math.PI + .01), t = 0; t < 2 * orbit.period; M += orbit.n * step, t += step) {
        const nu = orbit.trueFromMean(M);
        const r = orbit.radiusAt(nu);
        const position = [r * Math.cos(nu), r * Math.sin(nu)];
        if (previous) {
            const moved = Math.hypot(position[0] - previous[0], position[1] - previous[1]);
            // Never further than the fastest speed (at perihelion) allows
            assert.ok(moved <= orbit.speedAt(88.7e9) * step * 1.001, `jumped ${moved} m at t=${t}`);
        }
        previous = position;
    }
});

test('mean and true anomaly convert back and forth', () => {
    const orbit = new KeplerOrbit(88.7e9, 5257e9, G * SOLAR_MASS);   // Halley's comet
    for (let nu = -3; nu <= 3; nu += .25) {
        close(orbit.trueFromMean(orbit.meanFromTrue(nu)), nu, 1e-9, `nu=${nu}`);
    }
});
