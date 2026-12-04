// The running simulation: time, the camera, what the pointer is over, and the actions the HUD and input use
import { Camera } from './camera.js';
import { SimulationClock } from './clock.js';
import { Renderer } from './render/Renderer.js';
import { DEFAULT_SCALE, FOLLOW_SIZE, HOVER_DISTANCE } from './constants.js';
import { DEFAULT_QUALITY, FrameMeter } from './quality.js';

// Longest wall-clock step, so the simulation doesn't jump after the tab was in the background
const MAX_FRAME_SECONDS = .1;

export class App {
    showOrbits = false;
    pointer = null;     // mouse position on the canvas in CSS px, or null
    hovered = null;     // pickable body under the pointer
    zoomRate = 1;       // zoom factor per second while a zoom button is held
    onFrame = null;     // called after every frame, to sync the HUD
    quality = DEFAULT_QUALITY;   // 'auto', 'high' or 'low' (see quality.js)
    #meter = new FrameMeter();
    #lastTime = null;
    #seconds = 0;       // wall-clock seconds since start, for the starfield

    constructor({ canvas, universe, images, still = false }) {
        this.universe = universe;
        this.still = still;   // reduced motion: no camera flights
        this.camera = new Camera();
        this.clock = new SimulationClock();
        this.renderer = new Renderer(canvas, this.camera, images, { still });
    }

    get followed() {
        return this.camera.target;
    }

    // Is the app drawing at low detail, chosen or because frames were slow on 'auto'?
    get lowDetail() {
        return this.quality === 'low' || (this.quality === 'auto' && this.#meter.slow);
    }

    // Choosing 'auto' measures the frame rate afresh
    setQuality(quality) {
        this.quality = quality;
        this.#meter = new FrameMeter();
    }

    start() {
        const frame = time => {
            if (this.#lastTime !== null) this.#meter.add(time - this.#lastTime);
            const seconds = this.#lastTime === null ? 0 : Math.min((time - this.#lastTime) / 1000, MAX_FRAME_SECONDS);
            this.#lastTime = time;
            this.step(seconds);
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    }

    // Advance by `seconds` of wall-clock time and draw a frame
    step(seconds) {
        this.renderer.lowDetail = this.lowDetail;
        this.renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
        this.#seconds += seconds;

        const dt = this.clock.tick(seconds);
        if (dt > 0) this.universe.update(dt);
        if (this.zoomRate !== 1) this.camera.zoom(this.zoomRate ** seconds);
        this.camera.update(seconds);

        this.hovered = this.pointer ? this.pick(this.pointer.x, this.pointer.y) : null;
        this.renderer.render({
            universe: this.universe,
            showOrbits: this.showOrbits,
            hovered: this.hovered,
            pointer: this.pointer,
            seconds: this.#seconds,
            timeSpeed: this.clock.rate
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

    get flying() {
        return this.camera.flight !== null;
    }

    skipFlight() {
        this.camera.skipFlight();
    }

    // Back to today: the current date and where everything is now
    goLive() {
        this.clock.goLive();
        this.universe.seek(this.clock.elapsed);
    }

    // For view changes from user input: while flying, they hurry the flight to its end instead
    steer(change) {
        if (this.flying) this.skipFlight();
        else change();
    }

    // Fly to `body` and keep it centered; with `zoom`, also zoom so it is FOLLOW_SIZE px in radius.
    // With reduced motion, go there at once.
    follow(body, { zoom = false } = {}) {
        const scale = zoom ? FOLLOW_SIZE / body.radius : this.camera.scale;
        this.camera.follow(body, scale, { instant: this.still });
    }

    unfollow() {
        this.camera.unfollow();
    }

    // Back to the Sun, keeping the zoom
    resetView() {
        this.camera.flyTo(0, 0, this.camera.scale, { instant: this.still });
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
