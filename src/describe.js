// Human-readable descriptions of bodies, shared by the canvas labels and the HUD
import { formatAge, formatCelsius, formatLength, formatNumber, formatSci, formatShort, formatSolar, formatSpeed } from './format.js';
import { L_SUN, SOLAR_CONSTANT, equilibriumTemperature, hostStar, irradiance } from './evolution.js';
import { TYPES, phaseName } from './stellar.js';
import { SOLAR_MASS } from './constants.js';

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
    return body.type in TYPE_LABELS ? TYPE_LABELS[body.type] : body.type;
}

// The Sun is "the Sun" in a sentence
export function nameIn(body) {
    return body.name === 'Sun' ? 'the Sun' : body.name;
}

// The world's origin is where the Sun is
export function parentName(body) {
    const parent = body.parent;
    return !parent || parent.type === 'Root' ? 'the Sun' : nameIn(parent);
}

// Does the body go around its parent (rather than sit near it or fly away from it)?
function orbitsParent(body) {
    return 'orbit' in body || (body.type === 'Star' && body.parent?.type !== 'Root');
}

// e.g. "Planet · orbits the Sun", or with stellar evolution "Star · Red giant"
export function subtitle(body) {
    const state = body.life?.state;
    if (state) return state.kw < 0 ? 'Star · not born yet' : `Star · ${phaseName(state.kw)}`;
    const parts = [typeLabel(body)];
    if (body.hidden) parts.push(whyHidden(body));
    else if (orbitsParent(body)) parts.push(`orbits ${parentName(body)}`);
    return parts.filter(Boolean).join(' · ');
}

// Why a body isn't there at this time
function whyHidden(body) {
    if (body.type === 'Probe') return 'not launched yet';
    if (body.type === 'Photon') return 'not sent out yet';
    if (body.gone && body.parent?.life) return body.parent.life.state?.kw === 15 ? `gone with ${nameIn(body.parent)}` : `swallowed by ${nameIn(body.parent)}`;
    if (!body.gone && body.parent) return `gone with ${nameIn(body.parent)}`;
    return 'gone';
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
    const state = body.life?.state;
    if (state) return starStats(body, state);
    const rows = [];
    // A flying body's radius is only its drawing size
    if (body.radius > 0 && body.type !== 'Probe' && body.type !== 'Photon') rows.push(['Diameter', formatLength(body.radius * 2)]);
    if (body.mass > 0) rows.push(['Mass', formatSci(body.mass, 'kg')]);
    if (body.distance > 0) rows.push(['Distance', formatLength(body.distance), `from ${parentName(body)}`]);
    if (body.speed > 0) rows.push(['Speed', formatSpeed(body.speed)]);
    const host = hostStar(body);
    if (host && !body.hidden && ['Planet', 'Dwarf', 'Moon', 'Exoplanet'].includes(body.type) && host.life.born) {
        const flux = irradiance(body, host);
        rows.push([host.name === 'Sun' ? 'Sunlight' : 'Starlight', `${formatNumber(flux / SOLAR_CONSTANT)}×`, "of Earth's today"]);
        rows.push(['Temperature', formatCelsius(equilibriumTemperature(flux)), 'without air']);
        if (body.parent === host) rows.push(['Year', formatYear(body.orbit.period)]);
    }
    return rows;
}

function starStats(body, s) {
    const rows = [];
    if (s.kw < 0) {
        rows.push(['Born in', formatAge(-s.age)]);
    } else {
        rows.push(['Diameter', formatLength(body.radius * 2), `${formatSolar(s.r)} R☉`]);
        if (s.mass > 0) rows.push(['Mass', formatSci(body.mass, 'kg'), `${formatSolar(s.mass)} M☉`]);
        if (s.kw < 14) {
            rows.push(['Luminosity', `${formatSolar(s.lum)} L☉`, `${formatSci(s.lum * L_SUN, 'W')}`]);
            rows.push(['Temperature', `${Math.round(s.teff).toLocaleString('en-US')} K`, 'at the surface']);
        }
        if (s.kw >= 2 && s.kw <= 9 && s.coreMass > 0) rows.push(['Core', `${formatSolar(s.coreMass)} M☉`]);
    }
    if (body.distance > 0) rows.push(['Distance', formatLength(body.distance), `from ${parentName(body)}`]);
    return rows;
}

function formatYear(seconds) {
    return seconds < YEAR ? `${formatNumber(seconds / 86400)} days` : formatAge(seconds / YEAR / 1e6);
}

/**
 * A star's life in words, for the focus card: { stage, about, stageTime, born, end }.
 */
export function lifeText(life) {
    const s = life.state;
    const track = life.track;
    if (!s || !track) return null;
    if (s.kw < 0) {
        return { stage: 'Not born yet', about: 'A cloud of gas that has not yet collapsed into a star', stageTime: `born in ${formatAge(-s.age)}`, born: `born in ${formatAge(-s.age)}`, end: endText(life, s.age) };
    }
    const phase = s.phase;
    const remnant = !Number.isFinite(phase.end);
    return {
        stage: phaseName(s.kw),
        about: TYPES[s.kw].about,
        stageTime: remnant ? `for ${formatAge(s.age - phase.start)} now` : `for ${formatAge(phase.end - s.age)} more`,
        born: `born ${formatAge(s.age)} ago`,
        end: endText(life, s.age)
    };
}

function endText(life, age) {
    const lifetime = life.track.lifetime;
    if (!Number.isFinite(lifetime)) return 'lives on';
    return age < lifetime ? `dies in ${formatAge(lifetime - age)}` : `died ${formatAge(age - lifetime)} ago`;
}

// Mass in solar masses, for the HR diagram's caption
export function solarMasses(kg) {
    return `${formatSolar(kg / SOLAR_MASS)} M☉`;
}

// Lines for a structure's edge: its name and how far it reaches
export function reachLines(structure) {
    const aroundSun = structure.distance === 0 && (structure.parent.name === 'Sun' || structure.parent.type === 'Root');
    return [structure.name, aroundSun ? `${formatLength(structure.radius)} from the Sun` : `⌀ ${formatLength(structure.radius * 2)}`];
}

// Lines for the label next to a hovered body: a title, then its numbers
export function detailLines(body) {
    const state = body.life?.state;
    const kind = state && state.kw >= 0 ? phaseName(state.kw) : typeLabel(body);
    const title = [body.name, body.symbol, kind].filter(Boolean).join(' ');
    const values = stats(body).filter(([label]) => DETAIL_ROWS.includes(label)).map(([label, value]) =>
        label === 'Diameter' ? `⌀ ${value}` : label === 'Distance' ? `→ ${value}` : value);
    return [title, ...values];
}
