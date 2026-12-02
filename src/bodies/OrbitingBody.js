import { Body } from './Body.js';
import { KeplerOrbit } from '../orbit.js';
import { G, TAU, deg } from '../constants.js';

// Above this on-screen size an orbit is a straight line through the view, and too big to draw precisely
const MAX_ORBIT_PX = 2e6;

/**
 * A body on a Kepler orbit around its parent: planets, dwarf planets, moons, satellites, asteroids.
 * The periapsis points right on screen; bodies move counterclockwise.
 */
export class OrbitingBody extends Body {
    constructor({ periapsis, apoapsis, rings = false, ...props }) {
        super(props);
        this.orbit = new KeplerOrbit(periapsis, apoapsis, G * (this.parent.mass + this.mass));
        this.rings = rings;
        // The screen angle runs opposite to the true anomaly, so bodies go counterclockwise
        this.meanAnomaly = this.orbit.meanFromTrue(-this.angle);
        this.update(0);
    }

    get speed() {
        return this.orbit.speedAt(this.distance);
    }

    update(dt) {
        this.meanAnomaly = (this.meanAnomaly + this.orbit.n * dt) % TAU;
        const trueAnomaly = this.orbit.trueFromMean(this.meanAnomaly);
        this.angle = -trueAnomaly;
        this.distance = this.orbit.radiusAt(trueAnomaly);
        this.place();
    }

    drawOrbit(view, alpha = .35) {
        const { a, b, c } = this.orbit;
        const rx = a * view.scale;
        if (rx < 2 || rx > MAX_ORBIT_PX) return;
        // The parent sits in the focus to the right of the ellipse's center
        const cx = view.sx(this.parent.x - c);
        const cy = view.sy(this.parent.y);
        if (!view.camera.isOnScreen(cx, cy, rx)) return;

        const ctx = view.ctx;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, b * view.scale, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
    }

    draw(view) {
        if (this.rings) this.drawRings(view, false);
        view.disc(this);
        if (this.rings) this.drawRings(view, true);
    }

    // Tilted rings in two halves: the back half behind the planet, the front half over it
    drawRings(view, front) {
        const r = this.radius * view.scale;
        if (r < 1) return;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        const rx = r * .5;
        const ry = r * 2.5;
        const tilt = deg(80);
        const start = front ? deg(270) : deg(90);
        const end = front ? deg(90) : deg(270);
        const ctx = view.ctx;

        ctx.lineWidth = Math.max(.5, r * .01);
        ctx.strokeStyle = 'rgba(89, 89, 89, .5)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, tilt, start, end);
        ctx.stroke();

        const bands = [[.9, 'rgba(89, 89, 89, .5)'], [.65, 'rgba(166, 155, 141, .5)'], [.45, 'rgba(5, 10, 16, .2)']];
        for (const [size, color] of bands) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.ellipse(sx, sy, rx * size, ry * size, tilt, start, end);
            ctx.fill();
        }
    }
}
