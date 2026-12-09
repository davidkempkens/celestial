// Writes the stars of tools/stars.csv into data/bodies.json: `node tools/stars.mjs` (npm run stars).
//
// stars.csv is the list to edit. Each row is a star with real values:
// - name, aka (other names, for the search), group (such as a cluster)
// - center: empty for a star on its own, which sits `distance` light-years from the Sun in the
//   direction of `ra` (hours) and `dec` (degrees); or the star it belongs to, which it is `distance` AU from
// - constellation (empty: that of the star it belongs to), spectral (type), radius (R☉), mass (M☉ today),
//   temperature (K)
// - age (Myr), birthMass (M☉), metallicity (Z): for stellar evolution; empty is worked out or the default
//
// From these it works out:
// - phi, the angle on screen. The map is seen from the north of the Earth's orbit with the vernal equinox
//   to the right, so a star is drawn in the direction of its ecliptic longitude (its screen angle is the
//   negative of it), at its real distance. Stars of a system are spread around the one they belong to.
// - color, from the temperature, as stellar evolution colors stars (colorOf in src/stellar.js)
// - age, where the row leaves it empty: when the model of the star (src/stellar.js) is as big as `radius`,
//   or as near to it as it gets. Of the ages that fit about as well, the one nearest a typical age for
//   the disc of the Milky Way. evolution.test.js checks that every star fits.
//
// The other entries of bodies.json stay as they are, text and all; the stars replace the ones there
// (all but the Sun), where the first of them was.
import { readFileSync, writeFileSync } from 'node:fs';
import { colorOf, createModel, MAX_MASS, SOLAR_Z } from '../src/stellar.js';
import { DEFAULT_WIND, WINDS } from '../src/evolution.js';

const CSV = new URL('./stars.csv', import.meta.url);
const DATA = new URL('../data/bodies.json', import.meta.url);

const OBLIQUITY = 23.4392911;     // degrees, J2000
const AU_PER_LY = 63241.077;
const TYPICAL_AGE = 5000;         // Myr: a middle-aged star of the disc, for stars whose size doesn't say
const GOLDEN_ANGLE = 137.508;     // degrees between the stars of a system around the one they belong to
const FIT = Math.log(1.1);        // a model this close to the radius fits
const GIVEN_FIT = Math.log(1.9);  // an age in stars.csv is kept if the model is this close at it,
const BEYOND_FIT = Math.log(2.4); // or this close for stars heavier than the model, which follow its heaviest

const rad = degrees => degrees * Math.PI / 180;
const round = (value, digits) => Number(value.toPrecision(digits));

// Ecliptic longitude in degrees from right ascension (hours) and declination (degrees)
export function eclipticLongitude(ra, dec) {
    const a = rad(ra * 15);
    const d = rad(dec);
    const e = rad(OBLIQUITY);
    const lambda = Math.atan2(Math.sin(a) * Math.cos(e) + Math.tan(d) * Math.sin(e), Math.cos(a)) * 180 / Math.PI;
    return (lambda + 360) % 360;
}

// Rows of a CSV file with a header, as objects; fields may be quoted
export function parseCsv(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') field += text[++i];
            else if (c === '"') quoted = false;
            else field += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
        else if (c !== '\r') field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    const [head, ...body] = rows;
    return body.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((key, i) => [key, r[i] ?? ''])));
}

const number = value => (value === '' ? undefined : Number(value));

// How far the model is from the radius, in e-folds, at `age`
function misfit(track, age, radius) {
    const r = track.at(age).r;
    return r > 0 ? Math.abs(Math.log(r / radius)) : Infinity;
}

/**
 * The age (Myr) at which the model of a star is as big as `radius`: { age, misfit, kept }.
 * `given` is kept if it fits well enough.
 */
export function fitAge({ radius, birthMass, z = SOLAR_Z, given }) {
    const model = createModel(z, { neta: WINDS[DEFAULT_WIND].neta });
    const track = model.evolve(Math.min(birthMass, MAX_MASS));
    const keep = birthMass > MAX_MASS ? BEYOND_FIT : GIVEN_FIT;
    if (given !== undefined && misfit(track, given, radius) < keep) return { age: given, misfit: misfit(track, given, radius), kept: true, track };
    // The steps of the track, and between them, up to its end or the age of the universe
    const end = Math.min(Number.isFinite(track.lifetime) ? track.lifetime * 1.5 + 2000 : 13000, 13000);
    const ages = new Set();
    for (const t of track.t) if (t > 0 && t <= end) ages.add(t);
    for (let i = 1; i <= 2000; i++) ages.add(end * (i / 2000) ** 2);
    // Rounded as written, and only where it holds for a little while: near a quick change, such as the
    // tip of the red giant branch, a little later is a very different star
    const tries = [...ages].map(age => {
        const rounded = round(age, 5);
        return { age: rounded, misfit: Math.max(...[1, 1.0001, .9999].map(k => misfit(track, rounded * k, radius))) };
    });
    const best = Math.min(...tries.map(t => t.misfit));
    const good = tries.filter(t => t.misfit <= Math.max(FIT, best + .02));
    const prefer = given ?? Math.min(TYPICAL_AGE, Number.isFinite(track.lifetime) ? track.lifetime * .5 : TYPICAL_AGE);
    good.sort((a, b) => Math.abs(Math.log(a.age / prefer)) - Math.abs(Math.log(b.age / prefer)));
    return { ...good[0], kept: false, track };
}


// The bodies.json entries for the rows of stars.csv
export function starEntries(rows, { log = () => {} } = {}) {
    const phis = new Map();
    const members = new Map();
    const constellations = new Map();   // a star of a system is seen where the one it belongs to is
    return rows.map(row => {
        const radius = number(row.radius);
        const mass = number(row.mass);
        const birthMass = number(row.birthMass);
        const z = number(row.metallicity);
        let phi;
        let distance;
        if (row.center) {
            const index = (members.get(row.center) ?? 0) + 1;
            members.set(row.center, index);
            phi = round((phis.get(row.center) + 90 + GOLDEN_ANGLE * (index - 1)) % 360, 5);
            distance = round(number(row.distance) / AU_PER_LY, 6);
        } else {
            phi = round((360 - eclipticLongitude(number(row.ra), number(row.dec))) % 360, 5);
            distance = number(row.distance);
        }
        phis.set(row.name, phi);
        const constellation = row.constellation || constellations.get(row.center);
        constellations.set(row.name, constellation);
        const fit = fitAge({ radius, birthMass: birthMass ?? mass, z, given: number(row.age) });
        const age = fit.age;
        if (fit.misfit > Math.log(1.5)) log(`${row.name}: the model is ${Math.exp(fit.misfit).toFixed(2)}× off at ${age} Myr`);
        if (!fit.kept && row.age) log(`${row.name}: age ${row.age} Myr doesn't fit, ${age} Myr does`);
        const entry = {
            name: row.name,
            center: row.center || 'Center',
            radius,
            distance,
            velocity: 0,
            mass,
            age
        };
        if (birthMass !== undefined) entry.birthMass = birthMass;
        if (z !== undefined) entry.metallicity = z;
        entry.temperature = number(row.temperature);
        entry.color = colorOf(entry.temperature);
        entry.type = 'Star';
        entry.phi = phi;
        if (constellation) entry.constellation = constellation;
        if (row.spectral) entry.spectral = row.spectral;
        if (row.aka) entry.aka = row.aka;
        if (row.group) entry.group = row.group;
        return entry;
    });
}

// The top-level entries of a JSON array as their own text, so entries that don't change keep it
function splitArray(text) {
    const parts = [];
    let depth = 0, start = -1, inString = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inString) {
            if (c === '\\') i++;
            else if (c === '"') inString = false;
        } else if (c === '"') inString = true;
        else if (c === '{') {
            if (depth === 1) start = i;
            depth++;
        } else if (c === '[') depth++;
        else if (c === '}' || c === ']') {
            depth--;
            if (c === '}' && depth === 1) parts.push(text.slice(start, i + 1));
        }
    }
    return parts;
}

const indent = text => text.split('\n').map(line => `  ${line}`).join('\n');

function main() {
    const rows = parseCsv(readFileSync(CSV, 'utf8'));
    const stars = starEntries(rows, { log: message => console.log(message) });
    const parts = splitArray(readFileSync(DATA, 'utf8'));
    const out = [];
    let placed = false;
    for (const part of parts) {
        const entry = JSON.parse(part);
        if (entry.type === 'Star' && entry.name !== 'Sun') {
            if (!placed) out.push(...stars.map(star => indent(JSON.stringify(star, null, 2))));
            placed = true;
        } else {
            out.push(`  ${part}`);
        }
    }
    if (!placed) throw new Error('bodies.json has no stars but the Sun: where should they go?');
    writeFileSync(DATA, `[\n${out.join(',\n')}\n]\n`);
    console.log(`${stars.length} stars written to data/bodies.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
