// A smooth camera move from one view to another. Where the two are far apart it zooms out, moves
// across and zooms back in, on the path that looks smoothest at every zoom level:
// J. J. van Wijk and W. A. A. Nuij, "Smooth and efficient zooming and panning" (2003).

const RHO = Math.SQRT2;     // how far out the path zooms; van Wijk and Nuij found about √2 looks best
const MIN_SECONDS = .5;
const MAX_SECONDS = 3;
const SKIP_SECONDS = .25;   // a skipped flight lands about this soon
const SKIP_RAMP = .06;      // s: how quickly a skipped flight speeds up, so it doesn't jolt

/**
 * The path between a view w0 meters wide and one w1 meters wide, with centers `distance` meters apart.
 * at(s), for s from 0 to `length`, gives the view's width there and how much of the distance is
 * covered: as `done` from the start and as `left` to the end. Each is precise near its own end,
 * so both ends can be reached without jitter even when the distance dwarfs the view.
 */
export function zoomPath(w0, w1, distance) {
    if (!(distance > 1e-9 * Math.max(w0, w1))) {
        // Only zooming: the width changes exponentially
        const k = Math.log(w1 / w0) / RHO;
        const length = Math.abs(k);
        return {
            length,
            at(s) {
                const f = length === 0 ? 1 : s / length;
                return { w: w0 * Math.exp(Math.sign(k) * RHO * s), done: f, left: 1 - f };
            }
        };
    }
    const rho2 = RHO * RHO;
    const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * distance * distance) / (2 * w0 * rho2 * distance);
    const b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * distance * distance) / (2 * w1 * rho2 * distance);
    // The paper's r = ln(√(b² + 1) − b), written as −asinh(b) to avoid cancellation for large b
    const r0 = -Math.asinh(b0);
    const r1 = -Math.asinh(b1);
    const length = (r1 - r0) / RHO;
    return {
        length,
        at(s) {
            const c = Math.cosh(r0 + RHO * s);
            return {
                w: w0 * Math.cosh(r0) / c,
                done: w0 / (rho2 * distance) * Math.sinh(RHO * s) / c,
                left: w1 / (rho2 * distance) * Math.sinh(RHO * (length - s)) / c
            };
        }
    };
}

// Multipliers the camera speed setting offers; the default makes flights a bit quicker than 1×
export const FLIGHT_SPEEDS = [.25, .5, .75, 1, 1.5, 2, 3, 4];
export const DEFAULT_FLIGHT_SPEED = 1.5;

// How long a flight along a path of `length` takes at 1× speed: longer paths take longer, but not
// much longer. At `speed` it takes 1/speed of that.
export function flightSeconds(length, speed = 1) {
    if (!(length > 1e-3)) return 0;
    return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, .25 + .45 * Math.sqrt(length))) / speed;
}

const easeInOut = t => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export class Flight {
    t = 0;              // progress in time, from 0 to 1
    #speed;             // t per second
    #skipSpeed = 0;     // t per second a skipped flight speeds up to

    /**
     * `from` and `to` are { anchor, scale }: an anchor is anything with x and y in meters, such as a
     * body, which may keep moving during the flight, or a fixed point. `size` is the viewport's
     * larger side in px. `speed` multiplies how fast it goes.
     */
    constructor(from, to, size, speed = 1) {
        this.from = from;
        this.to = to;
        this.size = size;
        const distance = Math.hypot(to.anchor.x - from.anchor.x, to.anchor.y - from.anchor.y);
        this.path = zoomPath(size / from.scale, size / to.scale, distance);
        this.duration = flightSeconds(this.path.length, speed);
        this.#speed = this.duration > 0 ? 1 / this.duration : 0;
        if (this.duration === 0) this.t = 1;
    }

    get done() {
        return this.t >= 1;
    }

    get skipped() {
        return this.#skipSpeed > 0;
    }

    // Speed up so the rest of the flight takes about SKIP_SECONDS
    skip() {
        if (this.done || this.skipped) return;
        this.#skipSpeed = Math.max(this.#speed, (1 - this.t) / SKIP_SECONDS);
    }

    step(seconds) {
        if (this.skipped) this.#speed += (this.#skipSpeed - this.#speed) * (1 - Math.exp(-seconds / SKIP_RAMP));
        this.t = Math.min(1, this.t + this.#speed * seconds);
    }

    // Where the camera is now: { x, y, scale }
    view() {
        const a = this.from.anchor;
        const b = this.to.anchor;
        if (this.done) return { x: b.x, y: b.y, scale: this.to.scale };
        const { w, done, left } = this.path.at(this.path.length * easeInOut(this.t));
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        // Measure from the nearer end, where the view is small and precision matters
        const nearStart = done <= left;
        return {
            x: nearStart ? a.x + dx * done : b.x - dx * left,
            y: nearStart ? a.y + dy * done : b.y - dy * left,
            scale: this.size / w
        };
    }
}
