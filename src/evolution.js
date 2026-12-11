// Stars that age with the simulated time. A star with an `age` in bodies.json follows the track of the
// stellar model (stellar.js) for its birth mass and metallicity, so its mass, radius, luminosity,
// temperature and colour change with the date: it swells into a giant, sheds mass and ends as a white
// dwarf, neutron star or black hole. What orbits it moves out as it loses mass, and what its swollen
// surface reaches is swallowed. Everything is a function of the date, so seeking works as for the orbits.
// No DOM here: the unit tests run this in Node.
import { createModel, colorOf, temperature, isRemnant, isWhiteDwarf, phaseName, MAX_MASS, SOLAR_Z } from './stellar.js';
import { AU, SOLAR_MASS, SOLAR_RADIUS } from './constants.js';
import { t } from './i18n.js';

export const YEAR = 365.25 * 86400;    // s
export const MYR = 1e6 * YEAR;         // s
export const L_SUN = 3.828e26;         // W
const STEFAN_BOLTZMANN = 5.670374419e-8;
// Sunlight at the Earth today (W/m²): the unit of a planet's sunlight
export const SOLAR_CONSTANT = L_SUN / (4 * Math.PI * AU ** 2);

// How strong the winds of giants are: Reimers' η, which sets how much mass a red giant loses
export const WINDS = [
    { neta: 0, label: 'None' },
    { neta: .25, label: 'Weak' },
    { neta: .5, label: 'Normal' },
    { neta: 1, label: 'Strong' },
    { neta: 2, label: 'Very strong' }
];
export const DEFAULT_WIND = 2;

// Slow motion: how much the star in focus may change in one frame before time is held back
const MAX_LOG_R = .04;
const MAX_LOG_L = .08;
const MAX_MASS_LOSS = .003;
const MIN_STEP = 1e-7;     // share of the time asked for that a frame takes at least
// The radius in bodies.json, which the model may miss, counts while the model's radius stays within this
// many e-folds of today's; beyond, the model's own radius takes over
const ANCHOR_FADE = 2;
// How far from today's temperature (in e-folds) the color in bodies.json gives way to the model's
const COLOR_FADE = .15;
// ms per frame for working out lives; a star whose life isn't worked out yet stays as it is
const BUILD_BUDGET = 8;

/**
 * The life of one star. `age` is in Myr today, `birthMass` in solar masses, `z` the metallicity.
 * While evolution is on, `state` is the star now: { age, kw, phase, mass, coreMass, lum, r, teff }
 * in solar units (r as drawn), with kw -1 before it is born.
 */
export class StarLife {
    constructor(star, { age, birthMass, z = SOLAR_Z }) {
        this.star = star;
        this.ageNow = age;
        this.birthMass = birthMass;
        this.z = Math.min(.03, Math.max(1e-4, z));
        // As bodies.json has it, for when evolution is turned off
        this.base = { mass: star.mass, radius: star.radius, color: star.color };
        this.track = null;
        this.scale = 1;          // stars heavier than the model follow its heaviest track, this much heavier
        this.state = null;
        this.kw = null;
        this.orbiters = [];      // [body, its periapsis today] for what orbits it
        this.k = 1;              // how much wider those orbits are than today
    }

    // Age in Myr, `elapsed` simulated seconds after the start
    ageAt(elapsed) {
        return this.ageNow + elapsed / MYR;
    }

    get born() {
        return this.state !== null && this.state.kw >= 0;
    }

    get alive() {
        return this.born && !isRemnant(this.state.kw);
    }

    // Heavier than the model goes: it follows the life of the heaviest star the model has
    get beyondModel() {
        return this.birthMass > MAX_MASS;
    }
}

export class Evolution {
    enabled = false;
    wind = DEFAULT_WIND;
    slowMotion = true;
    events = [];      // changes of type since they were last taken: { star, from, to }
    #models = new Map();
    #s0 = {};
    #s1 = {};

    // `bodies`: every body, stars with a `life` among them. The Sun's life is worked out first.
    constructor(bodies) {
        this.lives = bodies.filter(body => body.life).map(body => body.life)
            .sort((a, b) => (b.star.name === 'Sun') - (a.star.name === 'Sun'));
        // In one pass over the bodies: there are thousands, and hundreds of stars
        const orbiters = new Map(this.lives.map(life => [life.star, []]));
        for (const body of bodies) {
            if (body.orbit) orbiters.get(body.parent)?.push([body, body.orbit.a * (1 - body.orbit.e)]);
        }
        for (const life of this.lives) life.orbiters = orbiters.get(life.star);
    }

    get neta() {
        return WINDS[this.wind].neta;
    }

    model(z) {
        const key = `${z}|${this.neta}`;
        let model = this.#models.get(key);
        if (!model) {
            model = createModel(z, { neta: this.neta });
            this.#models.set(key, model);
        }
        return model;
    }

    // Have all lives been worked out?
    get ready() {
        return this.lives.every(life => life.track);
    }

    // Work out every life now rather than over the next frames
    buildAll() {
        for (const life of this.lives) if (!life.track) this.#build(life);
    }

    // Work out a star's life from birth to remnant, and what it means for today and its planets
    #build(life) {
        const track = this.model(life.z).evolve(Math.min(life.birthMass, MAX_MASS));
        life.track = track;
        life.scale = life.birthMass / track.initialMass;
        const now = track.at(Math.max(0, life.ageNow), {});
        life.massNow = now.mass * life.scale;
        life.rNow = now.r;
        life.anchor = Math.log(life.base.radius / SOLAR_RADIUS / now.r);
        life.teffNow = temperature(now.lum, life.base.radius / SOLAR_RADIUS);
        life.baseRgb = rgbOf(life.base.color);
        // How far out the star has swallowed things by each step of its life: its radius over the
        // widening of the orbits (r·M), at its largest so far
        const reach = new Float64Array(track.t.length);
        let most = 0;
        for (let i = 0; i < reach.length; i++) {
            const s = track.at(track.t[i], this.#s0);
            most = Math.max(most, this.#radius(life, s) * s.mass * life.scale / life.massNow);
            reach[i] = most;
        }
        life.reach = reach;
    }

    // The radius of the star in meters: the model's, except near today, where bodies.json counts
    #radius(life, s) {
        if (s.kw === 14) return s.r * life.scale * SOLAR_RADIUS;
        const w = Math.max(0, 1 - Math.abs(Math.log(s.r / life.rNow)) / ANCHOR_FADE);
        return s.r * Math.exp(life.anchor * w) * SOLAR_RADIUS;
    }

    // The color of a surface at `teff`: as in bodies.json near today's temperature, else the model's
    #color(life, teff) {
        const w = life.baseRgb ? Math.max(0, 1 - Math.abs(Math.log(teff / life.teffNow)) / COLOR_FADE) : 0;
        if (w === 1) return life.base.color;
        const model = colorOf(teff);
        if (w === 0) return model;
        const rgb = rgbOf(model).map((c, i) => Math.round(c + (life.baseRgb[i] - c) * w));
        return `#${rgb.map(c => c.toString(16).padStart(2, '0')).join('')}`;
    }

    setEnabled(on, elapsed) {
        this.enabled = on;
        if (on) this.apply(elapsed, { quiet: true });
        else this.restore();
    }

    // Stronger or weaker winds: every life is worked out again
    setWind(index, elapsed) {
        this.wind = Math.max(0, Math.min(WINDS.length - 1, index));
        for (const life of this.lives) life.track = null;
        if (this.enabled) this.apply(elapsed, { quiet: true });
    }

    /**
     * Put every star where its life is `elapsed` simulated seconds after the start. Changes of type go
     * to `events`, unless `quiet` (a jump in time rather than time passing).
     */
    apply(elapsed, { quiet = false } = {}) {
        const start = performance.now();
        let built = 0;
        for (const life of this.lives) {
            if (!life.track) {
                if (built > 0 && performance.now() - start > BUILD_BUDGET) continue;
                this.#build(life);
                built++;
            }
            const star = life.star;
            const age = life.ageAt(elapsed);
            if (age < 0) {
                star.gone = true;
                life.state = { age, kw: -1, phase: null, mass: 0, coreMass: 0, lum: 0, r: 0, teff: 0 };
                life.kw = -1;
                continue;
            }
            const s = life.track.at(age, {});
            s.phase = life.track.phaseAt(age);
            if (!quiet && life.kw !== null && life.kw !== s.kw) this.events.push({ star, from: life.kw, to: s.kw });
            life.kw = s.kw;
            const mass = s.kw === 15 ? 0 : s.mass * life.scale;
            const radius = this.#radius(life, s);
            s.mass = mass;
            s.coreMass *= life.scale;
            s.r = radius / SOLAR_RADIUS;
            s.teff = s.kw >= 14 ? 0 : temperature(s.lum, s.r);
            life.state = s;
            star.gone = s.kw === 15;
            star.mass = mass * SOLAR_MASS;
            star.radius = radius;
            star.color = this.#color(life, s.teff);

            // Orbits widen as the star loses mass slowly (a·M stays the same), and the star swallows
            // what comes within its reach
            const k = mass > 0 ? life.massNow / mass : 1;
            if (k !== life.k) {
                for (const [body] of life.orbiters) body.resizeOrbit(k);
                life.k = k;
            }
            const reach = Math.max(life.reach[life.track.index(age)], radius / k);
            for (const [body, periapsis] of life.orbiters) body.gone = periapsis <= reach;
        }
    }

    // Back to the stars and orbits of bodies.json
    restore() {
        for (const life of this.lives) {
            const star = life.star;
            Object.assign(star, life.base);
            star.gone = false;
            life.state = null;
            life.kw = null;
            if (life.k !== 1) for (const [body] of life.orbiters) body.resizeOrbit(1);
            life.k = 1;
            for (const [body] of life.orbiters) body.gone = false;
        }
        this.events.length = 0;
    }

    /**
     * Slow motion: how many of the `want` simulated seconds the next frame may take, so that the star of
     * `life` changes only a little per frame, and at most once its type. Fast changes then play out over
     * many frames rather than in a single one.
     */
    maxStep(life, elapsed, want) {
        if (!this.enabled || !this.slowMotion || !life?.track || !(want > 0)) return want;
        const track = life.track;
        const a = life.ageAt(elapsed);
        let d = want / MYR;
        const floor = d * MIN_STEP;
        // Stop at its birth
        if (a < 0) return a + d > 0 ? (1e-9 - a) * MYR : want;
        const phase = track.phaseAt(a);
        let limited = false;
        // Stop just past the next change of type; the frame after shows it
        if (a + d > phase.end) {
            d = Math.max(phase.end - a, 0) + 1e-9;
            limited = true;
        }
        const s0 = track.at(a, this.#s0);
        const loose = isRemnant(s0.kw) ? 3 : 1;
        for (let i = 0; i < 60 && d > floor; i++) {
            const t = Math.min(a + d, phase.end - 1e-9);
            if (t <= a) break;
            const s1 = track.at(t, this.#s1);
            const fast = Math.abs(Math.log(s1.r / s0.r)) > MAX_LOG_R * loose
                || Math.abs(Math.log(s1.lum / s0.lum)) > MAX_LOG_L * loose
                || Math.abs(s1.mass - s0.mass) > MAX_MASS_LOSS * s0.mass;
            if (!fast) break;
            d /= 2;
            limited = true;
        }
        return limited ? Math.max(d, floor) * MYR : want;
    }

    takeEvents() {
        const events = this.events;
        this.events = [];
        return events;
    }
}

// '#rrggbb' as [r, g, b], or null for other colors
function rgbOf(color) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
    return m ? m.slice(1).map(h => parseInt(h, 16)) : null;
}

// The star that `body` belongs to, as far as its light goes: itself, or what it orbits, with a life
export function hostStar(body) {
    for (let b = body; b; b = b.parent) if (b.life?.state) return b;
    return null;
}

// Light from `star` at `body`, in W/m²
export function irradiance(body, star) {
    const d = body.distanceTo(star);
    return d > 0 ? star.life.state.lum * L_SUN / (4 * Math.PI * d ** 2) : 0;
}

// Temperature (K) of a fast-spinning grey ball with albedo 0.3 in that light, without a greenhouse
export function equilibriumTemperature(flux, albedo = .3) {
    return (flux * (1 - albedo) / (4 * STEFAN_BOLTZMANN)) ** .25;
}

// Edges of the habitable zone around a star of luminosity `lum` L☉, in meters (Kasting et al. 1993)
export function habitableZone(lum) {
    return { inner: Math.sqrt(lum / 1.1) * AU, outer: Math.sqrt(lum / .53) * AU };
}

// What happened when a star changed type: { text, effect } with an effect of 'nebula', 'supernova' or
// null; the text is null for changes not worth telling
export function describeChange({ star, from, to }) {
    if (from === -1) return { text: t('{0:nom} is born', star), effect: null };
    if (to >= 13 && from < 13) {
        const text = to === 15 ? t('{0:nom} exploded and left nothing behind', star)
            : to === 13 ? t('{0:nom} exploded as a supernova: a neutron star is left', star)
                : t('{0:nom} exploded as a supernova and left a black hole', star);
        return { text, effect: 'supernova' };
    }
    if (to === 15) return { text: t('{0:nom} exploded and left nothing behind', star), effect: 'supernova' };
    if (isWhiteDwarf(to) && !isWhiteDwarf(from)) return { text: t('{0:nom} blew off its envelope: a white dwarf is left', star), effect: 'nebula' };
    const changes = {
        2: '{0:nom} has used up the hydrogen in its core',
        3: '{0:nom} is swelling into a red giant',
        4: '{0:nom} now fuses helium in its core',
        5: '{0:nom} swells up again: an asymptotic giant',
        6: '{0:nom} pulses and blows its envelope away',
        7: '{0:nom} has lost its hydrogen envelope: a Wolf-Rayet star'
    };
    return { text: changes[to] ? t(changes[to], star) : null, effect: null };
}

export { phaseName };
