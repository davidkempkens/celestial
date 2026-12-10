import { TAU } from '../constants.js';
import { Drift } from '../drift.js';

/**
 * A body at a distance and angle from its parent, optionally circling it at a constant speed.
 * Positions are world coordinates in meters; angles are radians, 0 pointing right on screen.
 */
export class Body {
    constructor({ name, type, parent = null, radius = 0, mass = 0, color = '#fff', symbol = '', distance = 0, angle = 0, velocity = 0, drift = null }) {
        this.name = name;
        this.type = type;
        this.parent = parent;
        this.radius = radius;      // m
        this.mass = mass;          // kg
        this.color = color;
        this.symbol = symbol;
        this.distance = distance;  // m from the parent
        this.angle = angle;
        this.startAngle = angle;
        this.velocity = velocity;  // m/s around the parent
        this.depth = parent ? parent.depth + 1 : 0;
        this.gone = false;         // not there at this time: not born yet, swallowed or destroyed
        this.x = 0;
        this.y = 0;
        // A star near the Sun moves through space (drift.js), from `latitude` (rad, ecliptic) and its
        // `velocity` (m/s, ecliptic). The map shows its distance and its direction around the north of
        // the ecliptic.
        this.drift = null;
        this.driftTime = 0;
        if (drift) {
            const longitude = -angle;
            const cos = Math.cos(drift.latitude);
            const at = [distance * cos * Math.cos(longitude), distance * cos * Math.sin(longitude), distance * Math.sin(drift.latitude)];
            this.drift = new Drift(at, drift.velocity);
        }
        this.place();
    }

    // Gone, or what it belongs to is: a moon of a swallowed planet goes with it
    get hidden() {
        return this.gone || (this.parent !== null && this.parent.hidden);
    }

    // Current speed relative to the parent (m/s)
    get speed() {
        return this.drift ? Math.hypot(...this.drift.velocityAt(this.driftTime)) : this.velocity;
    }

    // How far from its center the body is drawn (m); labels go outside it
    get extent() {
        return this.radius;
    }

    // m to another body
    distanceTo(other) {
        return Math.hypot(this.x - other.x, this.y - other.y);
    }

    // Advance by dt simulated seconds. Parents are updated before their children.
    update(dt) {
        if (this.drift) {
            this.driftTime += dt;
            const [x, y, z] = this.drift.at(this.driftTime);
            this.distance = Math.hypot(x, y, z);
            this.angle = -Math.atan2(y, x);
        } else if (this.velocity && this.distance) {
            this.angle = (this.angle - this.velocity / this.distance * dt) % TAU;
        }
        this.place();
    }

    // Jump to `seconds` of simulated time after the start
    seek(seconds) {
        this.angle = this.startAngle;
        this.driftTime = 0;
        this.update(seconds);
    }

    place() {
        this.x = (this.parent?.x ?? 0) + this.distance * Math.cos(this.angle);
        this.y = (this.parent?.y ?? 0) + this.distance * Math.sin(this.angle);
    }

    draw(view) {
        view.disc(this);
    }
}
