import { Body } from './Body.js';
import { G, C, deg } from '../constants.js';

const DISC = 4.2;          // radius of the accretion disc, in radii of the event horizon
const TILT = .2;           // how flat the disc looks: we see it almost from the side
const ROLL = deg(-14);     // and a little slanted
const TURN_RATE = .35;     // rad/s the disc turns on screen. Its real speed would be a blur or a standstill.

/**
 * A black hole: its radius is the Schwarzschild radius of its mass.
 * Around it turns a disc of hot gas in `colors`, from the hottest to the darkest.
 */
export class BlackHole extends Body {
    constructor({ colors, ...props }) {
        super(props);
        this.radius = 2 * G * this.mass / C ** 2;
        this.colors = colors.filter(color => !/^#0+$/.test(color));   // the black in the middle needs no color
    }

    // Labels go outside the bright part of the disc
    get extent() {
        return this.radius * DISC * .8;
    }

    draw(view) {
        const r = this.radius * view.scale;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        const size = r * DISC;
        if (!view.camera.isOnScreen(sx, sy, size)) return;
        if (size < 3) {
            view.disc(this);
            return;
        }
        const disc = view.textures.disc(this.colors, size * view.dpr);
        const halo = view.textures.halo(this.colors);
        if (disc) this.drawDisc(view, disc, sx, sy, r);
        if (halo) view.image(halo, sx, sy, r * view.textures.haloSize, { turn: ROLL });
        view.fillCircle(sx, sy, r, '#000');
        view.strokeCircle(sx, sy, r * 1.01, this.colors[0], Math.max(.75, r * .03), .9);
        if (disc) this.drawDisc(view, disc, sx, sy, r, true);
    }

    // The disc, or only the part of it that crosses in front of the black hole
    drawDisc(view, texture, sx, sy, r, front = false) {
        const ctx = view.ctx;
        const size = r * DISC;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ROLL);
        if (front) {
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI);
            ctx.clip();
        }
        ctx.scale(1, TILT);
        ctx.rotate(-view.motion * TURN_RATE);
        ctx.drawImage(texture, -size, -size, size * 2, size * 2);
        ctx.restore();
    }
}
