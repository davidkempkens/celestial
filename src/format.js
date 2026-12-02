// Formatting of numbers and physical quantities for labels and the HUD
import { AU, LY } from './constants.js';

const compact = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    compactDisplay: 'long',
    maximumSignificantDigits: 3
});

// 1234567 -> "1.23 million"
export function formatNumber(n) {
    return compact.format(n);
}

// A length in meters, in the most readable of m, km, AU and light-years
export function formatLength(m) {
    if (m >= .1 * LY) return `${formatNumber(m / LY)} ly`;
    if (m >= .01 * AU) return `${formatNumber(m / AU)} AU`;
    if (m >= 1e3) return `${formatNumber(m / 1e3)} km`;
    return `${formatNumber(m)} m`;
}

export function formatSpeed(metersPerSecond) {
    return metersPerSecond >= 1e3
        ? `${formatNumber(metersPerSecond / 1e3)} km/s`
        : `${formatNumber(metersPerSecond)} m/s`;
}

const SUPERSCRIPT = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

// Scientific notation with superscript digits: 1.9e27 -> "1.90 × 10²⁷"
export function formatSci(n, unit = '') {
    const [mantissa, exponent] = n.toExponential(2).split('e');
    const power = String(Number(exponent)).replace(/[-\d]/g, ch => SUPERSCRIPT[ch]);
    return `${mantissa} × 10${power}${unit ? ' ' + unit : ''}`;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365 * DAY;

// Elapsed simulated time: "12 y 3 d · 04:05:06"
export function formatDuration(seconds) {
    let s = Math.max(0, seconds);
    const years = Math.floor(s / YEAR);
    s -= years * YEAR;
    const days = Math.floor(s / DAY);
    s -= days * DAY;
    const pad = n => String(Math.floor(n)).padStart(2, '0');
    return `${formatNumber(years)} y ${days} d · ${pad(s / HOUR)}:${pad(s % HOUR / MINUTE)}:${pad(s % MINUTE)}`;
}

const SCALE_UNITS = [
    { unit: 'ly', meters: LY, from: .1 * LY },
    { unit: 'AU', meters: AU, from: .01 * AU },
    { unit: 'km', meters: 1e3, from: 1e3 },
    { unit: 'm', meters: 1, from: 0 }
];

// The largest 1, 2 or 5 × 10ⁿ that is at most x
export function roundDown125(x) {
    const power = 10 ** Math.floor(Math.log10(x));
    const f = x / power;
    return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * power;
}

// A map-style scale bar for `scale` px per meter: a round length that fits in maxWidth px
export function scaleBar(scale, maxWidth) {
    const meters = maxWidth / scale;
    const { unit, meters: unitMeters } = SCALE_UNITS.find(u => meters >= u.from);
    const length = roundDown125(meters / unitMeters);
    return {
        label: `${formatNumber(length)} ${unit}`,
        width: length * unitMeters * scale
    };
}
