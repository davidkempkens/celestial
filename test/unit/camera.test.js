import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../../src/camera.js';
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
