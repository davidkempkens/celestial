// Views and speeds worth jumping to, for the zoom and time panels of the HUD: some for the body in
// focus (its surface, its moons, its orbit; one of its orbits in a few seconds), the others along the
// scale of the universe, from the inner planets to the observable universe.
import { AU, C, LY, TAU } from './constants.js';
import { MYR } from './evolution.js';
import { phaseName } from './stellar.js';
import { formatRate } from './format.js';
import { language, nameOf, t } from './i18n.js';

export const FIT = .9;            // a view fits what it shows into this share of the free part of the screen
export const SHOW_SECONDS = 10;   // real seconds a suggested speed takes for what it is named after
const LIFE_SECONDS = 60;          // a star's whole life, at its suggested speed
const MIN_GAP = 3;                // levels of the same body are at least this factor apart
const CONTEXT_GAP = 1.5;          // a body's context is at least this factor larger than its view up close
const MAX_CHILD_LEVELS = 3;

const FAR_TYPES = ['Star', 'Black Hole', 'Galaxy'];

/**
 * The universe as a ladder of regions around the Sun, from the inner planets out, each many times the
 * size of the one before: what the side panels list, as one system. `to` is how far it reaches from the
 * Sun (m). The first ones are the Solar System (`near`: the left panel), the rest are beyond it. Where
 * there are many stars, they are listed in `bands` by how far they are.
 */
export const REGIONS = [
    { name: 'Inner planets', to: 2 * AU, near: true },
    { name: 'Asteroid belt', to: 4 * AU, near: true },
    { name: 'Outer planets', to: 32 * AU, near: true },
    { name: 'Kuiper belt', to: 120 * AU, near: true },     // out to the heliopause
    { name: 'Oort cloud', to: 3 * LY, near: true },        // out to where the Sun's gravity ends
    {
        name: 'Nearest stars', to: 20 * LY,
        bands: [{ label: 'Within 10 ly', to: 10 * LY }, { label: '10–20 ly', to: 20 * LY }]
    },
    {
        name: 'Solar neighborhood', to: 1e3 * LY,
        bands: [{ label: '20–50 ly', to: 50 * LY }, { label: '50–100 ly', to: 100 * LY }, { label: '100–1,000 ly', to: 1e3 * LY }]
    },
    {
        name: 'Milky Way', to: 1e5 * LY,
        bands: [{ label: '1,000–10,000 ly', to: 1e4 * LY }, { label: '10,000–100,000 ly', to: 1e5 * LY }]
    },
    { name: 'Local Group', to: 1e7 * LY },
    { name: 'Superclusters', to: 1e9 * LY },
    { name: 'Observable Universe', to: Infinity }
];

const REGION_GAP = 1.5;   // a region is a scale level of its own only this factor from the other levels
const isStructure = body => body.type === 'Galaxy';

// Does a structure hold the Sun (the heliosphere, the Milky Way...), rather than lie somewhere out there?
export const holdsSun = (structure, sun) => structure.distanceTo(sun) < structure.radius;

/**
 * How far out a body is, for the region it is listed in (m): the Solar System's bodies by their mean
 * distance from the Sun, light as leaving it, a structure the Sun is in by its size, anything else
 * (probes too) by how far away it is.
 */
export function ladderDistance(body, sun) {
    if (body === sun) return 0;
    if (body.type === 'Photon') return REGIONS.find(region => region.name === 'Oort cloud').to;
    if (body.orbit && body.parent === sun) return body.orbit.a;
    if (isStructure(body) && holdsSun(body, sun)) return body.radius;
    return body.distanceTo(sun);
}

/**
 * Everything the panels list, region by region:
 * [{ region, from, rows: [{ body, inner }], minor: [body], bands: [{ band, stars }] }]. Rows come first
 * the Sun and the structures the Sun is in, then the rest from the nearest out; a black hole follows the
 * galaxy around it, as `inner`. Small bodies and spacecraft (`minor`) are apart, nearest first, so they
 * don't crowd the rest. The stars of a region with bands are in those, nearest first, without empty bands.
 */
export function ladder(universe) {
    const { sun, planets, dwarfs, craft, stars, blackHoles, structures, god } = universe.groups;
    const entries = REGIONS.map((region, i) => ({ region, from: REGIONS[i - 1]?.to ?? 0, bodies: [] }));
    for (const body of [sun, ...planets, ...dwarfs, ...craft, ...stars, ...blackHoles, ...structures, god]) {
        const distance = ladderDistance(body, sun);
        (entries.find(({ region }) => distance <= region.to) ?? entries.at(-1)).bodies.push({ body, distance });
    }
    return entries.map(({ region, from, bodies }) => {
        bodies.sort((a, b) => a.distance - b.distance);
        const banded = region.bands ? bodies.filter(({ body }) => body.type === 'Star') : [];
        const first = ({ body }) => body === sun || (isStructure(body) && holdsSun(body, sun));
        const minor = bodies.filter(({ body }) => body.minor).map(({ body }) => body);
        const listed = bodies.filter(item => !banded.includes(item) && !item.body.minor);
        const ordered = [...listed.filter(first), ...listed.filter(item => !first(item))].map(({ body }) => body);
        // A black hole right under the galaxy it is the heart of
        const rows = [];
        for (const body of ordered) {
            if (body.type === 'Black Hole' && ordered.some(other => other.parent === body && isStructure(other))) continue;
            rows.push({ body, inner: false });
            if (isStructure(body) && body.parent?.type === 'Black Hole' && ordered.includes(body.parent)) rows.push({ body: body.parent, inner: true });
        }
        const bands = (region.bands ?? []).map((band, i) => ({
            band,
            stars: banded.filter(({ distance }) => distance <= band.to && distance > (region.bands[i - 1]?.to ?? from)).map(({ body }) => body)
        })).filter(({ stars }) => stars.length > 0);
        return { region, from, rows, minor, bands };
    });
}

// What a small body or spacecraft is, for the name of a group of them; in the order they are named
const MINOR_KINDS = ['asteroids', 'comets', 'small worlds', 'spacecraft'];
function minorKind(body) {
    if (['Satellite', 'Probe'].includes(body.type)) return 'spacecraft';
    if (/asteroid/i.test(body.kind ?? '')) return 'asteroids';
    if (/comet/i.test(body.kind ?? '')) return 'comets';
    return 'small worlds';
}

/** The name of a group of small bodies and spacecraft, by what is in it: "Asteroids & comets". */
export function minorName(bodies) {
    const present = new Set(bodies.map(minorKind));
    const kinds = MINOR_KINDS.filter(kind => present.has(kind)).map(kind => t(kind));
    const words = kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} & ${kinds.at(-1)}` : kinds[0] ?? '';
    return words.charAt(0).toUpperCase() + words.slice(1);
}

// The region the view shows, for a view `radius` (m) around the Sun: the largest one the view reaches
// well into, past its inner edge (its index in REGIONS)
export function regionInView(radius) {
    let index = 0;
    REGIONS.forEach((region, i) => {
        if (i > 0 && radius > REGIONS[i - 1].to * REGION_VIEW) index = i;
    });
    return index;
}
const REGION_VIEW = 1.5;   // how far past its inner edge the view must reach for a region to be in view

const isFlying = body => body.type === 'Probe' || body.type === 'Photon';
const isRoot = body => !body || body.type === 'Root';

// Farthest distance of a body from its parent (m)
export const reach = body => body.orbit ? body.orbit.a + body.orbit.c : body.distance;

// What belongs to a body's system: moons, or a star's planets and companion stars
const SYSTEM_TYPES = ['Moon', 'Exoplanet', 'Star'];

/**
 * How far out a body's system reaches (m): its moons, or a star's planets and companions; 0 if it has
 * none. The Sun's system is the scale levels' business.
 */
export function systemReach(universe, body) {
    if (body === universe.groups.sun) return 0;
    const members = universe.pickable.filter(child => child.parent === body && !child.hidden && SYSTEM_TYPES.includes(child.type));
    return Math.max(0, ...members.map(reach));
}

// How long a body takes to go around its parent (s), or 0
export const period = body => body.orbit?.period ?? (body.velocity && body.distance ? TAU * body.distance / body.velocity : 0);

// px per meter at which a circle of `radius` m fills the free view, { width, height } in px
export function fitScale(radius, view) {
    return FIT * Math.min(view.width, view.height) / 2 / radius;
}

// The radius (m) of a circle that `scale` fits into the free view, as fitScale would
export function fittedRadius(scale, view) {
    return FIT * Math.min(view.width, view.height) / 2 / scale;
}

/**
 * Views worth jumping to, from the largest to the smallest:
 * { label, detail, radius (m, to fit into the view), target (body to follow) or x, y (a point), own }.
 * `own` ones are about `focus`, the followed body (or null).
 */
export function zoomLevels(universe, focus = null) {
    const { sun, stars, structures } = universe.groups;
    const levels = [];
    const add = (level) => {
        if (level.radius > 0 && Number.isFinite(level.radius)) levels.push({ detail: '', own: false, target: null, ...level });
    };

    // Along the scale of the universe: what the Sun is inside of
    const mars = universe.get('Mars');
    const neptune = universe.get('Neptune');
    if (mars && !mars.hidden) add({ label: t('Inner planets'), radius: 1.05 * reach(mars), target: sun });
    if (neptune && !neptune.hidden) add({ label: t('All planets'), radius: 1.05 * reach(neptune), target: sun });
    const nearest = stars.filter(star => !star.hidden).sort((a, b) => a.distanceTo(sun) - b.distanceTo(sun))[0];
    if (nearest) add({ label: t('Out to {0}', nearest), radius: 1.1 * nearest.distanceTo(sun), target: sun });
    for (const structure of structures) {
        if (structure === focus || structure.hidden || !holdsSun(structure, sun)) continue;
        add({ label: nameOf(structure), radius: 1.05 * structure.radius, target: structure });
    }
    // The regions of the side panels, where no view above is about as large or has their name
    const along = [...levels];
    for (const region of REGIONS) {
        if (!Number.isFinite(region.to)) continue;
        const name = t(region.name);
        const near = along.some(level => level.label === name || Math.abs(Math.log(level.radius / region.to)) < Math.log(REGION_GAP));
        if (!near) add({ label: name, radius: region.to, target: sun });
    }

    if (focus) {
        const own = level => add({ ...level, own: true });
        // Up close: the body fills most of the view
        if (focus.type === 'Galaxy') own({ label: t('All of {0}', focus), radius: 1.05 * focus.radius, target: focus });
        else if (!isFlying(focus) && focus.extent > 0) own({ label: t('{0} up close', focus), radius: 1.4 * focus.extent, target: focus });

        // Out to what goes around it, at a few distances (the Sun's are the planets above)
        if (focus !== sun) {
            const children = universe.pickable
                .filter(body => body.parent === focus && !body.hidden && !isFlying(body))
                .sort((a, b) => reach(b) - reach(a));
            let last = Infinity;
            let count = 0;
            for (const child of children) {
                const r = reach(child);
                if (r > last / MIN_GAP || r < MIN_GAP * focus.extent || count >= MAX_CHILD_LEVELS) continue;
                own({ label: t('{0} out to {1}', focus, child), radius: 1.1 * r, target: focus });
                last = r;
                count++;
            }
        }

        // Its orbit, seen from what it goes around
        const parent = focus.parent;
        if (!isRoot(parent) && !isFlying(focus) && !parent.hidden && reach(focus) > 0 && focus.type !== 'Galaxy') {
            own({ label: t("{0}'s orbit", focus), detail: t('around {0:acc}', parent), radius: 1.05 * reach(focus), target: parent });
        }

        // How far it is from us: a probe, a star, a black hole, a galaxy
        const distance = focus.distanceTo(sun);
        const far = FAR_TYPES.includes(focus.type) && distance > .05 * LY && !(focus.type === 'Galaxy' && distance < focus.radius);
        if (focus !== sun && (isFlying(focus) || far)) {
            own({ label: t('{0} and the Sun', focus), radius: 1.1 * distance / 2, x: (focus.x + sun.x) / 2, y: (focus.y + sun.y) / 2 });
        }
    }
    return levels.sort((a, b) => b.radius - a.radius);
}

/**
 * The view of `body` in its context, which choosing it again switches to from the view up close (`near`,
 * the radius in m that view shows): the largest of its own zoom levels, such as its whole orbit around
 * what it goes around, or it and the Sun when it is far away, or all of a structure; for the Sun, the
 * nearest view around it (the inner planets). { label, radius, around }: `around` is the body or point
 * to center on while following `body`, or null for `body` itself. Null if nothing is enough larger.
 */
export function contextLevel(universe, body, near) {
    const larger = level => level.radius > CONTEXT_GAP * near;
    const own = zoomLevels(universe, body).filter(level => level.own && larger(level));
    const level = own[0] ?? (body === universe.groups.sun ? zoomLevels(universe).filter(larger).at(-1) : null);
    if (!level) return null;
    const around = level.target ? (level.target === body ? null : level.target) : { x: level.x, y: level.y };
    return { label: level.label, radius: level.radius, around };
}

/**
 * Speeds worth choosing for `focus` (the followed body, or the Sun): one of its orbits, or of what goes
 * around it, in SHOW_SECONDS; a probe or light crossing a distance; with stellar evolution, a star's
 * life in a minute or its next stage in SHOW_SECONDS. From the slowest: { label, detail, rate } with the
 * rate in simulated seconds per real second.
 */
export function timeSuggestions(universe, focus = null, { evolution = false } = {}) {
    const { sun, planets } = universe.groups;
    const body = focus ?? sun;
    const list = [];
    // `kind` says what it is about (suggestionFor): the body's own `orbit`, the `quickest` or another
    // `child` of what goes around it, how it or its light `travel`s, or a star's `life`
    const add = (label, rate, kind, what = t('in {0} s', SHOW_SECONDS)) => {
        if (rate >= 1.5 && Number.isFinite(rate)) list.push({ label, rate, kind, detail: `${what} · ${formatRate(rate)}` });
    };
    const orbitOf = (other, kind) => {
        const p = period(other);
        if (!p) return;
        add(other.parent === sun ? t('A year on {0:dat}', other) : t("{0}'s orbit", other), p / SHOW_SECONDS, kind);
    };

    if (!isRoot(body.parent) && !isFlying(body)) orbitOf(body, 'orbit');

    // What goes around it: the quickest and the slowest; around the Sun, the planets
    const children = body === sun
        ? planets.filter(planet => !planet.hidden)
        : universe.pickable.filter(other => other.parent === body && !other.hidden && !isFlying(other));
    const timed = children.filter(other => period(other) > 0).sort((a, b) => period(a) - period(b));
    if (timed.length) {
        orbitOf(timed[0], 'quickest');
        const earth = timed.find(other => other.name === 'Earth');
        if (earth) orbitOf(earth, 'child');
        if (period(timed.at(-1)) > MIN_GAP * period(timed[0])) orbitOf(timed.at(-1), 'child');
    }

    // Something flying away: the distances it crosses
    if (body.type === 'Photon') {
        add(t('Light crosses 1 AU'), AU / C / SHOW_SECONDS, 'travel');
        add(t('Light crosses a light-year'), LY / C / SHOW_SECONDS, 'travel');
    } else if (body.type === 'Probe' && body.speed > 0) {
        add(t('{0} flies 1 AU', body), AU / body.speed / SHOW_SECONDS, 'travel');
    }

    // Something far away: light from it to us, and across it
    const distance = body.distanceTo(sun);
    const around = body.type === 'Galaxy' && distance < body.radius;   // a structure the Sun is in
    if (FAR_TYPES.includes(body.type) && distance > .05 * LY && !around) add(t('Its light on the way to us'), distance / C / SHOW_SECONDS, 'travel');
    if (body.type === 'Galaxy') add(t('Light crosses {0:acc}', body), 2 * body.radius / C / SHOW_SECONDS, 'travel');

    // A star's life, while stellar evolution is on
    const life = body.life;
    if (evolution && life?.track && life.state) {
        const lifetime = life.track.lifetime;
        if (Number.isFinite(lifetime)) add(t('The life of {0:dat}', body), lifetime * MYR / LIFE_SECONDS, 'life', t('in {0} min', LIFE_SECONDS / 60));
        const phase = life.state.phase;
        if (phase && Number.isFinite(phase.end) && phase.end > life.state.age) {
            const next = life.track.phases.find(p => p.start >= phase.end);
            // English names the stage in a sentence, German after a colon
            const stage = next && (language() === 'de' ? t(phaseName(next.kw)) : phaseName(next.kw).toLowerCase());
            if (next) add(t('Until it is a {0}', stage), (phase.end - life.state.age) * MYR / SHOW_SECONDS, 'life');
        }
    }

    // Slowest first, without two that are nearly the same
    list.sort((a, b) => a.rate - b.rate);
    return list.filter((item, i) => i === 0 || item.rate / list[i - 1].rate > 1.3);
}

/**
 * The one of `list` (timeSuggestions) that fits the view of the followed body, for its card: in its
 * context (contextLevel) its own orbit, or how it or its light travels; up close the quickest of what
 * goes around it, which is what moves there. Null for an empty list.
 */
export function suggestionFor(list, inContext = false) {
    const order = inContext ? ['orbit', 'travel', 'life', 'quickest'] : ['quickest', 'orbit', 'life', 'travel'];
    for (const kind of order) {
        const item = list.find(other => other.kind === kind);
        if (item) return item;
    }
    return list[0] ?? null;
}

// The level nearest to `radius` (m), on a log scale, if it is within a factor of `within`
export function levelAt(levels, radius, within = 2) {
    let best = null;
    for (const level of levels) {
        const d = Math.abs(Math.log(level.radius / radius));
        if (d <= Math.log(within) && (!best || d < best.d)) best = { level, d };
    }
    return best?.level ?? null;
}
