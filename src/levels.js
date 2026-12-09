// Views and speeds worth jumping to, for the zoom and time panels of the HUD: some for the body in
// focus (its surface, its moons, its orbit; one of its orbits in a few seconds), the others along the
// scale of the universe, from the inner planets to the observable universe.
import { AU, C, LY, TAU } from './constants.js';
import { MYR } from './evolution.js';
import { phaseName } from './stellar.js';
import { formatRate } from './format.js';

export const FIT = .9;            // a view fits what it shows into this share of the free part of the screen
export const SHOW_SECONDS = 10;   // real seconds a suggested speed takes for what it is named after
const LIFE_SECONDS = 60;          // a star's whole life, at its suggested speed
const MIN_GAP = 3;                // levels of the same body are at least this factor apart
const MAX_CHILD_LEVELS = 3;

const FAR_TYPES = ['Star', 'Black Hole', 'Galaxy'];

/**
 * How far the stars are, in bands from the nearest out, for the star list and the scale levels:
 * { label, to (m, the far edge), level (the name of the view out to it, if it gets one) }
 */
export const STAR_BANDS = [
    { label: 'Within 10 ly', to: 10 * LY },
    { label: '10 to 20 ly', to: 20 * LY, level: 'Stars within 20 ly' },
    { label: '20 to 50 ly', to: 50 * LY },
    { label: '50 to 100 ly', to: 100 * LY, level: 'Stars within 100 ly' },
    { label: '100 to 1,000 ly', to: 1e3 * LY, level: 'Stars within 1,000 ly' },
    { label: '1,000 to 10,000 ly', to: 1e4 * LY },
    { label: 'Farther', to: Infinity }
];

// The stars by band, nearest first: [{ band, stars }], without empty bands
export function starBands(stars, sun) {
    const sorted = [...stars].sort((a, b) => a.distanceTo(sun) - b.distanceTo(sun));
    return STAR_BANDS
        .map((band, i) => ({
            band,
            stars: sorted.filter(star => {
                const d = star.distanceTo(sun);
                return d < band.to && d >= (STAR_BANDS[i - 1]?.to ?? 0);
            })
        }))
        .filter(({ stars }) => stars.length > 0);
}

const isFlying = body => body.type === 'Probe' || body.type === 'Photon';
const isRoot = body => !body || body.type === 'Root';

// Farthest distance of a body from its parent (m)
export const reach = body => body.orbit ? body.orbit.a + body.orbit.c : body.distance;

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
    if (mars && !mars.hidden) add({ label: 'Inner planets', radius: 1.05 * reach(mars), target: sun });
    if (neptune && !neptune.hidden) add({ label: 'All planets', radius: 1.05 * reach(neptune), target: sun });
    const nearest = stars.map(star => star.distanceTo(sun)).sort((a, b) => a - b).slice(0, 3);
    if (nearest.length) add({ label: 'Nearest stars', radius: 1.1 * nearest.at(-1), target: sun });
    for (const band of STAR_BANDS) if (band.level) add({ label: band.level, radius: band.to, target: sun });
    for (const structure of structures) {
        if (structure === focus || structure.hidden || structure.distanceTo(sun) >= structure.radius) continue;
        add({ label: structure.name, radius: 1.05 * structure.radius, target: structure });
    }

    if (focus) {
        const own = level => add({ ...level, own: true });
        const name = focus.name;
        // Up close: the body fills most of the view
        if (focus.type === 'Galaxy') own({ label: `All of ${name}`, radius: 1.05 * focus.radius, target: focus });
        else if (!isFlying(focus) && focus.extent > 0) own({ label: `${name} up close`, radius: 1.4 * focus.extent, target: focus });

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
                own({ label: `${name} out to ${child.name}`, radius: 1.1 * r, target: focus });
                last = r;
                count++;
            }
        }

        // Its orbit, seen from what it goes around
        const parent = focus.parent;
        if (!isRoot(parent) && !isFlying(focus) && !parent.hidden && reach(focus) > 0 && focus.type !== 'Galaxy') {
            own({ label: `${name}'s orbit`, detail: `around ${parent === sun ? 'the Sun' : parent.name}`, radius: 1.05 * reach(focus), target: parent });
        }

        // How far it is from us: a probe, a star, a black hole, a galaxy
        const distance = focus.distanceTo(sun);
        const far = FAR_TYPES.includes(focus.type) && distance > .05 * LY && !(focus.type === 'Galaxy' && distance < focus.radius);
        if (focus !== sun && (isFlying(focus) || far)) {
            own({ label: `${name} and the Sun`, radius: 1.1 * distance / 2, x: (focus.x + sun.x) / 2, y: (focus.y + sun.y) / 2 });
        }
    }
    return levels.sort((a, b) => b.radius - a.radius);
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
    const add = (label, rate, what = `in ${SHOW_SECONDS} s`) => {
        if (rate >= 1.5 && Number.isFinite(rate)) list.push({ label, rate, detail: `${what} · ${formatRate(rate)}` });
    };
    const orbitOf = other => {
        const p = period(other);
        if (!p) return;
        add(other.parent === sun ? `A year on ${other.name}` : `${other.name}'s orbit`, p / SHOW_SECONDS);
    };

    if (!isRoot(body.parent) && !isFlying(body)) orbitOf(body);

    // What goes around it: the quickest and the slowest; around the Sun, the planets
    const children = body === sun
        ? planets.filter(planet => !planet.hidden)
        : universe.pickable.filter(other => other.parent === body && !other.hidden && !isFlying(other));
    const timed = children.filter(other => period(other) > 0).sort((a, b) => period(a) - period(b));
    if (timed.length) {
        orbitOf(timed[0]);
        const earth = timed.find(other => other.name === 'Earth');
        if (earth) orbitOf(earth);
        if (period(timed.at(-1)) > MIN_GAP * period(timed[0])) orbitOf(timed.at(-1));
    }

    // Something flying away: the distances it crosses
    if (body.type === 'Photon') {
        add('Light crosses 1 AU', AU / C / SHOW_SECONDS);
        add('Light crosses a light-year', LY / C / SHOW_SECONDS);
    } else if (body.type === 'Probe' && body.speed > 0) {
        add(`${body.name} flies 1 AU`, AU / body.speed / SHOW_SECONDS);
    }

    // Something far away: light from it to us, and across it
    const distance = body.distanceTo(sun);
    const around = body.type === 'Galaxy' && distance < body.radius;   // a structure the Sun is in
    if (FAR_TYPES.includes(body.type) && distance > .05 * LY && !around) add('Its light on the way to us', distance / C / SHOW_SECONDS);
    if (body.type === 'Galaxy') add(`Light crosses ${body.name}`, 2 * body.radius / C / SHOW_SECONDS);

    // A star's life, while stellar evolution is on
    const life = body.life;
    if (evolution && life?.track && life.state) {
        const lifetime = life.track.lifetime;
        if (Number.isFinite(lifetime)) add(`The life of ${body === sun ? 'the Sun' : body.name}`, lifetime * MYR / LIFE_SECONDS, `in ${LIFE_SECONDS / 60} min`);
        const phase = life.state.phase;
        if (phase && Number.isFinite(phase.end) && phase.end > life.state.age) {
            const next = life.track.phases.find(p => p.start >= phase.end);
            if (next) add(`Until it is a ${phaseName(next.kw).toLowerCase()}`, (phase.end - life.state.age) * MYR / SHOW_SECONDS);
        }
    }

    // Slowest first, without two that are nearly the same
    list.sort((a, b) => a.rate - b.rate);
    return list.filter((item, i) => i === 0 || item.rate / list[i - 1].rate > 1.3);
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
