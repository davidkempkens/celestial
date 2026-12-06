import { Body } from './Body.js';
import { TAU } from '../constants.js';

// A body flying in a straight line away from its parent
export class FlyingBody extends Body {
    constructor(props) {
        super(props);
        this.startDistance = this.distance;
    }

    update(dt) {
        this.distance += this.velocity * dt;
        this.place();
    }

    // Before it left, back in the past
    get hidden() {
        return this.distance < 0 || super.hidden;
    }

    seek(seconds) {
        this.distance = this.startDistance;
        this.update(seconds);
    }

    // The line it has travelled since it left its parent, shown while hovered
    drawFlightPath(view) {
        const start = this.parent.radius;
        const ctx = view.ctx;
        ctx.globalAlpha = .6;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(view.sx(this.parent.x + start * Math.cos(this.angle)), view.sy(this.parent.y + start * Math.sin(this.angle)));
        ctx.lineTo(view.sx(this.x), view.sy(this.y));
        ctx.stroke();
        ctx.globalAlpha = 1;
    }
}

// A space probe, drawn as a picture
export class Probe extends FlyingBody {
    draw(view) {
        if (view.hovered === this) this.drawFlightPath(view);
        view.picture(this, 'voyager');
    }
}

// Light leaving its parent: drawn as the sphere the light has reached
export class Photon extends FlyingBody {
    draw(view) {
        const r = this.distance * view.scale;
        if (r < 1 || r > 2e6) return;
        const ctx = view.ctx;
        ctx.globalAlpha = .7;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(view.sx(this.parent.x), view.sy(this.parent.y), r, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (view.hovered === this) this.drawFlightPath(view);
    }
}
