import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Camera, insetsAround } from '../../src/camera.js';
import { MAX_SCALE, MIN_SCALE } from '../../src/constants.js';

function camera() {
    const cam = new Camera();
    cam.resize(800, 600);
    cam.lookAt(1e11, -2e11);
    cam.setScale(1e-9);
    return cam;
}

const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} ≠ ${b}`);

test('the camera position is at the center of the screen', () => {
    const cam = camera();
    close(cam.screenX(1e11), 400);
    close(cam.screenY(-2e11), 300);
});

test('toWorld undoes screenX and screenY', () => {
    const cam = camera();
    const world = cam.toWorld(123, 456);
    close(cam.screenX(world.x), 123);
    close(cam.screenY(world.y), 456);
});

test('zooming keeps the point under the cursor in place', () => {
    const cam = camera();
    const before = cam.toWorld(100, 500);
    cam.zoom(3, 100, 500);
    close(cam.scale, 3e-9, 1e-20);
    const after = cam.toWorld(100, 500);
    close(after.x, before.x, 1);
    close(after.y, before.y, 1);
});

test('while following, zooming keeps the body centered', () => {
    const cam = camera();
    const body = { x: 5e11, y: 7e11 };
    cam.follow(body);
    cam.zoom(4, 0, 0);
    close(cam.screenX(body.x), 400);
    close(cam.screenY(body.y), 300);
});

test('a body can be followed while the view is centered on what it goes around', () => {
    const cam = camera();
    const planet = { x: 0, y: 0 };
    const moon = { x: 4e8, y: 0 };
    cam.follow(moon, 1e-6, { instant: true, around: planet });
    assert.equal(cam.target, moon);
    assert.equal(cam.centered, planet);
    moon.x = 3e8;
    planet.x = 1e7;
    cam.update(0);
    close(cam.x, 1e7);
    // Followed plainly again, it is centered itself
    cam.follow(moon, 1e-6, { instant: true });
    assert.equal(cam.centered, moon);
    cam.update(0);
    close(cam.x, 3e8);
    // Panning stops both
    cam.follow(moon, 1e-6, { instant: true, around: planet });
    cam.pan(10, 0);
    assert.equal(cam.target, null);
    assert.equal(cam.around, null);
    assert.equal(cam.centered, null);
});

test('panning moves the view and stops following', () => {
    const cam = camera();
    cam.follow({ x: 0, y: 0 });
    cam.pan(10, -20);
    assert.equal(cam.target, null);
    close(cam.x, -10 / 1e-9);
    close(cam.y, 20 / 1e-9);
});

test('the zoom is clamped', () => {
    const cam = camera();
    cam.setScale(0);
    assert.equal(cam.scale, MIN_SCALE);
    cam.setScale(Infinity);
    assert.equal(cam.scale, MAX_SCALE);
});

test('isOnScreen checks the circle against the viewport', () => {
    const cam = camera();
    assert.ok(cam.isOnScreen(400, 300));
    assert.ok(cam.isOnScreen(-5, 300, 10));
    assert.ok(!cam.isOnScreen(-50, 300, 10));
    assert.ok(!cam.isOnScreen(400, 700, 50));
});

test('isRingOnScreen checks a ring around a point against the viewport', () => {
    const cam = camera();   // 800 × 600
    // Around the center: on screen unless the hole covers the whole viewport
    assert.ok(cam.isRingOnScreen(400, 300, 0, 10));
    assert.ok(cam.isRingOnScreen(400, 300, 400, 600));
    assert.ok(!cam.isRingOnScreen(400, 300, 501, 900));   // the corners are 500 px away
    // Far to the left: on screen only if it reaches the left edge
    assert.ok(!cam.isRingOnScreen(-200, 300, 0, 150));
    assert.ok(cam.isRingOnScreen(-200, 300, 150, 250));
    // Off a corner, measured to the corner
    assert.ok(!cam.isRingOnScreen(-30, -40, 0, 49));
    assert.ok(cam.isRingOnScreen(-30, -40, 0, 51));
});

test('the focus is the middle of what the HUD leaves free, and glides there', () => {
    const cam = camera();
    cam.setInsets({ top: 100, bottom: 300 });
    // The first time at once
    assert.deepEqual([cam.focusX, cam.focusY], [400, 200]);
    assert.deepEqual(cam.free, { width: 800, height: 200 });
    close(cam.screenY(cam.y), 200);
    cam.setInsets({ top: 100, bottom: 100 });
    cam.update(.05);
    assert.ok(cam.focusY > 200 && cam.focusY < 300);
    cam.update(5);
    assert.equal(cam.focusY, 300);
    // After flying to a point, it moves with the focus
    cam.flyTo(0, 0, cam.scale, { instant: true });
    cam.setInsets({ left: 200 }, { instant: true });
    assert.equal(cam.focusX, 500);
    assert.deepEqual([cam.x, cam.y], [0, 0]);
    // After panning, the view stays put while the focus moves
    cam.pan(10, 0);
    const x = cam.x;
    cam.setInsets({}, { instant: true });
    close(cam.x, x - 100 / cam.scale, 1);
    close(cam.screenX(0), 510);
});

test('insetsAround pushes in the side that leaves the most room', () => {
    const box = (left, top, right, bottom) => ({ left, top, right, bottom });
    // A desktop: time bar on top, side panels, a card at the bottom between them
    const desktop = [box(500, 16, 940, 56), box(16, 68, 248, 800), box(1192, 68, 1424, 800), box(450, 650, 990, 884), box(1224, 844, 1424, 884)];
    assert.deepEqual(insetsAround(desktop, 1440, 900, 8), { top: 64, right: 256, bottom: 258, left: 256 });
    // A phone lying down: the card on the right takes the right side, not the bottom
    const landscape = [box(235, 10, 628, 50), box(513, 62, 853, 298), box(10, 310, 150, 350), box(631, 310, 853, 350)];
    assert.deepEqual(insetsAround(landscape, 863, 360, 8), { top: 58, right: 358, bottom: 58, left: 0 });
    // Nothing shown, nothing covered; empty boxes (hidden elements) don't count
    assert.deepEqual(insetsAround([box(0, 0, 0, 0)], 800, 600), { top: 0, right: 0, bottom: 0, left: 0 });
});
