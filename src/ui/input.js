// Pointer (mouse, touch, pen), wheel and keyboard input on the canvas
import { ZOOM_STEP } from '../constants.js';

// Wheel deltas come in pixels, lines or pages
const WHEEL_UNIT = [1, 33, 800];

export class Input {
    #pointers = new Map();   // active pointers on the canvas: id -> {x, y}
    #dragging = false;

    constructor(canvas, app, hud) {
        this.canvas = canvas;
        this.app = app;
        this.hud = hud;

        canvas.addEventListener('pointerdown', e => this.#down(e));
        canvas.addEventListener('pointermove', e => this.#move(e));
        canvas.addEventListener('pointerup', e => this.#up(e));
        canvas.addEventListener('pointercancel', e => this.#up(e));
        canvas.addEventListener('pointerleave', e => {
            if (e.pointerType === 'mouse') app.pointer = null;
        });
        canvas.addEventListener('wheel', e => this.#wheel(e), { passive: false });
        window.addEventListener('keydown', e => this.#key(e));
    }

    #position(e) {
        const rect = this.canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    // Pressing on a body follows it; pressing anywhere else starts a drag.
    // During a camera flight, any press hurries the flight instead.
    #down(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.canvas.setPointerCapture?.(e.pointerId);
        const p = this.#position(e);
        this.#pointers.set(e.pointerId, p);
        if (e.pointerType === 'mouse') this.app.pointer = p;

        this.#dragging = false;
        if (this.app.flying) {
            this.app.skipFlight();
        } else if (this.#pointers.size === 1) {
            const body = this.app.pick(p.x, p.y);
            if (body) this.app.follow(body, { zoom: 'system' });
            else this.app.unfollow();
            this.#dragging = !body;
        }
    }

    #move(e) {
        const p = this.#position(e);
        if (e.pointerType === 'mouse') this.app.pointer = p;
        const previous = this.#pointers.get(e.pointerId);
        if (!previous) return;

        if (this.#pointers.size === 2) {
            // Pinch: zoom by the change in distance between the fingers, around their midpoint
            const [other] = [...this.#pointers].filter(([id]) => id !== e.pointerId).map(([, point]) => point);
            const before = Math.hypot(previous.x - other.x, previous.y - other.y);
            const after = Math.hypot(p.x - other.x, p.y - other.y);
            if (before > 0 && after > 0) this.app.steer(() => this.app.zoom(after / before, (p.x + other.x) / 2, (p.y + other.y) / 2));
        } else if (this.#dragging) {
            this.app.pan(p.x - previous.x, p.y - previous.y);
        }
        this.#pointers.set(e.pointerId, p);
    }

    #up(e) {
        this.#pointers.delete(e.pointerId);
        if (e.pointerType !== 'mouse') this.app.pointer = null;
        // Lifting one finger of a pinch doesn't start a drag
        this.#dragging = false;
    }

    // Zooms around the focus, as the buttons and keys do, not around the mouse
    #wheel(e) {
        e.preventDefault();
        const delta = e.deltaY * (WHEEL_UNIT[e.deltaMode] ?? 1);
        this.app.steer(() => this.app.zoom(ZOOM_STEP ** (-delta / 100)));
    }

    #key(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        const { app, hud } = this;

        // Typing in the search field is only typing; it handles Escape and Enter itself
        if (e.target instanceof Element && e.target.closest('input[type="search"], input[type="text"], textarea')) return;
        // While the help is open, only its own shortcut works; the dialog handles Escape
        if (hud.helpOpen && key !== '?') return;
        // A popover (settings, time or zoom panel) closes itself on Escape; other keys go to its controls
        // (arrows move a slider)
        if (hud.popoverOpen && (key === 'Escape' || (e.target instanceof Element && e.target.closest('[popover]')))) return;
        // Space on a focused button or other control presses it
        if (key === ' ' && e.target instanceof Element && e.target.closest('button, summary, a, input, select, textarea')) return;

        // Keys that change the view hurry a camera flight instead. Held keys repeat; only zooming should.
        const zooms = {
            '+': () => app.steer(() => app.zoom(ZOOM_STEP)),
            '=': () => app.steer(() => app.zoom(ZOOM_STEP)),
            '-': () => app.steer(() => app.zoom(1 / ZOOM_STEP)),
            '_': () => app.steer(() => app.zoom(1 / ZOOM_STEP)),
            'd': () => app.steer(() => app.zoom(10)),
            'a': () => app.steer(() => app.zoom(.1))
        };
        const toggles = {
            ',': () => app.clock.slower(),
            '.': () => app.clock.faster(),
            'n': () => app.goLive(),
            's': () => app.clock.togglePause(),
            'o': () => app.toggleOrbits(),
            'e': () => hud.toggleEvolution(),
            'h': () => hud.togglePanels(),
            'c': () => app.goHome(),
            'z': () => app.steer(() => app.resetZoom()),
            '1': () => app.steer(() => app.setScale(1)),
            'f': () => app.followRandomPlanet(),
            't': () => hud.toggleTimePanel(),
            'l': () => hud.toggleZoomPanel(),
            '?': () => hud.toggleHelp(),
            '/': () => hud.focusSearch(),
            ' ': () => app.skipFlight(),
            'Escape': () => app.steer(() => app.unfollow())
        };
        if (key in zooms) zooms[key]();
        else if (key in toggles && !e.repeat) toggles[key]();
        else return;
        e.preventDefault();
    }
}
