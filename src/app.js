// The running simulation: time, the camera, what the pointer is over, and the actions the HUD and input use
import { Camera } from './camera.js';
import { SimulationClock } from './clock.js';
import { Renderer } from './render/Renderer.js';
import { DEFAULT_SCALE, FOLLOW_SIZE, HOVER_DISTANCE } from './constants.js';

// Longest wall-clock step, so the simulation doesn't jump after the tab was in the background
const MAX_FRAME_SECONDS = .1;

export class App {
    showOrbits = false;
    pointer = null;     // mouse position on the canvas in CSS px, or null
    hovered = null;     // pickable body under the pointer
    zoomRate = 1;       // zoom factor per second while a zoom button is held
    onFrame = null;     // called after every frame, to sync the HUD
    #lastTime = null;
    #seconds = 0;       // wall-clock seconds since start, for the starfield

    constructor({ canvas, universe, images, still = false }) {
        this.universe = universe;
        this.camera = new Camera();
        this.clock = new SimulationClock();
        this.renderer = new Renderer(canvas, this.camera, images, { still });
    }

    get followed() {
        return this.camera.target;
    }

    start() {
        const frame = time => {
            const seconds = this.#lastTime === null ? 0 : Math.min((time - this.#lastTime) / 1000, MAX_FRAME_SECONDS);
            this.#lastTime = time;
            this.step(seconds);
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    }

    // Advance by `seconds` of wall-clock time and draw a frame
    step(seconds) {
        this.renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
        this.#seconds += seconds;

        const dt = this.clock.tick(seconds);
        if (dt > 0) this.universe.update(dt);
        if (this.zoomRate !== 1) this.camera.zoom(this.zoomRate ** seconds);
        this.camera.update();

        this.hovered = this.pointer ? this.pick(this.pointer.x, this.pointer.y) : null;
        this.renderer.render({
            universe: this.universe,
            showOrbits: this.showOrbits,
            hovered: this.hovered,
            pointer: this.pointer,
            seconds: this.#seconds
        });
        this.onFrame?.();
    }

    // The shown body nearest to screen point (sx, sy), within HOVER_DISTANCE px of its edge
    pick(sx, sy) {
        const { camera, renderer } = this;
        let best = null;
        let bestDistance = HOVER_DISTANCE;
        for (const body of this.universe.pickable) {
            if (!renderer.isShown(body)) continue;
            const radius = Math.max(body.radius * camera.scale, 1.5);
            const distance = Math.hypot(sx - camera.screenX(body.x), sy - camera.screenY(body.y)) - radius;
            if (distance < bestDistance) {
                best = body;
                bestDistance = distance;
            }
        }
        return best;
    }

    // Screen position of a body, in CSS px
    screenPosition(body) {
        return { x: this.camera.screenX(body.x), y: this.camera.screenY(body.y) };
    }

    // ---- Actions ----

    // Keep `body` centered; with `zoom`, also zoom so it is FOLLOW_SIZE px in radius
    follow(body, { zoom = false } = {}) {
        if (zoom) this.camera.setScale(FOLLOW_SIZE / body.radius);
        this.camera.follow(body);
    }

    unfollow() {
        this.camera.unfollow();
    }

    // Back to the Sun, keeping the zoom
    resetView() {
        this.camera.unfollow();
        this.camera.lookAt(0, 0);
    }

    zoom(factor, sx, sy) {
        this.camera.zoom(factor, sx, sy);
    }

    setScale(scale) {
        this.camera.setScale(scale);
    }

    resetZoom() {
        this.camera.setScale(DEFAULT_SCALE);
    }

    pan(dx, dy) {
        this.camera.pan(dx, dy);
    }

    toggleOrbits() {
        this.showOrbits = !this.showOrbits;
    }

    followRandomPlanet() {
        const planets = this.universe.groups.planets;
        this.follow(planets[Math.floor(Math.random() * planets.length)]);
    }
}
