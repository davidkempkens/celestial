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

/**
 * How far the HUD reaches into the screen from each side ({ top, right, bottom, left }, px), given the
 * boxes ({ left, top, right, bottom }) of what covers it on a `width` × `height` screen, and `gap` px to
 * keep free besides. Each box pushes in the side that leaves the most free area, the largest box first:
 * a bar along the top pushes the top down, a side panel the left in, a card on the right the right in,
 * and a button in a corner whichever costs less. A box already outside the free part counts no more.
 */
export function insetsAround(boxes, width, height, gap = 0) {
    const insets = { top: 0, right: 0, bottom: 0, left: 0 };
    const area = i => Math.max(0, width - i.left - i.right) * Math.max(0, height - i.top - i.bottom);
    const size = box => (box.right - box.left) * (box.bottom - box.top);
    const shown = boxes.filter(box => box.right > box.left && box.bottom > box.top).sort((a, b) => size(b) - size(a));
    for (const box of shown) {
        const outside = box.right <= insets.left || box.left >= width - insets.right
            || box.bottom <= insets.top || box.top >= height - insets.bottom;
        if (outside) continue;
        const options = [
            { ...insets, top: Math.max(insets.top, box.bottom + gap) },
            { ...insets, bottom: Math.max(insets.bottom, height - box.top + gap) },
            { ...insets, left: Math.max(insets.left, box.right + gap) },
            { ...insets, right: Math.max(insets.right, width - box.left + gap) }
        ];
        Object.assign(insets, options.reduce((best, option) => area(option) > area(best) ? option : best));
    }
    return insets;
}

export class Camera {
    x = 0;
    y = 0;
    scale = DEFAULT_SCALE;
    width = 0;           // viewport size in CSS px
    height = 0;
    target = null;       // body to follow (keep centered), or null
    around = null;       // while following, the body or point centered instead, to show the target in its
                         // context (its orbit around its parent), or null
    flight = null;       // the move in progress, or null
    flightSpeed = DEFAULT_FLIGHT_SPEED;   // multiplier on how fast flights go
    offsetX = 0;         // the focus on screen, from the middle of the screen (px)
    offsetY = 0;
    #insets = { top: 0, right: 0, bottom: 0, left: 0 };   // what the HUD covers at each edge (px)
    #placed = false;     // the focus was put somewhere already, so it glides from now on
    // Following nothing, whether the point at the focus moves with it (after flying there: it stays in
    // the middle of what the HUD leaves free) or stays put on screen (after panning or stopping)
    #pinned = true;

    resize(width, height) {
        this.width = width;
        this.height = height;
    }

    // The part of the screen the HUD leaves free, as how much it covers at each edge in px. The focus
    // goes to its middle: at once the first time or if `instant`, gliding in update() otherwise.
    setInsets({ top = 0, right = 0, bottom = 0, left = 0 } = {}, { instant = false } = {}) {
        this.#insets = { top, right, bottom, left };
        const goal = this.#goal;
        if (!this.#placed) {
            this.offsetX = goal.x;
            this.offsetY = goal.y;
            this.#placed = true;
        } else if (instant) {
            this.#moveFocus(goal.x - this.offsetX, goal.y - this.offsetY);
        }
    }

    // Following nothing and not pinned, the view stays where it is: only the focus (where zooming
    // centers) moves
    #moveFocus(dx, dy) {
        this.offsetX += dx;
        this.offsetY += dy;
        if (!this.target && !this.flight && !this.#pinned) {
            this.x += dx / this.scale;
            this.y += dy / this.scale;
        }
    }

    get #goal() {
        const { top, right, bottom, left } = this.#insets;
        return { x: (left - right) / 2, y: (top - bottom) / 2 };
    }

    // Whether the focus is still on its way to the middle of the free part of the screen
    get gliding() {
        const goal = this.#goal;
        return this.offsetX !== goal.x || this.offsetY !== goal.y;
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
        if (sx !== this.focusX || sy !== this.focusY) this.#pinned = false;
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
        this.around = null;
        this.#pinned = false;
        this.x -= dx / this.scale;
        this.y -= dy / this.scale;
    }

    lookAt(x, y) {
        this.x = x;
        this.y = y;
    }

    // Keep `body` centered from now on, ending up at `scale`; or, `around` a body or point, keep that
    // centered while following `body`
    follow(body, scale = this.scale, { instant = false, around = null } = {}) {
        this.#moveTo(around ?? body, scale, instant);
        this.target = body;
        this.around = around;
    }

    // What the view keeps centered while following: the followed body, or what it is shown around
    get centered() {
        return this.target ? this.around ?? this.target : null;
    }

    // Go to a fixed world point, following nothing
    flyTo(x, y, scale = this.scale, { instant = false } = {}) {
        this.#moveTo({ x, y }, scale, instant);
        this.target = null;
        this.around = null;
        this.#pinned = true;
    }

    #moveTo(anchor, scale, instant) {
        // A followed body keeps moving, so start from it; otherwise from where the camera is
        const from = this.target && !this.flight ? this.centered : { x: this.x, y: this.y };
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
        this.around = null;
        this.flight = null;
        this.#pinned = false;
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
            this.#moveFocus(close ? goal.x - this.offsetX : (goal.x - this.offsetX) * k,
                close ? goal.y - this.offsetY : (goal.y - this.offsetY) * k);
        }
        if (this.flight) {
            this.flight.step(seconds);
            const view = this.flight.view();
            this.lookAt(view.x, view.y);
            this.scale = view.scale;
            if (this.flight.done) this.flight = null;
        } else if (this.target) {
            const { x, y } = this.centered;
            this.lookAt(x, y);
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
