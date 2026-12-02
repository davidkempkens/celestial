import { Body } from './Body.js';

// A star, like the Sun: a disc with a soft glow
export class Star extends Body {
    draw(view) {
        const r = this.radius * view.scale;
        const sx = view.sx(this.x);
        const sy = view.sy(this.y);
        if (r > .2 && view.camera.isOnScreen(sx, sy, r * 4)) view.glow(sx, sy, r * 4, this.color, .25);
        view.disc(this);
    }
}
