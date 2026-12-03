import { Body } from './Body.js';
import { GalaxyStar, asteroidBelt } from './Asteroid.js';
import { SOLAR_MASS, TAU } from '../constants.js';

const STAR_COLORS = ['#FFF', '#F2D6BD', '#8FCBD9', '#F2AE2E', '#F27D16'];

/**
 * A large structure drawn as a circle: a galaxy, a supercluster, or a region like the heliosphere.
 * Structures with mass get `count` stars on orbits inside them.
 */
export class Galaxy extends Body {
    constructor({ count = 120, random = Math.random, ...props }) {
        super(props);
        this.stars = this.mass > 0
            ? asteroidBelt({
                count,
                name: `Star of ${this.name}`,
                type: 'Star',
                parent: this,
                minRadius: this.radius * 1e-3,
                maxRadius: this.radius * 5e-3,
                minDistance: this.radius * .05,
                maxDistance: this.radius * .99,
                mass: SOLAR_MASS,
                colors: STAR_COLORS,
                BodyClass: GalaxyStar,
                random
            })
            : [];
    }

    update(dt) {
        super.update(dt);
        for (const star of this.stars) star.update(dt);
    }

    draw(view) {
        const ctx = view.ctx;
        ctx.globalAlpha = .6;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(view.sx(this.x), view.sy(this.y), this.radius * view.scale, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
        view.batch(() => {
            for (const star of this.stars) star.draw(view);
        });
    }

    drawOrbits(view) {
        for (const star of this.stars) star.drawOrbit(view, .15);
    }
}
