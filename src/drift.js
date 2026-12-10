/**
 * How a star near the Sun moves relative to it.
 *
 * Over thousands of years a star goes in a straight line at the speed it is measured to have. Over
 * millions, it and the Sun both go around the center of the Milky Way, and so around each other. In a
 * frame that turns with the galaxy, their difference follows Hill's equations, the epicycle
 * approximation: a star farther out lags behind (the Oort constants A and B), swings in and out around
 * that (KAPPA), and bobs up and down through the disc (NU). That holds within a few thousand light-years
 * of the Sun. The frame turns with the Sun around the galaxy, so the center of the Milky Way stays where
 * the map draws it.
 *
 * Positions and velocities are in ecliptic coordinates, x to the vernal equinox and z to the north of
 * the ecliptic, in m and m/s.
 */
const KPC = 3.0857e19;                      // m
const PER_SECOND = 1e3 / KPC;               // 1 km/s per kpc, in 1/s
const A = 15.3 * PER_SECOND;                // Oort constants (Bovy 2017)
const B = -11.9 * PER_SECOND;
const OMEGA = A - B;                        // how fast the galaxy turns at the Sun
const KAPPA = Math.sqrt(-4 * B * OMEGA);    // swinging in and out: once in about 170 million years
const NU = 73.5 * PER_SECOND;               // up and down: 0.1 M☉ per cubic parsec, once in about 84 million years

const OBLIQUITY = 23.4392911 * Math.PI / 180;

// A direction given in right ascension and declination (degrees), in ecliptic coordinates
function ecliptic(ra, dec) {
    const a = ra * Math.PI / 180;
    const d = dec * Math.PI / 180;
    const [x, y, z] = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
    return [x, y * Math.cos(OBLIQUITY) + z * Math.sin(OBLIQUITY), -y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY)];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => a.map(c => c / Math.hypot(...a));

// The galaxy's axes (J2000): toward its center, and its north pole
const NORTH = ecliptic(192.85948, 27.12825);
export const GALACTIC_NORTH = NORTH;
const CENTER = unit(ecliptic(266.40499, -28.93617).map((c, i) => c - dot(ecliptic(266.40499, -28.93617), NORTH) * NORTH[i]));
// The turning frame: X away from the center, Y the way the galaxy turns, Z = X × Y (to the galaxy's south)
const X = CENTER.map(c => -c);
const Y = cross(NORTH, CENTER);
const Z = NORTH.map(c => -c);

const toFrame = v => [dot(v, X), dot(v, Y), dot(v, Z)];
const fromFrame = ([x, y, z]) => [0, 1, 2].map(i => x * X[i] + y * Y[i] + z * Z[i]);

export class Drift {
    // `position` (m) and `velocity` (m/s) relative to the Sun now, in ecliptic coordinates
    constructor(position, velocity) {
        const [x, y, z] = toFrame(position);
        const v = toFrame(velocity);
        // Seen from the turning frame, which turns about Z: v − Ω × r
        const vx = v[0] + OMEGA * y;
        const vy = v[1] - OMEGA * x;
        this.start = { x, y, z, vx, vy, vz: v[2] };
        this.c = vy + 2 * OMEGA * x;                  // kept: the star's angular momentum around the galaxy, relative to the Sun's
        this.center = 2 * OMEGA * this.c / KAPPA ** 2; // the guiding center it swings around, how far out
    }

    // Where it is `t` seconds from now (m)
    at(t) {
        const { x, y, z, vx, vz } = this.start;
        const cos = Math.cos(KAPPA * t);
        const sin = Math.sin(KAPPA * t);
        const out = this.center + (x - this.center) * cos + vx / KAPPA * sin;
        const along = y + this.c * t - 2 * OMEGA * (this.center * t + (x - this.center) * sin / KAPPA + vx * (1 - cos) / KAPPA ** 2);
        const up = z * Math.cos(NU * t) + vz / NU * Math.sin(NU * t);
        return fromFrame([out, along, up]);
    }

    // How it moves `t` seconds from now (m/s), seen from the turning frame
    velocityAt(t) {
        const { x, z, vx, vz } = this.start;
        const cos = Math.cos(KAPPA * t);
        const sin = Math.sin(KAPPA * t);
        const out = this.center + (x - this.center) * cos + vx / KAPPA * sin;
        return fromFrame([
            -(x - this.center) * KAPPA * sin + vx * cos,
            this.c - 2 * OMEGA * out,
            -z * NU * Math.sin(NU * t) + vz * Math.cos(NU * t)
        ]);
    }

    /**
     * When it is nearest the Sun, within `span` seconds of `t`: { time (s from now), distance (m) }.
     * The straight line from `t` gives a first guess, and the curve is searched around it.
     */
    closest(t, span) {
        const r = this.at(t);
        const v = this.velocityAt(t);
        const guess = t - dot(r, v) / Math.max(dot(v, v), 1e-30);
        let lo = Math.max(t - span, guess - span / 10);
        let hi = Math.min(t + span, guess + span / 10);
        if (lo > hi) [lo, hi] = [t - span, t + span];
        const distance = time => Math.hypot(...this.at(time));
        // Golden-section search
        const g = (Math.sqrt(5) - 1) / 2;
        let a = hi - g * (hi - lo);
        let b = lo + g * (hi - lo);
        for (let i = 0; i < 80; i++) {
            if (distance(a) < distance(b)) {
                hi = b;
                b = a;
                a = hi - g * (hi - lo);
            } else {
                lo = a;
                a = b;
                b = lo + g * (hi - lo);
            }
        }
        const time = (lo + hi) / 2;
        return { time, distance: distance(time) };
    }
}
