import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUniverse } from '../../src/universe.js';
import { STATIONS, nextStation, previousStation, tour, tourDistance, tourPosition } from '../../src/tour.js';
import { AU, LY } from '../../src/constants.js';

const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));
const universe = createUniverse(data, { random: () => .5, date: Date.UTC(2026, 11, 6) });
const { sun } = universe.groups;
const stations = tour(universe);
const get = name => universe.get(name);
const indexOf = name => stations.findIndex(station => (station.region ?? station.group ?? station.body.name) === name);
const at = (options = {}) => tourPosition(stations, { sun, ...options });

test('every station is there, from the Sun out to the edge of the universe, nearest first', () => {
    assert.equal(stations.length, STATIONS.length);
    assert.equal(stations[0].body, sun);
    assert.equal(stations.at(-1).body, universe.edge);
    stations.forEach((station, i) => {
        assert.ok(station.teaser, `${i}: a teaser`);
        assert.ok(station.at >= 0, `${i}: how far out`);
        if (i > 0) assert.ok(station.at >= stations[i - 1].at, `${station.body?.name ?? station.region} after the one before`);
    });
});

test('a moon or satellite is as far out as its planet, and comes with it', () => {
    assert.equal(tourDistance(get('Moon'), sun), get('Earth').orbit.a);
    assert.equal(tourDistance(get('ISS'), sun), get('Earth').orbit.a);
    assert.equal(tourDistance(get('Io'), sun), get('Jupiter').orbit.a);
    assert.equal(tourDistance(get('Jupiter'), sun), get('Jupiter').orbit.a);
});

test('a cluster is seen whole around its brightest star, a galaxy whole, a planet as the panels frame it', () => {
    const pleiades = stations[indexOf('Pleiades')];
    assert.equal(pleiades.body, get('Alcyone'));
    const members = universe.groups.stars.filter(star => star.group === 'Pleiades');
    for (const star of members) assert.ok(star.distanceTo(pleiades.body) < pleiades.radius, star.name);
    assert.ok(pleiades.radius < 20 * LY);
    const milkyWay = stations[indexOf('Milky Way')];
    assert.ok(milkyWay.radius > get('Milky Way').radius);
    assert.equal(stations[indexOf('Jupiter')].radius, null);
});

test('the view is at a station it follows, or between two by how far out it is', () => {
    assert.equal(at({ home: true }), -.5);
    assert.equal(at({ followed: sun }), 0);
    assert.equal(at({ followed: get('Earth') }), indexOf('Earth'));
    assert.equal(at({ followed: get('Alcyone') }), indexOf('Pleiades'));
    // Phobos, with Mars; Ceres, in the asteroid belt; Vega, among the stars near the Sun
    assert.equal(at({ followed: get('Phobos') }), indexOf('Mars') + .5);
    assert.equal(at({ followed: get('Ceres') }), indexOf('Asteroid belt') + .5);
    assert.equal(at({ followed: get('Vega') }), indexOf('Sirius A') + .5);
});

test('a view around the Sun is at a region if it shows that, else between by how far it reaches', () => {
    const belt = stations[indexOf('Asteroid belt')];
    assert.equal(at({ radius: belt.radius * 1.1 }), indexOf('Asteroid belt'));
    assert.equal(at({ radius: stations[indexOf('Oort cloud')].radius }), indexOf('Oort cloud'));
    assert.equal(at({ radius: 35 * AU }), indexOf('Neptune') + .5);
    // Far from the Sun, by how far away the view is
    assert.equal(at({ radius: AU, center: { x: 1e3 * LY, y: 0 } }), indexOf('Betelgeuse') + .5);
});

test('the next station follows the view, the one before goes back, and the tour starts again at the end', () => {
    assert.equal(nextStation(stations, -.5).station.body, sun);
    assert.equal(previousStation(stations, -.5), null);
    assert.equal(previousStation(stations, 0), null);
    const mars = indexOf('Mars');
    assert.equal(nextStation(stations, mars).station.region, 'Asteroid belt');
    assert.equal(previousStation(stations, mars).station.body, get('Moon'));
    assert.equal(nextStation(stations, mars + .5).station.region, 'Asteroid belt');
    assert.equal(previousStation(stations, mars + .5).station.body, get('Mars'));
    const last = nextStation(stations, stations.length - 1);
    assert.equal(last.station.body, sun);
    assert.equal(last.again, true);
    assert.equal(nextStation(stations, 0).again, false);
});

test('a station whose body is gone is passed over', () => {
    const betelgeuse = get('Betelgeuse');
    const before = indexOf('Betelgeuse') - 1;
    try {
        betelgeuse.gone = true;
        assert.equal(nextStation(stations, before).station.body, get('Sagittarius A*'));
        assert.equal(previousStation(stations, before + 2).station.group, 'Pleiades');
    } finally {
        betelgeuse.gone = false;
    }
});
