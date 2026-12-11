// Draws a frame: the starfield, orbits, bodies and labels.
// It is also the `view` that bodies draw themselves with: world positions go through the camera
// to screen pixels in JavaScript, so precision holds at any zoom.
import { Starfield } from './Starfield.js';
import { LabelLayout } from './labels.js';
import { labelColor } from './color.js';
import { Textures } from './textures.js';
import { detailLines, reachLines } from '../describe.js';
import { formatLength, unit } from '../format.js';
import { locale, nameOf, t } from '../i18n.js';
import { habitableZone } from '../evolution.js';
import { AU, HOVER_DISTANCE, LY, TAU, deg } from '../constants.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const TITLE_FONT = `600 13px ${FONT}`;
const LINE_FONT = `500 12px ${FONT}`;
const LINE_HEIGHT = 17;
const BACKDROP = { x: 10, y: 7, radius: 10 };   // padding and corner radius of the hovered body's details
const MARKER = 1.5;          // px: bodies smaller than this on screen are drawn as a dot this size
const MARKER_GAP = 4;        // px a body must be from its parent on screen to get a dot
const LABEL_GAP = 25;        // px a body must be from its parent on screen to get a name label
const MINOR_COLOR = '#8b95a7';   // names of small bodies and spacecraft, quieter than the rest and placed last
const MAX_GLOW = 1e5;        // px: glows bigger than this would cover the whole screen anyway
const RULER_ANGLE = deg(65); // direction of the lines that show how far structures reach
const SQRT_PI = Math.sqrt(Math.PI);
const SPRITE_PAD = 6;        // px around a label's cached picture, room for its shadow
const MAX_SPRITES = 400;     // label pictures kept, the least recently used dropped first
const MAX_WIDTHS = 3000;     // label widths kept: every star queues its label, if not every one is drawn
const NEW_SPRITES = 8;       // label pictures made per frame at most, so a frame with many new labels doesn't stall

// Zoom levels (px per meter) above which some things are drawn
const BELTS_FROM = 1e-12;            // main belt and Kuiper belt; below it the Oort cloud
const OORT_FROM = 5e-14;
const MOON_ORBITS_FROM = 1e-8;
const SATELLITE_ORBITS_FROM = 1e-7;
const MIN_STRUCTURE = 5;             // px: smallest structure circle drawn

// Rings around the Sun at round distances, among the stars: 1, 2 and 5 light-years times a power of ten
const VOID = '#000';                 // past the edge of the observable universe: black, without background stars
const RINGS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4].map(ly => ly * LY);
const MIN_RING = 60;                 // px: smallest ring drawn
const MAX_RINGS = 3;
const RING_COLOR = '#8cc8ff';
const RING_ANGLE = deg(-58);         // where their distances are written, clear of the rulers of structures
const COMPARE = 6;                   // stars a hovered star is compared with, the nearest in size

// What a dying star throws off, drawn for a few real seconds: a shell that grows from the star
const EFFECTS = {
    nebula: { seconds: 4, color: '#7fe0d0', flash: 0 },
    supernova: { seconds: 3.5, color: '#ffd9a0', flash: 1 }
};
const HABITABLE = '#5ee3a1';

// A least-recently-used cache in a Map: a hit moves to the back, and the front is dropped when full
function cached(map, key) {
    const value = map.get(key);
    if (value !== undefined) {
        map.delete(key);
        map.set(key, value);
    }
    return value;
}

function store(map, key, value, max) {
    map.set(key, value);
    if (map.size > max) map.delete(map.keys().next().value);
}

export class Renderer {
    hovered = null;   // body under the pointer, drawn with details
    pointer = null;   // {x, y} in CSS px, or null
    timeSpeed = 0;    // simulated seconds per real second
    frameSeconds = 0; // real seconds since the last frame
    motion = 0;       // real seconds that time has been running, for things that move at their own pace
    textures = new Textures();
    labels = [];      // labels queued for this frame
    effects = [];     // { kind, star, start } for dying stars
    #batch = null;    // shapes being collected by batch(), or null
    #sprites = new Map();   // label pictures: drawing text with a shadow every frame is slow on phones
    #widths = new Map();    // label text -> its width in px
    #lastSeconds = 0;
    #spriteBudget = 0;      // label pictures that may still be made this frame

    constructor(canvas, camera, images = {}, { still = false } = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.camera = camera;
        this.images = images;
        this.still = still;
        this.starfield = new Starfield({ still });
        this.glows = new Map();
        this.dpr = 1;
    }

    get scale() {
        return this.camera.scale;
    }

    sx(x) {
        return this.camera.screenX(x);
    }

    sy(y) {
        return this.camera.screenY(y);
    }

    // At low detail the canvas has a quarter of the pixels or fewer, and half the background stars
    get lowDetail() {
        return this.starfield.lowDetail;
    }

    set lowDetail(low) {
        this.starfield.lowDetail = low;
    }

    // Match the canvas to the viewport, with up to 2 device pixels per CSS pixel, or 1 at low detail
    resize(width, height, devicePixelRatio = 1) {
        const dpr = Math.min(devicePixelRatio || 1, this.lowDetail ? 1 : 2);
        const w = Math.round(width * dpr);
        const h = Math.round(height * dpr);
        if (this.canvas.width === w && this.canvas.height === h && this.camera.width === width && this.camera.height === height) return;
        if (dpr !== this.dpr) this.#sprites.clear();
        this.dpr = dpr;
        this.canvas.width = w;
        this.canvas.height = h;
        this.camera.resize(width, height);
        this.starfield.resize(width, height);
    }

    // ---- What is visible ----

    // Is the body far enough from its parent on screen to be told apart from it?
    isSeparated(body, gap) {
        return body.distance === 0 && body.parent?.type === 'Root' || body.distance * this.scale > gap;
    }

    // Is the body drawn at the current zoom, either at its real size or as a dot?
    isShown(body) {
        return !body.hidden && (body.radius * this.scale >= MARKER || this.isSeparated(body, MARKER_GAP));
    }

    isStructureShown(structure) {
        const r = structure.radius * this.scale;
        return r > MIN_STRUCTURE && r < this.camera.width * 10;
    }

    isNearPointer(sx, sy, radius) {
        return this.pointer !== null && Math.hypot(this.pointer.x - sx, this.pointer.y - sy) < radius + HOVER_DISTANCE;
    }

    // ---- Drawing primitives for bodies ----

    fillCircle(sx, sy, radius, color) {
        if (this.#batch) {
            const list = this.#batch.get(color);
            if (list) list.push(sx, sy, radius);
            else this.#batch.set(color, [sx, sy, radius]);
            return;
        }
        const ctx = this.ctx;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, TAU);
        ctx.fill();
    }

    strokeCircle(sx, sy, radius, color, width, alpha) {
        const ctx = this.ctx;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
    }

    // A round picture of `radius` px around a screen point
    image(texture, sx, sy, radius, { turn = 0, alpha = 1 } = {}) {
        const ctx = this.ctx;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(sx, sy);
        if (turn) ctx.rotate(turn);
        ctx.drawImage(texture, -radius, -radius, radius * 2, radius * 2);
        ctx.restore();
    }

    // The edge of a structure: a circle that glows inward. The glow is a few faint bands, which are
    // much cheaper to draw than a gradient.
    bubble(sx, sy, radius, color, strength = 1) {
        const depth = Math.min(radius * .25, 36);
        if (!this.camera.isRingOnScreen(sx, sy, radius - depth, radius + 1)) return;
        for (const band of [depth, depth * .6, depth * .25]) this.strokeCircle(sx, sy, radius - band / 2, color, band, .04 * strength);
        this.strokeCircle(sx, sy, radius, color, 1.25, .7 * strength);
    }

    // A dashed line from one screen point to another
    dashes(x1, y1, x2, y2, color, alpha) {
        const ctx = this.ctx;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 5]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
    }

    /**
     * Draw many small things at once: circles drawn inside `draw()` are grouped by color and drawn when
     * it returns. Each group sets the canvas state once, and dots up to 1.5 px across become squares of
     * the same area, which look the same and are much cheaper to draw.
     */
    batch(draw) {
        if (this.#batch) {
            draw();
            return;
        }
        this.#batch = new Map();
        try {
            draw();
        } finally {
            const groups = this.#batch;
            this.#batch = null;
            for (const [color, list] of groups) this.#fillGroup(color, list);
        }
    }

    #fillGroup(color, list) {
        const ctx = this.ctx;
        ctx.fillStyle = color;
        for (let i = 0; i < list.length; i += 3) {
            const sx = list[i], sy = list[i + 1], r = list[i + 2];
            if (r < .75) {
                const side = r * SQRT_PI;
                ctx.fillRect(sx - side / 2, sy - side / 2, side, side);
            } else {
                ctx.beginPath();
                ctx.arc(sx, sy, r, 0, TAU);
                ctx.fill();
            }
        }
    }

    // A body as a filled circle, at least a small dot (`marker` px in radius) if it is shown at all
    disc(body, marker = MARKER) {
        let r = body.radius * this.scale;
        if (r < marker) {
            if (!this.isSeparated(body, MARKER_GAP)) return;
            r = marker;
        }
        const sx = this.sx(body.x);
        const sy = this.sy(body.y);
        if (this.camera.isOnScreen(sx, sy, r)) this.fillCircle(sx, sy, r, body.color);
    }

    // A body drawn as one of the images, sized to its radius
    picture(body, key) {
        const size = body.radius * this.scale;
        const image = this.images[key];
        if (!image || size < 6) {
            this.disc(body);
            return;
        }
        const sx = this.sx(body.x);
        const sy = this.sy(body.y);
        if (this.camera.isOnScreen(sx, sy, size)) this.ctx.drawImage(image, sx - size / 2, sy - size / 2, size, size);
    }

    // A soft round glow fading out at `radius`
    glow(sx, sy, radius, color, alpha) {
        if (radius > MAX_GLOW) return;
        let sprite = this.glows.get(color);
        if (!sprite) {
            sprite = document.createElement('canvas');
            sprite.width = sprite.height = 64;
            const g = sprite.getContext('2d');
            g.fillStyle = color;
            g.fillRect(0, 0, 64, 64);
            const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
            fade.addColorStop(.35, 'rgba(0, 0, 0, .35)');
            fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
            g.globalCompositeOperation = 'destination-in';
            g.fillStyle = fade;
            g.fillRect(0, 0, 64, 64);
            this.glows.set(color, sprite);
        }
        this.ctx.globalAlpha = alpha;
        this.ctx.drawImage(sprite, sx - radius, sy - radius, radius * 2, radius * 2);
        this.ctx.globalAlpha = 1;
    }

    // ---- Labels ----
    // Labels are queued while the frame is drawn, then placed most important first so they don't
    // overlap. With several lines, the first is a title and the rest are dimmer.

    // Queue a label at a screen point. A higher rank is placed first; Infinity is always shown.
    label(lines, sx, sy, color, { rank = 0, align = 'left', backdrop = false } = {}) {
        this.labels.push({ lines: Array.isArray(lines) ? lines : [lines], sx, sy, color, rank, align, backdrop });
    }

    font(lines, i) {
        return lines.length > 1 && i === 0 ? TITLE_FONT : LINE_FONT;
    }

    textWidth(lines) {
        const key = lines.join('\n');
        let width = cached(this.#widths, key);
        if (width === undefined) {
            width = 0;
            lines.forEach((line, i) => {
                this.ctx.font = this.font(lines, i);
                width = Math.max(width, this.ctx.measureText(line).width);
            });
            store(this.#widths, key, width, MAX_WIDTHS);
        }
        return width;
    }

    // The screen box a label covers, backdrop included
    labelBox({ lines, sx, sy, align, backdrop }) {
        const width = this.textWidth(lines);
        const left = align === 'right' ? sx - width : sx;
        const top = sy - LINE_HEIGHT / 2;
        const pad = backdrop ? BACKDROP : { x: 0, y: 0 };
        return { left: left - pad.x, top: top - pad.y, right: left + width + pad.x, bottom: top + lines.length * LINE_HEIGHT + pad.y };
    }

    drawLabels() {
        const { width, height } = this.camera;
        const layout = new LabelLayout();
        // Sorting is stable, so labels of the same rank keep the order they were queued in
        for (const label of this.labels.sort((a, b) => b.rank - a.rank)) {
            const box = this.labelBox(label);
            if (box.right < 0 || box.bottom < 0 || box.left > width || box.top > height) continue;
            if (layout.place(box, label.rank === Infinity)) this.drawLabel(label, box);
        }
    }

    drawLabel(label, box) {
        if (label.backdrop) {
            this.drawLabelWithBackdrop(label, box);
            return;
        }
        // A label without a backdrop is drawn once into a small picture, kept for later frames.
        // It goes on whole device pixels, so the text stays as sharp as if drawn directly.
        const sprite = this.labelSprite(label);
        if (!sprite) {
            // Over this frame's budget: draw it directly this time
            this.ctx.save();
            this.ctx.shadowColor = 'rgba(0, 0, 0, .85)';
            this.ctx.shadowBlur = 4;
            this.drawLines(this.ctx, label.lines, label.sx, label.sy, label.color, label.align);
            this.ctx.restore();
            return;
        }
        const dpr = this.dpr;
        const left = Math.round((box.left - SPRITE_PAD) * dpr) / dpr;
        const top = Math.round((box.top - SPRITE_PAD) * dpr) / dpr;
        this.ctx.drawImage(sprite, left, top, sprite.width / dpr, sprite.height / dpr);
    }

    // The label's picture, made now if this frame's budget allows, or null
    labelSprite({ lines, color, align }) {
        const key = `${color}\n${align}\n${lines.join('\n')}`;
        let sprite = cached(this.#sprites, key);
        if (sprite) return sprite;
        if (this.#spriteBudget <= 0) return null;
        this.#spriteBudget--;
        const width = this.textWidth(lines);
        const dpr = this.dpr;
        sprite = document.createElement('canvas');
        sprite.width = Math.ceil((width + 2 * SPRITE_PAD) * dpr);
        sprite.height = Math.ceil((lines.length * LINE_HEIGHT + 2 * SPRITE_PAD) * dpr);
        const g = sprite.getContext('2d');
        g.scale(dpr, dpr);
        g.shadowColor = 'rgba(0, 0, 0, .85)';
        g.shadowBlur = 4;
        this.drawLines(g, lines, align === 'right' ? SPRITE_PAD + width : SPRITE_PAD, SPRITE_PAD + LINE_HEIGHT / 2, color, align);
        store(this.#sprites, key, sprite, MAX_SPRITES);
        return sprite;
    }

    // The hovered body's details: their numbers change every frame, so they are drawn directly
    drawLabelWithBackdrop({ lines, sx, sy, color, align }, box) {
        const ctx = this.ctx;
        ctx.save();
        ctx.fillStyle = 'rgba(8, 12, 24, .8)';
        ctx.strokeStyle = 'rgba(255, 255, 255, .1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, BACKDROP.radius);
        ctx.fill();
        ctx.stroke();
        this.drawLines(ctx, lines, sx, sy, color, align);
        ctx.restore();
    }

    drawLines(ctx, lines, x, y, color, align) {
        ctx.fillStyle = labelColor(color);
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        lines.forEach((line, i) => {
            ctx.font = this.font(lines, i);
            ctx.globalAlpha = lines.length > 1 && i > 0 ? .75 : 1;
            ctx.fillText(line, x, y + i * LINE_HEIGHT);
        });
        ctx.globalAlpha = 1;
    }

    // ---- The frame ----

    render({ universe, showOrbits, hovered, pointer, seconds = 0, timeSpeed = 0, focusStar = null }) {
        const { ctx, camera } = this;
        const g = universe.groups;
        const scale = camera.scale;
        this.hovered = hovered;
        this.pointer = pointer;
        this.timeSpeed = timeSpeed;
        this.frameSeconds = seconds - this.#lastSeconds;
        this.#lastSeconds = seconds;
        if (timeSpeed > 0 && !this.still) this.motion += this.frameSeconds;
        this.textures.nextFrame();
        this.labels = [];
        this.#spriteBudget = NEW_SPRITES;

        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, camera.width, camera.height);
        this.starfield.draw(ctx, seconds);
        if (universe.edge) this.drawVoid(universe.edge);

        const structures = g.structures.filter(s => this.isStructureShown(s));
        const there = body => !body.hidden;

        if (focusStar && !focusStar.hidden) this.drawHabitableZone(focusStar);
        if (!g.sun.hidden) this.drawRings(g.sun);

        // Orbits; those of small bodies and spacecraft only while followed or hovered, so they don't crowd
        const target = camera.target;
        for (const planet of g.planets.filter(there)) planet.drawOrbit(this);
        if (showOrbits && scale > BELTS_FROM) for (const dwarf of g.dwarfs.filter(there)) if (!dwarf.minor) dwarf.drawOrbit(this);
        if (scale > (showOrbits ? BELTS_FROM : MOON_ORBITS_FROM)) for (const moon of g.moons.filter(there)) moon.drawOrbit(this);
        if (scale > SATELLITE_ORBITS_FROM) for (const satellite of g.satellites.filter(there)) satellite.drawOrbit(this);
        if (target?.minor && target !== hovered && !target.hidden) target.drawOrbit?.(this);
        if (hovered && !hovered.hidden) hovered.drawOrbit?.(this, 1);

        // Bodies, back to front
        for (const structure of structures) structure.draw(this);
        for (const blackHole of [...g.blackHoles, g.god]) blackHole.draw(this);
        for (const star of g.stars) if (!star.hidden) star.draw(this);
        this.batch(() => {
            if (scale > BELTS_FROM) {
                for (const asteroid of g.belts.main) asteroid.draw(this);
                for (const asteroid of g.belts.kuiper) asteroid.draw(this);
            } else if (scale > OORT_FROM) {
                for (const asteroid of g.belts.oort) asteroid.draw(this);
            }
        });
        if (!g.sun.hidden) g.sun.draw(this);
        for (const group of [g.planets, g.dwarfs, g.moons, g.exoplanets, g.satellites, g.craft]) {
            for (const body of group) if (!body.hidden) body.draw(this);
        }
        this.drawEffects(seconds);

        if (hovered) this.drawComparison(hovered, universe);
        this.queueLabels(universe, structures);
        this.drawLabels();
    }

    // Bodies to compare a hovered body with, drawn below it at the same scale
    comparisonsFor(body, universe) {
        const g = universe.groups;
        const earth = universe.get('Earth');
        const moon = universe.get('Moon');
        let others = [];
        if (body === g.sun) others = g.planets;
        else if (['Planet', 'Dwarf', 'Exoplanet'].includes(body.type)) others = [earth, moon];
        else if (body.type === 'Moon') others = [moon];
        else if (body.type === 'Star') others = [g.sun, ...this.nearestInSize(body, [...g.stars, ...g.blackHoles])];
        else if (body.type === 'Black Hole') others = [earth, g.sun, ...this.nearestInSize(body, [...g.stars, ...g.blackHoles])];
        return others.filter(other => other && other !== body && !other.hidden);
    }

    // The few of `bodies` nearest in size to `body`, largest first
    nearestInSize(body, bodies) {
        const size = other => Math.abs(Math.log(other.radius / body.radius));
        return bodies
            .filter(other => other !== body && !other.hidden && other.radius > 0)
            .sort((a, b) => size(a) - size(b))
            .slice(0, COMPARE)
            .sort((a, b) => b.radius - a.radius);
    }

    drawComparison(body, universe) {
        const r = body.radius * this.scale;
        if (r < 20) return;
        const sx = this.sx(body.x);
        let y = this.sy(body.y) + r;
        for (const other of this.comparisonsFor(body, universe)) {
            const otherR = other.radius * this.scale;
            y += 25 + otherR;
            if (y - otherR > this.camera.height) break;
            this.fillCircle(sx, y, Math.max(otherR, .5), other.color);
            // On the left, clear of the hovered body's details on the right
            this.label(nameOf(other), sx - Math.max(otherR, 2) - 8, y, other.color, { rank: Infinity, align: 'right' });
            y += otherR;
        }
    }

    // Names, and details for structures, spacecraft and the hovered body.
    // Bigger bodies on screen win where labels would overlap; the followed and hovered ones always win.
    queueLabels(universe, structures) {
        const g = universe.groups;
        const scale = this.scale;
        const { hovered, camera } = this;
        // Stars too small to see by the size of their dot, so the brighter ones are named first
        const marker = body => body.dot ?? MARKER;
        const rank = body => (body === camera.target ? Number.MAX_VALUE : Math.max(body.extent * scale, body.dot ?? 0));

        for (const body of universe.pickable) {
            if (body === hovered || body.hidden || body.type === 'Probe' || body.type === 'Photon') continue;
            // Small bodies and spacecraft are named quietly, where there is room, unless followed
            const quiet = body.minor && body !== camera.target;
            const color = quiet ? MINOR_COLOR : body.color;
            const order = quiet ? 0 : rank(body);
            // Too fast to follow by eye: its name stays in one place on its orbit, with how often it goes round
            const anchor = body.labelAnchor?.(this);
            if (anchor) {
                if (camera.isOnScreen(anchor.x, anchor.y, 0)) this.label([nameOf(body), anchor.rate], anchor.x + 8, anchor.y, color, { rank: order });
                continue;
            }
            if (!this.isSeparated(body, LABEL_GAP)) continue;
            const r = Math.max(body.extent * scale, marker(body));
            const sx = this.sx(body.x);
            const sy = this.sy(body.y);
            if (camera.isOnScreen(sx, sy, r)) this.label(nameOf(body), sx + r + 8, sy, color, { rank: order });
        }

        // Probes and light leaving the Sun always show how far and how fast they go; probes quietly
        for (const craft of g.craft) {
            const flying = craft.type === 'Probe' || craft.type === 'Photon';
            const quiet = craft.minor && craft !== camera.target;
            if (flying && craft !== hovered && !craft.hidden && craft.distance * scale > 5) this.details(craft, { rank: quiet ? 0 : rank(craft), quiet });
        }

        for (const structure of structures) this.queueReach(structure, g.sun, rank(structure));
        // How far away the followed and the hovered body are
        for (const body of new Set([camera.target, hovered])) {
            if (body && !body.hidden && !g.sun.hidden && ['Star', 'Black Hole'].includes(body.type)) this.drawDistance(g.sun, body, body.color);
        }
        if (g.god !== hovered && g.god.radius * scale < camera.width * 10) this.details(g.god, { rank: rank(g.god) });

        if (scale > OORT_FROM && scale <= BELTS_FROM) {
            const at = 3500 * AU;
            this.label(t('Oort Cloud'), this.sx(g.sun.x + at * Math.cos(deg(-45))), this.sy(g.sun.y + at * Math.sin(deg(-45))), 'grey');
        }

        if (hovered) this.details(hovered, { rank: Infinity, backdrop: true });
    }

    // Nothing past the edge of the observable universe: the screen around it is black, the background
    // stars and the sky's glow only inside it
    drawVoid(edge) {
        const { ctx } = this;
        const { width, height } = this.camera;
        const r = edge.radius * this.scale;
        const sx = this.sx(edge.x);
        const sy = this.sy(edge.y);
        // All of the screen inside it, so the edge is out of sight (and its radius may be too large to draw)
        if (Math.hypot(Math.max(sx, width - sx), Math.max(sy, height - sy)) <= r) return;
        ctx.fillStyle = VOID;
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        // Unless all of it lies off the screen, leave a hole where it is
        const nearX = Math.min(Math.max(sx, 0), width);
        const nearY = Math.min(Math.max(sy, 0), height);
        if (Math.hypot(sx - nearX, sy - nearY) < r) ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill('evenodd');
    }

    // Rings around the Sun at round distances while stars are in view, so how far they are can be read
    drawRings(sun) {
        const { width, height } = this.camera;
        const sx = this.sx(sun.x);
        const sy = this.sy(sun.y);
        const far = Math.hypot(width, height);
        const rings = RINGS.filter(r => r * this.scale >= MIN_RING && r * this.scale < far
            && this.camera.isRingOnScreen(sx, sy, r * this.scale - 1, r * this.scale + 1)).slice(-MAX_RINGS);
        if (rings.length === 0) return;
        const ctx = this.ctx;
        ctx.setLineDash([2, 6]);
        for (const r of rings) {
            const px = r * this.scale;
            this.strokeCircle(sx, sy, px, RING_COLOR, 1, .16);
            this.label(`${(r / LY).toLocaleString(locale())} ${unit('ly')}`, sx + px * Math.cos(RING_ANGLE) + 6, sy + px * Math.sin(RING_ANGLE), RING_COLOR, { rank: -2 });
        }
        ctx.setLineDash([]);
    }

    // The habitable zone around a star: where a planet like the Earth would have liquid water
    drawHabitableZone(star) {
        const lum = star.life?.state?.lum;
        if (!(lum > 0)) return;
        const { inner, outer } = habitableZone(lum);
        const r1 = inner * this.scale;
        const r2 = outer * this.scale;
        const sx = this.sx(star.x);
        const sy = this.sy(star.y);
        if (r2 < 12 || r1 > 2e6 || r2 - r1 < 2 || !this.camera.isRingOnScreen(sx, sy, r1, r2)) return;
        const ctx = this.ctx;
        ctx.globalAlpha = .07;
        ctx.fillStyle = HABITABLE;
        ctx.beginPath();
        ctx.arc(sx, sy, r2, 0, TAU);
        ctx.arc(sx, sy, r1, 0, TAU, true);
        ctx.fill();
        ctx.setLineDash([3, 6]);
        for (const r of [r1, r2]) this.strokeCircle(sx, sy, r, HABITABLE, 1, .35);
        ctx.setLineDash([]);
        const at = deg(-115);
        const mid = (r1 + r2) / 2;
        if (r2 - r1 > 14) this.label(t('Habitable zone'), sx + mid * Math.cos(at), sy + mid * Math.sin(at), HABITABLE, { rank: -1, align: 'right' });
    }

    // ---- Effects ----

    // A shell thrown off by a dying star: 'nebula' (a white dwarf is left) or 'supernova'
    addEffect(kind, star) {
        if (!EFFECTS[kind]) return;
        this.effects.push({ kind, star, start: null });
    }

    drawEffects(seconds) {
        if (this.effects.length === 0) return;
        const ctx = this.ctx;
        const { width, height } = this.camera;
        this.effects = this.effects.filter(effect => {
            effect.start ??= seconds;
            const { seconds: length, color, flash } = EFFECTS[effect.kind];
            const t = (seconds - effect.start) / length;
            if (t >= 1) return false;
            const sx = this.sx(effect.star.x);
            const sy = this.sy(effect.star.y);
            const size = Math.min(Math.max(width, height) * .35, 260);
            const r = Math.max(effect.star.radius * this.scale, 2) + size * (1 - (1 - t) ** 3);
            if (!this.camera.isOnScreen(sx, sy, r + 20)) return true;
            if (flash && t < .25) this.glow(sx, sy, size * .6 * (1 + t * 2), '#fff6e0', .9 * (1 - t / .25));
            const fade = (1 - t) ** 1.5;
            for (const [band, alpha] of [[14, .08], [6, .16], [1.5, .7]]) this.strokeCircle(sx, sy, r, color, band, alpha * fade);
            ctx.globalAlpha = 1;
            return true;
        });
    }

    // How far a structure reaches: a dashed line from its center to its edge, with the name and length there.
    // The lines of nested structures lie on top of each other, like one ruler.
    queueReach(structure, sun, rank) {
        const r = structure.radius * this.scale;
        const sx = this.sx(structure.x);
        const sy = this.sy(structure.y);
        const x = sx + r * Math.cos(RULER_ANGLE);
        const y = sy + r * Math.sin(RULER_ANGLE);
        if (r > 24 && this.camera.isOnScreen(x, y, 40)) {
            this.dashes(sx, sy, x, y, structure.color, .45);
            this.fillCircle(x, y, 2.5, structure.color);
        }
        const lines = reachLines(structure);
        // On the other side of the point where it would leave the screen
        const left = x + 9 + this.textWidth(lines) > this.camera.width;
        this.label(lines, left ? x - 9 : x + 9, y + 9, structure.color, { rank, align: left ? 'right' : 'left' });
        if (structure.distance > 0 || structure.parent.type === 'Black Hole') this.drawDistance(sun, structure, structure.color);
    }

    // A dashed line between the Sun and a body, with the distance in the middle
    drawDistance(sun, body, color) {
        const x1 = this.sx(sun.x), y1 = this.sy(sun.y), x2 = this.sx(body.x), y2 = this.sy(body.y);
        const length = Math.hypot(x2 - x1, y2 - y1);
        const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
        if (length < 70 || !this.camera.isOnScreen(x1, y1) || !this.camera.isOnScreen(x2, y2)) return;
        this.dashes(x1, y1, x2, y2, color, .6);
        this.label(formatLength(body.distanceTo(sun)), midX + 8, midY, color, { rank: length });
    }

    // A body's name and numbers, starting just outside it at the lower right; `quiet`, only its name.
    // With a backdrop it moves to the other side of the body where it would leave the screen.
    details(body, { rank, backdrop = false, quiet = false }) {
        const lines = quiet ? [nameOf(body)] : detailLines(body);
        const corner = Math.max(body.extent * this.scale, MARKER) / Math.SQRT2 + 6;
        const pad = backdrop ? BACKDROP : { x: 0, y: 0 };
        const cx = this.sx(body.x);
        const cy = this.sy(body.y);
        let sx = cx + corner + pad.x;
        let sy = cy + corner + pad.y + LINE_HEIGHT / 2;
        let align = 'left';
        if (backdrop) {
            if (sx + this.textWidth(lines) + pad.x > this.camera.width) {
                sx = cx - corner - pad.x;
                align = 'right';
            }
            if (sy + (lines.length - .5) * LINE_HEIGHT + pad.y > this.camera.height) {
                sy = cy - corner - pad.y - (lines.length - .5) * LINE_HEIGHT;
            }
        }
        this.label(lines, sx, sy, quiet ? MINOR_COLOR : body.color, { rank, align, backdrop });
    }
}
