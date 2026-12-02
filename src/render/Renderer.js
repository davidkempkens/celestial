// Draws a frame: the starfield, orbits, bodies and labels.
// It is also the `view` that bodies draw themselves with: world positions go through the camera
// to screen pixels in JavaScript, so precision holds at any zoom.
import { Starfield } from './Starfield.js';
import { LabelLayout } from './labels.js';
import { labelColor } from './color.js';
import { detailLines } from '../describe.js';
import { AU, HOVER_DISTANCE, TAU, deg } from '../constants.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const TITLE_FONT = `600 13px ${FONT}`;
const LINE_FONT = `500 12px ${FONT}`;
const LINE_HEIGHT = 17;
const BACKDROP = { x: 10, y: 7, radius: 10 };   // padding and corner radius of the hovered body's details
const MARKER = 1.5;          // px: bodies smaller than this on screen are drawn as a dot this size
const MARKER_GAP = 4;        // px a body must be from its parent on screen to get a dot
const LABEL_GAP = 25;        // px a body must be from its parent on screen to get a name label
const MAX_GLOW = 1e5;        // px: glows bigger than this would cover the whole screen anyway

// Zoom levels (px per meter) above which some things are drawn
const BELTS_FROM = 1e-12;            // main belt and Kuiper belt; below it the Oort cloud
const OORT_FROM = 5e-14;
const MOON_ORBITS_FROM = 1e-8;
const SATELLITE_ORBITS_FROM = 1e-7;
const MIN_STRUCTURE = 5;             // px: smallest structure circle drawn

export class Renderer {
    hovered = null;   // body under the pointer, drawn with details
    pointer = null;   // {x, y} in CSS px, or null
    labels = [];      // labels queued for this frame

    constructor(canvas, camera, images = {}, { still = false } = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.camera = camera;
        this.images = images;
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

    // Match the canvas to the viewport, with up to 2 device pixels per CSS pixel
    resize(width, height, devicePixelRatio = 1) {
        const dpr = Math.min(devicePixelRatio || 1, 2);
        const w = Math.round(width * dpr);
        const h = Math.round(height * dpr);
        if (this.canvas.width === w && this.canvas.height === h && this.camera.width === width && this.camera.height === height) return;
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
        return body.radius * this.scale >= MARKER || this.isSeparated(body, MARKER_GAP);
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
        const ctx = this.ctx;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, TAU);
        ctx.fill();
    }

    // A body as a filled circle, at least a small dot if it is shown at all
    disc(body) {
        let r = body.radius * this.scale;
        if (r < MARKER) {
            if (!this.isSeparated(body, MARKER_GAP)) return;
            r = MARKER;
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
        let width = 0;
        lines.forEach((line, i) => {
            this.ctx.font = this.font(lines, i);
            width = Math.max(width, this.ctx.measureText(line).width);
        });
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

    drawLabel({ lines, sx, sy, color, align, backdrop }, box) {
        const ctx = this.ctx;
        ctx.save();
        if (backdrop) {
            ctx.fillStyle = 'rgba(8, 12, 24, .8)';
            ctx.strokeStyle = 'rgba(255, 255, 255, .1)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, BACKDROP.radius);
            ctx.fill();
            ctx.stroke();
        } else {
            ctx.shadowColor = 'rgba(0, 0, 0, .85)';
            ctx.shadowBlur = 4;
        }
        ctx.fillStyle = labelColor(color);
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        lines.forEach((line, i) => {
            ctx.font = this.font(lines, i);
            ctx.globalAlpha = lines.length > 1 && i > 0 ? .75 : 1;
            ctx.fillText(line, sx, sy + i * LINE_HEIGHT);
        });
        ctx.restore();
    }

    // ---- The frame ----

    render({ universe, showOrbits, hovered, pointer, seconds = 0 }) {
        const { ctx, camera } = this;
        const g = universe.groups;
        const scale = camera.scale;
        this.hovered = hovered;
        this.pointer = pointer;
        this.labels = [];

        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, camera.width, camera.height);
        this.starfield.draw(ctx, seconds);

        const structures = g.structures.filter(s => this.isStructureShown(s));

        // Orbits
        if (showOrbits) for (const structure of structures) structure.drawOrbits(this);
        for (const planet of g.planets) planet.drawOrbit(this);
        if (showOrbits && scale > BELTS_FROM) for (const body of [...g.dwarfs, ...g.moons]) body.drawOrbit(this);
        if (scale > MOON_ORBITS_FROM) for (const moon of g.moons) moon.drawOrbit(this);
        if (scale > SATELLITE_ORBITS_FROM) for (const satellite of g.satellites) satellite.drawOrbit(this);
        hovered?.drawOrbit?.(this, .8);

        // Bodies, back to front
        for (const structure of structures) structure.draw(this);
        for (const blackHole of [...g.blackHoles, g.god]) blackHole.draw(this);
        for (const star of g.stars) star.draw(this);
        if (scale > BELTS_FROM) {
            for (const asteroid of g.belts.main) asteroid.draw(this);
            for (const asteroid of g.belts.kuiper) asteroid.draw(this);
        } else if (scale > OORT_FROM) {
            for (const asteroid of g.belts.oort) asteroid.draw(this);
        }
        g.sun.draw(this);
        for (const group of [g.planets, g.dwarfs, g.moons, g.exoplanets, g.satellites, g.craft]) {
            for (const body of group) body.draw(this);
        }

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
        else if (body.type === 'Star') others = [g.sun, ...g.stars, ...g.blackHoles];
        else if (body.type === 'Black Hole') others = [earth, g.sun, ...g.stars, ...g.blackHoles];
        return others.filter(other => other && other !== body);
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
            this.label(other.name, sx - Math.max(otherR, 2) - 8, y, other.color, { rank: Infinity, align: 'right' });
            y += otherR;
        }
    }

    // Names, and details for structures, spacecraft and the hovered body.
    // Bigger bodies on screen win where labels would overlap; the followed and hovered ones always win.
    queueLabels(universe, structures) {
        const g = universe.groups;
        const scale = this.scale;
        const { hovered, camera } = this;
        const rank = body => (body === camera.target ? Number.MAX_VALUE : body.extent * scale);

        for (const body of universe.pickable) {
            if (body === hovered || body.type === 'Probe' || body.type === 'Photon') continue;
            if (!this.isSeparated(body, LABEL_GAP)) continue;
            const r = Math.max(body.extent * scale, MARKER);
            const sx = this.sx(body.x);
            const sy = this.sy(body.y);
            if (camera.isOnScreen(sx, sy, r)) this.label(body.name, sx + r + 8, sy, body.color, { rank: rank(body) });
        }

        // Spacecraft always show how fast they go
        for (const craft of g.craft) {
            if (craft !== hovered && craft.distance * scale > 5) this.details(craft, { rank: rank(craft) });
        }

        for (const structure of structures) this.details(structure, { rank: rank(structure) });
        if (g.god !== hovered && g.god.radius * scale < camera.width * 10) this.details(g.god, { rank: rank(g.god) });

        if (scale > OORT_FROM && scale <= BELTS_FROM) {
            const at = 3500 * AU;
            this.label('Oort Cloud', this.sx(g.sun.x + at * Math.cos(deg(-45))), this.sy(g.sun.y + at * Math.sin(deg(-45))), 'grey');
        }

        if (hovered) this.details(hovered, { rank: Infinity, backdrop: true });
    }

    // A body's name and numbers, starting just outside it at the lower right.
    // With a backdrop it moves to the other side of the body where it would leave the screen.
    details(body, { rank, backdrop = false }) {
        const lines = detailLines(body);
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
        this.label(lines, sx, sy, body.color, { rank, align, backdrop });
    }
}
