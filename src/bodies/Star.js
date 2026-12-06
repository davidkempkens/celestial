import { Body } from './Body.js';
import { StarLife } from '../evolution.js';

const REMNANT_GLOW = 7;      // px: white dwarfs and neutron stars are tiny, but bright enough to be seen

/**
 * A star, like the Sun: a disc with a soft glow. With `life` ({ age, birthMass, z }) it can age with the
 * time (see evolution.js), and what is left of it is drawn when it dies.
 */
export class Star extends Body {
    constructor({ life = null, ...props }) {
        super(props);
        this.life = life ? new StarLife(this, life) : null;
    }

    draw(view) {
        const r = this.radius * view.scale;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        const kw = this.life?.state?.kw;
        if (kw === 14) {
            // A black hole of a few solar masses: a dark spot with the light bent around it
            if (!view.camera.isOnScreen(sx, sy, Math.max(r * 3, 6))) return;
            view.strokeCircle(sx, sy, Math.max(r * 2.6, 3.5), '#b9a6ff', 1, .75);
            view.fillCircle(sx, sy, Math.max(r, 2), '#000');
            return;
        }
        if (kw >= 10 && kw <= 13) {
            if (view.camera.isOnScreen(sx, sy, REMNANT_GLOW)) view.glow(sx, sy, Math.max(r * 4, REMNANT_GLOW), this.color, .45);
            view.disc(this);
            return;
        }
        if (r > .2 && view.camera.isOnScreen(sx, sy, r * 4)) view.glow(sx, sy, r * 4, this.color, .25);
        view.disc(this);
    }
}
