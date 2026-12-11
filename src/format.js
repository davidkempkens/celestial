// Formatting of numbers and physical quantities for labels and the HUD, in the language chosen (i18n.js)
import { AU, LY } from './constants.js';
import { language, locale, t } from './i18n.js';

// Intl formats, made once per locale
const formats = new Map();
function format(name, make) {
    const key = `${locale()} ${name}`;
    if (!formats.has(key)) formats.set(key, make(locale()));
    return formats.get(key);
}
const compact = () => format('compact', l => new Intl.NumberFormat(l, { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 3 }));
const short = () => format('short', l => new Intl.NumberFormat(l, { notation: 'compact', maximumSignificantDigits: 3 }));
const plain = () => format('plain', l => new Intl.NumberFormat(l, { maximumSignificantDigits: 3 }));

// 1234567 -> "1.23 million"; in German, below a million as digits: 143000 -> "143.000"
export function formatNumber(n) {
    return language() === 'de' && Math.abs(n) < 1e6 ? plain().format(n) : compact().format(n);
}

// 1234567 -> "1.23M"
export function formatShort(n) {
    return short().format(n);
}

// A number as it is written in the language chosen: 1.5 -> "1.5", "1,5"
export function formatPlain(n) {
    return plain().format(n);
}

// Units of length as they are written: light-years are "Lj" and AU "AE" in German
export const unit = name => t(name);

// A length in meters, in the most readable of m, km, AU and light-years
export function formatLength(m, number = formatNumber) {
    if (m >= .1 * LY) return `${number(m / LY)} ${unit('ly')}`;
    if (m >= .01 * AU) return `${number(m / AU)} ${unit('AU')}`;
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
    let [mantissa, exponent] = n.toExponential(2).split('e');
    if (language() === 'de') mantissa = mantissa.replace('.', ',');
    const power = superscript(Number(exponent));
    return `${mantissa} × 10${power}${unit ? ' ' + unit : ''}`;
}

// A value in solar units (or any value near 1): 3 digits, scientific when far from 1. 0.00169 -> "1.69 × 10⁻³"
export function formatSolar(x) {
    return x !== 0 && (x >= 1e5 || x < 1e-2) ? formatSci(x) : plain().format(x);
}

// Millions of years as a readable time: 4570 -> "4.57 billion years". `dative` for German after "in" or
// "vor": "in 3 Tagen", "vor 4,57 Milliarden Jahren"
export function formatAge(myr, { dative = false } = {}) {
    const years = myr * 1e6;
    // German has its own words for the dative plural
    const key = text => (dative && language() === 'de' ? `${text} (dative)` : text);
    if (years < 1) return t(key('{0} days'), formatNumber(years * 365.25));
    return years >= 1 && years < 1.005 ? t('1 year') : t(key('{0} years'), formatNumber(years));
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

// Dates as in Britain ("11 Dec 2026") or Germany ("11. Dez. 2026")
const dateFormat = (name, options) => format(name, l => new Intl.DateTimeFormat(l === 'en-US' ? 'en-GB' : l, options));
const DATE = () => dateFormat('date', { day: 'numeric', month: 'short', year: 'numeric' });
const MONTH_ONLY = () => dateFormat('month', { month: 'short', year: 'numeric' });
const YEAR_ONLY = () => dateFormat('year', { year: 'numeric' });
const TIME = () => dateFormat('time', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const TIME_SHORT = () => dateFormat('minutes', { hour: '2-digit', minute: '2-digit' });
const relative = () => format('relative', l => new Intl.RelativeTimeFormat(l, { numeric: 'auto' }));

function formatFromNow(seconds, step) {
    const days = Math.round(seconds / DAY);
    if (step < MONTH && Math.abs(days) < 60) return relative().format(days, 'day');
    if (step < YEAR && Math.abs(days) < 730) return relative().format(Math.trunc(seconds / MONTH), 'month');
    return relative().format(Math.trunc(seconds / YEAR), 'year');
}

/**
 * The date `elapsed` seconds after `start` (ms), as a main line and a detail line.
 * It is only as exact as can be read while `step` simulated seconds pass per real second,
 * so the text changes about once a second however fast the time runs.
 */
export function formatDate(start, elapsed, step = 1) {
    if (step < DAY) {
        const date = Math.floor((start / 1000 + elapsed) / step) * step * 1000;
        if (Math.abs(elapsed) < 1e4 * YEAR) return [DATE().format(date), (step < MINUTE ? TIME() : TIME_SHORT()).format(date)];
    }
    const seconds = Math.floor(elapsed / step) * step;
    if (seconds >= 1e4 * YEAR) return [t('{0} years', formatShort(seconds / YEAR)), t('from now')];
    if (seconds <= -1e4 * YEAR) return [t('{0} years', formatShort(-seconds / YEAR)), t('ago')];
    const dates = step >= YEAR ? YEAR_ONLY() : step >= MONTH ? MONTH_ONLY() : DATE();
    return [dates.format(start + seconds * 1000), formatFromNow(seconds, step)];
}

// Simulated seconds per real second, as a speed: 15300 -> "4.25 hours / s"
export function formatRate(seconds) {
    if (seconds <= 1.0005) return t('Real time');
    if (seconds < MINUTE) return t('{0}× real time', plain().format(seconds));
    const [count, name] = seconds < HOUR ? [seconds / MINUTE, 'minute']
        : seconds < DAY ? [seconds / HOUR, 'hour']
        : seconds < YEAR ? [seconds / DAY, 'day']
        : [seconds / YEAR, 'year'];
    const number = name === 'year' ? formatNumber(count) : plain().format(count);
    return `${number} ${t(number === '1' ? name : `${name}s`)} / s`;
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
        label: `${formatNumber(length)} ${t(unit)}`,
        width: length * unitMeters * scale
    };
}
