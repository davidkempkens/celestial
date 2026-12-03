import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameMeter } from '../../src/quality.js';

const run = (meter, ms, frames) => {
    for (let i = 0; i < frames; i++) meter.add(ms);
};

test('slow frames switch the meter to slow, after warming up', () => {
    const meter = new FrameMeter();
    run(meter, 40, 100);   // still warming up, or not yet a whole window
    assert.equal(meter.slow, false);
    run(meter, 40, 100);
    assert.equal(meter.slow, true);
    // and it stays slow
    run(meter, 16, 500);
    assert.equal(meter.slow, true);
});

test('smooth frames, a few hiccups and pauses keep it fast', () => {
    const meter = new FrameMeter();
    for (let i = 0; i < 2000; i++) meter.add(i % 10 === 0 ? 60 : 16.7);
    run(meter, 5000, 200);   // a tab in the background
    run(meter, NaN, 10);
    assert.equal(meter.slow, false);
});
