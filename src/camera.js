// The camera: which world point (in meters) is at its focus on screen, and the zoom in px per meter.
// The focus is the middle of the screen, or of the part the HUD leaves free (on phones, between the bars
// at the top and the focus card), so a followed body isn't hidden behind them.
// All drawing converts world coordinates to screen pixels through it, in double precision.
// Following a body or going to a point flies there smoothly, unless asked to be instant.
import { DEFAULT_SCALE, MIN_SCALE, MAX_SCALE } from './constants.js';
import { Flight, DEFAULT_FLIGHT_SPEED } from './flight.js';

export const clampScale = scale => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

// Real seconds in which the focus glides most of the way to where the free part of the screen moved
const FOCUS_EASE = .18;

export class Camera {
    x = 0;
    y = 0;
    scale = DEFAULT_SCALE;
    width = 0;           // viewport size in CSS px
    height = 0;
    target = null;       // body to keep centered, or null
    flight = null;       // the move in progress, or null
    flightSpeed = DEFAULT_FLIGHT_SPEED;   // multiplier on how fast flights go
    offsetX = 0;         // the focus on screen, from the middle of the screen (px)
    offsetY = 0;
    #insets = { top: 0, right: 0, bottom: 0, left: 0 };   // what the HUD covers at each edge (px)
    #placed = false;     // the focus was put somewhere already, so it glides from now on

    resize(width, height) {
        this.width = width;
        this.height = height;
    }

    // The part of the screen the HUD leaves free, as how much it covers at each edge in px. The focus
    // goes to its middle: at once the first time, gliding after.
    setInsets({ top = 0, right = 0, bottom = 0, left = 0 } = {}) {
        this.#insets = { top, right, bottom, left };
        if (!this.#placed) {
            this.offsetX = this.#goal.x;
            this.offsetY = this.#goal.y;
            this.#placed = true;
        }
    }

    get #goal() {
        const { top, right, bottom, left } = this.#insets;
        return { x: (left - right) / 2, y: (top - bottom) / 2 };
    }

    // Size of the free part of the screen (px), which views are fitted into
    get free() {
        const { top, right, bottom, left } = this.#insets;
        return { width: Math.max(1, this.width - left - right), height: Math.max(1, this.height - top - bottom) };
    }

    // The focus on screen (px)
    get focusX() {
        return this.width / 2 + this.offsetX;
    }

    get focusY() {
        return this.height / 2 + this.offsetY;
    }

    screenX(x) {
        return (x - this.x) * this.scale + this.focusX;
    }

    screenY(y) {
        return (y - this.y) * this.scale + this.focusY;
    }

    toWorld(sx, sy) {
        return {
            x: this.x + (sx - this.focusX) / this.scale,
            y: this.y + (sy - this.focusY) / this.scale
        };
    }

    // Changing the view directly lands a flight at its destination first
    setScale(scale) {
        this.land();
        this.scale = clampScale(scale);
    }

    // Zoom by `factor`, keeping the world point under (sx, sy) in place.
    // While following a body, zoom around the body instead.
    zoom(factor, sx = this.focusX, sy = this.focusY) {
        this.land();
        const anchor = this.target ? null : this.toWorld(sx, sy);
        this.setScale(this.scale * factor);
        if (anchor) {
            this.x = anchor.x - (sx - this.focusX) / this.scale;
            this.y = anchor.y - (sy - this.focusY) / this.scale;
        }
    }

    // Move the view by a drag of (dx, dy) screen px; stops following
    pan(dx, dy) {
        this.land();
        this.target = null;
        this.x -= dx / this.scale;
        this.y -= dy / this.scale;
    }

    lookAt(x, y) {
        this.x = x;
        this.y = y;
    }

    // Keep `body` centered from now on, ending up at `scale`
    follow(body, scale = this.scale, { instant = false } = {}) {
        this.#moveTo(body, scale, instant);
        this.target = body;
    }

    // Go to a fixed world point, following nothing
    flyTo(x, y, scale = this.scale, { instant = false } = {}) {
        this.#moveTo({ x, y }, scale, instant);
        this.target = null;
    }

    #moveTo(anchor, scale, instant) {
        // A followed body keeps moving, so start from it; otherwise from where the camera is
        const from = this.target && !this.flight ? this.target : { x: this.x, y: this.y };
        const to = { anchor, scale: clampScale(scale) };
        this.flight = instant ? null : new Flight({ anchor: from, scale: this.scale }, to, Math.max(this.width, this.height, 1), this.flightSpeed);
        if (!this.flight || this.flight.done) {
            this.flight = null;
            this.scale = to.scale;
            this.lookAt(anchor.x, anchor.y);
        }
    }

    // Stop following, and stop a flight where it is
    unfollow() {
        this.target = null;
        this.flight = null;
    }

    // Hurry a flight to its end
    skipFlight() {
        this.flight?.skip();
    }

    // End a flight at its destination now
    land() {
        if (!this.flight) return;
        const { anchor, scale } = this.flight.to;
        this.flight = null;
        this.scale = scale;
        this.lookAt(anchor.x, anchor.y);
    }

    // Advance a flight by `seconds` of real time, or keep the followed body centered.
    // Call after the bodies moved.
    update(seconds = 0) {
        const goal = this.#goal;
        if (this.offsetX !== goal.x || this.offsetY !== goal.y) {
            const k = 1 - Math.exp(-seconds / FOCUS_EASE);
            const close = Math.hypot(goal.x - this.offsetX, goal.y - this.offsetY) * (1 - k) < .25;
            const dx = close ? goal.x - this.offsetX : (goal.x - this.offsetX) * k;
            const dy = close ? goal.y - this.offsetY : (goal.y - this.offsetY) * k;
            this.offsetX += dx;
            this.offsetY += dy;
            // Following nothing, the view stays where it is: only the focus (where zooming centers) moves
            if (!this.target && !this.flight) {
                this.x += dx / this.scale;
                this.y += dy / this.scale;
            }
        }
        if (this.flight) {
            this.flight.step(seconds);
            const view = this.flight.view();
            this.lookAt(view.x, view.y);
            this.scale = view.scale;
            if (this.flight.done) this.flight = null;
        } else if (this.target) {
            this.lookAt(this.target.x, this.target.y);
        }
    }

    // Does the ring between `inner` and `outer` screen px around screen point (sx, sy) reach the screen?
    isRingOnScreen(sx, sy, inner, outer) {
        const nearX = Math.max(0, -sx, sx - this.width);
        const nearY = Math.max(0, -sy, sy - this.height);
        if (Math.hypot(nearX, nearY) > outer) return false;
        const farX = Math.max(Math.abs(sx), Math.abs(sx - this.width));
        const farY = Math.max(Math.abs(sy), Math.abs(sy - this.height));
        return Math.hypot(farX, farY) >= inner;
    }

    // Is a circle of `radius` screen px around screen point (sx, sy) at least partly on screen?
    isOnScreen(sx, sy, radius = 0) {
        return sx + radius >= 0 && sx - radius <= this.width
            && sy + radius >= 0 && sy - radius <= this.height;
    }
}
