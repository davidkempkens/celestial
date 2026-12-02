// Background stars in screen space, slowly turning around the center of the screen
import { TAU } from '../constants.js';

const COUNT = 300;
const TINTS = ['#FFFFFF', '#FFFFFF', '#DCE8FF', '#FFF1DC'];

export class Starfield {
    stars = [];
    width = 0;
    height = 0;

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
            color: TINTS[Math.floor(random() * TINTS.length)]
        }));
    }

    draw(ctx, seconds) {
        const t = this.still ? 0 : seconds;
        const cx = this.width / 2;
        const cy = this.height / 2;
        for (const star of this.stars) {
            const angle = star.angle - star.spin * t;
            ctx.globalAlpha = star.alpha * (.75 + .25 * Math.sin(star.phase + star.twinkle * t));
            ctx.fillStyle = star.color;
            ctx.beginPath();
            ctx.arc(cx + star.distance * Math.cos(angle), cy + star.distance * Math.sin(angle), star.radius, 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}
