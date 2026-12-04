// Pictures of galaxies, larger structures and black holes. Each is painted once, then drawn as a
// single image per frame, which is far cheaper than drawing its thousands of stars.
// The painters are generators: they yield between small steps, so the work is spread over many frames.
import { parseColor } from './color.js';
import { TAU, deg } from '../constants.js';

const SPOT = 32;     // px: size of the soft spot most pictures are made of
const BUDGET = 3;    // ms per frame spent on painting
const STEP = 100;    // things painted between two looks at the clock

// Repeatable random numbers (mulberry32), so a structure looks the same on every visit
function seeded(text) {
    let seed = 0;
    for (const ch of text) seed = Math.imul(seed ^ ch.codePointAt(0), 0x9E3779B1);
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function rgba(color, alpha) {
    const [r, g, b] = parseColor(color) ?? [255, 255, 255];
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function canvas(size) {
    const node = document.createElement('canvas');
    node.width = node.height = size;
    return node;
}

// A round gradient: stops are [position, color, alpha]
function fillRadial(g, x, y, radius, stops) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
    for (const [at, color, alpha] of stops) gradient.addColorStop(at, rgba(color, alpha));
    g.fillStyle = gradient;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

const spots = new Map();

function spot(color) {
    let sprite = spots.get(color);
    if (!sprite) {
        sprite = canvas(SPOT);
        fillRadial(sprite.getContext('2d'), SPOT / 2, SPOT / 2, SPOT / 2, [[0, color, 1], [.3, color, .45], [1, color, 0]]);
        spots.set(color, sprite);
    }
    return sprite;
}

// Paints spots and dots in coordinates from -1 to 1, adding up their light
class Brush {
    constructor(size, random) {
        this.canvas = canvas(size);
        this.g = this.canvas.getContext('2d');
        this.half = size / 2;
        this.random = random;
        this.g.globalCompositeOperation = 'lighter';
    }

    spot(x, y, radius, color, alpha) {
        const { g, half } = this;
        g.globalAlpha = alpha;
        g.drawImage(spot(color), half + (x - radius) * half, half + (y - radius) * half, radius * 2 * half, radius * 2 * half);
    }

    // A star of `px` pixels
    dot(x, y, px, color, alpha) {
        const { g, half } = this;
        g.globalAlpha = alpha;
        g.fillStyle = color;
        g.fillRect(half + x * half - px / 2, half + y * half - px / 2, px, px);
    }

    glow(stops, radius = 1) {
        this.g.globalAlpha = 1;
        fillRadial(this.g, this.half, this.half, this.half * radius, stops);
    }

    // Roughly normally distributed, mostly within ±1
    scatter() {
        return (this.random() + this.random() + this.random() - 1.5) * 1.15;
    }

    pick(list) {
        return list[Math.floor(this.random() * list.length)];
    }
}

// ---- Structures, by the `look` in bodies.json ----

const SUN_AT = { radius: .267, angle: deg(-87) };   // the Sun's place in the Milky Way, in its Orion Arm

function* spiral(brush, color) {
    const { random } = brush;
    const inner = .1;
    const outer = .68;
    const arms = 4;
    const pitch = .21 + random() * .07;   // how tightly the arms wind
    // Turned so that an arm runs through the Sun
    const phase = SUN_AT.angle - Math.log(SUN_AT.radius / inner) / pitch;

    brush.glow([[0, '#8FA8FF', .2], [.5, '#7C93E8', .08], [1, '#6F86D8', 0]], .75);
    brush.glow([[0, '#FFF1D0', .85], [.18, color, .4], [.5, '#E8A868', .12], [1, '#C98A58', 0]], .26);

    for (let i = 0; i < 6500; i++) {
        if (i % STEP === 0) yield;
        const t = random() ** .8;
        const radius = inner + (outer - inner) * t;
        const arm = Math.floor(random() * arms);
        const angle = phase + Math.log(radius / inner) / pitch + arm * TAU / arms;
        const width = .012 + .055 * radius;
        const x = radius * Math.cos(angle) + brush.scatter() * width;
        const y = radius * Math.sin(angle) + brush.scatter() * width;
        const fade = (1 - t) ** .6 * (arm % 2 ? .55 : 1);
        if (i % 6 === 0) brush.spot(x, y, .02 + random() * .035, brush.pick(['#8FAEFF', '#A9C0FF', '#E9D4C4']), .12 * fade);
        else if (i % 71 === 0) brush.spot(x, y, .009, '#FF7FA8', .75 * fade);   // star-forming clouds
        else brush.dot(x, y, .8 + random(), brush.pick(['#FFFFFF', '#CFE0FF', '#A9C4FF', '#FFE9CC']), (.2 + random() * .6) * fade);
    }
    // The bar in the middle, and stars between the arms
    for (let i = 0; i < 160; i++) {
        const along = brush.scatter() * .11;
        const across = brush.scatter() * .022;
        brush.spot(along * .8 - across * .6, along * .6 + across * .8, .025, '#FFCB8A', .05);
    }
    yield;
    for (let i = 0; i < 1600; i++) {
        const radius = random() ** .7 * .75;
        const angle = random() * TAU;
        brush.dot(radius * Math.cos(angle), radius * Math.sin(angle), 1, '#DDE6FF', .25 * (1 - radius));
    }
}

function* elliptical(brush, color) {
    brush.glow([[0, '#FFF6E0', 1], [.06, color, .75], [.25, '#E0A871', .3], [.6, '#B98257', .09], [1, '#8A6248', 0]], .95);
    for (let i = 0; i < 900; i++) {
        const radius = brush.random() ** 1.6 * .9;
        const angle = brush.random() * TAU;
        brush.dot(radius * Math.cos(angle), radius * Math.sin(angle), 1.2, '#FFE9C9', .6 * (1 - radius));
    }
    // The jet from its black hole
    for (let i = 0; i < 40; i++) brush.spot(i * .0075, -i * .0042, .008 + i * .0006, '#8FC4FF', .5 * (1 - i / 45));
}

// A few galaxies of their own, scattered
function* group(brush, color) {
    brush.glow([[0, color, .1], [1, color, 0]]);
    for (let i = 0; i < 70; i++) {
        const radius = brush.random() ** .8 * .9;
        const angle = brush.random() * TAU;
        const x = radius * Math.cos(angle);
        const y = radius * Math.sin(angle);
        brush.spot(x, y, .008 + brush.random() ** 3 * .02, brush.pick(['#FFE7C7', '#CFDDFF', color]), .6);
        brush.dot(x, y, 1.2, '#FFFFFF', .7);
    }
}

// The cosmic web: clusters of galaxies joined by filaments
function* web(brush, color) {
    const { random } = brush;
    brush.glow([[0, color, .1], [.8, color, .05], [1, color, 0]]);
    const nodes = Array.from({ length: 90 }, () => {
        const radius = random() ** .55 * .95;
        const angle = random() * TAU;
        return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), size: random() ** 2 };
    });
    for (const node of nodes) {
        yield;
        const near = nodes.filter(other => other !== node)
            .sort((a, b) => Math.hypot(a.x - node.x, a.y - node.y) - Math.hypot(b.x - node.x, b.y - node.y))
            .slice(0, 3);
        for (const other of near) {
            const bend = brush.scatter() * .05;
            for (let i = 0; i < 22; i++) {
                const t = random();
                const bow = Math.sin(t * Math.PI) * bend;
                const x = node.x + (other.x - node.x) * t + bow + brush.scatter() * .008;
                const y = node.y + (other.y - node.y) * t - bow + brush.scatter() * .008;
                if (i % 3 === 0) brush.spot(x, y, .022, color, .11);
                else brush.dot(x, y, 1, '#FFFFFF', .2 + random() * .4);
            }
        }
        brush.spot(node.x, node.y, .02 + node.size * .045, color, .55);
        brush.spot(node.x, node.y, .008 + node.size * .014, '#FFFFFF', .8);
    }
}

function* cloud(brush, color) {
    for (let i = 0; i < 260; i++) {
        if (i % 20 === 0) yield;   // these are large
        const radius = brush.random() ** .7 * .68;
        const angle = brush.random() * TAU;
        brush.spot(radius * Math.cos(angle), radius * Math.sin(angle) * .8, .1 + brush.random() * .2, brush.pick([color, color, '#7F9BFF']), .05);
    }
}

const LOOKS = { spiral, elliptical, group, web, cloud };

// ---- Black holes ----

const DISC_SIZE = 512;    // px
const DISC_INNER = .36;   // inner edge of the accretion disc, as a part of its radius

// The accretion disc from above: streaks of gas in a glow, hottest inside
function* disc(brush, colors) {
    const { g, half, random } = brush;
    g.globalCompositeOperation = 'source-over';   // adding up would turn every color into yellow or white
    const at = t => colors[Math.min(colors.length - 1, Math.floor(t * colors.length))];
    const gradient = g.createRadialGradient(half, half, half * DISC_INNER, half, half, half);
    gradient.addColorStop(0, rgba(colors[0], 0));
    gradient.addColorStop(.04, rgba(colors[0], .8));
    gradient.addColorStop(.35, rgba(at(.35), .4));
    gradient.addColorStop(.75, rgba(at(.75), .12));
    gradient.addColorStop(1, rgba(at(1), 0));
    g.fillStyle = gradient;
    g.beginPath();
    g.arc(half, half, half, 0, TAU);
    g.arc(half, half, half * DISC_INNER, 0, TAU, true);
    g.fill();
    for (let i = 0; i < 700; i++) {
        if (i % 50 === 0) yield;
        const t = random() ** 1.4;
        const start = random() * TAU;
        g.globalAlpha = (.08 + random() * .3) * (1 - t) ** .7;
        g.strokeStyle = at(t);
        g.lineWidth = (1.5 + random() * 4) * half / 256;
        g.beginPath();
        g.arc(half, half, half * (DISC_INNER + .02 + t * (.95 - DISC_INNER)), start, start + .3 + random() * 1.6);
        g.stroke();
    }
    // White-hot at the inner edge
    g.globalAlpha = 1;
    const heat = g.createRadialGradient(half, half, half * DISC_INNER, half, half, half * .62);
    heat.addColorStop(0, 'rgba(255, 250, 240, .9)');
    heat.addColorStop(.3, 'rgba(255, 250, 240, .4)');
    heat.addColorStop(1, 'rgba(255, 250, 240, 0)');
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = heat;
    g.fillRect(0, 0, half * 2, half * 2);
}

const HALO = 2.8;   // radius of a black hole's halo, in radii of its event horizon

// Light of the disc's far side, bent around the black hole: a ring that is brightest above it, in a faint glow
function* halo(brush, colors) {
    const { g, half } = brush;
    g.globalAlpha = 1;
    const gradient = g.createRadialGradient(half, half, half / HALO, half, half, half);
    gradient.addColorStop(0, '#FFFAF0');
    gradient.addColorStop(.12, rgba(colors[0], .75));
    gradient.addColorStop(.22, rgba(colors[1], .4));
    gradient.addColorStop(.5, rgba(colors[1], .12));
    gradient.addColorStop(1, rgba(colors[1], 0));
    g.fillStyle = gradient;
    g.fillRect(0, 0, half * 2, half * 2);
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, 0, 0, half * 2);
    fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    fade.addColorStop(.5, 'rgba(0, 0, 0, .7)');
    fade.addColorStop(1, 'rgba(0, 0, 0, .25)');
    g.fillStyle = fade;
    g.fillRect(0, 0, half * 2, half * 2);
}

function* shrink({ g, half }, picture) {
    g.imageSmoothingQuality = 'high';
    g.drawImage(picture, 0, 0, half * 2, half * 2);
}

export class Textures {
    haloSize = HALO;   // in radii of the event horizon
    #made = new Map();
    #waiting = new Map();   // key -> a picture being painted

    // Paint on for a moment. Pictures are painted in the order they were first asked for.
    nextFrame() {
        if (this.#waiting.size === 0) return;
        const end = performance.now() + BUDGET;
        for (const [key, { brush, steps }] of this.#waiting) {
            do {
                if (steps.next().done) {
                    this.#waiting.delete(key);
                    this.#made.set(key, brush.canvas);
                    break;
                }
            } while (performance.now() < end);
            if (performance.now() >= end) return;
        }
    }

    // The picture, or null while it isn't finished
    #get(key, size, painter, ...args) {
        const texture = this.#made.get(key);
        if (texture) return texture;
        if (!this.#waiting.has(key)) {
            const brush = new Brush(size, seeded(key));
            this.#waiting.set(key, { brush, steps: painter(brush, ...args) });
        }
        return null;
    }

    structure({ name, look, color }) {
        const painter = LOOKS[look];
        return painter ? this.#get(name, look === 'spiral' ? 1024 : 640, painter, color) : null;
    }

    // `colors` run from the hottest to the darkest. The disc is drawn tilted, so squeezed in one direction:
    // a smaller picture for a smaller disc keeps that smooth without costly scaling.
    disc(colors, width) {
        const key = `disc ${colors}`;
        const full = this.#get(key, DISC_SIZE, disc, colors);
        const size = width > DISC_SIZE ? DISC_SIZE : width > DISC_SIZE / 2 ? DISC_SIZE / 2 : DISC_SIZE / 4;
        if (!full || size === DISC_SIZE) return full;
        return this.#get(`${key} ${size}`, size, shrink, full) ?? full;
    }

    halo(colors) {
        return this.#get(`halo ${colors}`, 256, halo, colors);
    }
}
