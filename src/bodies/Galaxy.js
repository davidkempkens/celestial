import { Body } from './Body.js';
import { TAU } from '../constants.js';

const YEAR = 365.25 * 86400;
const ROTATION = 230e6 * YEAR;   // s a spiral galaxy takes to turn once, like the Milky Way at the Sun
const MAX_TURN_RATE = .4;        // rad/s it turns on screen at most

/**
 * A large structure: a galaxy, a supercluster, or a region like the heliosphere. `look` says what it is
 * painted as (see render/textures.js); without a picture it is an empty bubble.
 */
export class Galaxy extends Body {
    turn = 0;

    constructor({ look, ...props }) {
        super(props);
        this.look = look;
    }

    seek(seconds) {
        this.turn = 0;
        super.seek(seconds);
    }

    // How much of what is inside is shown, 0 to 1: it fades in while small, and out once it is larger than
    // the screen. Otherwise nested structures would all fill the screen at once, which is slow to draw.
    detail(view) {
        const r = this.radius * view.scale;
        const screen = Math.sqrt(view.camera.width * view.camera.height);
        return Math.min(1, r / 40) * Math.min(1, Math.max(0, 2.2 - 2 * r / screen));
    }

    draw(view) {
        const r = this.radius * view.scale;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        const alpha = this.detail(view);
        if (alpha > 0 && view.camera.isOnScreen(sx, sy, r)) {
            const texture = view.textures.structure(this);
            if (this.look === 'spiral') this.turn -= Math.min(MAX_TURN_RATE, TAU / ROTATION * view.timeSpeed) * view.frameSeconds;
            if (texture) view.image(texture, sx, sy, r, { turn: this.turn, alpha });
        }
        // Galaxies have no edge to see, only the measure of how far they reach
        view.bubble(sx, sy, r, this.color, ['spiral', 'elliptical'].includes(this.look) ? .4 : 1);
    }
}
