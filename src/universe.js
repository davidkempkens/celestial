// Builds every body from data/bodies.json plus the generated asteroid belts,
// and advances them in time. Nothing here touches the DOM, so it also runs in Node for tests.
import { Body } from './bodies/Body.js';
import { OrbitingBody } from './bodies/OrbitingBody.js';
import { asteroidBelt } from './bodies/Asteroid.js';
import { Star } from './bodies/Star.js';
import { BlackHole } from './bodies/BlackHole.js';
import { Galaxy } from './bodies/Galaxy.js';
import { Probe, Photon } from './bodies/FlyingBody.js';
import { LagrangeSatellite, Satellite } from './bodies/Satellite.js';
import { Evolution } from './evolution.js';
import { AU, C, LY, SOLAR_MASS, SOLAR_RADIUS, deg } from './constants.js';

const ASTEROID_COLORS = ['#5E574F'];
// Date the `longitude` and `periapsisLongitude` of bodies.json are for
const DATA_EPOCH = Date.UTC(2026, 0, 1);
const DAY = 86400;   // s

// Asteroids are drawn this much larger than their real size, so the belts can be seen
const ASTEROID_SCALE = 800;

/**
 * Where a body with a known orbit is after `days` since DATA_EPOCH. Longitudes are in degrees in the plane
 * of Earth's orbit, seen from the north with the vernal equinox to the right.
 */
function orbitAt({ longitude, motion, periapsisLongitude, precession = 0 }, days) {
    if (longitude === undefined) return {};
    const retrograde = motion < 0;
    const periapsis = periapsisLongitude + precession * days;
    const sincePeriapsis = (longitude + motion * days - periapsis) % 360;
    return {
        retrograde,
        periapsisAngle: deg(-periapsis % 360),   // the y axis of the screen points down
        meanAnomaly: deg(retrograde ? -sincePeriapsis : sincePeriapsis),
        motion: deg(Math.abs(motion)) / DAY
    };
}

/**
 * Create the body for one entry of bodies.json. Units differ by type:
 * - Star: radius in solar radii, distance in light-years, mass in solar masses, temperature in K; for
 *   stellar evolution also its age today in Myr, and optionally its birth mass (solar masses) and metallicity.
 *   Also its spectral type, constellation, other names (aka) and group (a cluster), as text.
 * - Black Hole, God: distance in light-years, mass in solar masses (the radius follows from the mass)
 * - Galaxy: radius and distance in meters, mass in kg
 * - Planet, Exoplanet, Dwarf, Moon: radius, periapsis and apoapsis in meters, mass in kg
 * - Satellite: the same; or with `lagrange`, `distance` in meters beyond its parent
 * - Probe: distance in AU at DATA_EPOCH, longitude in degrees, velocity in m/s
 * - Photon: nothing; it starts at its parent's surface
 */
function createBody(entry, parent, random, days) {
    const common = {
        name: entry.name,
        type: entry.type,
        parent,
        color: entry.color,
        symbol: entry.symbol ?? '',
        angle: deg(entry.phi ?? random() * 360),
        velocity: entry.velocity ?? 0
    };
    switch (entry.type) {
        case 'Star':
            return new Star({
                ...common,
                radius: entry.radius * SOLAR_RADIUS,
                distance: entry.distance * LY,
                mass: entry.mass * SOLAR_MASS,
                life: entry.age === undefined ? null : { age: entry.age, birthMass: entry.birthMass ?? entry.mass, z: entry.metallicity },
                temperature: entry.temperature,
                spectral: entry.spectral,
                constellation: entry.constellation,
                aka: entry.aka,
                group: entry.group,
                drift: entry.drift ? { latitude: deg(entry.latitude), velocity: entry.drift.map(v => v * 1e3) } : null
            });
        case 'Black Hole':
        case 'God':
            return new BlackHole({
                ...common,
                distance: entry.distance * LY,
                mass: entry.mass * SOLAR_MASS,
                colors: entry.colors
            });
        case 'Galaxy':
            return new Galaxy({
                ...common,
                radius: entry.radius,
                distance: entry.distance,
                mass: entry.mass,
                look: entry.look
            });
        case 'Satellite':
            // Spacecraft: around a body, or at L2 of it and the Sun (`lagrange`), `distance` m out
            if (entry.lagrange) return new LagrangeSatellite({ ...common, radius: entry.radius, mass: entry.mass, distance: entry.distance });
            return new Satellite({ ...common, radius: entry.radius, mass: entry.mass, periapsis: entry.periapsis, apoapsis: entry.apoapsis, ...orbitAt(entry, days) });
        case 'Probe':
            // Leaving the Solar System: `distance` AU out at DATA_EPOCH, in the direction of `longitude`, getting
            // farther at `velocity` m/s
            return new Probe({
                ...common,
                radius: entry.radius,
                mass: entry.mass,
                distance: entry.distance * AU + entry.velocity * days * DAY,
                velocity: entry.velocity,
                angle: deg(-entry.longitude)
            });
        case 'Photon':
            // Light that left the surface of its parent when the simulation started
            return new Photon({ ...common, radius: 1e7, distance: parent.radius, velocity: C });
        case 'Planet':
        case 'Exoplanet':
        case 'Dwarf':
        case 'Moon':
            return new OrbitingBody({
                ...common,
                radius: entry.radius,
                mass: entry.mass,
                periapsis: entry.periapsis,
                apoapsis: entry.apoapsis,
                ...orbitAt(entry, days),
                rings: entry.rings ?? false
            });
        default:
            throw new Error(`Unknown type "${entry.type}" for ${entry.name}`);
    }
}

export class Universe {
    constructor(root, groups) {
        this.root = root;
        this.groups = groups;
        const { sun, planets, dwarfs, moons, exoplanets, satellites, craft, stars, blackHoles, structures, god, belts } = groups;

        // Bodies that can be followed and pointed at on the canvas
        this.pickable = [sun, ...planets, ...dwarfs, ...moons, ...exoplanets, ...satellites, ...craft, ...stars, ...blackHoles];
        // Everything that moves on its own; parents come first so children use their current position
        this.bodies = [sun, ...planets, ...dwarfs, ...moons, ...exoplanets, ...satellites, ...craft, ...stars, ...blackHoles, ...structures, god,
            ...belts.main, ...belts.kuiper, ...belts.oort]
            .sort((a, b) => a.depth - b.depth);
        this.byName = new Map([...this.pickable, ...structures, god].map(body => [body.name, body]));
        // The largest structure, the observable universe: past its edge there is nothing to see
        this.edge = structures.reduce((largest, structure) => (structure.radius > (largest?.radius ?? 0) ? structure : largest), null);
        this.elapsed = 0;   // simulated seconds since the start
        // Stars that age with the time, when it is on
        this.evolution = new Evolution(this.bodies);
    }

    get(name) {
        return this.byName.get(name);
    }

    // The stars first, so what orbits them follows the mass they have now
    update(dt) {
        this.elapsed += dt;
        if (this.evolution.enabled) this.evolution.apply(this.elapsed);
        for (const body of this.bodies) body.update(dt);
    }

    // Put everything where it is `seconds` of simulated time after the start
    seek(seconds) {
        this.elapsed = seconds;
        if (this.evolution.enabled) this.evolution.apply(seconds, { quiet: true });
        for (const body of this.bodies) body.seek(seconds);
    }

    // Turn stellar evolution on or off, or change how strong the winds are (an index of WINDS).
    // Everything stays where it is on its orbit.
    setEvolution({ enabled = this.evolution.enabled, wind = this.evolution.wind }) {
        const evolution = this.evolution;
        if (wind !== evolution.wind) evolution.setWind(wind, this.elapsed);
        if (enabled !== evolution.enabled) evolution.setEnabled(enabled, this.elapsed);
        for (const body of this.bodies) body.update(0);
    }

    // What orbits a body: its moons and satellites
    orbitersOf(body) {
        return [...this.groups.moons, ...this.groups.satellites].filter(m => m.parent === body);
    }
}

// Everything starts where it is at `date` (ms, like Date.now()). `translations.de` is data/de.json, the
// German text of the bodies, by their names.
export function createUniverse(data, { random = Math.random, date = Date.now(), translations = {} } = {}) {
    const days = (date - DATA_EPOCH) / 1000 / DAY;
    // The origin of the world; the Sun sits on it
    const root = new Body({ name: 'Center', type: 'Root' });
    const byName = new Map([[root.name, root]]);
    const groups = {
        sun: null, planets: [], dwarfs: [], moons: [], exoplanets: [], satellites: [], craft: [],
        stars: [], blackHoles: [], structures: [], god: null,
        belts: { main: [], kuiper: [], oort: [] }
    };

    for (const entry of data) {
        if (byName.has(entry.name)) throw new Error(`Duplicate body "${entry.name}"`);
        const parent = byName.get(entry.center);
        if (!parent) throw new Error(`Unknown center "${entry.center}" for ${entry.name}: centers must come earlier in the file`);
        const body = createBody(entry, parent, random, days);
        // What it is and what that means, in words, for the focus card; other names, for the search
        if (entry.kind) body.kind = entry.kind;
        if (entry.about) body.about = entry.about;
        if (entry.aka && !body.aka) body.aka = entry.aka;
        // Its article on the English Wikipedia: `wiki` if the data gives one (null: none), else its name
        body.wiki = entry.wiki === undefined ? entry.name : entry.wiki;
        // In German (data/de.json): its name and article, what it is, the text about it, its article on
        // the German Wikipedia
        body.de = translations.de?.[entry.name] ?? null;
        // A small body or spacecraft: listed apart, and drawn quietly unless chosen
        body.minor = entry.minor === true;
        byName.set(body.name, body);

        if (body.type === 'Star' && body.name === 'Sun') groups.sun = body;
        else if (body.type === 'Star') groups.stars.push(body);
        else if (body.type === 'Planet') groups.planets.push(body);
        else if (body.type === 'Dwarf') groups.dwarfs.push(body);
        else if (body.type === 'Moon') groups.moons.push(body);
        else if (body.type === 'Exoplanet') groups.exoplanets.push(body);
        else if (body.type === 'Probe' || body.type === 'Photon') groups.craft.push(body);
        else if (body.type === 'Satellite') (parent === groups.sun ? groups.craft : groups.satellites).push(body);
        else if (body.type === 'Black Hole') groups.blackHoles.push(body);
        else if (body.type === 'Galaxy') groups.structures.push(body);
        else if (body.type === 'God') groups.god = body;
    }

    for (const name of ['Sun', 'Earth']) {
        if (!byName.has(name)) throw new Error(`bodies.json needs a body named "${name}"`);
    }
    if (!groups.god) throw new Error('bodies.json needs a body of type "God"');
    const { sun } = groups;

    const belt = (count, name, minRadius, maxRadius, minDistance, maxDistance, mass) => asteroidBelt({
        count, name, parent: sun, mass, colors: ASTEROID_COLORS, random,
        minRadius: minRadius * ASTEROID_SCALE,
        maxRadius: maxRadius * ASTEROID_SCALE,
        minDistance,
        maxDistance
    });
    groups.belts.main = belt(200, 'Main Asteroid', 1e6, 2e6, 2 * AU, 3.4 * AU, 1e11);
    groups.belts.kuiper = belt(1000, 'Kuiper Asteroid', 1e6, 2e6, 30 * AU, 50 * AU, 1e11);
    groups.belts.oort = belt(1000, 'Oort Cloud Asteroid', 1e8, 1e9, 2000 * AU, 5000 * AU, 1e25);


    return new Universe(root, groups);
}
