import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatNumber, formatLength, formatSpeed, formatSci, formatDuration, roundDown125, scaleBar } from '../../src/format.js';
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

test('formatDuration shows years, days and a clock', () => {
    assert.equal(formatDuration(0), '0 y 0 d · 00:00:00');
    const seconds = 365 * 86400 + 2 * 86400 + 3 * 3600 + 4 * 60 + 5;
    assert.equal(formatDuration(seconds), '1 y 2 d · 03:04:05');
    assert.equal(formatDuration(1e6 * 365 * 86400), '1 million y 0 d · 00:00:00');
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
