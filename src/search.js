// Finding bodies by name for the search field of the HUD: by their name (English or German), other names (a star's `aka`),
// the cluster a star is in, or the constellation it is seen in.
import { t } from './i18n.js';

const MAX_RESULTS = 40;

// Lower case, without accents and punctuation: "Barnard's Star" is found as "barnards star"
export function simplify(text = '') {
    return text.replaceAll('ß', 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9*+ ]+/g, '').replace(/\s+/g, ' ').trim();
}

// How well `text` matches `query` (both simplified): 0 the same, 1 it starts so, 2 a word starts so,
// 3 it is in it somewhere; Infinity not at all
function closeness(text, query) {
    if (!text) return Infinity;
    if (text === query) return 0;
    if (text.startsWith(query)) return 1;
    if (text.includes(` ${query}`)) return 2;
    return query.length > 1 && text.includes(query) ? 3 : Infinity;
}

// Where a match ranks, by what matched and how (closeness): a name or other name that starts so first,
// then the stars of a cluster or constellation that starts so, then names that only have it inside a word
// ("ori" finds Orion's stars before Ursae Majoris)
function rank(body, q) {
    // Its English and its German name
    const name = Math.min(closeness(simplify(body.name), q), closeness(simplify(body.de?.name), q));
    const aka = Math.min(closeness(simplify(body.aka), q), closeness(simplify(body.de?.aka), q));
    // A cluster or constellation by its English or German name: "Großer Bär" finds Ursa Major's stars
    const sky = Math.min(...[body.group, body.constellation].filter(Boolean).flatMap(name => [name, t(name)]).map(name => closeness(simplify(name), q)), Infinity);
    if (name < 3) return name;
    if (aka < 3) return 4 + aka;
    if (sky < 3) return 8 + sky;
    if (name === 3) return 12;
    return aka === 3 ? 13 : Infinity;
}

/**
 * Bodies whose names match `query`, best first (see rank); nearer ones first where they match as well,
 * an exoplanet as near as its star and after it.
 */
export function findBodies(universe, query, limit = MAX_RESULTS) {
    const q = simplify(query);
    if (!q) return [];
    const { structures, god, sun } = universe.groups;
    const found = [];
    for (const body of new Set([...universe.pickable, ...structures, god])) {
        const score = rank(body, q);
        const star = body.type === 'Exoplanet' ? body.parent : body;
        if (score < Infinity) found.push({ body, score, distance: star.distanceTo(sun), depth: body.depth });
    }
    found.sort((a, b) => a.score - b.score || a.distance - b.distance || a.depth - b.depth);
    return found.slice(0, limit).map(f => f.body);
}
