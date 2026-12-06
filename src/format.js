// Formatting of numbers and physical quantities for labels and the HUD
import { AU, LY } from './constants.js';

const compact = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    compactDisplay: 'long',
    maximumSignificantDigits: 3
});

const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });
const plain = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });

// 1234567 -> "1.23 million"
export function formatNumber(n) {
    return compact.format(n);
}

// 1234567 -> "1.23M"
export function formatShort(n) {
    return short.format(n);
}

// A length in meters, in the most readable of m, km, AU and light-years
export function formatLength(m, number = formatNumber) {
    if (m >= .1 * LY) return `${number(m / LY)} ly`;
    if (m >= .01 * AU) return `${number(m / AU)} AU`;
    if (m >= 1e3) return `${number(m / 1e3)} km`;
    return `${number(m)} m`;
}

export function formatSpeed(metersPerSecond) {
    return metersPerSecond >= 1e3
        ? `${formatNumber(metersPerSecond / 1e3)} km/s`
        : `${formatNumber(metersPerSecond)} m/s`;
}

const SUPERSCRIPT = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

// An integer in superscript digits: -3 -> "⁻³"
export function superscript(n) {
    return String(n).replace(/[-\d]/g, ch => SUPERSCRIPT[ch]);
}

// Scientific notation with superscript digits: 1.9e27 -> "1.90 × 10²⁷"
export function formatSci(n, unit = '') {
    const [mantissa, exponent] = n.toExponential(2).split('e');
    const power = superscript(Number(exponent));
    return `${mantissa} × 10${power}${unit ? ' ' + unit : ''}`;
}

// A value in solar units (or any value near 1): 3 digits, scientific when far from 1. 0.00169 -> "1.69 × 10⁻³"
export function formatSolar(x) {
    return x !== 0 && (x >= 1e5 || x < 1e-2) ? formatSci(x) : plain.format(x);
}

// Millions of years as a readable time: 4570 -> "4.57 billion years"
export function formatAge(myr) {
    const years = myr * 1e6;
    if (years < 1) return `${formatNumber(years * 365.25)} days`;
    return years >= 1 && years < 1.005 ? '1 year' : `${formatNumber(years)} years`;
}

// A temperature in kelvin as degrees Celsius
export function formatCelsius(kelvin) {
    return `${Math.round(kelvin - 273.15)} °C`.replace('-', '−');
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365.25 * DAY;

const dateFormat = options => new Intl.DateTimeFormat('en-GB', options);
const DATE = dateFormat({ day: 'numeric', month: 'short', year: 'numeric' });
const MONTH_ONLY = dateFormat({ month: 'short', year: 'numeric' });
const YEAR_ONLY = dateFormat({ year: 'numeric' });
const TIME = dateFormat({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
const TIME_SHORT = dateFormat({ hour: '2-digit', minute: '2-digit' });
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

function formatFromNow(seconds, step) {
    const days = Math.round(seconds / DAY);
    if (step < MONTH && Math.abs(days) < 60) return relative.format(days, 'day');
    if (step < YEAR && Math.abs(days) < 730) return relative.format(Math.trunc(seconds / MONTH), 'month');
    return relative.format(Math.trunc(seconds / YEAR), 'year');
}

/**
 * The date `elapsed` seconds after `start` (ms), as a main line and a detail line.
 * It is only as exact as can be read while `step` simulated seconds pass per real second,
 * so the text changes about once a second however fast the time runs.
 */
export function formatDate(start, elapsed, step = 1) {
    if (step < DAY) {
        const date = Math.floor((start / 1000 + elapsed) / step) * step * 1000;
        if (Math.abs(elapsed) < 1e4 * YEAR) return [DATE.format(date), (step < MINUTE ? TIME : TIME_SHORT).format(date)];
    }
    const seconds = Math.floor(elapsed / step) * step;
    if (seconds >= 1e4 * YEAR) return [`${formatShort(seconds / YEAR)} years`, 'from now'];
    if (seconds <= -1e4 * YEAR) return [`${formatShort(-seconds / YEAR)} years`, 'ago'];
    const format = step >= YEAR ? YEAR_ONLY : step >= MONTH ? MONTH_ONLY : DATE;
    return [format.format(start + seconds * 1000), formatFromNow(seconds, step)];
}

// Simulated seconds per real second, as a speed: 15300 -> "4.25 hours / s"
export function formatRate(seconds) {
    if (seconds <= 1.0005) return 'Real time';
    if (seconds < MINUTE) return `${plain.format(seconds)}× real time`;
    const [count, unit] = seconds < HOUR ? [seconds / MINUTE, 'minute']
        : seconds < DAY ? [seconds / HOUR, 'hour']
        : seconds < YEAR ? [seconds / DAY, 'day']
        : [seconds / YEAR, 'year'];
    const number = unit === 'year' ? formatNumber(count) : plain.format(count);
    return `${number} ${unit}${number === '1' ? '' : 's'} / s`;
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
