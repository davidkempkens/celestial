// Human-readable descriptions of bodies, shared by the canvas labels and the HUD
import { formatLength, formatSci, formatShort, formatSpeed } from './format.js';

const TYPE_LABELS = {
    'Dwarf': 'Dwarf planet',
    'Black Hole': 'Black hole',
    'Probe': 'Space probe',
    // Structures and God speak for themselves
    'Galaxy': '',
    'God': ''
};

export function typeLabel(body) {
    return body.type in TYPE_LABELS ? TYPE_LABELS[body.type] : body.type;
}

// The world's origin is where the Sun is
export function parentName(body) {
    const parent = body.parent;
    return !parent || parent.type === 'Root' || parent.name === 'Sun' ? 'the Sun' : parent.name;
}

// Does the body go around its parent (rather than sit near it or fly away from it)?
function orbitsParent(body) {
    return 'orbit' in body || (body.type === 'Star' && body.parent?.type !== 'Root');
}

// e.g. "Planet · orbits the Sun"
export function subtitle(body) {
    const parts = [typeLabel(body)];
    if (orbitsParent(body)) parts.push(`orbits ${parentName(body)}`);
    return parts.filter(Boolean).join(' · ');
}

// How far a body is from the Sun, in short; empty for structures the Sun is inside of
export function distanceFromSun(body, sun) {
    const distance = body.distanceTo(sun);
    return distance > body.radius ? formatLength(distance, formatShort) : '';
}

// The numbers worth knowing about a body, as [label, value] pairs
export function stats(body) {
    const rows = [];
    // A flying body's radius is only its drawing size
    if (body.radius > 0 && body.type !== 'Probe' && body.type !== 'Photon') rows.push(['Diameter', formatLength(body.radius * 2)]);
    if (body.mass > 0) rows.push(['Mass', formatSci(body.mass, 'kg')]);
    if (body.distance > 0) rows.push(['Distance', formatLength(body.distance)]);
    if (body.speed > 0) rows.push(['Speed', formatSpeed(body.speed)]);
    return rows;
}

// Lines for a structure's edge: its name and how far it reaches
export function reachLines(structure) {
    const aroundSun = structure.distance === 0 && (structure.parent.name === 'Sun' || structure.parent.type === 'Root');
    return [structure.name, aroundSun ? `${formatLength(structure.radius)} from the Sun` : `⌀ ${formatLength(structure.radius * 2)}`];
}

// Lines for the label next to a hovered body: a title, then its numbers
export function detailLines(body) {
    const title = [body.name, body.symbol, typeLabel(body)].filter(Boolean).join(' ');
    const values = stats(body).map(([label, value]) =>
        label === 'Diameter' ? `⌀ ${value}` : label === 'Distance' ? `→ ${value}` : value);
    return [title, ...values];
}
