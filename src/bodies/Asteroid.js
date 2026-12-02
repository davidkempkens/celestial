import { OrbitingBody } from './OrbitingBody.js';
import { TAU, deg } from '../constants.js';

/**
 * A small decorative body: asteroids, particles around black holes and stars in galaxies.
 * It grows when the pointer is near it, but can't be followed.
 */
export class Asteroid extends OrbitingBody {
    constructor({ tail = false, ...props }) {
        super(props);
        this.tail = tail;
    }

    // Radius on screen (px)
    screenRadius(view) {
        return this.radius * view.scale;
    }

    draw(view) {
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        let r = this.screenRadius(view);
        if (!view.camera.isOnScreen(sx, sy, r * 2 + 1)) return;
        if (view.isNearPointer(sx, sy, r)) r *= 2;
        if (this.tail) this.drawTail(view, r);
        view.fillCircle(sx, sy, Math.max(r, .6), this.color);
    }

    // A short streak behind the body along its orbit
    drawTail(view, width) {
        const { a, b, c } = this.orbit;
        const ctx = view.ctx;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = Math.max(width, .5);
        ctx.beginPath();
        ctx.ellipse(view.sx(this.parent.x - c), view.sy(this.parent.y), a * view.scale, b * view.scale, 0, this.angle, this.angle + deg(10));
        ctx.stroke();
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
export function asteroidBelt({ count, name, parent, minRadius, maxRadius, minDistance, maxDistance, mass, colors, type = 'Asteroid', tail = false, BodyClass = Asteroid, random = Math.random }) {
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
        color: colors[Math.floor(random() * colors.length)],
        tail
    }));
}
