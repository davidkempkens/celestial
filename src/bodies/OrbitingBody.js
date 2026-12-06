import { Body } from './Body.js';
import { KeplerOrbit } from '../orbit.js';
import { G, TAU, deg } from '../constants.js';

// Above this on-screen size an orbit is a straight line through the view, and too big to draw precisely
const MAX_ORBIT_PX = 2e6;

// The trail behind a body
const TRAIL_TURN = .85;          // how much of its orbit it covers
const TRAIL_WIDTH = [2, .75];    // px at the body and at the end
const TRAIL_STEPS = 40;          // arcs it is drawn with at full opacity; fainter ones need fewer to look smooth
const RING_ALPHA = .4;           // opacity of a trail that closed into a ring, relative to the trail at the body
const BLUR_TURNS = [1, 3];       // turns per real second at which a trail starts to close, and is a ring

/**
 * A body on a Kepler orbit around its parent: planets, dwarf planets, moons, satellites, asteroids.
 * Orbits are seen from the north, so bodies move counterclockwise unless they are retrograde.
 *
 * @param {number} props.periapsisAngle Screen angle of the periapsis
 * @param {number} props.meanAnomaly Where the body starts; without it, at `angle`
 * @param {number} props.motion Measured mean motion (rad/s), more exact than the one that follows from the masses
 */
export class OrbitingBody extends Body {
    constructor({ periapsis, apoapsis, periapsisAngle = 0, retrograde = false, meanAnomaly, motion, rings = false, ...props }) {
        super(props);
        this.orbit = new KeplerOrbit(periapsis, apoapsis, G * (this.parent.mass + this.mass));
        if (motion) this.orbit.n = motion;
        this.rings = rings;
        this.periapsisAngle = periapsisAngle;
        this.spin = retrograde ? 1 : -1;   // which way the screen angle goes
        this.startAnomaly = meanAnomaly ?? this.orbit.meanFromTrue(this.spin * (this.angle - periapsisAngle));
        this.seek(0);
    }

    get speed() {
        return this.orbit.speedAt(this.distance);
    }

    update(dt) {
        this.meanAnomaly = (this.meanAnomaly + this.orbit.n * dt) % TAU;
        const trueAnomaly = this.orbit.trueFromMean(this.meanAnomaly);
        this.angle = this.periapsisAngle + this.spin * trueAnomaly;
        this.distance = this.orbit.radiusAt(trueAnomaly);
        this.place();
    }

    seek(seconds) {
        this.meanAnomaly = this.startAnomaly;
        this.update(seconds);
    }

    // `k` times as wide as the orbit it was made with, from now on (see KeplerOrbit.resize)
    resizeOrbit(k) {
        this.orbit.resize(k);
    }

    // Angle of the body on its ellipse as canvas arcs count it: around the center from the periapsis,
    // as if it were a circle
    get ellipseAngle() {
        const { a, b, c } = this.orbit;
        const { distance } = this;
        const angle = this.angle - this.periapsisAngle;
        return Math.atan2(distance * Math.sin(angle) / b, (distance * Math.cos(angle) + c) / a);
    }

    // How far the trail has closed into a ring, 0 to 1. A body that circles many times a second would
    // otherwise make its trail flicker.
    trailBlur(timeSpeed) {
        const [from, to] = BLUR_TURNS;
        return Math.min(1, Math.max(0, (timeSpeed / this.orbit.period - from) / (to - from)));
    }

    // Draw the orbit as a trail behind the body that gets thinner and fades out
    drawOrbit(view, alpha = .8) {
        const { a, b, c } = this.orbit;
        const rx = a * view.scale;
        const ry = b * view.scale;
        if (rx < 2 || rx > MAX_ORBIT_PX) return;
        // The parent sits in the focus on the periapsis' side of the ellipse's center
        const cx = view.sx(this.parent.x - c * Math.cos(this.periapsisAngle));
        const cy = view.sy(this.parent.y - c * Math.sin(this.periapsisAngle));
        if (!view.camera.isRingOnScreen(cx, cy, ry - 1, rx + 1)) return;

        const blur = this.trailBlur(view.timeSpeed);
        const mix = (trail, ring) => trail + (ring - trail) * blur;
        const steps = blur === 1 ? 1 : Math.ceil(Math.min(alpha * alpha * TRAIL_STEPS, rx));
        const start = this.ellipseAngle;
        const step = -this.spin * mix(TRAIL_TURN, 1) * TAU / steps;   // backwards along the orbit
        const [wide, thin] = TRAIL_WIDTH;

        const ctx = view.ctx;
        ctx.strokeStyle = this.color;
        for (let i = 0; i < steps; i++) {
            const left = 1 - i / steps;
            ctx.globalAlpha = alpha * mix(left ** 1.2, RING_ALPHA);
            ctx.lineWidth = mix(thin + (wide - thin) * left, 1);
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, this.periapsisAngle, start + i * step, start + (i + 1) * step, step < 0);
            ctx.stroke();
        }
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
