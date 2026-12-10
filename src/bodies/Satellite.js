import { Body } from './Body.js';
import { OrbitingBody } from './OrbitingBody.js';

// An artificial satellite, drawn as a picture
export class Satellite extends OrbitingBody {
    draw(view) {
        if (!this.drawMotion(view)) view.picture(this, 'satellite');
    }
}

/**
 * A spacecraft at the second Lagrange point of its parent and the body that parent circles: `distance`
 * beyond the parent, on the line from the Sun, so it goes round the Sun with it (JWST at Earth's L2).
 * The halo orbit around the point itself is left out.
 */
export class LagrangeSatellite extends Body {
    // Moving with the parent: as fast as the point turns with it
    get speed() {
        return this.parent.speed * this.distance / this.parent.distance;
    }

    update() {
        const { parent } = this;
        const host = parent.parent;
        this.angle = Math.atan2(parent.y - host.y, parent.x - host.x);
        this.place();
    }

    // It stays beside its parent, so it draws no orbit of its own
    drawOrbit() {}

    draw(view) {
        view.picture(this, 'satellite');
    }
}
