// Human-readable descriptions of bodies, shared by the canvas labels and the HUD, in the language chosen
import { formatAge, formatCelsius, formatLength, formatNumber, formatSci, formatShort, formatSolar, formatSpeed } from './format.js';
import { akaText, kindText, language, locale, nameIn as nameInSentence, nameOf, t } from './i18n.js';
import { L_SUN, SOLAR_CONSTANT, equilibriumTemperature, hostStar, irradiance } from './evolution.js';
import { TYPES, phaseName } from './stellar.js';
import { SOLAR_MASS, SOLAR_RADIUS } from './constants.js';

const TYPE_LABELS = {
    'Dwarf': 'Dwarf planet',
    'Black Hole': 'Black hole',
    'Probe': 'Space probe',
    // Structures and God speak for themselves
    'Galaxy': '',
    'God': ''
};

const YEAR = 365.25 * 86400;
// Rows of the hovered body's details on the canvas; the focus card shows all
const DETAIL_ROWS = ['Diameter', 'Mass', 'Distance', 'Speed'];

export function typeLabel(body) {
    const label = body.type in TYPE_LABELS ? TYPE_LABELS[body.type] : body.type;
    return label && t(label);
}

// The Sun is "the Sun" in a sentence
export function nameIn(body) {
    return nameInSentence(body);
}

// The world's origin is where the Sun is
const aroundRoot = body => !body.parent || body.parent.type === 'Root';

// "from Jupiter", "from the Sun": how far a body is from what it belongs to
function fromParent(body) {
    return aroundRoot(body) ? t('from the Sun') : t('from {0:dat}', body.parent);
}

// Does the body go around its parent (rather than sit near it or fly away from it)?
function orbitsParent(body) {
    return 'orbit' in body || (body.type === 'Star' && body.parent?.type !== 'Root');
}

const STAR_COLORS = { O: 'Blue', B: 'Blue-white', A: 'White', F: 'Yellow-white', G: 'Yellow', K: 'Orange', M: 'Red' };
// In German an adjective before a (masculine) star: "Gelber Zwerg"
const STAR_COLORS_DE = { O: 'Blauer', B: 'Blauweißer', A: 'Weißer', F: 'Gelbweißer', G: 'Gelber', K: 'Oranger', M: 'Roter' };
const STAR_SIZES_DE = {
    'dwarf': 'Zwerg', 'main-sequence star': 'Hauptreihenstern', 'subdwarf': 'Unterzwerg', 'hypergiant': 'Hyperriese',
    'supergiant': 'Überriese', 'bright giant': 'heller Riese', 'giant': 'Riese', 'subgiant': 'Unterriese', 'star': 'Stern'
};

/**
 * What kind of star a spectral type says it is, in words: 'G2V' is a yellow dwarf, 'M2Iab' a red
 * supergiant, 'DA2' a white dwarf.
 */
export function starKind(spectral = '') {
    const type = spectral.trim();
    if (/^D[ABCOQZ]/.test(type)) return t('White dwarf');
    if (/^LBV/.test(type)) return t('Luminous blue variable');
    if (/^W[NCO]/.test(type)) return t('Wolf–Rayet star');
    const m = /^(sd)?([OBAFGKM])[\d.]*(?:-[OBAFGKM]?[\d.]*)?([IV0ab/+-]*)/.exec(type);
    if (!m) return t('Star');
    const [, subdwarf, letter, size] = m;
    const kind = sizeClass => (language() === 'de' ? `${STAR_COLORS_DE[letter]} ${STAR_SIZES_DE[sizeClass]}` : `${STAR_COLORS[letter]} ${sizeClass}`);
    const dwarf = kind('FGKM'.includes(letter) ? 'dwarf' : 'main-sequence star');
    if (subdwarf) return kind('subdwarf');
    if (/Ia0|^0|Ia\+/.test(size)) return kind('hypergiant');
    if (/^I(?!I|V)/.test(size)) return kind('supergiant');
    if (/^II(?!I)/.test(size)) return kind('bright giant');
    if (/^III/.test(size)) return kind('giant');
    if (/^IV/.test(size)) return kind('subgiant');
    if (/^V/.test(size)) return dwarf;
    // Without a size class, a red or orange star near us is a dwarf
    return 'KM'.includes(letter) ? dwarf : kind('star');
}

// e.g. "Planet · orbits the Sun", "Red dwarf · orbits Alpha Centauri A", "Bubble of the solar wind" (the
// `kind` of the data), or with stellar evolution "Star · Red giant"
export function subtitle(body) {
    const state = body.life?.state;
    if (state) return state.kw < 0 ? `${t('Star')} · ${t('not born yet')}` : `${t('Star')} · ${t(phaseName(state.kw))}`;
    const parts = [kindText(body) ?? (body.type === 'Star' ? starKind(body.spectral) : typeLabel(body))];
    if (body.hidden) parts.push(whyHidden(body));
    else if (orbitsParent(body)) parts.push(aroundRoot(body) ? t('orbits the Sun') : t('orbits {0:acc}', body.parent));
    return parts.filter(Boolean).join(' · ');
}

const wikiAddress = (site, title) => `https://${site}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_')).replaceAll('%2F', '/')}`;

/**
 * The address of the body's article on Wikipedia, or null if it has none: on the German one in German
 * where it has one there (data/de.json), else on the English one (`wiki`, its title).
 */
export function wikiLink(body) {
    if (language() === 'de' && body.de?.wiki) return wikiAddress('de', body.de.wiki);
    return body.wiki ? wikiAddress('en', body.wiki) : null;
}

// Why a body isn't there at this time
function whyHidden(body) {
    if (body.type === 'Probe') return t('not launched yet');
    if (body.type === 'Photon') return t('not sent out yet');
    if (body.gone && body.parent?.life) return body.parent.life.state?.kw === 15 ? t('gone with {0:dat}', body.parent) : t('swallowed by {0:dat}', body.parent);
    if (!body.gone && body.parent) return t('gone with {0:dat}', body.parent);
    return t('gone');
}

// How far a body is from the Sun, in short; empty for structures the Sun is inside of
export function distanceFromSun(body, sun) {
    const distance = body.distanceTo(sun);
    return distance > body.radius ? formatLength(distance, formatShort) : '';
}

/**
 * The numbers worth knowing about a body, as [label, value, note] rows (the note is optional). With
 * stellar evolution, a star also gets its age, luminosity and temperature, and a planet the light it
 * gets, its temperature and how long its year is.
 */
export function stats(body) {
    return rows(body).map(([label, value, note]) => (note === undefined ? [t(label), value] : [t(label), value, note]));
}

// The rows of stats(), labelled in English
function rows(body) {
    const state = body.life?.state;
    if (state) return [...starStats(body, state), ...skyStats(body)];
    if (body.type === 'Star') return [...plainStarStats(body), ...skyStats(body)];
    const rows = [];
    // A flying body's radius is only its drawing size
    if (body.radius > 0 && body.type !== 'Probe' && body.type !== 'Photon') rows.push(['Diameter', formatLength(body.radius * 2)]);
    if (body.mass > 0) rows.push(['Mass', formatSci(body.mass, 'kg')]);
    if (body.distance > 0) rows.push(['Distance', formatLength(body.distance), fromParent(body)]);
    if (body.speed > 0) rows.push(['Speed', formatSpeed(body.speed)]);
    const host = hostStar(body);
    if (host && !body.hidden && ['Planet', 'Dwarf', 'Moon', 'Exoplanet'].includes(body.type) && host.life.born) {
        const flux = irradiance(body, host);
        rows.push([host.name === 'Sun' ? 'Sunlight' : 'Starlight', `${formatNumber(flux / SOLAR_CONSTANT)}×`, t("of Earth's today")]);
        rows.push(['Temperature', formatCelsius(equilibriumTemperature(flux)), t('without air')]);
        if (body.parent === host) rows.push(['Year', formatYear(body.orbit.period)]);
    }
    return rows;
}

const kelvin = k => `${Math.round(k).toLocaleString(locale())} K`;

function starStats(body, s) {
    const rows = [];
    if (s.kw < 0) {
        rows.push(['Born in', formatAge(-s.age, { dative: true })]);
    } else {
        rows.push(['Diameter', formatLength(body.radius * 2), `${formatSolar(s.r)} R☉`]);
        if (s.mass > 0) rows.push(['Mass', formatSci(body.mass, 'kg'), `${formatSolar(s.mass)} M☉`]);
        if (s.kw < 14) {
            rows.push(['Luminosity', `${formatSolar(s.lum)} L☉`, `${formatSci(s.lum * L_SUN, 'W')}`]);
            rows.push(['Temperature', kelvin(s.teff), t('at the surface')]);
        }
        if (s.kw >= 2 && s.kw <= 9 && s.coreMass > 0) rows.push(['Core', `${formatSolar(s.coreMass)} M☉`]);
    }
    if (body.distance > 0) rows.push(['Distance', formatLength(body.distance), fromParent(body)]);
    return rows;
}

// A star as bodies.json has it
function plainStarStats(body) {
    const rows = [['Diameter', formatLength(body.radius * 2), `${formatSolar(body.radius / SOLAR_RADIUS)} R☉`]];
    if (body.mass > 0) rows.push(['Mass', formatSci(body.mass, 'kg'), `${formatSolar(body.mass / SOLAR_MASS)} M☉`]);
    if (body.temperature > 0) {
        rows.push(['Luminosity', `${formatSolar(body.luminosity)} L☉`, `${formatSci(body.luminosity * L_SUN, 'W')}`]);
        rows.push(['Temperature', kelvin(body.temperature), body.spectral ? t('type {0}', body.spectral) : t('at the surface')]);
    }
    if (body.distance > 0) rows.push(['Distance', formatLength(body.distance), fromParent(body)]);
    return rows;
}

// Where to look for a star in the sky, how it moves, and what else it is called
function skyStats(body) {
    const rows = [...motionStats(body)];
    // A star of a system goes around the one it belongs to; the Sun is at the origin of the world
    if (!aroundRoot(body)) rows.push(['From the Sun', formatLength(Math.hypot(body.x, body.y))]);
    if (body.constellation) rows.push(['Seen in', t(body.constellation), body.group ? t('in the {0}', t(body.group)) : '']);
    if (body.aka) rows.push(['Also called', akaText(body)]);
    return rows;
}

const CLOSEST_SPAN = 20e6 * YEAR;   // nearest the Sun, if within this time of now

// How a star near the Sun moves relative to it (drift.js): how fast, and how near it comes, and when
function motionStats(body) {
    if (!body.drift) return [];
    const t0 = body.driftTime;
    const r = body.drift.at(t0);
    const v = body.drift.velocityAt(t0);
    const radial = (r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) / Math.hypot(...r);
    const rows = [['Moving', formatSpeed(Math.hypot(...v)), radial < 0 ? t('toward us at {0}', formatSpeed(-radial)) : t('away from us at {0}', formatSpeed(radial))]];
    const closest = body.drift.closest(t0, CLOSEST_SPAN);
    const when = (closest.time - t0) / YEAR;
    if (Math.abs(when) < .95 * CLOSEST_SPAN / YEAR) {
        const time = Math.abs(when) < 1 ? t('now') : when > 0 ? t('in {0}', formatAge(when / 1e6, { dative: true })) : t('{0} ago', formatAge(-when / 1e6, { dative: true }));
        rows.push(['Nearest', formatLength(closest.distance), time]);
    }
    return rows;
}

function formatYear(seconds) {
    return seconds < YEAR ? t('{0} days', formatNumber(seconds / 86400)) : formatAge(seconds / YEAR / 1e6);
}

/**
 * A star's life in words, for the focus card: { stage, about, stageTime, born, end }.
 */
export function lifeText(life) {
    const s = life.state;
    const track = life.track;
    if (!s || !track) return null;
    if (s.kw < 0) {
        const born = t('born in {0}', formatAge(-s.age, { dative: true }));
        return { stage: t('Not born yet'), about: t('A cloud of gas that has not yet collapsed into a star'), stageTime: born, born, end: endText(life, s.age) };
    }
    const phase = s.phase;
    const remnant = !Number.isFinite(phase.end);
    return {
        stage: t(phaseName(s.kw)),
        about: t(TYPES[s.kw].about),
        stageTime: remnant ? t('for {0} now', formatAge(s.age - phase.start, { dative: true })) : t('for {0} more', formatAge(phase.end - s.age)),
        born: t('born {0} ago', formatAge(s.age, { dative: true })),
        end: endText(life, s.age)
    };
}

function endText(life, age) {
    const lifetime = life.track.lifetime;
    if (!Number.isFinite(lifetime)) return t('lives on');
    return age < lifetime ? t('dies in {0}', formatAge(lifetime - age, { dative: true })) : t('died {0} ago', formatAge(age - lifetime, { dative: true }));
}

// Mass in solar masses, for the HR diagram's caption
export function solarMasses(kg) {
    return `${formatSolar(kg / SOLAR_MASS)} M☉`;
}

// Lines for a structure's edge: its name and how far it reaches
export function reachLines(structure) {
    const aroundSun = structure.distance === 0 && (structure.parent.name === 'Sun' || structure.parent.type === 'Root');
    return [nameOf(structure), aroundSun ? t('{0} from the Sun', formatLength(structure.radius)) : `⌀ ${formatLength(structure.radius * 2)}`];
}

// Lines for the label next to a hovered body: a title, then its numbers
export function detailLines(body) {
    const state = body.life?.state;
    const kind = state && state.kw >= 0 ? t(phaseName(state.kw)) : body.type === 'Star' ? starKind(body.spectral) : kindText(body) ?? typeLabel(body);
    const title = [nameOf(body), body.symbol, kind].filter(Boolean).join(' ');
    const values = rows(body).filter(([label]) => DETAIL_ROWS.includes(label)).map(([label, value]) =>
        label === 'Diameter' ? `⌀ ${value}` : label === 'Distance' ? `→ ${value}` : value);
    return [title, ...values];
}
