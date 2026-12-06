import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatNumber, formatLength, formatSpeed, formatSci, formatDate, formatShort, formatRate, roundDown125, scaleBar } from '../../src/format.js';
import { TIME_SPEEDS } from '../../src/clock.js';
import { AU, LY } from '../../src/constants.js';

test('formatNumber uses compact words', () => {
    assert.equal(formatNumber(0), '0');
    assert.equal(formatNumber(42), '42');
    assert.equal(formatNumber(1234567), '1.23 million');
    assert.equal(formatNumber(2.5e12), '2.5 trillion');
});

test('formatLength picks a readable unit', () => {
    assert.equal(formatLength(500), '500 m');
    assert.equal(formatLength(142984e3), '143 thousand km');
    assert.equal(formatLength(AU), '1 AU');
    assert.equal(formatLength(5.2 * AU), '5.2 AU');
    assert.equal(formatLength(4.37 * LY), '4.37 ly');
    // Just below a unit's threshold stays in the smaller unit
    assert.match(formatLength(.009 * AU), / km$/);
    assert.match(formatLength(.01 * AU), / AU$/);
    assert.match(formatLength(.09 * LY), / AU$/);
    assert.match(formatLength(.1 * LY), / ly$/);
});

test('formatSpeed switches to km/s from 1 km/s', () => {
    assert.equal(formatSpeed(17), '17 m/s');
    assert.equal(formatSpeed(29780), '29.8 km/s');
});

test('formatSci uses superscript exponents', () => {
    assert.equal(formatSci(1.9e27, 'kg'), '1.90 × 10²⁷ kg');
    assert.equal(formatSci(1e-9), '1.00 × 10⁻⁹');
    assert.equal(formatSci(5), '5.00 × 10⁰');
});

test('formatShort fits where there is little room', () => {
    assert.equal(formatShort(1234567), '1.23M');
    assert.equal(formatLength(26700 * LY, formatShort), '26.7K ly');
});

const DAY = 86400;
const YEAR = 365.25 * DAY;
const start = new Date(2026, 11, 4, 10, 58, 30).getTime();   // local time, as it is shown

test('formatDate shows the date, as exactly as the speed allows', () => {
    assert.deepEqual(formatDate(start, 0), ['4 Dec 2026', '10:58:30']);
    assert.deepEqual(formatDate(start, 90, 60), ['4 Dec 2026', '11:00']);
    assert.deepEqual(formatDate(start, 3 * DAY, DAY), ['7 Dec 2026', 'in 3 days']);
    assert.deepEqual(formatDate(start, 10 * YEAR, YEAR), ['2036', 'in 10 years']);
    assert.deepEqual(formatDate(start, 5e6 * YEAR, 1e6 * YEAR), ['5M years', 'from now']);
});

test('the date changes about once a second at every speed, so it does not flicker', () => {
    for (const { seconds, label } of TIME_SPEEDS) {
        let changes = 0;
        let previous = null;
        for (let frame = 0; frame < 600; frame++) {   // 10 s at 60 frames per second
            const text = formatDate(start, seconds * (100 + frame / 60), seconds).join(' ');
            if (previous !== null && text !== previous) changes++;
            previous = text;
        }
        assert.ok(changes <= 11, `${changes} changes in 10 s at ${label}`);
    }
});

test('roundDown125 picks 1, 2 or 5 times a power of ten', () => {
    assert.equal(roundDown125(7), 5);
    assert.equal(roundDown125(3), 2);
    assert.equal(roundDown125(1.5), 1);
    assert.equal(roundDown125(10), 10);
    assert.ok(Math.abs(roundDown125(.03) - .02) < 1e-15);
    assert.equal(roundDown125(4e10), 2e10);
});

test('scaleBar shows a round length that fits', () => {
    const bar = scaleBar(1e-9, 130);
    assert.equal(bar.label, '0.5 AU');
    assert.ok(Math.abs(bar.width - .5 * AU * 1e-9) < 1e-9);

    for (let exponent = -28; exponent <= 3; exponent += .37) {
        const { width, label } = scaleBar(10 ** exponent, 130);
        assert.ok(width > .4 * 130 - 1e-9 && width <= 130 + 1e-9, `width ${width} at 1e${exponent}`);
        assert.match(label, /^[\d.,]+( \w+)? (m|km|AU|ly)$/);
    }
});

test('formatRate says how fast time runs, in the largest unit that is at least one', () => {
    assert.equal(formatRate(1), 'Real time');
    assert.equal(formatRate(50), '50× real time');
    assert.equal(formatRate(60), '1 minute / s');
    assert.equal(formatRate(15300), '4.25 hours / s');
    assert.equal(formatRate(36.5 * 86400), '36.5 days / s');
    assert.equal(formatRate(1.19 * 365.25 * 86400), '1.19 years / s');
    assert.equal(formatRate(2300 * 365.25 * 86400), '2.3 thousand years / s');
    // The standard speeds read the same as their labels, but for weeks and months, which it counts in days
    for (const speed of TIME_SPEEDS.filter(speed => !/week|month/.test(speed.label))) assert.equal(formatRate(speed.seconds), speed.label);
    assert.equal(formatRate(7 * 86400), '7 days / s');
});
