import { Body } from './Body.js';
import { StarLife } from '../evolution.js';
import { SOLAR_RADIUS } from '../constants.js';

const REMNANT_GLOW = 7;      // px: white dwarfs and neutron stars are tiny, but bright enough to be seen
const SUN_TEMPERATURE = 5772;   // K
// Stars too small to see are drawn as a dot: brighter stars as bigger dots, as on a star chart
const DOT = 1.5;             // px radius of the dot of a star as bright as the Sun, as for other bodies
const DOT_PER_DECADE = .35;  // px more for each factor of ten in luminosity
const MIN_DOT = .9;
const MAX_DOT = 3.2;
const BRIGHT = 100;          // L☉: dots of stars brighter than this glow a little

/**
 * A star, like the Sun: a disc with a soft glow. With `life` ({ age, birthMass, z }) it can age with the
 * time (see evolution.js), and what is left of it is drawn when it dies. `temperature` (K), `spectral`
 * (type), `constellation`, `aka` (other names) and `group` (a cluster) are what is known about it.
 */
export class Star extends Body {
    constructor({ life = null, temperature, spectral = '', constellation = '', aka = '', group = '', ...props }) {
        super(props);
        this.temperature = temperature;
        this.spectral = spectral;
        this.constellation = constellation;
        this.aka = aka;
        this.group = group;
        this.life = life ? new StarLife(this, life) : null;
    }

    // How bright it is, in solar luminosities: as the model has it while stellar evolution is on, or
    // from its size and temperature
    get luminosity() {
        const state = this.life?.state;
        if (state) return state.kw >= 0 ? state.lum : 0;
        if (!(this.temperature > 0)) return 1;
        return (this.radius / SOLAR_RADIUS) ** 2 * (this.temperature / SUN_TEMPERATURE) ** 4;
    }

    // Radius in px of the dot it is drawn as while it is too small to see
    get dot() {
        const lum = this.luminosity;
        return lum > 0 ? Math.min(MAX_DOT, Math.max(MIN_DOT, DOT + DOT_PER_DECADE * Math.log10(lum))) : MIN_DOT;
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
        else if (r <= .2 && this.luminosity > BRIGHT && view.isSeparated(this, 4) && view.camera.isOnScreen(sx, sy, 12)) {
            view.glow(sx, sy, 4 + 2 * Math.log10(this.luminosity / BRIGHT), this.color, .3);
        }
        view.disc(this, this.dot);
    }
}
