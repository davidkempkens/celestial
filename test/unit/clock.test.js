import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationClock, TIME_SPEEDS } from '../../src/clock.js';

test('starts in real time', () => {
    const clock = new SimulationClock();
    assert.equal(clock.speed.seconds, 1);
    assert.equal(clock.tick(.5), .5);
    assert.equal(clock.elapsed, .5);
});

test('pausing stops time', () => {
    const clock = new SimulationClock();
    clock.togglePause();
    assert.equal(clock.tick(1), 0);
    assert.equal(clock.elapsed, 0);
    clock.togglePause();
    assert.equal(clock.tick(1), 1);
});

test('faster and slower stop at the ends; cycle wraps around', () => {
    const clock = new SimulationClock();
    assert.ok(clock.isSlowest);
    clock.slower();
    assert.equal(clock.speedIndex, 0);

    for (let i = 0; i < TIME_SPEEDS.length + 3; i++) clock.faster();
    assert.ok(clock.isFastest);
    assert.equal(clock.speedIndex, TIME_SPEEDS.length - 1);

    clock.cycle();
    assert.equal(clock.speedIndex, 0);
});

test('simulated time scales with the speed', () => {
    const clock = new SimulationClock();
    clock.setSpeed(3);   // 1 day per second
    assert.equal(clock.tick(2), 2 * 86400);
});
