// The camera: which world point (in meters) is at the center of the screen, and the zoom in px per meter.
// All drawing converts world coordinates to screen pixels through it, in double precision.
import { DEFAULT_SCALE, MIN_SCALE, MAX_SCALE } from './constants.js';

export class Camera {
    x = 0;
    y = 0;
    scale = DEFAULT_SCALE;
    width = 0;           // viewport size in CSS px
    height = 0;
    target = null;       // body to keep centered, or null

    resize(width, height) {
        this.width = width;
        this.height = height;
    }

    screenX(x) {
        return (x - this.x) * this.scale + this.width / 2;
    }

    screenY(y) {
        return (y - this.y) * this.scale + this.height / 2;
    }

    toWorld(sx, sy) {
        return {
            x: this.x + (sx - this.width / 2) / this.scale,
            y: this.y + (sy - this.height / 2) / this.scale
        };
    }

    setScale(scale) {
        this.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    }

    // Zoom by `factor`, keeping the world point under (sx, sy) in place.
    // While following a body, zoom around the body instead.
    zoom(factor, sx = this.width / 2, sy = this.height / 2) {
        const anchor = this.target ? null : this.toWorld(sx, sy);
        this.setScale(this.scale * factor);
        if (anchor) {
            this.x = anchor.x - (sx - this.width / 2) / this.scale;
            this.y = anchor.y - (sy - this.height / 2) / this.scale;
        }
    }

    // Move the view by a drag of (dx, dy) screen px; stops following
    pan(dx, dy) {
        this.target = null;
        this.x -= dx / this.scale;
        this.y -= dy / this.scale;
    }

    lookAt(x, y) {
        this.x = x;
        this.y = y;
    }

    follow(body) {
        this.target = body;
        this.update();
    }

    unfollow() {
        this.target = null;
    }

    // Keep the followed body centered; call after the bodies moved
    update() {
        if (this.target) this.lookAt(this.target.x, this.target.y);
    }

    // Is a circle of `radius` screen px around screen point (sx, sy) at least partly on screen?
    isOnScreen(sx, sy, radius = 0) {
        return sx + radius >= 0 && sx - radius <= this.width
            && sy + radius >= 0 && sy - radius <= this.height;
    }
}
