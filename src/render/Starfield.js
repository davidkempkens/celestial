// Background stars in screen space, slowly turning around the center of the screen
import { TAU } from '../constants.js';

const COUNT = 300;
const TINTS = ['#FFFFFF', '#DCE8FF', '#FFF1DC'];
const TINT_ODDS = [0, 0, 1, 2];   // half the stars are white
const ALPHA_STEPS = 24;
const SQRT_PI = Math.sqrt(Math.PI);

export class Starfield {
    stars = [];
    // [x, y, radius, ...] per tint and brightness level, reused every frame
    #groups = Array.from({ length: TINTS.length * (ALPHA_STEPS + 1) }, () => []);
    width = 0;
    height = 0;
    lowDetail = false;   // draw only half of the stars

    constructor({ random = Math.random, still = false } = {}) {
        this.random = random;
        this.still = still;   // no turning or twinkling, for reduced motion
    }

    resize(width, height) {
        this.width = width;
        this.height = height;
        const reach = Math.hypot(width, height) / 2;
        const random = this.random;
        this.stars = Array.from({ length: COUNT }, () => ({
            distance: Math.sqrt(random()) * reach,   // even spread over the area
            angle: random() * TAU,
            spin: random() * 6e-3,                   // rad/s
            radius: .25 + random() ** 3 * .9,        // mostly faint pinpricks, a few brighter stars
            alpha: .3 + random() * .6,
            phase: random() * TAU,
            twinkle: .6 + random() * 1.8,            // rad/s
            tint: TINT_ODDS[Math.floor(random() * TINT_ODDS.length)]
        }));
    }

    // Stars are grouped by tint and by brightness, rounded to one of ALPHA_STEPS levels, so each
    // group sets the canvas state once. Stars up to 1.5 px across are drawn as squares.
    draw(ctx, seconds) {
        const t = this.still ? 0 : seconds;
        const cx = this.width / 2;
        const cy = this.height / 2;
        const groups = this.#groups;
        for (const list of groups) list.length = 0;
        const count = this.lowDetail ? this.stars.length >> 1 : this.stars.length;
        for (let i = 0; i < count; i++) {
            const star = this.stars[i];
            const angle = star.angle - star.spin * t;
            const alpha = star.alpha * (.75 + .25 * Math.sin(star.phase + star.twinkle * t));
            groups[star.tint * (ALPHA_STEPS + 1) + Math.round(alpha * ALPHA_STEPS)]
                .push(cx + star.distance * Math.cos(angle), cy + star.distance * Math.sin(angle), star.radius);
        }
        groups.forEach((list, g) => {
            if (list.length === 0) return;
            ctx.fillStyle = TINTS[Math.floor(g / (ALPHA_STEPS + 1))];
            ctx.globalAlpha = g % (ALPHA_STEPS + 1) / ALPHA_STEPS;
            for (let i = 0; i < list.length; i += 3) {
                const r = list[i + 2];
                if (r < .75) {
                    const side = r * SQRT_PI;
                    ctx.fillRect(list[i] - side / 2, list[i + 1] - side / 2, side, side);
                } else {
                    ctx.beginPath();
                    ctx.arc(list[i], list[i + 1], r, 0, TAU);
                    ctx.fill();
                }
            }
        });
        ctx.globalAlpha = 1;
    }
}
