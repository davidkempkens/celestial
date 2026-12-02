import { readFileSync } from 'node:fs';
import { test, expect, frames } from './fixtures.js';

const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));
const countOf = type => data.filter(entry => entry.type === type).length;
const DEFAULT_SCALE = 1e-9;

const near = (actual, expected, tolerance = 1) => Math.abs(actual - expected) <= tolerance;

test('starts without errors and draws the sky', async ({ app, page }) => {
    expect(await app.paintedPixels()).toBeGreaterThan(500);
    await expect(page.locator('#scale-label')).toHaveText('0.5 AU');
    await expect(page.locator('#zoom-value')).toHaveText('1.00 × 10⁻⁹');
    await expect(page.locator('#speed')).toHaveText('1 sec / s');
    await expect(page.locator('#follow-chip')).toHaveText('Solar System');
    await expect(page.locator('#focus-card')).not.toHaveClass(/is-open/);
});

test('the panels list every body by group', async ({ app, page }) => {
    const count = list => page.locator(`#${list} .nav-item`).count();
    expect(await count('list-planets')).toBe(1 + countOf('Planet'));
    expect(await count('list-dwarfs')).toBe(countOf('Dwarf'));
    expect(await count('list-craft')).toBe(2);
    expect(await count('list-stars')).toBe(countOf('Star') - 1);
    expect(await count('list-black-holes')).toBe(countOf('Black Hole'));
    expect(await count('list-structures')).toBe(countOf('Galaxy') + 1);
    await expect(page.locator('#panel-left summary .count').first()).toHaveText(String(1 + countOf('Planet')));

    // Long names are cut short inside their panel instead of running out of it
    const overflowing = await page.evaluate(() => [...document.querySelectorAll('.nav-item')]
        .filter(item => item.getBoundingClientRect().right > item.closest('.side-panel').getBoundingClientRect().right)
        .map(item => item.textContent));
    expect(overflowing).toEqual([]);
});

test('following a planet from the panel', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await app.frames(2);

    const state = await app.state();
    expect(state.followed).toBe('Jupiter');
    expect(state.scale).toBeCloseTo(40 / 71492000, 15);
    const position = await app.screenPosition('Jupiter');
    expect(near(position.x, 720) && near(position.y, 450)).toBe(true);

    await expect(page.locator('#follow-chip')).toHaveText('Jupiter');
    await expect(page.locator('.nav-item', { hasText: 'Jupiter' })).toHaveClass(/is-active/);
    const card = page.locator('#focus-card');
    await expect(card).toHaveClass(/is-open/);
    await expect(page.locator('#focus-name')).toHaveText('Jupiter');
    await expect(page.locator('#focus-sub')).toHaveText('Planet · orbits the Sun');
    await expect(card.locator('.stat dt')).toHaveText(['Diameter', 'Mass', 'Distance', 'Speed']);
    await expect(card.locator('.stat-value').first()).toHaveText('143 thousand km');
    await expect(page.locator('#focus-orbiters-title')).toHaveText('Orbiting Jupiter');
    await expect(page.locator('#focus-orbiters-list .moon-chip')).toHaveText(['Io', 'Europa', 'Ganymede', 'Callisto']);
});

test('every body in the panels can be followed', async ({ app, page }) => {
    const buttons = page.locator('.nav-item');
    const total = await buttons.count();
    expect(total).toBeGreaterThan(40);
    for (let i = 0; i < total; i++) {
        const button = buttons.nth(i);
        const name = await button.getAttribute('title');
        await button.click();
        await app.frames(2);
        const state = await app.state();
        expect(state.followed, name).toBe(name);
        const position = await app.screenPosition(name);
        expect(near(position.x, 720, 2) && near(position.y, 450, 2), `${name} centered at ${position.x}, ${position.y}`).toBe(true);
        await expect(page.locator('#focus-name')).toHaveText(name);
    }
});

test('moon chips follow moons and show their siblings', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    const { scale } = await app.state();
    await page.locator('.moon-chip', { hasText: 'Europa' }).click();
    await app.frames(2);

    const state = await app.state();
    expect(state.followed).toBe('Europa');
    expect(state.scale).toBe(scale);
    await expect(page.locator('#focus-sub')).toHaveText('Moon · orbits Jupiter');
    await expect(page.locator('#focus-orbiters-title')).toHaveText('Orbiting Jupiter');
    await expect(page.locator('.moon-chip.is-active')).toHaveText('Europa');
});

test('Earth lists its moon and satellites', async ({ page }) => {
    await page.goto('/');
    await page.locator('.nav-item', { hasText: 'Earth' }).click();
    await expect(page.locator('#focus-orbiters-list .moon-chip')).toHaveText(['Moon', 'ISS', 'GOES-16']);
    await page.locator('.moon-chip', { hasText: 'ISS' }).click();
    await expect(page.locator('#focus-sub')).toHaveText('Satellite · orbits Earth');
});

test('ways to stop following', async ({ app, page }) => {
    const followMars = async () => {
        await page.locator('.nav-item', { hasText: 'Mars' }).click();
        await app.frames(1);
        expect((await app.state()).followed).toBe('Mars');
    };

    await followMars();
    await page.locator('#focus-close').click();
    await app.frames(2);
    expect((await app.state()).followed).toBe(null);
    await expect(page.locator('#focus-card')).not.toHaveClass(/is-open/);
    await expect(page.locator('#follow-chip')).toHaveText('Solar System');

    await followMars();
    await page.keyboard.press('Escape');
    await app.frames(1);
    expect((await app.state()).followed).toBe(null);

    await followMars();
    await page.locator('#follow-chip').click();
    await app.frames(1);
    let state = await app.state();
    expect(state.followed).toBe(null);
    expect(state.camera).toEqual({ x: 0, y: 0 });

    await followMars();
    await page.keyboard.press('c');
    await app.frames(1);
    state = await app.state();
    expect(state.followed).toBe(null);
    expect(state.camera).toEqual({ x: 0, y: 0 });
});

test('time controls', async ({ app, page }) => {
    const clock = page.locator('#clock');

    await page.locator('#play-pause').click();
    expect((await app.state()).paused).toBe(true);
    await expect(page.locator('#time')).toHaveClass(/is-paused/);
    const pausedAt = (await app.state()).elapsed;
    await page.waitForTimeout(300);
    expect((await app.state()).elapsed).toBe(pausedAt);

    await page.keyboard.press('s');
    expect((await app.state()).paused).toBe(false);
    await page.waitForTimeout(1100);
    expect((await app.state()).elapsed).toBeGreaterThan(pausedAt + .9);
    await expect(clock).not.toHaveText('0 y 0 d · 00:00:00');

    const speed = page.locator('#speed');
    await expect(page.locator('#slower')).toBeDisabled();
    await page.locator('#faster').click();
    await expect(speed).toHaveText('1 min / s');
    await page.locator('#slower').click();
    await expect(speed).toHaveText('1 sec / s');
    for (let i = 0; i < 10; i++) await page.locator('#faster').click();
    await expect(speed).toHaveText('1T years / s');
    await expect(page.locator('#faster')).toBeDisabled();

    // T and clicking the speed cycle around
    await page.keyboard.press('t');
    await expect(speed).toHaveText('1 sec / s');
    await speed.click();
    await expect(speed).toHaveText('1 min / s');
});

test('zoom buttons and keys', async ({ app, page }) => {
    const scale = async () => (await app.state()).scale;

    await page.locator('#zoom-in').click();
    expect(await scale()).toBeCloseTo(2 * DEFAULT_SCALE, 20);
    await page.locator('#zoom-out').click();
    await page.locator('#zoom-out').click();
    expect(await scale()).toBeCloseTo(DEFAULT_SCALE / 2, 20);
    await page.locator('#zoom-value').click();
    expect(await scale()).toBe(DEFAULT_SCALE);

    await page.keyboard.press('d');
    expect(await scale()).toBeCloseTo(10 * DEFAULT_SCALE, 20);
    await page.keyboard.press('a');
    await page.keyboard.press('a');
    expect(await scale()).toBeCloseTo(DEFAULT_SCALE / 10, 20);
    await page.keyboard.press('1');
    expect(await scale()).toBe(1);
    await page.keyboard.press('z');
    expect(await scale()).toBe(DEFAULT_SCALE);
    await page.keyboard.press('+');
    expect(await scale()).toBeCloseTo(DEFAULT_SCALE / .9, 20);
    await page.keyboard.press('-');
    expect(await scale()).toBeCloseTo(DEFAULT_SCALE, 20);

    await app.frames(1);
    await expect(page.locator('#scale-label')).toHaveText('0.5 AU');
    await page.keyboard.press('d');
    await app.frames(1);
    await expect(page.locator('#scale-label')).toHaveText('0.05 AU');
    await expect(page.locator('#zoom-value')).toHaveText('1.00 × 10⁻⁸');
});

test('holding a zoom button keeps zooming', async ({ app, page }) => {
    const box = await page.locator('#zoom-in').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1000);
    await page.mouse.up();
    const held = (await app.state()).scale;
    expect(held).toBeGreaterThan(2 * DEFAULT_SCALE);
    // Releasing stops it, and doesn't add a click step
    await page.waitForTimeout(300);
    expect((await app.state()).scale).toBe(held);
});

test('the wheel zooms around the cursor, but scrolls the panels', async ({ app, page }) => {
    await page.mouse.move(400, 300);
    const before = await app.run(app => app.camera.toWorld(400, 300));
    await page.mouse.wheel(0, -100);
    await app.frames(1);
    const state = await app.state();
    expect(state.scale).toBeCloseTo(DEFAULT_SCALE / .9, 20);
    const after = await app.run(app => app.camera.toWorld(400, 300));
    expect(Math.abs(after.x - before.x) / Math.abs(before.x)).toBeLessThan(1e-9);

    const panel = page.locator('#panel-right');
    const box = await panel.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 200);
    await app.frames(1);
    expect((await app.state()).scale).toBe(state.scale);
    expect(await panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
});

test('an exoplanet stays centered while it is followed', async ({ app }) => {
    // The old camera skipped exoplanets (a TODO). Update order is covered by the unit tests.
    await app.run(app => {
        app.follow(app.universe.get('Proxima Centauri b'), { zoom: true });
        app.clock.setSpeed(3);   // 1 day / s: about 2° of its orbit, hundreds of px, per frame
    });
    for (let frame = 0; frame < 10; frame++) {
        await app.frames(1);
        const position = await app.screenPosition('Proxima Centauri b');
        expect(near(position.x, 720) && near(position.y, 450), `frame ${frame}: ${position.x}, ${position.y}`).toBe(true);
    }
    expect((await app.state()).elapsed).toBeGreaterThan(0);
});

test('dragging pans and stops following', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Mars' }).click();
    await page.locator('#zoom-value').click();
    // Paused, so Mars doesn't move the camera while we measure
    await page.keyboard.press('s');
    await app.frames(1);
    // Somewhere with nothing to pick
    const spot = { x: 1000, y: 160 };
    expect(await app.run((app, p) => app.pick(p.x, p.y)?.name ?? null, spot)).toBe(null);

    const before = await app.state();
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await page.mouse.move(spot.x + 100, spot.y + 50, { steps: 5 });
    await page.mouse.up();
    const after = await app.state();
    expect(after.followed).toBe(null);
    expect(after.camera.x).toBeCloseTo(before.camera.x - 100 / before.scale, -3);
    expect(after.camera.y).toBeCloseTo(before.camera.y - 50 / before.scale, -3);
});

test('hovering a body shows its details; clicking follows it', async ({ app, page }) => {
    const earth = await app.screenPosition('Earth');
    await page.mouse.move(earth.x, earth.y);
    await app.frames(2);
    expect((await app.state()).hovered).toBe('Earth');
    await expect(page.locator('#canvas')).toHaveClass(/over-body/);

    await page.mouse.down();
    await page.mouse.up();
    await app.frames(1);
    expect((await app.state()).followed).toBe('Earth');

    await page.mouse.move(1000, 160);
    await app.frames(2);
    expect((await app.state()).hovered).toBe(null);
    await expect(page.locator('#canvas')).not.toHaveClass(/over-body/);
});

test('orbits and panels can be toggled', async ({ app, page }) => {
    const orbits = page.locator('#toggle-orbits');
    await orbits.click();
    expect((await app.state()).showOrbits).toBe(true);
    await expect(orbits).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('o');
    expect((await app.state()).showOrbits).toBe(false);
    await expect(orbits).toHaveAttribute('aria-pressed', 'false');

    const panels = page.locator('.side-panel');
    await expect(panels.first()).toBeVisible();
    await page.keyboard.press('h');
    await expect(panels.first()).toBeHidden();
    await expect(panels.last()).toBeHidden();
    await page.locator('#toggle-panels').click();
    await expect(panels.first()).toBeVisible();
    await expect(page.locator('#toggle-panels')).toHaveAttribute('aria-pressed', 'true');
});

test('the help dialog', async ({ app, page }) => {
    const help = page.locator('#help');
    await page.locator('#toggle-help').click();
    await expect(help).toBeVisible();
    // Shortcuts don't reach the app while it is open
    await page.keyboard.press('s');
    expect((await app.state()).paused).toBe(false);
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();

    await page.keyboard.press('?');
    await expect(help).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(help).toBeHidden();

    await page.keyboard.press('?');
    await page.locator('#help-close').click();
    await expect(help).toBeHidden();
});

test('every zoom level renders', async ({ app }) => {
    for (let exponent = 3; exponent >= -28; exponent--) {
        await app.run((app, scale) => app.setScale(scale), 10 ** exponent);
        await app.frames(2);
        expect(await app.paintedPixels(), `at 1e${exponent}`).toBeGreaterThan(100);
    }
    await app.run(app => app.toggleOrbits());
    for (let exponent = -8; exponent >= -26; exponent -= 3) {
        await app.run((app, scale) => app.setScale(scale), 10 ** exponent);
        await app.frames(2);
    }
});

test('the fastest time keeps every body in place', async ({ app, page }) => {
    await app.run(app => app.clock.setSpeed(10));
    await page.waitForTimeout(1000);
    const broken = await app.run(app => {
        const { blackHoles, god, structures } = app.universe.groups;
        return [...app.universe.bodies, ...[...blackHoles, god].flatMap(b => b.particles), ...structures.flatMap(s => s.stars)]
            .filter(body => !Number.isFinite(body.x) || !Number.isFinite(body.y))
            .map(body => body.name);
    });
    expect(broken).toEqual([]);
});

test('the focus card numbers update while time runs', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Halley' }).click();
    await app.run(app => app.clock.setSpeed(6));   // 1 year per second
    const distance = page.locator('.stat', { hasText: 'Distance' }).locator('.stat-value');
    const first = await distance.textContent();
    await expect(distance).not.toHaveText(first, { timeout: 3000 });
});

test('the canvas follows the window size and is sharp on HiDPI screens', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.goto('/');
    await page.waitForFunction(() => window.celestial?.app);
    await frames(page, 2);
    const size = () => page.evaluate(() => {
        const canvas = document.getElementById('canvas');
        return [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight];
    });
    expect(await size()).toEqual([2000, 1400, 1000, 700]);

    await page.setViewportSize({ width: 800, height: 600 });
    await frames(page, 2);
    expect(await size()).toEqual([1600, 1200, 800, 600]);
    await context.close();
});

test('a failed data load is shown', async ({ page }) => {
    // This test expects the console error
    page.removeAllListeners('console');
    await page.route('**/data/bodies.json', route => route.fulfill({ status: 500, body: '' }));
    await page.goto('/');
    await expect(page.locator('#load-error')).toBeVisible();
    await expect(page.locator('#load-error')).toContainText('Could not load data/bodies.json (500)');
});
