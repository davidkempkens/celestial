// Kepler orbits: an ellipse with the parent body in one focus.
// Positions come from solving Kepler's equation, so they are exact at any time step.
import { TAU } from './constants.js';

// Solve Kepler's equation M = E - e·sin(E) for the eccentric anomaly E, for any M.
// E is returned in the same turn as M (|E - M| ≤ e).
export function solveKepler(meanAnomaly, e) {
    // E - M repeats every turn, so solve for M in [-π, π] and add the turns back.
    // Newton's method from ±π (the side of the root) converges for any eccentricity below 1;
    // from M itself it can overshoot and wander off when the orbit is very stretched.
    const turns = Math.round(meanAnomaly / TAU) * TAU;
    const M = meanAnomaly - turns;
    let E = e > .8 ? Math.sign(M) * Math.PI : M;
    for (let n = 0; n < 30; n++) {
        const step = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        E -= step;
        if (Math.abs(step) < 1e-12) break;
    }
    return E + turns;
}

export class KeplerOrbit {
    /**
     * @param {number} periapsis Nearest distance to the parent (m); the order of the apsides doesn't matter
     * @param {number} apoapsis Farthest distance to the parent (m)
     * @param {number} mu Gravitational parameter G·(M + m) (m³/s²)
     */
    constructor(periapsis, apoapsis, mu) {
        const rp = Math.min(periapsis, apoapsis);
        const ra = Math.max(periapsis, apoapsis);
        this.mu = mu;
        this.a = (rp + ra) / 2;                     // semi-major axis
        this.e = (ra - rp) / (ra + rp);             // eccentricity
        this.b = this.a * Math.sqrt(1 - this.e ** 2); // semi-minor axis
        this.c = this.a * this.e;                   // distance from the center of the ellipse to the focus
        this.p = this.a * (1 - this.e ** 2);        // semi-latus rectum
        this.n = Math.sqrt(mu / this.a ** 3);       // mean motion (rad/s)
        this.base = null;                           // the orbit as made, once it was resized
    }

    // Resize the orbit to `k` times the one it was made with, as when the parent slowly loses mass and
    // a·M stays the same: the shape stays, the parent's pull goes down by k, and the mean motion by k².
    resize(k) {
        const base = this.base ??= { a: this.a, b: this.b, c: this.c, p: this.p, n: this.n, mu: this.mu };
        this.a = base.a * k;
        this.b = base.b * k;
        this.c = base.c * k;
        this.p = base.p * k;
        this.n = base.n / k ** 2;
        this.mu = base.mu / k;
    }

    get period() {
        return TAU / this.n;
    }

    // Distance to the parent at a true anomaly (0 = periapsis)
    radiusAt(trueAnomaly) {
        return this.p / (1 + this.e * Math.cos(trueAnomaly));
    }

    // Orbital speed at a distance (vis-viva equation)
    speedAt(r) {
        return Math.sqrt(this.mu * Math.max(0, 2 / r - 1 / this.a));
    }

    meanFromTrue(trueAnomaly) {
        const e = this.e;
        const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(trueAnomaly / 2), Math.sqrt(1 + e) * Math.cos(trueAnomaly / 2));
        return E - e * Math.sin(E);
    }

    trueFromMean(meanAnomaly) {
        const e = this.e;
        const E = solveKepler(meanAnomaly, e);
        return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    }
}
