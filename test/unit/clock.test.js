import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationClock, TIME_SPEEDS } from '../../src/clock.js';

// A clock with a real time the test moves by hand (in seconds)
function clockAt(start = Date.UTC(2026, 11, 4)) {
    const time = { now: start, pass: seconds => (time.now += seconds * 1000) };
    return { clock: new SimulationClock(() => time.now), time, start };
}

test('starts now, and follows the real time', () => {
    const { clock, time, start } = clockAt();
    assert.equal(clock.date, start);
    assert.ok(clock.live);
    time.pass(.5);
    assert.equal(clock.tick(.5), .5);
    // After the tab was in the background, when frames report less time than has passed
    time.pass(3600);
    assert.equal(clock.tick(.1), 3600);
    assert.equal(clock.date, time.now);
});

test('pausing stops time', () => {
    const { clock, time } = clockAt();
    clock.togglePause();
    time.pass(1);
    assert.equal(clock.tick(1), 0);
    assert.equal(clock.elapsed, 0);
    assert.equal(clock.rate, 0);
    clock.togglePause();
    assert.equal(clock.tick(1), 1);
    assert.ok(!clock.live, 'a second behind now');
});

test('faster and slower stop at the ends', () => {
    const { clock } = clockAt();
    assert.ok(clock.isSlowest);
    clock.slower();
    assert.equal(clock.speedIndex, 0);
    assert.ok(clock.live);

    for (let i = 0; i < TIME_SPEEDS.length + 3; i++) clock.faster();
    assert.ok(clock.isFastest);
    assert.equal(clock.speedIndex, TIME_SPEEDS.length - 1);
    assert.ok(!clock.live);
});

test('simulated time scales with the speed', () => {
    const { clock } = clockAt();
    clock.setSpeed(3);   // 1 day per second
    assert.equal(clock.tick(2), 2 * 86400);
});

test('back to now', () => {
    const { clock, time } = clockAt();
    clock.setSpeed(6);
    clock.tick(10);
    clock.togglePause();
    time.pass(60);
    clock.goLive();
    assert.deepEqual([clock.live, clock.paused, clock.speedIndex, clock.date], [true, false, 0, time.now]);
});

test('any speed in between, and from there faster and slower go to the next standard speed', () => {
    const { clock } = clockAt();
    clock.setRate(5 * 3600);
    assert.equal(clock.seconds, 5 * 3600);
    assert.equal(clock.speedIndex, 2);                     // 1 hour / s is the step below
    assert.equal(clock.speed.label, '5 hours / s');
    assert.ok(!clock.live);
    clock.faster();
    assert.equal(clock.speed, TIME_SPEEDS[3]);             // 1 day / s
    clock.setRate(5 * 3600);
    clock.slower();
    assert.equal(clock.speed, TIME_SPEEDS[2]);
    // Clamped to the slowest and fastest speed
    clock.setRate(.1);
    assert.ok(clock.isSlowest);
    clock.setRate(1e30);
    assert.ok(clock.isFastest);
    assert.equal(clock.speed, TIME_SPEEDS.at(-1));
});

test('a speed that is a standard one, give or take rounding, is that one', () => {
    const { clock } = clockAt();
    clock.setRate(10 ** Math.log10(TIME_SPEEDS[6].seconds));
    assert.equal(clock.speed, TIME_SPEEDS[6]);
    assert.equal(clock.speedIndex, 6);
});
