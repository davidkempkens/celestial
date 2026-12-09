import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Body } from '../../src/bodies/Body.js';
import { OrbitingBody } from '../../src/bodies/OrbitingBody.js';
import { Camera } from '../../src/camera.js';
import { SOLAR_MASS, TAU } from '../../src/constants.js';

const DAY = 86400;
const sun = new Body({ name: 'Sun', type: 'Star', mass: SOLAR_MASS });
const planet = (props = {}) => new OrbitingBody({ name: 'Planet', type: 'Planet', parent: sun, periapsis: 1.4e11, apoapsis: 1.6e11, angle: 1, ...props });
const comet = angle => planet({ periapsis: 88.7e9, apoapsis: 5257e9, angle });

// The arcs a body's trail is drawn with
function trail(body, { timeSpeed = 0, scale = 1e-10 } = {}) {
    const camera = new Camera();
    camera.resize(1200, 800);
    camera.setScale(scale);
    const arcs = [];
    const ctx = {
        beginPath() {},
        stroke() {},
        ellipse(cx, cy, rx, ry, rotation, start, end) {
            const point = t => [
                cx + rx * Math.cos(t) * Math.cos(rotation) - ry * Math.sin(t) * Math.sin(rotation),
                cy + rx * Math.cos(t) * Math.sin(rotation) + ry * Math.sin(t) * Math.cos(rotation)
            ];
            arcs.push({ alpha: this.globalAlpha, width: this.lineWidth, from: point(start), to: point(end), turn: Math.abs(end - start) / TAU });
        }
    };
    body.drawOrbit({ ctx, camera, scale, timeSpeed, sx: x => camera.screenX(x), sy: y => camera.screenY(y) });
    return { arcs, body: [camera.screenX(body.x), camera.screenY(body.y)], turn: arcs.reduce((sum, arc) => sum + arc.turn, 0) };
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('a trail starts at the body, and the body moves away from it', () => {
    const turned = { periapsis: 88.7e9, apoapsis: 5257e9, periapsisAngle: 2 };
    const bodies = [planet(), planet({ angle: 4 }), comet(.5), comet(3), comet(5), planet({ ...turned, angle: 3 }), planet({ ...turned, retrograde: true, angle: 3 })];
    for (const body of bodies) {
        const before = trail(body);
        assert.ok(distance(before.arcs[0].from, before.body) < 1e-6);

        // Where the body was is now on the trail, a little behind it
        body.update(body.orbit.period / 1000);
        const after = trail(body);
        const { from, to } = after.arcs[0];
        assert.ok(distance(before.body, to) < distance(from, to), 'the trail is behind the body');
    }
});

test('a trail is long, fades out and gets thinner', () => {
    const { arcs, turn } = trail(planet());
    assert.ok(turn > .75 && turn < 1, `${turn} of a turn`);
    for (let i = 1; i < arcs.length; i++) {
        assert.ok(arcs[i].alpha < arcs[i - 1].alpha);
        assert.ok(arcs[i].width < arcs[i - 1].width);
    }
    assert.ok(arcs.at(-1).alpha < .05);
});

test('a body that circles many times a second gets an even ring, so nothing flickers', () => {
    const slow = trail(planet(), { timeSpeed: 30 * DAY });
    assert.ok(slow.turn < 1);
    const fast = trail(planet(), { timeSpeed: 10 * 365 * DAY });
    assert.equal(fast.arcs.length, 1);
    assert.ok(Math.abs(fast.turn - 1) < 1e-9);
});

test('a trail that does not cross the screen is not drawn', () => {
    const body = planet();
    assert.equal(trail(body, { scale: 1e-8 }).arcs.length, 0, 'the orbit runs around the screen');
});

test('a body too fast to follow dissolves into its orbit, and its name says how often it goes round', () => {
    const body = planet();
    const camera = new Camera();
    camera.resize(1200, 800);
    camera.setScale(1e-10);
    const view = timeSpeed => ({ camera, scale: camera.scale, timeSpeed, sx: x => camera.screenX(x), sy: y => camera.screenY(y) });
    const year = body.orbit.period;

    // A point while it can be followed by eye
    assert.equal(body.smear(view(year / 100)), 0);
    assert.equal(body.labelAnchor(view(year / 100)), null);

    // Ten times round a second: all orbit, with the rate at the top of it
    const fast = view(10 * year);
    assert.equal(body.smear(fast), 1);
    const anchor = body.labelAnchor(fast);
    assert.equal(anchor.rate, '10 orbits a second');
    const { cx, cy, rx, ry } = body.screenEllipse(fast);
    assert.ok(anchor.y < cy - .9 * ry, 'the name sits on top of the orbit');
    assert.ok(Math.abs(anchor.x - cx) < .3 * rx);
    assert.equal(body.labelAnchor(view(12345 * year)).rate, '12K orbits a second');

    // Followed, it stays a point, since the view goes round with it
    camera.target = body;
    assert.equal(body.smear(fast), 0);
    assert.equal(body.labelAnchor(fast), null);
});
