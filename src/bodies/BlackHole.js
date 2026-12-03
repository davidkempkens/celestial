import { Body } from './Body.js';
import { asteroidBelt } from './Asteroid.js';
import { G, C, TAU } from '../constants.js';

const PARTICLES = 300;

/**
 * A black hole: its radius is the Schwarzschild radius of its mass.
 * Rings in `colors` form the event horizon, and particles swirl just outside it.
 */
export class BlackHole extends Body {
    constructor({ colors, random = Math.random, ...props }) {
        super(props);
        this.radius = 2 * G * this.mass / C ** 2;
        this.colors = colors;
        this.particles = asteroidBelt({
            count: PARTICLES,
            name: `Particle of ${this.name}`,
            type: 'Particle',
            parent: this,
            minRadius: this.radius * 8e-4,
            maxRadius: this.radius * 8e-3,
            minDistance: this.radius * 1.01,
            maxDistance: this.radius * 1.3,
            mass: 1e10,
            colors,
            tail: true,
            random
        });
    }

    // The particles reach out to 1.3 radii
    get extent() {
        return this.radius * 1.3;
    }

    update(dt) {
        super.update(dt);
        for (const particle of this.particles) particle.update(dt);
    }

    draw(view) {
        const r = this.radius * view.scale;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        if (!view.camera.isOnScreen(sx, sy, r * 1.4)) return;
        if (r < 1) {
            view.disc(this);
            return;
        }
        const ctx = view.ctx;
        this.colors.forEach((color, i) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(sx, sy, r * (1 - i * .01), 0, TAU);
            ctx.fill();
        });
        view.batch(() => {
            for (const particle of this.particles) particle.draw(view);
        });
    }
}
