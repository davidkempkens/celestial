// A tour through the universe, for who doesn't know their way around it yet: stations from the Sun
// out to the edge of the observable universe, each with a line on why it is worth a look. The HUD
// suggests the next one from wherever the view is, and the one before.
import { AU } from './constants.js';
import { ladderDistance } from './levels.js';

/**
 * The stations, from the Sun outward. Each is one of:
 * - `body`: a body to follow, framed as the panels frame it; with `context`, in its context (Voyager 1
 *   with the Sun), with `whole`, all of it in view (a galaxy, which the panels show as a dot)
 * - `region`: a view around the Sun, `radius` (m) across, `at` (m) how far out what it shows lies
 * - `group`: a cluster of stars, all of them in view around the brightest
 * `teaser` is the line under its name, which says why to go there.
 */
export const STATIONS = [
    { body: 'Sun', teaser: 'Our star: it gives us light and warmth' },
    { body: 'Mercury', teaser: 'The smallest planet, nearest the Sun' },
    { body: 'Venus', teaser: 'The hottest planet, under thick clouds' },
    { body: 'Earth', teaser: 'Our home' },
    { body: 'ISS', teaser: 'A house in space, 400 km up' },
    { body: 'Moon', teaser: 'The only other world people have walked on' },
    { body: 'Mars', teaser: 'The red planet, with the highest volcano' },
    { region: 'Asteroid belt', at: 2.7 * AU, radius: 4 * AU, teaser: 'Rocks left over from when the planets formed' },
    { body: 'Jupiter', teaser: 'The largest planet: 1,300 Earths would fit inside' },
    { body: 'Saturn', teaser: 'The planet with the brightest rings' },
    { body: 'Uranus', teaser: 'It rolls around the Sun on its side' },
    { body: 'Neptune', teaser: 'The windiest planet, far out in the cold' },
    { body: 'Pluto', teaser: 'A small icy world with a heart on it' },
    { body: 'Voyager 1', context: true, teaser: 'Farther away than anything else people have built' },
    // Where the map draws the Oort cloud (2,000 to 5,000 AU, universe.js)
    { region: 'Oort cloud', at: 3500 * AU, radius: 8000 * AU, teaser: 'A huge cloud of icy comets around the Sun' },
    { body: 'Proxima Centauri', teaser: 'The nearest star: its light takes over 4 years to reach us' },
    { body: 'Sirius A', teaser: 'The brightest star in the night sky' },
    { group: 'Pleiades', teaser: 'Young stars born together: the Seven Sisters' },
    { body: 'Betelgeuse', teaser: 'So big it would reach almost to Jupiter' },
    { body: 'Sagittarius A*', teaser: 'The giant black hole at the heart of our galaxy' },
    { body: 'Milky Way', whole: true, teaser: 'Our galaxy, with hundreds of billions of stars' },
    { body: 'Andromeda', whole: true, teaser: 'Our neighbor galaxy, 2.5 million light-years away' },
    { body: 'Local Group', whole: true, teaser: 'Our galaxy and its neighbors' },
    { body: 'M87*', teaser: 'The first black hole anyone took a picture of' },
    { body: 'Laniakea Supercluster', whole: true, teaser: 'Our home among 100,000 galaxies' },
    { body: 'Observable Universe', whole: true, teaser: 'As far as we can see' }
];

const WHOLE_MARGIN = 1.05;    // a whole structure, with a little room around it
const GROUP_MARGIN = 1.2;     // a cluster, with room around its outermost star
const REGION_MATCH = 1.4;     // a view around the Sun within this factor of a region's is at that region
const SUN_CENTERED = .2;      // ...if its center is within this share of its radius from the Sun

/**
 * How far out a body is along the tour (m): as in the panels (ladderDistance), but a moon or satellite
 * of a planet as far out as its planet, so the Moon comes with the Earth.
 */
export function tourDistance(body, sun) {
    const planet = body.parent?.parent === sun && body.parent.orbit ? body.parent : body;
    return ladderDistance(planet, sun);
}

/**
 * The stations, found in `universe`: { ...station, body, at (m, how far out), radius (m, to fit into
 * view, or null to frame the body as the panels do) }. `body` is null for a region; for a group it is
 * its brightest star. A station whose body is missing is left out.
 */
export function tour(universe) {
    const { sun, stars } = universe.groups;
    return STATIONS.map(station => {
        if (station.region) return { ...station, body: null };
        if (station.group) {
            const members = stars.filter(star => star.group === station.group);
            if (members.length === 0) return null;
            const body = members.reduce((a, b) => (b.luminosity > a.luminosity ? b : a));
            const spread = Math.max(...members.map(star => star.distanceTo(body)));
            return { ...station, body, at: tourDistance(body, sun), radius: GROUP_MARGIN * spread };
        }
        const body = universe.get(station.body);
        if (!body) return null;
        return { ...station, body, at: tourDistance(body, sun), radius: station.whole ? WHOLE_MARGIN * body.radius : null };
    }).filter(Boolean);
}

/**
 * Where along the tour the view is, as an index into `stations`: a whole number at a station, half way
 * between two where the view is between them, -0.5 before the first (the start view, `home`).
 * - `followed`: the followed body, a station if it is one, else between by how far out it is
 * - otherwise the view, `radius` (m) around `center` ({ x, y }): at a region if it shows that around
 *   the Sun, else between by how far out it reaches
 */
export function tourPosition(stations, { sun, followed = null, home = false, radius = 0, center = sun }) {
    const between = distance => stations.findLastIndex(station => station.at <= distance) + .5;
    if (followed) {
        const index = stations.findIndex(station => station.body === followed);
        return index >= 0 ? index : between(tourDistance(followed, sun));
    }
    if (home) return -.5;
    const off = Math.hypot(center.x - sun.x, center.y - sun.y);
    if (off < SUN_CENTERED * radius) {
        const index = stations.findIndex(station => station.region && Math.abs(Math.log(radius / station.radius)) < Math.log(REGION_MATCH));
        if (index >= 0) return index;
    }
    return between(Math.max(radius, off));
}

// A station to go to: one whose body is there (stellar evolution hides those that are gone or not yet born)
const isOpen = station => !station.body?.hidden;

/**
 * The station to go to next from `position` (tourPosition): the first open one after it. Past the
 * last, the tour starts again: { station, index, again: true }. Null if no station is open.
 */
export function nextStation(stations, position) {
    for (let i = Math.floor(position) + 1; i < stations.length; i++) {
        if (isOpen(stations[i])) return { station: stations[i], index: i, again: false };
    }
    const index = stations.findIndex(isOpen);
    return index >= 0 ? { station: stations[index], index, again: true } : null;
}

/** The station before `position`: the last open one before it, or null at the start. */
export function previousStation(stations, position) {
    for (let i = Math.ceil(position) - 1; i >= 0; i--) {
        if (isOpen(stations[i])) return { station: stations[i], index: i };
    }
    return null;
}

