// The running simulation: time, the camera, what the pointer is over, and the actions the HUD and input use
import { Camera } from './camera.js';
import { SimulationClock } from './clock.js';
import { Renderer } from './render/Renderer.js';
import { DEFAULT_SCALE, FOLLOW_SIZE, HOVER_DISTANCE } from './constants.js';
import { DEFAULT_QUALITY, FrameMeter } from './quality.js';
import { MYR, describeChange } from './evolution.js';
import { contextLevel, fitScale, fittedRadius, suggestionFor, systemReach, timeSuggestions, zoomLevels } from './levels.js';

// Longest wall-clock step, so the simulation doesn't jump after the tab was in the background
const MAX_FRAME_SECONDS = .1;
// Real seconds that 'slow motion' stays shown after the last frame that was held back
const SLOW_MOTION_HOLD = .6;
// How close the view must be to where it starts to count as there (isHome): in scale (e-folds) and in px
const SYSTEM_MARGIN = 1.1;     // a body's system is fitted with this much room around its outermost member
const REFIT = Math.log(1.03);  // a chosen view is fitted again once the focus card is open, if it is this far off
const HOME_SCALE = Math.log(1.25);
const HOME_PX = 40;

export class App {
    showOrbits = false;
    pointer = null;     // mouse position on the canvas in CSS px, or null
    hovered = null;     // pickable body under the pointer
    zoomRate = 1;       // zoom factor per second while a zoom button is held
    slowMotion = false; // time is held back while the star in focus changes fast
    timeRate = 0;       // simulated seconds per real second, as time actually ran
    news = [];          // what happened to stars, for the HUD to tell: { text, star }
    onFrame = null;     // called after every frame, to sync the HUD
    quality = DEFAULT_QUALITY;   // 'auto', 'high' or 'low' (see quality.js)
    #meter = new FrameMeter();
    #lastTime = null;
    #seconds = 0;       // wall-clock seconds since start, for the starfield
    #slowUntil = 0;
    #spot = null;       // the last scale level jumped to that is a point, not a body (zoomLevels)
    #framing = null;    // a body just chosen, whose view refit() fits into the room its card leaves
    #context = null;    // the followed body, while it is shown in its context (contextLevel)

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

        // Slow motion: time runs slower while the star in focus changes fast
        const { clock, universe } = this;
        const want = clock.live ? 0 : seconds * clock.rate;
        const cap = want > 0 ? universe.evolution.maxStep(this.starInFocus?.life, universe.elapsed, want) : Infinity;
        if (cap < want * .5) this.#slowUntil = this.#seconds + SLOW_MOTION_HOLD;
        this.slowMotion = this.#seconds < this.#slowUntil;
        const dt = clock.tick(seconds, cap);
        if (seconds > 0) this.timeRate = clock.live ? 1 : dt / seconds;
        if (dt !== 0) universe.update(dt);
        this.#takeStarEvents();
        if (this.zoomRate !== 1) this.camera.zoom(this.zoomRate ** seconds);
        this.camera.update(seconds);

        this.hovered = this.pointer ? this.pick(this.pointer.x, this.pointer.y) : null;
        this.renderer.render({
            universe: this.universe,
            showOrbits: this.showOrbits,
            hovered: this.hovered,
            pointer: this.pointer,
            seconds: this.#seconds,
            timeSpeed: this.slowMotion ? this.timeRate : this.clock.rate,
            focusStar: universe.evolution.enabled ? this.starInFocus : null
        });
        this.onFrame?.();
    }

    // The shown body nearest to screen point (sx, sy), within HOVER_DISTANCE px of its edge
    pick(sx, sy) {
        const { camera, renderer } = this;
        let best = null;
        let bestDistance = HOVER_DISTANCE;
        for (const body of this.universe.pickable) {
            if (body.hidden || !renderer.isShown(body)) continue;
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

    // Run time at `seconds` simulated seconds per real second, any speed from real time up; a chosen
    // speed starts time again if it was paused
    setRate(seconds) {
        this.clock.setRate(seconds);
        this.clock.paused = false;
    }

    // Speeds worth choosing for the followed body, or the Sun (levels.js)
    timeSuggestions() {
        return timeSuggestions(this.universe, this.followed, { evolution: this.universe.evolution.enabled });
    }

    // The speed that fits the view of the followed body (suggestionFor), for its card, or null
    focusSuggestion() {
        return this.followed ? suggestionFor(this.timeSuggestions(), this.inContext) : null;
    }

    // Back to today: the current date and where everything is now
    goLive() {
        this.clock.goLive();
        this.universe.seek(this.clock.elapsed);
    }

    // ---- Stellar evolution ----

    // The star whose life is shown and slowed down for: the followed body if it is a star, else the
    // star it belongs to, else the Sun
    get starInFocus() {
        for (let body = this.followed; body; body = body.parent) if (body.life) return body;
        return this.universe.groups.sun;
    }

    setEvolution(on) {
        this.universe.setEvolution({ enabled: on });
        this.news = [];
    }

    toggleEvolution() {
        this.setEvolution(!this.universe.evolution.enabled);
    }

    // How strong the winds of giants are: an index of WINDS
    setWind(index) {
        this.universe.setEvolution({ wind: index });
    }

    setSlowMotion(on) {
        this.universe.evolution.slowMotion = on;
    }

    // Move the time to when `star` is `age` Myr old; every other body goes along
    setStarAge(star, age) {
        const elapsed = (age - star.life.ageNow) * MYR;
        this.clock.seek(elapsed);
        this.universe.seek(elapsed);
    }

    // Supernovae and nebulae get an effect, and the HUD tells what happened to the star in focus and
    // which stars died
    #takeStarEvents() {
        const events = this.universe.evolution.takeEvents();
        if (events.length === 0) return;
        const focus = this.starInFocus;
        for (const event of events) {
            const { text, effect } = describeChange(event);
            if (effect) this.renderer.addEffect(effect, event.star);
            if (text && (event.star === focus || effect)) this.news.push({ text, star: event.star, rank: (event.star === focus) + (effect ? 2 : 0) });
        }
    }

    // For view changes from user input: while flying, they hurry the flight to its end instead
    steer(change) {
        if (this.flying) this.skipFlight();
        else change();
    }

    /**
     * Fly to `body` and keep it centered (with reduced motion, go there at once). With `zoom` (chosen on
     * the map or in the panels) it is framed up close: its system in view, or the body FOLLOW_SIZE px in
     * radius; chosen again, the view switches between that and its context (showContext). Without, the
     * zoom stays as it is.
     */
    follow(body, { zoom = false } = {}) {
        if (zoom && body === this.camera.target) {
            this.showContext(body, this.#context !== body);
            return;
        }
        this.camera.follow(body, zoom ? this.frameScale(body) : this.camera.scale, { instant: this.still });
        this.#framing = zoom ? body : null;
        this.#context = null;
    }

    // The view of `body` in its context (contextLevel), or null if it has none
    contextOf(body) {
        return contextLevel(this.universe, body, fittedRadius(this.frameScale(body), this.camera.free));
    }

    // Show the followed `body` in its context (contextLevel: its whole orbit, centered on what it goes
    // around, or it and the Sun), still following it; or, not `inContext` or without one, up close
    showContext(body, inContext = true) {
        const near = this.frameScale(body);
        const context = inContext ? this.contextOf(body) : null;
        const scale = context ? fitScale(context.radius, this.camera.free) : near;
        this.camera.follow(body, scale, { instant: this.still, around: context?.around ?? null });
        this.#context = context ? body : null;
        this.#framing = null;
    }

    // Whether the followed body is shown in its context
    get inContext() {
        return this.#context !== null && this.#context === this.camera.target;
    }

    // The scale to see a chosen body at: with all its moons (or a star's planets and companions) in the
    // free part of the screen, or FOLLOW_SIZE px in radius
    frameScale(body) {
        const system = systemReach(this.universe, body);
        return system > 0 ? fitScale(SYSTEM_MARGIN * system, this.camera.free) : FOLLOW_SIZE / body.radius;
    }

    // Once the focus card of a chosen body is open and the HUD has measured the room it leaves, fit the
    // view into that room
    refit() {
        const body = this.#framing;
        this.#framing = null;
        if (!body || this.camera.target !== body) return;
        const scale = this.frameScale(body);
        const planned = this.camera.flight?.to.scale ?? this.camera.scale;
        if (Math.abs(Math.log(scale / planned)) > REFIT) this.camera.follow(body, scale, { instant: this.still });
    }

    unfollow() {
        this.camera.unfollow();
        this.#context = null;
    }

    // Back to where the app starts: the inner planets around the Sun, following nothing
    goHome() {
        const { sun } = this.universe.groups;
        this.#context = null;
        this.camera.flyTo(sun.x, sun.y, DEFAULT_SCALE, { instant: this.still });
    }

    // Whether the view is there, or on its way: around the Sun near the scale it starts at
    get isHome() {
        const { camera } = this;
        const { sun } = this.universe.groups;
        const to = camera.flight?.to;
        const scale = to?.scale ?? camera.scale;
        const target = camera.flight ? null : camera.target;
        if (target && target !== sun) return false;
        const at = to?.anchor ?? camera.centered ?? camera;
        return Math.abs(Math.log(scale / DEFAULT_SCALE)) < HOME_SCALE && Math.hypot(at.x - sun.x, at.y - sun.y) * scale < HOME_PX;
    }

    zoom(factor, sx, sy) {
        this.camera.zoom(factor, sx, sy);
    }

    // Views worth jumping to, for the followed body and along the scale of the universe (levels.js).
    // A point jumped to (a star and the Sun) stays among them while the view is there, though its body
    // isn't followed any more.
    zoomLevels() {
        const levels = zoomLevels(this.universe, this.followed);
        const spot = this.#spot;
        if (!spot) return levels;
        const { camera } = this;
        const anchor = camera.flight?.to.anchor;
        const there = !camera.target && (anchor
            ? anchor.x === spot.x && anchor.y === spot.y
            : Math.hypot(camera.x - spot.x, camera.y - spot.y) * camera.scale < 1);
        if (!there) {
            this.#spot = null;
            return levels;
        }
        return [...levels, spot].sort((a, b) => b.radius - a.radius);
    }

    // Jump to one of zoomLevels(): follow its body, or fly to its point, with it fitting into the part
    // of the screen the HUD leaves free
    goTo(level) {
        const scale = fitScale(level.radius, this.camera.free);
        this.#context = null;
        if (level.target) {
            this.camera.follow(level.target, scale, { instant: this.still });
        } else {
            this.#spot = { ...level, color: level.color ?? this.followed?.color };
            this.camera.flyTo(level.x, level.y, scale, { instant: this.still });
        }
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
