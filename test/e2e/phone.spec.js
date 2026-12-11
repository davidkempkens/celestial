import { test, expect } from './fixtures.js';

// Touch gestures, sent as raw touch events
async function touch(page) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type, points) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id }))
    });
    return {
        async drag(from, to, steps = 6) {
            await send('touchStart', [from]);
            for (let i = 1; i <= steps; i++) {
                await send('touchMove', [[from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]]);
            }
            await send('touchEnd', []);
        },
        async pinch(center, startGap, endGap, steps = 6) {
            const points = gap => [[center[0] - gap / 2, center[1]], [center[0] + gap / 2, center[1]]];
            await send('touchStart', points(startGap));
            for (let i = 1; i <= steps; i++) await send('touchMove', points(startGap + (endGap - startGap) * i / steps));
            await send('touchEnd', []);
        }
    };
}

test('the panels start closed and open as a drawer', async ({ app, page }) => {
    const panels = page.locator('.side-panel');
    await expect(panels.first()).toBeHidden();
    await expect(page.locator('#time')).toBeVisible();
    await expect(page.locator('.zoom')).toBeVisible();

    // Upright, the drawer shows one panel at a time, chosen with tabs
    await page.locator('#toggle-panels').tap();
    await expect(panels.first()).toBeVisible();
    await expect(panels.last()).toBeHidden();
    await expect(page.locator('#tab-left')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#tab-right').tap();
    await expect(panels.first()).toBeHidden();
    await expect(panels.last()).toBeVisible();
    await expect(page.locator('#tab-right')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.band:not(.is-minor) summary').first()).toContainText('Within 10 ly');
});

test('the drawer opens on the panel of the followed body', async ({ app, page }) => {
    await app.run(app => app.follow(app.universe.get('Vega')));
    await app.frames(2);
    await page.locator('#toggle-panels').tap();
    await expect(page.locator('#panel-right')).toBeVisible();
    // The band of the star is open and shows it
    await expect(page.locator('#panel-right .nav-item.is-active', { hasText: 'Vega' })).toBeInViewport();
});

test('a star is found by name and followed from the search field', async ({ app, page }) => {
    await page.locator('#toggle-panels').tap();
    await page.locator('#tab-right').tap();
    await page.locator('#find').fill('rigel');
    await expect(page.locator('#found-list .nav-item').first()).toContainText('Rigel');
    await expect(page.locator('#ladder-far')).toBeHidden();
    await page.locator('#found-list .nav-item').first().tap();
    await app.frames(2);
    expect((await app.state()).followed).toBe('Rigel');
    await expect(page.locator('.side-panel').last()).toBeHidden();
    await expect(page.locator('#focus-sub')).toHaveText('Blue-white supergiant');
});

test('on a phone the text about a structure opens with a button', async ({ app, page }) => {
    await app.run(app => app.follow(app.universe.get('Hill Sphere')));
    const about = page.locator('#focus-about');
    const more = page.locator('#focus-more');
    await expect(about).toContainText('Milky Way');
    await expect(more).toHaveText('More');
    const short = await about.evaluate(node => node.clientHeight);
    await more.tap();
    await expect(more).toHaveText('Less');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(await about.evaluate(node => node.clientHeight)).toBeGreaterThan(short);
    // Another body starts short again
    await app.run(app => app.follow(app.universe.get('Heliosphere')));
    await expect(more).toHaveText('More');
});

test('tapping a body in the drawer follows it and closes the drawer', async ({ app, page }) => {
    await page.locator('#toggle-panels').tap();
    await page.locator('.nav-item', { hasText: 'Saturn' }).tap();
    await app.frames(2);
    expect((await app.state()).followed).toBe('Saturn');
    await expect(page.locator('.side-panel').first()).toBeHidden();
    await expect(page.locator('#focus-card')).toBeVisible();
    await expect(page.locator('#focus-name')).toHaveText('Saturn');

    await page.locator('.moon-chip', { hasText: 'Titan' }).tap();
    await app.frames(1);
    expect((await app.state()).followed).toBe('Titan');
});

test('dragging with a finger pans', async ({ app, page }) => {
    const gestures = await touch(page);
    const before = await app.state();
    // Somewhere with nothing to pick
    expect(await app.run(app => app.pick(80, 500)?.name ?? null)).toBe(null);
    await gestures.drag([80, 500], [180, 560]);
    const after = await app.state();
    expect(after.camera.x).toBeCloseTo(before.camera.x - 100 / before.scale, -3);
    expect(after.camera.y).toBeCloseTo(before.camera.y - 60 / before.scale, -3);
});

test('pinching zooms', async ({ app, page }) => {
    const gestures = await touch(page);
    const { scale } = await app.state();
    // Below the inner planets, where a finger doesn't pick a body
    const y = await app.run(app => [680, 700, 660, 720, 640, 740].find(y => [150, 250, 50, 350].every(x => !app.pick(x, y))));
    expect(y).toBeDefined();
    await gestures.pinch([200, y], 100, 300);
    expect((await app.state()).scale / scale).toBeCloseTo(3, 1);
    await gestures.pinch([200, y], 300, 100);
    expect((await app.state()).scale / scale).toBeCloseTo(1, 1);
});

test('tapping a body on the canvas follows it', async ({ app, page }) => {
    const earth = await app.screenPosition('Earth');
    await page.touchscreen.tap(earth.x, earth.y);
    await app.frames(2);
    expect((await app.state()).followed).toBe('Earth');
    await expect(page.locator('#focus-card')).toBeVisible();
});

test('the layout fits the screen', async ({ app, page }) => {
    const { width } = page.viewportSize();
    for (const selector of ['.brand', '#time', '.actions', '.zoom', '.scale-bar']) {
        const box = await page.locator(selector).boundingBox();
        expect(box.x, selector).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
    }
});

test('with stellar evolution the focus card of a star stays in the lower half', async ({ app, page }) => {
    await page.locator('#toggle-settings').tap();
    await page.locator('#evolution').tap();
    await page.locator('#toggle-settings').tap();
    await page.locator('#toggle-panels').tap();
    await page.locator('#ladder-near .nav-item', { hasText: 'Sun' }).tap();
    await expect(page.locator('#focus-life')).toBeVisible();
    await page.locator('#life-chart-toggle').tap();
    await expect(page.locator('#life-hrd')).toBeAttached();
    const { height } = page.viewportSize();
    const card = await page.locator('#focus-card').boundingBox();
    expect(card.y).toBeGreaterThan(height / 2);
    // The rest scrolls inside the card
    await page.locator('#focus-card').evaluate(card => card.scrollTo(0, card.scrollHeight));
    await expect(page.locator('#life-hrd')).toBeInViewport();
});

test('the tour is a row of its own over the scale bar and zoom, under the focus card', async ({ app, page }) => {
    const next = page.locator('#tour-next');
    await next.tap();
    await app.settle();
    expect((await app.state()).followed).toBe('Sun');
    await expect(page.locator('#focus-card')).toHaveClass(/is-open/);
    await page.waitForTimeout(400);
    const box = selector => page.locator(selector).boundingBox();
    const [tour, card, zoom] = [await box('#tour'), await box('#focus-card'), await box('.zoom')];
    expect(tour.y + tour.height).toBeLessThanOrEqual(zoom.y);
    expect(card.y + card.height).toBeLessThanOrEqual(tour.y);
    // Nothing before the Sun; after it, the way back takes its place on the left
    await expect(page.locator('#tour-back')).toBeHidden();
    await next.tap();
    await app.settle();
    await expect(page.locator('#tour-back')).toBeVisible();
    const back = await box('#tour-back');
    expect(back.x + back.width).toBeLessThanOrEqual((await box('#tour-next')).x);
});

test('a followed body stays in the middle of what the bars and its card leave free', async ({ app, page }) => {
    await page.locator('#toggle-panels').tap();
    await page.locator('#ladder-near .nav-item', { hasText: 'Jupiter' }).tap();
    await app.settle();
    await expect(page.locator('#focus-card')).toHaveClass(/is-open/);
    // Paused, so Jupiter stays put; then the focus has time to glide into place
    await page.keyboard.press('s');
    await page.waitForTimeout(800);
    const place = await app.run(app => {
        const jupiter = app.followed;
        const rect = id => document.getElementById(id).getBoundingClientRect();
        return { x: app.camera.screenX(jupiter.x), y: app.camera.screenY(jupiter.y), top: rect('time').bottom, bottom: rect('focus-card').top, width: app.camera.width, height: app.camera.height };
    });
    expect(place.x).toBeCloseTo(place.width / 2, 0);
    expect(Math.abs(place.y - (place.top + place.bottom) / 2)).toBeLessThan(2);
    expect(place.y).toBeLessThan(place.height / 2 - 40);

    // A scale level fits into that free part, and choosing one closes the panel
    await page.locator('#zoom-value').tap();
    await page.locator('#zoom-levels .level', { hasText: 'Jupiter out to Callisto' }).tap();
    await expect(page.locator('#zoom-panel')).toBeHidden();
    await app.settle();
    const fit = await app.run(app => {
        const callisto = app.universe.get('Callisto');
        const reach = callisto.orbit.a + callisto.orbit.c;
        const rect = id => document.getElementById(id).getBoundingClientRect();
        return { radius: reach * 1.1 * app.camera.scale, free: rect('focus-card').top - rect('time').bottom };
    });
    expect(fit.radius).toBeLessThan(fit.free / 2);
    expect(fit.radius).toBeGreaterThan(fit.free / 2 * .8);
});
