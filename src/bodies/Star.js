import { Body } from './Body.js';
import { StarLife } from '../evolution.js';
import { SOLAR_RADIUS } from '../constants.js';
import { formatAge } from '../format.js';
import { t } from '../i18n.js';

const REMNANT_GLOW = 7;      // px: white dwarfs and neutron stars are tiny, but bright enough to be seen
const SUN_TEMPERATURE = 5772;   // K
// Stars too small to see are drawn as a dot: brighter stars as bigger dots, as on a star chart
const DOT = 1.5;             // px radius of the dot of a star as bright as the Sun, as for other bodies
const DOT_PER_DECADE = .35;  // px more for each factor of ten in luminosity
const MIN_DOT = .9;
const MAX_DOT = 3.2;
const BRIGHT = 100;          // L☉: dots of stars brighter than this glow a little
const YEAR = 365.25 * 86400;
const TRACK_PX = 90;         // the trail of a followed or hovered star is drawn about this long
const TRACK_STEPS = 32;
const MAX_TRACK_YEARS = 1e8; // longer, the Milky Way would have taken the star around (drift.js)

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
        if (this.drift && (view.hovered === this || view.camera.target === this)) this.drawTrack(view);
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

    // Where a star near the Sun has come from (drift.js), as a trail that fades out behind it, as the
    // planets' do, over a round number of years that makes it long enough to see, which its end says
    drawTrack(view) {
        const speed = this.speed;
        if (!(speed > 0)) return;
        const fits = TRACK_PX / (speed * view.scale) / YEAR;
        const power = 10 ** Math.floor(Math.log10(fits));
        const years = Math.min([5, 2, 1].map(k => k * power).find(y => y <= fits), MAX_TRACK_YEARS);
        if (!(years >= 1)) return;
        const at = k => {
            const [x, y, z] = this.drift.at(this.driftTime - years * YEAR * k / TRACK_STEPS);
            const d = Math.hypot(x, y, z);
            const angle = -Math.atan2(y, x);
            return [view.sx(this.parent.x + d * Math.cos(angle)), view.sy(this.parent.y + d * Math.sin(angle))];
        };
        const ctx = view.ctx;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        let [px, py] = at(0);
        for (let k = 1; k <= TRACK_STEPS; k++) {
            const [x, y] = at(k);
            ctx.globalAlpha = .8 * (1 - (k - 1) / TRACK_STEPS);
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(x, y);
            ctx.stroke();
            [px, py] = [x, y];
        }
        ctx.globalAlpha = 1;
        ctx.lineCap = 'butt';
        if (view.camera.isOnScreen(px, py, 0)) view.label(t('{0} ago', formatAge(years / 1e6, { dative: true })), px + 6, py, this.color, { rank: 1e9 });
    }
}
