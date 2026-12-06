import { OrbitingBody } from './OrbitingBody.js';
import { TAU } from '../constants.js';

/**
 * A small decorative body: asteroids and stars in galaxies.
 * It grows when the pointer is near it, but can't be followed.
 *
 * There are thousands of these and most are off screen, so update() only advances the mean
 * anomaly. Kepler's equation is solved when something reads the position (x, y, angle, distance),
 * at most once per update.
 */
export class Asteroid extends OrbitingBody {
    update(dt) {
        this.meanAnomaly = (this.meanAnomaly + this.orbit.n * dt) % TAU;
        this._stale = true;
    }

    // Work out the position for the current mean anomaly, if it isn't yet
    sync() {
        if (!this._stale) return;
        this._stale = false;
        super.update(0);
    }

    get x() { this.sync(); return this._x; }
    set x(value) { this._x = value; }
    get y() { this.sync(); return this._y; }
    set y(value) { this._y = value; }
    get angle() { this.sync(); return this._angle; }
    set angle(value) { this._angle = value; }
    get distance() { this.sync(); return this._distance; }
    set distance(value) { this._distance = value; }

    resizeOrbit(k) {
        super.resizeOrbit(k);
        this._stale = true;
    }

    // Radius on screen (px)
    screenRadius(view) {
        return this.radius * view.scale;
    }

    // Could the body be on screen, `margin` px included? Answered from its orbit, without solving it.
    mayBeOnScreen(view, margin) {
        const { a, e } = this.orbit;
        const parent = this.parent;
        return view.camera.isRingOnScreen(view.sx(parent.x), view.sy(parent.y), a * (1 - e) * view.scale - margin, a * (1 + e) * view.scale + margin);
    }

    draw(view) {
        if (this.gone || this.parent.gone) return;
        let r = this.screenRadius(view);
        if (!this.mayBeOnScreen(view, r * 2 + 1)) return;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        if (!view.camera.isOnScreen(sx, sy, r * 2 + 1)) return;
        if (view.isNearPointer(sx, sy, r)) r *= 2;
        view.fillCircle(sx, sy, Math.max(r, .6), this.color);
    }
}

const MAX_STAR = 2.5;   // px: galaxy stars stay points of light however far you zoom in

// A star in a galaxy, with a soft glow
export class GalaxyStar extends Asteroid {
    screenRadius(view) {
        return Math.min(super.screenRadius(view), MAX_STAR);
    }

    draw(view) {
        const r = this.screenRadius(view);
        const glow = r * 8;
        if (!this.mayBeOnScreen(view, glow)) return;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        if (r > .2 && view.camera.isOnScreen(sx, sy, glow)) view.glow(sx, sy, glow, this.color, .3);
        super.draw(view);
    }
}

/**
 * Create `count` asteroids on random orbits around `parent`.
 * Radii are scaled up so the belts stay visible.
 */
export function asteroidBelt({ count, name, parent, minRadius, maxRadius, minDistance, maxDistance, mass, colors, type = 'Asteroid', BodyClass = Asteroid, random = Math.random }) {
    const between = (min, max) => min + random() * (max - min);
    return Array.from({ length: count }, (_, i) => new BodyClass({
        name: `${i}. ${name}`,
        type,
        parent,
        radius: between(minRadius, maxRadius),
        periapsis: between(minDistance, maxDistance),
        apoapsis: between(minDistance, maxDistance),
        angle: random() * TAU,
        mass,
        color: colors[Math.floor(random() * colors.length)]
    }));
}
