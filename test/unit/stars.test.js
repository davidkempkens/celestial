import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eclipticLongitude, parseCsv } from '../../tools/stars.mjs';
import { colorOf } from '../../src/stellar.js';

// The stars in data/bodies.json are written from tools/stars.csv by tools/stars.mjs (npm run stars)
const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));
const rows = parseCsv(readFileSync(new URL('../../tools/stars.csv', import.meta.url), 'utf8'));
const stars = data.filter(entry => entry.type === 'Star' && entry.name !== 'Sun');
const byName = new Map(data.map(entry => [entry.name, entry]));

// Degrees between two angles
const apart = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

test('ecliptic longitudes of stars on the zodiac match the J2000 values', () => {
    assert.ok(Math.abs(eclipticLongitude(0, 0)) < 1e-9);
    assert.ok(apart(eclipticLongitude(6, 23.4392911), 90) < 1e-6);   // the summer solstice
    for (const [ra, dec, lambda] of [
        [10.13953, 11.9672, 149.83],    // Regulus
        [13.41988, -11.1613, 203.84],   // Spica
        [4.59868, 16.5093, 69.79],      // Aldebaran
        [16.49013, -26.432, 249.76]     // Antares
    ]) assert.ok(apart(eclipticLongitude(ra, dec), lambda) < .02, `${ra} h ${dec}°`);
});

test('bodies.json has the stars of stars.csv, in its order', () => {
    assert.deepEqual(stars.map(star => star.name), rows.map(row => row.name));
});

test('a star on its own is drawn in the direction it is seen in, at its distance', () => {
    for (const row of rows.filter(row => !row.center)) {
        const star = byName.get(row.name);
        assert.equal(star.center, 'Center', row.name);
        assert.equal(star.distance, Number(row.distance), row.name);
        // Seen from the north of the ecliptic with the vernal equinox to the right: the screen angle is
        // the negative ecliptic longitude
        assert.ok(apart(star.phi, -eclipticLongitude(Number(row.ra), Number(row.dec))) < .01, row.name);
    }
});

test('the stars of a system are close to the one they belong to', () => {
    for (const row of rows.filter(row => row.center)) {
        const star = byName.get(row.name);
        const primary = byName.get(row.center);
        assert.equal(star.center, row.center, row.name);
        assert.ok(stars.indexOf(primary) < stars.indexOf(star), `${row.center} comes before ${row.name}`);
        assert.ok(star.distance > 0 && star.distance < .1, `${row.name}: ${star.distance} ly`);
    }
});

test('every star has real values to describe it', () => {
    for (const star of stars) {
        for (const key of ['radius', 'mass', 'temperature', 'distance', 'age']) {
            assert.ok(Number.isFinite(star[key]) && star[key] > 0, `${star.name}: ${key}`);
        }
        assert.ok(star.constellation, `${star.name}: constellation`);
        assert.ok(star.spectral, `${star.name}: spectral type`);
        assert.equal(star.color, colorOf(star.temperature), star.name);
        assert.ok(star.temperature >= 2000 && star.temperature <= 60000, `${star.name}: ${star.temperature} K`);
    }
});

test('the nearest and the brightest stars are there', () => {
    for (const name of ['Proxima Centauri', 'Alpha Centauri A', "Barnard's Star", 'Wolf 359', 'Sirius A', 'Sirius B',
        'Procyon A', 'Tau Ceti', 'Epsilon Eridani', 'Vega', 'Arcturus', 'Canopus', 'Rigel', 'Betelgeuse', 'Polaris',
        'Deneb', 'Antares', 'TRAPPIST-1', 'Alcyone']) assert.ok(byName.has(name), name);
    const near = stars.filter(star => star.center === 'Center' && star.distance < 20);
    assert.ok(near.length >= 60, `${near.length} systems within 20 ly`);
});

test('a star links the Wikipedia article stars.csv names, or the one of its name', () => {
    for (const row of rows) {
        const star = byName.get(row.name);
        if (!row.wiki) assert.equal(star.wiki, undefined, row.name);
        else assert.equal(star.wiki, row.wiki === '-' ? null : row.wiki, row.name);
    }
});
