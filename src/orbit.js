// Kepler orbits: an ellipse with the parent body in one focus.
// Positions come from solving Kepler's equation, so they are exact at any time step.
import { TAU } from './constants.js';

// Solve Kepler's equation M = E - e·sin(E) for the eccentric anomaly E
export function solveKepler(meanAnomaly, e) {
    let E = e > .8 ? Math.PI : meanAnomaly;
    for (let n = 0; n < 30; n++) {
        const step = (E - e * Math.sin(E) - meanAnomaly) / (1 - e * Math.cos(E));
        E -= step;
        if (Math.abs(step) < 1e-12) break;
    }
    return E;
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
