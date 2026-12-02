// Builds every body from data/bodies.json plus the generated ones (asteroid belts, spacecraft),
// and advances them in time. Nothing here touches the DOM, so it also runs in Node for tests.
import { Body } from './bodies/Body.js';
import { OrbitingBody } from './bodies/OrbitingBody.js';
import { asteroidBelt } from './bodies/Asteroid.js';
import { Star } from './bodies/Star.js';
import { BlackHole } from './bodies/BlackHole.js';
import { Galaxy } from './bodies/Galaxy.js';
import { Probe, Photon } from './bodies/FlyingBody.js';
import { Satellite } from './bodies/Satellite.js';
import { AU, C, LY, SOLAR_MASS, SOLAR_RADIUS, deg } from './constants.js';

const ASTEROID_COLORS = ['#5E574F'];
// Asteroids are drawn this much larger than their real size, so the belts can be seen
const ASTEROID_SCALE = 800;

/**
 * Create the body for one entry of bodies.json. Units differ by type:
 * - Star: radius in solar radii, distance in light-years, mass in solar masses
 * - Black Hole, God: distance in light-years, mass in solar masses (the radius follows from the mass)
 * - Galaxy: radius and distance in meters, mass in kg
 * - Planet, Exoplanet, Dwarf, Moon: radius, periapsis and apoapsis in meters, mass in kg
 */
function createBody(entry, parent, random) {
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
                mass: entry.mass * SOLAR_MASS
            });
        case 'Black Hole':
        case 'God':
            return new BlackHole({
                ...common,
                distance: entry.distance * LY,
                mass: entry.mass * SOLAR_MASS,
                colors: entry.colors,
                random
            });
        case 'Galaxy':
            return new Galaxy({
                ...common,
                radius: entry.radius,
                distance: entry.distance,
                mass: entry.mass,
                count: entry.count,
                random
            });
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
    }

    get(name) {
        return this.byName.get(name);
    }

    update(dt) {
        for (const body of this.bodies) body.update(dt);
    }

    // What orbits a body: its moons and satellites
    orbitersOf(body) {
        return [...this.groups.moons, ...this.groups.satellites].filter(m => m.parent === body);
    }
}

export function createUniverse(data, { random = Math.random } = {}) {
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
        const body = createBody(entry, parent, random);
        byName.set(body.name, body);

        if (body.type === 'Star' && body.name === 'Sun') groups.sun = body;
        else if (body.type === 'Star') groups.stars.push(body);
        else if (body.type === 'Planet') groups.planets.push(body);
        else if (body.type === 'Dwarf') groups.dwarfs.push(body);
        else if (body.type === 'Moon') groups.moons.push(body);
        else if (body.type === 'Exoplanet') groups.exoplanets.push(body);
        else if (body.type === 'Black Hole') groups.blackHoles.push(body);
        else if (body.type === 'Galaxy') groups.structures.push(body);
        else if (body.type === 'God') groups.god = body;
    }

    for (const name of ['Sun', 'Earth']) {
        if (!byName.has(name)) throw new Error(`bodies.json needs a body named "${name}"`);
    }
    if (!groups.god) throw new Error('bodies.json needs a body of type "God"');
    const { sun } = groups;
    const earth = byName.get('Earth');
    // God sits straight above everything
    groups.god.angle = deg(-90);
    groups.god.place();

    const belt = (count, name, minRadius, maxRadius, minDistance, maxDistance, mass) => asteroidBelt({
        count, name, parent: sun, mass, colors: ASTEROID_COLORS, random,
        minRadius: minRadius * ASTEROID_SCALE,
        maxRadius: maxRadius * ASTEROID_SCALE,
        minDistance,
        maxDistance
    });
    groups.belts.main = belt(200, 'Main Asteroid', 1e6, 2e6, 2 * AU, 3.4 * AU, 1e11);
    groups.belts.kuiper = belt(1000, 'Kuiper Asteroid', 1e6, 2e6, 20 * AU, 30 * AU, 1e11);
    groups.belts.oort = belt(1000, 'Oort Cloud Asteroid', 1e8, 1e9, 2000 * AU, 5000 * AU, 1e25);

    groups.craft = [
        new Probe({ name: 'Voyager 1', type: 'Probe', parent: sun, radius: 3e6, distance: 158.79 * AU, velocity: 17000, mass: 825.5, color: 'white', angle: deg(20) }),
        // Light that left the Sun's surface when the simulation started
        new Photon({ name: 'C', type: 'Photon', parent: sun, radius: 1e7, distance: sun.radius, velocity: C, color: 'white' })
    ];

    groups.satellites = [
        new Satellite({ name: 'ISS', type: 'Satellite', parent: earth, radius: 100, periapsis: earth.radius + 413e3, apoapsis: earth.radius + 422e3, mass: 444615, color: 'white', angle: random() * 2 * Math.PI }),
        new Satellite({ name: 'GOES-16', type: 'Satellite', parent: earth, radius: 50, periapsis: earth.radius + 35780.2e3, apoapsis: earth.radius + 35793.1e3, mass: 2857, color: 'grey', angle: random() * 2 * Math.PI })
    ];

    return new Universe(root, groups);
}
