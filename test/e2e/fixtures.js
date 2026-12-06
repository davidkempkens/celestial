// Shared setup for the end-to-end tests: open the app, fail on any page error, and read app state
import { test as base, expect } from '@playwright/test';

export { expect };

export const test = base.extend({
    // Every test fails if the page logs an error
    errors: [async ({ page }, use) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') errors.push(message.text());
        });
        await use(errors);
        expect(errors, 'errors in the page').toEqual([]);
    }, { auto: true }],

    // The page with the app started. Graphics stay at high detail: tests run several software-rendered
    // pages at once, slowly enough that 'auto' would switch to low detail.
    app: async ({ page }, use) => {
        await page.addInitScript(() => {
            if (!localStorage.getItem('celestial.quality')) localStorage.setItem('celestial.quality', 'high');
        });
        await page.goto('/');
        await page.waitForFunction(() => window.celestial?.app);
        await frames(page, 2);
        await use(new AppDriver(page));
    }
});

// Wait for `count` animation frames
export function frames(page, count = 2) {
    return page.evaluate(count => new Promise(resolve => {
        const next = n => (n === 0 ? resolve() : requestAnimationFrame(() => next(n - 1)));
        next(count);
    }), count);
}

class AppDriver {
    constructor(page) {
        this.page = page;
    }

    frames(count) {
        return frames(this.page, count);
    }

    state() {
        return this.page.evaluate(() => {
            const { app } = window.celestial;
            return {
                scale: app.camera.scale,
                camera: { x: app.camera.x, y: app.camera.y },
                followed: app.followed?.name ?? null,
                flying: app.flying,
                hovered: app.hovered?.name ?? null,
                paused: app.clock.paused,
                speedIndex: app.clock.speedIndex,
                elapsed: app.clock.elapsed,
                showOrbits: app.showOrbits,
                viewport: { width: app.camera.width, height: app.camera.height }
            };
        });
    }

    // Wait for a camera flight to land, and the focus to glide to where the HUD leaves room
    async settle() {
        await this.page.waitForFunction(() => {
            const { app } = window.celestial;
            return !app.flying && !app.camera.gliding;
        }, null, { timeout: 5000 });
        await this.frames(1);
    }

    // Run code with the app in the page
    run(fn, arg) {
        return this.page.evaluate(([source, arg]) => {
            const fn = new Function(`return (${source})`)();
            return fn(window.celestial.app, arg);
        }, [fn.toString(), arg]);
    }

    screenPosition(name) {
        return this.run((app, name) => app.screenPosition(app.universe.get(name)), name);
    }

    // Where a followed body is drawn: the middle of what the HUD leaves free (camera.focusX/Y)
    focus() {
        return this.run(app => ({ x: app.camera.focusX, y: app.camera.focusY }));
    }

    // How far from the focus a body is drawn (px), measured in one frame, since the focus may glide
    fromFocus(name) {
        return this.run((app, name) => {
            const body = app.universe.get(name);
            return { x: app.camera.screenX(body.x) - app.camera.focusX, y: app.camera.screenY(body.y) - app.camera.focusY };
        }, name);
    }

    // Number of canvas pixels that aren't transparent
    paintedPixels() {
        return this.page.evaluate(() => {
            const canvas = document.getElementById('canvas');
            const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
            let painted = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted++;
            return painted;
        });
    }
}
