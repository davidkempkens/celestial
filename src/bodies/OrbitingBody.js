import { Body } from './Body.js';
import { KeplerOrbit } from '../orbit.js';
import { G, TAU, deg } from '../constants.js';
import { formatShort } from '../format.js';
import { t } from '../i18n.js';

// Above this on-screen size an orbit is a straight line through the view, and too big to draw precisely
const MAX_ORBIT_PX = 2e6;

// The trail behind a body
const TRAIL_TURN = .85;          // how much of its orbit it covers
const TRAIL_WIDTH = [2, .75];    // px at the body and at the end
const TRAIL_STEPS = 40;          // arcs it is drawn with at full opacity; fainter ones need fewer to look smooth
const RING_ALPHA = .4;           // opacity of a trail that closed into a ring, relative to the trail at the body
const BLUR_TURNS = [1, 3];       // turns per real second at which a trail starts to close, and is a ring

// A body that goes round faster than the eye can follow is drawn as motion instead of a point (drawMotion)
const SHUTTER = 1 / 12;          // real seconds of its way it is smeared over, as by a camera's shutter
const MIN_STREAK = 3;            // px the smear must be long to be drawn, rather than the body as a dot
const SMEAR = [3, 10];           // turns per real second at which it starts to dissolve into its orbit, and has
const STREAK_STEPS = 12;         // arcs the smear is drawn with, fading toward its tail
const MIN_SMEAR_ORBIT = 8;       // px: smaller orbits stay a dot that circles its parent
const FLOW = [24, 160];          // px per real second the dashes along a dissolved orbit run at: slowest, fastest
const FLOW_DECADES = 2;          // ...at SMEAR[1] and at 10² times that
const DASH = [7, 9];             // px of dash and gap
const LABEL_ANGLE = deg(-90);    // where on a dissolved orbit its name stays (the top, where orbits are
                                 // farthest apart), rather than jumping about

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

    // Turns per real second at the current speed of time
    turnsPerSecond(view) {
        return view.timeSpeed / this.orbit.period;
    }

    // The ellipse of the orbit on screen: { cx, cy, rx, ry }
    screenEllipse(view) {
        const { a, b, c } = this.orbit;
        // The parent sits in the focus on the periapsis' side of the ellipse's center
        return {
            cx: view.sx(this.parent.x - c * Math.cos(this.periapsisAngle)),
            cy: view.sy(this.parent.y - c * Math.sin(this.periapsisAngle)),
            rx: a * view.scale,
            ry: b * view.scale
        };
    }

    // How far the body has dissolved into its orbit, 0 to 1: it goes round so often per frame that a point
    // would only jump about. The body the view is centered on stays a point, since the view moves with it.
    smear(view) {
        if (view.camera.centered === this) return 0;
        const rx = this.orbit.a * view.scale;
        if (rx < MIN_SMEAR_ORBIT || rx > MAX_ORBIT_PX) return 0;
        const [from, to] = SMEAR;
        return Math.min(1, Math.max(0, (this.turnsPerSecond(view) - from) / (to - from)));
    }

    // Where its name goes while it has dissolved into its orbit, with how fast it goes round; null when
    // it is a point
    labelAnchor(view) {
        if (this.smear(view) < .5) return null;
        const { cx, cy, rx, ry } = this.screenEllipse(view);
        const cos = Math.cos(this.periapsisAngle);
        const sin = Math.sin(this.periapsisAngle);
        const ex = rx * Math.cos(LABEL_ANGLE - this.periapsisAngle);
        const ey = ry * Math.sin(LABEL_ANGLE - this.periapsisAngle);
        const turns = Number(this.turnsPerSecond(view).toPrecision(2));
        return {
            x: cx + ex * cos - ey * sin,
            y: cy + ex * sin + ey * cos,
            rate: t('{0} orbits a second', turns < 1000 ? turns : formatShort(turns))
        };
    }

    // How far the trail has closed into a ring, 0 to 1. A body that circles many times a second would
    // otherwise make its trail flicker.
    trailBlur(timeSpeed) {
        const [from, to] = BLUR_TURNS;
        return Math.min(1, Math.max(0, (timeSpeed / this.orbit.period - from) / (to - from)));
    }

    // Draw the orbit as a trail behind the body that gets thinner and fades out
    drawOrbit(view, alpha = .8) {
        const { cx, cy, rx, ry } = this.screenEllipse(view);
        if (rx < 2 || rx > MAX_ORBIT_PX) return;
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
        if (this.drawMotion(view)) return;
        if (this.rings) this.drawRings(view, false);
        view.disc(this);
        if (this.rings) this.drawRings(view, true);
    }

    /**
     * A body too fast to follow by eye, drawn as its motion; false if it is drawn as a point after all.
     * - Smeared along its orbit over SHUTTER, fading toward the tail: the faster, the longer.
     * - Faster than SMEAR[0] turns a second, it dissolves into its orbit: a band in its color with dashes
     *   that run the way it goes, quicker the faster it is (FLOW), and its name says how often it goes round
     *   (labelAnchor).
     */
    drawMotion(view) {
        const turns = this.turnsPerSecond(view);
        if (!(turns > 0) || view.camera.centered === this) return false;
        const { cx, cy, rx, ry } = this.screenEllipse(view);
        if (rx < MIN_SMEAR_ORBIT || rx > MAX_ORBIT_PX) return false;
        const arc = Math.min(TAU, TAU * turns * SHUTTER);
        if (arc * (rx + ry) / 2 < MIN_STREAK) return false;
        if (!view.camera.isRingOnScreen(cx, cy, ry - 8, rx + 8)) return true;

        const smear = this.smear(view);
        const ctx = view.ctx;
        const width = Math.min(6, Math.max(2.5, 2 * this.radius * view.scale));
        const back = this.spin < 0;   // counterclockwise on screen: canvas arcs drawn the other way
        ctx.strokeStyle = this.color;
        ctx.lineCap = 'round';
        if (smear < 1) {
            const start = this.ellipseAngle;
            const step = -this.spin * arc / STREAK_STEPS;
            ctx.lineWidth = width;
            for (let i = 0; i < STREAK_STEPS; i++) {
                ctx.globalAlpha = (1 - smear) * (1 - i / STREAK_STEPS) ** 1.5;
                ctx.beginPath();
                ctx.ellipse(cx, cy, rx, ry, this.periapsisAngle, start + i * step, start + (i + 1) * step, step < 0);
                ctx.stroke();
            }
            ctx.globalAlpha = 1 - smear;
            view.disc(this, width / 2);
        }
        if (smear > 0) {
            const [slow, fast] = FLOW;
            const speed = slow + (fast - slow) * Math.min(1, Math.max(0, Math.log10(turns / SMEAR[1]) / FLOW_DECADES));
            this.flow = ((this.flow ?? 0) + speed * view.frameSeconds) % (DASH[0] + DASH[1]);
            ctx.lineWidth = width;
            ctx.globalAlpha = .3 * smear;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, this.periapsisAngle, 0, TAU);
            ctx.stroke();
            ctx.setLineDash(DASH);
            ctx.lineDashOffset = -this.flow;
            ctx.globalAlpha = .85 * smear;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, this.periapsisAngle, 0, back ? -TAU : TAU, back);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.lineDashOffset = 0;
        }
        ctx.globalAlpha = 1;
        ctx.lineCap = 'butt';
        return true;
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
