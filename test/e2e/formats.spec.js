// Every format: the smallest phone, a phone lying down, a tablet upright and lying down (see the projects
// in playwright.config.js). The HUD has to fit, and the followed body has to stay in the open.
import { test, expect } from './fixtures.js';

const BARS = ['.brand', '#time', '.actions', '.zoom', '.scale-bar', '#tour'];

// Boxes of the HUD elements that are shown, by selector
function boxes(page, selectors) {
    return page.evaluate(selectors => Object.fromEntries(selectors.map(selector => {
        const node = document.querySelector(selector);
        const box = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const shown = box.width > 0 && style.visibility !== 'hidden' && Number(style.opacity) > 0;
        return [selector, shown ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null];
    })), selectors);
}

const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function followJupiter(app, page) {
    await app.run(app => {
        app.clock.paused = true;
        app.follow(app.universe.get('Jupiter'), { zoom: true });
        app.camera.land();
    });
    await expect(page.locator('#focus-card')).toHaveClass(/is-open/);
    // The focus glides into the free part of the screen
    await page.waitForTimeout(300);
    await app.settle();
}

test('the bars and the focus card fit the screen without covering each other', async ({ app, page }) => {
    const { width, height } = page.viewportSize();
    await followJupiter(app, page);
    const shown = Object.entries(await boxes(page, [...BARS, '#focus-card'])).filter(([, box]) => box);
    expect(shown.map(([selector]) => selector)).toContain('#focus-card');
    for (const [selector, box] of shown) {
        expect(box.left, selector).toBeGreaterThanOrEqual(0);
        expect(box.top, selector).toBeGreaterThanOrEqual(0);
        expect(box.right, selector).toBeLessThanOrEqual(width);
        expect(box.bottom, selector).toBeLessThanOrEqual(height);
    }
    for (const [i, [a, boxA]] of shown.entries()) {
        for (const [b, boxB] of shown.slice(i + 1)) expect(overlap(boxA, boxB), `${a} and ${b}`).toBe(false);
    }
});

test('the followed body is drawn where the HUD leaves it free', async ({ app, page }) => {
    await followJupiter(app, page);
    const offset = await app.fromFocus('Jupiter');
    expect(Math.abs(offset.x) + Math.abs(offset.y)).toBeLessThan(1);
    const position = await app.screenPosition('Jupiter');
    // Jupiter, with room for its label around it, is under none of them
    const radius = await app.run(app => Math.max(app.universe.get('Jupiter').radius * app.camera.scale, 12));
    const body = { left: position.x - radius, top: position.y - radius, right: position.x + radius, bottom: position.y + radius };
    const shown = Object.entries(await boxes(page, [...BARS, '#focus-card', '#panel-left', '#panel-right'])).filter(([, box]) => box);
    for (const [selector, box] of shown) expect(overlap(body, box), `Jupiter under ${selector}`).toBe(false);
});

test('the time and zoom panels open inside the screen', async ({ app, page }) => {
    const { width, height } = page.viewportSize();
    const inside = async selector => {
        const box = await page.locator(selector).boundingBox();
        expect(box.x, selector).toBeGreaterThanOrEqual(0);
        expect(box.y, selector).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(width + .5);
        expect(box.y + box.height, selector).toBeLessThanOrEqual(height + .5);
    };
    await followJupiter(app, page);
    await page.locator('#speed-menu').click();
    await expect(page.locator('#time-panel')).toBeVisible();
    await inside('#time-panel');
    await page.keyboard.press('Escape');
    await page.locator('#zoom-value').click();
    await expect(page.locator('#zoom-panel')).toBeVisible();
    await inside('#zoom-panel');
    await page.locator('#zoom-levels .level', { hasText: 'Jupiter out to Io' }).click();
    await app.settle();
    await expect(page.locator('#zoom-value')).toHaveText(/Jupiter out to Io|Jupit…?/);
});
