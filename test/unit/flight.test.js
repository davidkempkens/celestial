import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zoomPath, flightSeconds, Flight, FLIGHT_SPEEDS, DEFAULT_FLIGHT_SPEED } from '../../src/flight.js';
import { Camera } from '../../src/camera.js';

const SIZE = 1440;
const FRAME = 1 / 60;
const relative = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));

// [name, from point, from scale, to point, to scale]
const TRIPS = [
    ['Earth to Mars', { x: 1.5e11, y: 0 }, 40 / 6.37e6, { x: -2e11, y: 5e10 }, 40 / 3.39e6],
    ['Jupiter to Io', { x: 7.8e11, y: 0 }, 40 / 7.15e7, { x: 7.8e11 + 4.2e8, y: 0 }, 40 / 1.82e6],
    ['the Sun to God', { x: 0, y: 0 }, 1e-9, { x: -9.46e27, y: 3e27 }, 1.35e-26],
    ['God to the ISS', { x: -9.46e27, y: 3e27 }, 1.35e-26, { x: 1.5e11, y: 2e10 }, .4],
    ['zooming in place', { x: 5e11, y: 5e11 }, 1e-9, { x: 5e11, y: 5e11 }, 1e-5]
];

const fly = (from, fromScale, to, toScale) => new Flight({ anchor: from, scale: fromScale }, { anchor: to, scale: toScale }, SIZE);

test('zoom paths start and end at the two views', () => {
    for (const [name, a, sa, b, sb] of TRIPS) {
        const w0 = SIZE / sa;
        const w1 = SIZE / sb;
        const path = zoomPath(w0, w1, Math.hypot(b.x - a.x, b.y - a.y));
        const start = path.at(0);
        const end = path.at(path.length);
        assert.ok(relative(start.w, w0) < 1e-9 && relative(end.w, w1) < 1e-9, name);
        assert.ok(start.done === 0 && Math.abs(start.left - 1) < 1e-9, name);
        assert.ok(end.left === 0 && Math.abs(end.done - 1) < 1e-9, name);
        // Covered and remaining always add up
        for (let i = 0; i <= 20; i++) {
            const { done, left } = path.at(path.length * i / 20);
            assert.ok(Math.abs(done + left - 1) < 1e-9, `${name} at ${i}`);
        }
    }
});

test('far apart views zoom out on the way; near ones do not', () => {
    const widest = path => Math.max(...Array.from({ length: 101 }, (_, i) => path.at(path.length * i / 100).w));
    // Two planets a hundred thousand screen widths apart
    const far = zoomPath(1e9, 1e9, 1e14);
    assert.ok(widest(far) > 1e13);
    // Two views overlapping
    const near = zoomPath(1e9, 1e9, 1e8);
    assert.ok(widest(near) < 1.01e9);
});

test('flights take longer the further they go, within limits', () => {
    assert.equal(flightSeconds(0), 0);
    assert.equal(flightSeconds(NaN), 0);
    assert.ok(flightSeconds(.1) >= .5);
    assert.ok(flightSeconds(3) < flightSeconds(10));
    assert.ok(flightSeconds(1e6) <= 3);
    // Going nowhere isn't a flight
    assert.ok(fly({ x: 1, y: 2 }, 1e-9, { x: 1, y: 2 }, 1e-9).done);
});

test('the camera speed scales how long a flight takes', () => {
    assert.ok(FLIGHT_SPEEDS.includes(DEFAULT_FLIGHT_SPEED));
    for (const speed of FLIGHT_SPEEDS) assert.equal(flightSeconds(10, speed), flightSeconds(10) / speed);
    const [, a, sa, b, sb] = TRIPS[0];
    const slow = new Flight({ anchor: a, scale: sa }, { anchor: b, scale: sb }, SIZE, .5);
    const fast = new Flight({ anchor: a, scale: sa }, { anchor: b, scale: sb }, SIZE, 2);
    assert.ok(Math.abs(slow.duration - 4 * fast.duration) < 1e-12);
    // Cameras fly at the default speed unless told otherwise
    const camera = new Camera();
    camera.resize(SIZE, 900);
    camera.flyTo(b.x, b.y, sb);
    assert.ok(Math.abs(camera.flight.duration - flightSeconds(camera.flight.path.length, DEFAULT_FLIGHT_SPEED)) < 1e-12);
    camera.flightSpeed = 2;
    camera.land();
    camera.flyTo(a.x, a.y, sa);
    assert.ok(Math.abs(camera.flight.duration - flightSeconds(camera.flight.path.length, 2)) < 1e-12);
});

test('a flight moves toward its destination and lands exactly on it', () => {
    for (const [name, a, sa, b, sb] of TRIPS) {
        const flight = fly(a, sa, b, sb);
        let covered = 0;
        let frames = 0;
        while (!flight.done) {
            flight.step(FRAME);
            const view = flight.view();
            assert.ok(Number.isFinite(view.x) && Number.isFinite(view.y) && view.scale > 0, name);
            const distance = Math.hypot(b.x - a.x, b.y - a.y);
            const now = distance === 0 ? 1 : 1 - Math.hypot(b.x - view.x, b.y - view.y) / distance;
            assert.ok(now >= covered - 1e-9, `${name} went backwards`);
            covered = now;
            frames++;
        }
        assert.ok(frames >= 30 && frames <= 3 * 60 + 1, `${name} took ${frames} frames`);
        assert.deepEqual(flight.view(), { x: b.x, y: b.y, scale: sb });
    }
});

test('between planets, no frame zooms or moves much more than the last', () => {
    for (const [name, a, sa, b, sb] of TRIPS.slice(0, 2)) {
        const flight = fly(a, sa, b, sb);
        let last = flight.view();
        while (!flight.done) {
            flight.step(FRAME);
            const view = flight.view();
            const zoom = view.scale / last.scale;
            assert.ok(zoom < 1.5 && zoom > 1 / 1.5, `${name} zoomed ×${zoom} in a frame`);
            // At 60 frames a second, moving under a screen width per frame
            assert.ok(Math.hypot(view.x - last.x, view.y - last.y) * view.scale < SIZE, `${name} moved too far in a frame`);
            last = view;
        }
    }
});

test('once the destination is on screen it stays there, even light-years away', () => {
    for (const [name, a, sa, b, sb] of TRIPS) {
        const flight = fly(a, sa, b, sb);
        let seen = false;
        while (!flight.done) {
            flight.step(FRAME);
            const view = flight.view();
            const offset = Math.hypot(b.x - view.x, b.y - view.y) * view.scale;
            if (offset < SIZE / 2) seen = true;
            else assert.ok(!seen, `${name} lost sight of the destination at t = ${flight.t}`);
        }
        assert.ok(seen, name);
    }
});

test('a flight follows a destination that keeps moving', () => {
    const target = { x: 1e11, y: 0 };
    const flight = fly({ x: 0, y: 0 }, 1e-9, target, 1e-5);
    while (!flight.done) {
        target.y += 1e8;
        flight.step(FRAME);
    }
    assert.deepEqual(flight.view(), { x: target.x, y: target.y, scale: 1e-5 });
});

test('skipping hurries a flight to its end without a jump', () => {
    const flight = fly({ x: 0, y: 0 }, 1e-9, { x: -9.46e27, y: 3e27 }, 1.35e-26);
    assert.ok(flight.duration > 2);
    for (let i = 0; i < 12; i++) flight.step(FRAME);
    const before = flight.t;
    flight.skip();
    assert.ok(flight.skipped);
    // It speeds up over a few frames rather than all at once
    flight.step(FRAME);
    assert.ok(flight.t - before < .03, `first frame after skipping moved ${flight.t - before}`);
    let seconds = FRAME;
    while (!flight.done) {
        flight.step(FRAME);
        seconds += FRAME;
    }
    assert.ok(seconds < .4, `took ${seconds} s after skipping`);
    // Skipping again or after landing changes nothing
    flight.skip();
    assert.ok(flight.done);
});

test('the camera flies to a followed body and keeps it centered', () => {
    const cam = new Camera();
    cam.resize(1440, 900);
    const mars = { x: 2e11, y: -1e11 };
    cam.follow(mars, 1e-5);
    assert.equal(cam.target, mars);
    assert.ok(cam.flight);
    assert.equal(cam.x, 0);

    cam.update(.5);
    assert.ok(cam.x > 0 && cam.x < mars.x);
    for (let i = 0; i < 300 && cam.flight; i++) cam.update(FRAME);
    assert.equal(cam.flight, null);
    assert.equal(cam.scale, 1e-5);
    mars.x += 1e9;
    cam.update(FRAME);
    assert.equal(cam.x, mars.x);
});

test('a flight from a followed body starts from where that body is now', () => {
    const cam = new Camera();
    cam.resize(1440, 900);
    const earth = { x: 1.5e11, y: 0 };
    cam.follow(earth, 1e-5, { instant: true });
    assert.equal(cam.flight, null);
    earth.x += 1e10;
    cam.follow({ x: -2e11, y: 0 }, 1e-5);
    cam.update(0);
    assert.equal(cam.x, earth.x);
});

test('direct view changes land a flight; stopping leaves the camera where it is', () => {
    const cam = new Camera();
    cam.resize(1440, 900);
    cam.follow({ x: 1e12, y: 0 }, 1e-6);
    cam.update(.3);
    cam.setScale(2e-6);
    assert.equal(cam.flight, null);
    assert.equal(cam.x, 1e12);
    assert.equal(cam.scale, 2e-6);

    cam.flyTo(0, 0);
    assert.equal(cam.target, null);
    cam.update(.3);
    const { x, scale } = cam;
    cam.unfollow();
    cam.update(.3);
    assert.equal(cam.flight, null);
    assert.equal(cam.x, x);
    assert.equal(cam.scale, scale);
});
