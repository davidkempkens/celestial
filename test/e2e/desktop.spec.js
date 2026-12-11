import { readFileSync } from 'node:fs';
import { test, expect, frames } from './fixtures.js';
import { DEFAULT_FLIGHT_SPEED } from '../../src/flight.js';

const data = JSON.parse(readFileSync(new URL('../../data/bodies.json', import.meta.url), 'utf8'));
const countOf = type => data.filter(entry => entry.type === type).length;
const DEFAULT_SCALE = 1e-9;

const near = (actual, expected, tolerance = 1) => Math.abs(actual - expected) <= tolerance;

test('starts without errors and draws the sky', async ({ app, page }) => {
    expect(await app.paintedPixels()).toBeGreaterThan(500);
    await expect(page.locator('#scale-label')).toHaveText('0.5 AU');
    await expect(page.locator('#zoom-value')).toHaveText('Inner planets');
    await expect(page.locator('#speed')).toHaveText('Real time');
    await expect(page.locator('#follow-chip')).toHaveText('Solar System');
    await expect(page.locator('#focus-card')).not.toHaveClass(/is-open/);
});

test('the panels are one ladder of regions out from the Sun, listing every body once', async ({ app, page }) => {
    // The Solar System's regions on the left, and on from there on the right
    await expect(page.locator('#ladder-near .region-name')).toHaveText(['Inner planets', 'Asteroid belt', 'Outer planets', 'Kuiper belt', 'Oort cloud']);
    await expect(page.locator('#ladder-far .region-name')).toHaveText(['Nearest stars', 'Solar neighborhood', 'Milky Way', 'Local Group', 'Superclusters', 'Observable Universe']);
    const names = await page.locator('.ladder .nav-name').allTextContents();
    // Spacecraft around the Sun or leaving it are listed, those around a planet are in its card
    const craft = countOf('Probe') + countOf('Photon') + data.filter(entry => entry.type === 'Satellite' && entry.center === 'Sun').length;
    expect(names.length).toBe(countOf('Star') + countOf('Planet') + countOf('Dwarf') + craft + countOf('Black Hole') + countOf('Galaxy') + countOf('God'));
    expect(new Set(names).size).toBe(names.length);
    await expect(page.locator('#ladder-near .nav-name').first()).toHaveText('Sun');
    await expect(page.locator('.region', { hasText: 'Outer planets' }).locator('.nav-item').first()).toContainText('Jupiter');
    // Small bodies and spacecraft are in a group of their own, closed at first
    const small = page.locator('.region', { hasText: 'Inner planets' }).locator('.band.is-minor');
    await expect(small.locator('.band-name')).toHaveText('Asteroids & spacecraft');
    await expect(small.locator('details')).not.toHaveAttribute('open');
    await expect(small.locator('.nav-item', { hasText: 'Apophis' })).toBeHidden();
    // A black hole sits under the galaxy it is the heart of
    await expect(page.locator('.nav-item.is-inner', { hasText: 'Sagittarius A*' })).toHaveCount(1);
    await expect(page.locator('.nav-item', { hasText: 'Milky Way' }).locator('xpath=following-sibling::*[1]')).toContainText('Sagittarius A*');

    // Long names go on to a second line inside their panel instead of running out of it or being cut
    await page.locator('.band details').evaluateAll(list => list.forEach(details => { details.open = true; }));
    const overflowing = await page.evaluate(() => [...document.querySelectorAll('.nav-item, .region-head, .band summary')]
        .filter(item => item.getBoundingClientRect().right > item.closest('.side-panel').getBoundingClientRect().right + .5)
        .map(item => item.textContent));
    expect(overflowing).toEqual([]);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.nav-name, .region-name, .band-name')]
        .filter(name => name.scrollWidth > name.clientWidth + 1).map(name => name.textContent));
    expect(cut).toEqual([]);
});

test('the region the view shows is marked on the ladder, and each region zooms out to itself', async ({ app, page }) => {
    const here = page.locator('.region.is-here .region-name');
    await expect(here).toHaveText('Inner planets');
    await expect(page.locator('.region[aria-current="location"]')).toHaveCount(1);
    await page.locator('.region', { hasText: 'Asteroid belt' }).locator('.region-zoom').click();
    await app.run(app => app.camera.land());
    await app.frames(2);
    await expect(page.locator('#zoom-value')).toHaveText('Asteroid belt');
    await expect(here).toHaveText('Asteroid belt');
    await page.locator('.region', { hasText: 'Superclusters' }).locator('.region-zoom').click();
    await app.run(app => app.camera.land());
    await app.frames(2);
    await expect(page.locator('#zoom-value')).toHaveText('Superclusters');
    await expect(here).toHaveText('Superclusters');
    expect((await app.state()).followed).toBe(null);
});

test('the end of the Solar System leads on to the stars', async ({ app, page }) => {
    await page.locator('#ladder-next').click();
    await expect(page.locator('#ladder-far .region').first()).toHaveClass(/is-flash/);
    await expect(page.locator('#ladder-far .region-name').first()).toBeInViewport();
});

test('following a planet from the panel', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await app.settle();

    const state = await app.state();
    expect(state.followed).toBe('Jupiter');
    const offset = await app.fromFocus('Jupiter');
    expect(near(offset.x, 0) && near(offset.y, 0)).toBe(true);
    // Framed with all its moons, in the part of the screen the card and panels leave free
    const free = await app.run(app => app.camera.free);
    for (const moon of ['Io', 'Europa', 'Ganymede', 'Callisto', 'Amalthea']) {
        const at = await app.fromFocus(moon);
        expect(Math.abs(at.x) < free.width / 2 && Math.abs(at.y) < free.height / 2, `${moon} at ${at.x}, ${at.y}`).toBe(true);
    }
    // ...and not much more: Callisto's orbit fills most of it
    const callisto = await app.run(app => app.universe.get('Callisto').orbit.a * app.camera.scale);
    expect(callisto).toBeGreaterThan(Math.min(free.width, free.height) / 2 * .6);

    await expect(page.locator('#follow-chip')).toHaveText('Jupiter');
    await expect(page.locator('.nav-item', { hasText: 'Jupiter' })).toHaveClass(/is-active/);
    const card = page.locator('#focus-card');
    await expect(card).toHaveClass(/is-open/);
    await expect(page.locator('#focus-name')).toHaveText('Jupiter');
    await expect(page.locator('#focus-sub')).toHaveText('Planet · orbits the Sun');
    await expect(card.locator('.stat dt')).toHaveText(['Diameter', 'Mass', 'Distance', 'Speed']);
    await expect(card.locator('.stat-value').first()).toHaveText('143 thousand km');
    await expect(page.locator('#focus-orbiters-title')).toHaveText('Orbiting Jupiter');
    await expect(page.locator('#focus-orbiters-list .moon-chip')).toHaveText(['Io', 'Europa', 'Ganymede', 'Callisto', 'Amalthea']);
});

test('clicking a planet on the map frames it with its moons', async ({ app, page }) => {
    await page.keyboard.press('s');
    await app.run(app => app.follow(app.universe.get('Saturn'), { zoom: true }));
    await app.settle();
    // Away from Saturn, then a click on it from far out
    await app.run(app => app.unfollow());
    await app.run(app => { app.camera.setScale(app.camera.scale / 30); });
    await app.frames(2);
    const at = await app.screenPosition('Saturn');
    await page.mouse.click(at.x, at.y);
    await app.settle();
    expect((await app.state()).followed).toBe('Saturn');
    const free = await app.run(app => app.camera.free);
    const titan = await app.fromFocus('Titan');
    expect(Math.abs(titan.x) < free.width / 2 && Math.abs(titan.y) < free.height / 2).toBe(true);
});

test('choosing a body again shows its whole orbit, and once more its moons', async ({ app, page }) => {
    await page.keyboard.press('s');
    const button = page.locator('.nav-item', { hasText: 'Jupiter' });
    await button.click();
    await app.settle();
    const close = (await app.state()).scale;

    // Again: its orbit around the Sun, centered on the Sun, still following Jupiter with its card open
    await button.click();
    await app.settle();
    expect((await app.state()).followed).toBe('Jupiter');
    await expect(page.locator('#focus-name')).toHaveText('Jupiter');
    const sun = await app.fromFocus('Sun');
    expect(near(sun.x, 0) && near(sun.y, 0)).toBe(true);
    await expect(page.locator('#zoom-value')).toHaveText("Jupiter's orbit");
    const free = await app.run(app => app.camera.free);
    const orbit = await app.run(app => app.universe.get('Jupiter').orbit.a * app.camera.scale);
    expect(orbit).toBeLessThan(Math.min(free.width, free.height) / 2);
    expect(orbit).toBeGreaterThan(Math.min(free.width, free.height) / 2 * .7);

    // A click on Jupiter on the map goes back to it with its moons
    const at = await app.screenPosition('Jupiter');
    await page.mouse.click(at.x, at.y);
    await app.settle();
    expect((await app.state()).followed).toBe('Jupiter');
    expect((await app.state()).scale / close).toBeCloseTo(1, 1);
    const jupiter = await app.fromFocus('Jupiter');
    expect(near(jupiter.x, 0) && near(jupiter.y, 0)).toBe(true);
});

test('a click on a body without moons on the map frames it up close', async ({ app, page }) => {
    await page.keyboard.press('s');
    const at = await app.screenPosition('Venus');
    await page.mouse.click(at.x, at.y);
    await app.settle();
    expect((await app.state()).followed).toBe('Venus');
    const framed = await app.run(app => app.frameScale(app.universe.get('Venus')));
    expect((await app.state()).scale / framed).toBeCloseTo(1, 1);
});

test('the name in the focus card switches the view, and the speed next to it fits the view', async ({ app, page }) => {
    await page.keyboard.press('s');
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await app.settle();
    const close = (await app.state()).scale;
    const name = page.locator('#focus-view');
    const speed = page.locator('#focus-time');
    // Up close with its moons, what moves there: the quickest of them
    await expect(name).toHaveAttribute('data-tip', "Zoom out: Jupiter's orbit");
    await expect(speed).toHaveText("Amalthea's orbit");

    // The name: its whole orbit, and a year on it
    await name.click();
    await app.settle();
    expect((await app.state()).followed).toBe('Jupiter');
    await expect(page.locator('#zoom-value')).toHaveText("Jupiter's orbit");
    await expect(name).toHaveAttribute('data-tip', 'Zoom back in');
    await expect(speed).toHaveText('A year on Jupiter');

    // The speed runs time at a year on Jupiter in a few seconds, also from a pause; chosen again, real time
    const year = await app.run(app => app.universe.get('Jupiter').orbit.period / 10);
    await speed.click();
    expect(await app.run(app => app.clock.seconds) / year).toBeCloseTo(1, 6);
    expect((await app.state()).paused).toBe(false);
    await expect(speed).toHaveClass(/is-active/);
    await expect(speed).toHaveAttribute('aria-pressed', 'true');
    await speed.click();
    expect(await app.run(app => app.clock.seconds)).toBe(1);
    await expect(speed).not.toHaveClass(/is-active/);

    // The name again: back to it with its moons
    await name.click();
    await app.settle();
    expect((await app.state()).scale / close).toBeCloseTo(1, 1);
    await expect(speed).toHaveText("Amalthea's orbit");
});

test('every body in the panels can be followed', async ({ app, page }) => {
    // One by one, over forty of them. Of the 200 and more stars, the nearest and the farthest of each
    // band, which are opened first
    test.slow();
    await page.locator('.band details').evaluateAll(list => list.forEach(details => { details.open = true; }));
    const buttons = page.locator('.side-panel .nav-item');
    const picks = await buttons.evaluateAll(list => list.flatMap((button, i) => {
        const rows = button.closest('.band')?.querySelectorAll('.nav-item');
        return !rows || button === rows[0] || button === rows[rows.length - 1] ? [i] : [];
    }));
    expect(picks.length).toBeGreaterThan(40);
    for (const i of picks) {
        const button = buttons.nth(i);
        const name = await button.locator('.nav-name').textContent();
        await button.click();
        // Flying is tested below; land at once to keep this quick
        await app.run(app => app.camera.land());
        await app.frames(1);
        const state = await app.state();
        expect(state.followed, name).toBe(name);
        const offset = await app.fromFocus(name);
        expect(near(offset.x, 0, 2) && near(offset.y, 0, 2), `${name} ${offset.x}, ${offset.y} from the focus`).toBe(true);
        await expect(page.locator('#focus-name')).toHaveText(name);
    }
});

test('moon chips follow moons and show their siblings', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await app.settle();
    const { scale } = await app.state();
    await page.locator('.moon-chip', { hasText: 'Europa' }).click();
    await app.settle();

    const state = await app.state();
    expect(state.followed).toBe('Europa');
    expect(state.scale).toBe(scale);
    await expect(page.locator('#focus-sub')).toHaveText('Moon · orbits Jupiter');
    // Its article on Wikipedia, in a new tab
    const wiki = page.locator('#focus-wiki');
    await expect(wiki).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Europa_(moon)');
    await expect(wiki).toHaveAttribute('target', '_blank');
    await expect(wiki).toHaveAttribute('aria-label', 'Europa on Wikipedia');
    await expect(wiki).toBeVisible();
    await expect(page.locator('#focus-orbiters-title')).toHaveText('Orbiting Jupiter');
    await expect(page.locator('.moon-chip.is-active')).toHaveText('Europa');
});

test('the card of a structure says what it is', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Heliosphere' }).click();
    await expect(page.locator('#focus-sub')).toHaveText('Bubble of the solar wind');
    await expect(page.locator('#focus-about')).toContainText('heliopause');
    // All of it, on a large screen
    await expect(page.locator('#focus-more')).toBeHidden();
    // Not for a planet
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await expect(page.locator('#focus-about')).toBeHidden();
    expect(await page.locator('#focus-more').evaluate(node => getComputedStyle(node).display)).toBe('none');
});

test('Earth lists its moon and satellites', async ({ page }) => {
    await page.goto('/');
    await page.locator('.nav-item', { hasText: 'Earth' }).click();
    await expect(page.locator('#focus-orbiters-list .moon-chip')).toHaveText(['Moon', 'ISS', 'Tiangong', 'Hubble', 'GPS', 'GOES-16', 'JWST']);
    await page.locator('.moon-chip', { hasText: 'ISS' }).click();
    await expect(page.locator('#focus-sub')).toHaveText('Space station · orbits Earth');
    // JWST keeps on the far side of Earth from the Sun
    await page.locator('.moon-chip', { hasText: 'JWST' }).click();
    const side = await page.evaluate(() => {
        const { universe } = window.celestial.app;
        const [sun, earth, jwst] = ['Sun', 'Earth', 'JWST'].map(name => universe.get(name));
        return (earth.x - sun.x) * (jwst.x - earth.x) + (earth.y - sun.y) * (jwst.y - earth.y) > 0;
    });
    expect(side).toBe(true);
});

test('small bodies and spacecraft open from their group, and following one opens it', async ({ app, page }) => {
    const group = page.locator('.region', { hasText: 'Asteroid belt' }).locator('.band.is-minor');
    await group.locator('summary').click();
    await group.locator('.nav-item', { hasText: 'Vesta' }).click();
    await app.settle();
    await expect(page.locator('#focus-sub')).toHaveText('Asteroid · orbits the Sun');
    await expect(page.locator('#focus-about')).toContainText('Dawn');
    // Closed again, following one from the search opens it
    await group.locator('summary').click();
    await page.locator('#find').fill('Voyager 2');
    await page.keyboard.press('Enter');
    const outer = page.locator('.region', { hasText: 'Oort cloud' }).locator('.band.is-minor details');
    await expect(outer).toHaveAttribute('open', '');
});

test('ways to stop following', async ({ app, page }) => {
    const followMars = async () => {
        await page.locator('.nav-item', { hasText: 'Mars' }).click();
        await app.settle();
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

    // Back to the inner planets flies there too, at the zoom the app starts with
    await followMars();
    await page.locator('#follow-chip').click();
    await app.frames(1);
    expect((await app.state()).followed).toBe(null);
    await app.settle();
    let state = await app.state();
    expect(state.followed).toBe(null);
    expect(state.camera).toEqual({ x: 0, y: 0 });
    expect(state.scale).toBeCloseTo(DEFAULT_SCALE, 20);

    await followMars();
    await page.keyboard.press('c');
    await app.settle();
    state = await app.state();
    expect(state.followed).toBe(null);
    expect(state.camera).toEqual({ x: 0, y: 0 });
    expect(state.scale).toBeCloseTo(DEFAULT_SCALE, 20);
});

test('away from the inner planets, a button by the zoom goes back to them', async ({ app, page }) => {
    const zoom = page.locator('.zoom');
    const home = page.locator('#zoom-home');
    await expect(zoom).not.toHaveClass(/is-away/);
    await expect(home).toHaveAttribute('aria-hidden', 'true');

    // Away by following something
    await page.locator('.nav-item', { hasText: 'Saturn' }).click();
    await expect(zoom).toHaveClass(/is-away/);
    await expect(home).toBeVisible();
    await home.click();
    await app.settle();
    let state = await app.state();
    expect(state.followed).toBe(null);
    expect(state.camera).toEqual({ x: 0, y: 0 });
    expect(state.scale).toBeCloseTo(DEFAULT_SCALE, 20);
    await expect(zoom).not.toHaveClass(/is-away/);

    // And by zooming out, but not by a small step
    await page.keyboard.press('-');
    await app.frames(2);
    await expect(zoom).not.toHaveClass(/is-away/);
    await page.keyboard.press('a');
    await app.frames(2);
    await expect(zoom).toHaveClass(/is-away/);
    await home.click();
    await app.settle();
    state = await app.state();
    expect(state.scale).toBeCloseTo(DEFAULT_SCALE, 20);
});

test('the tour suggests the next station from wherever the view is, and the one before', async ({ app, page }) => {
    const name = page.locator('#tour-name');
    const teaser = page.locator('#tour-teaser');
    const next = page.locator('#tour-next');
    const back = page.locator('#tour-back');
    // A station is gone to, its focus card opens and the view is fitted into what it leaves; then it lands
    const go = async button => {
        await button.click();
        await app.frames(3);
        await app.run(app => app.camera.land());
    };

    // From the start the Sun first, with nothing before it
    await expect(name).toHaveText('Sun');
    await expect(teaser).toHaveText('Our star: it gives us light and warmth');
    await expect(next).toHaveAttribute('aria-label', 'Next station: Sun. Our star: it gives us light and warmth');
    await expect(back).toBeHidden();
    await go(next);
    expect((await app.state()).followed).toBe('Sun');
    await expect(name).toHaveText('Mercury');
    await expect(back).toBeHidden();
    await go(next);
    expect((await app.state()).followed).toBe('Mercury');
    await expect(name).toHaveText('Venus');
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute('aria-label', 'Back: Sun');
    await go(back);
    expect((await app.state()).followed).toBe('Sun');

    // It goes on from wherever the view is: from a moon of Mars to the asteroid belt, a view around the Sun
    await app.run(app => app.follow(app.universe.get('Phobos'), { zoom: true }));
    await expect(name).toHaveText('Asteroid belt');
    await expect(back).toHaveAttribute('aria-label', 'Back: Mars');
    await go(next);
    let state = await app.state();
    expect(state.followed).toBe(null);
    expect(state.camera).toEqual({ x: 0, y: 0 });
    await expect(page.locator('#zoom-value')).toHaveText('Asteroid belt');
    await expect(name).toHaveText('Jupiter');
    await expect(back).toHaveAttribute('aria-label', 'Back: Mars');

    // A supercluster is seen whole, in the room the focus card leaves
    await app.run(app => app.follow(app.universe.get('M87*'), { zoom: true }));
    await expect(name).toHaveText('Laniakea Supercluster');
    await go(next);
    state = await app.state();
    expect(state.followed).toBe('Laniakea Supercluster');
    const share = await app.run(app => 2 * app.followed.radius * app.camera.scale / Math.min(app.camera.free.width, app.camera.free.height));
    expect(share).toBeGreaterThan(.82);
    expect(share).toBeLessThan(.88);

    // After the last station the tour starts again
    await expect(name).toHaveText('Observable Universe');
    await go(next);
    await expect(name).toHaveText('Sun');
    await expect(teaser).toHaveText('Back to the start');
    await expect(page.locator('#tour-progress')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');

    // In German too
    await page.evaluate(() => window.celestial.hud.setLanguage('de', { save: false }));
    await expect(name).toHaveText('Sonne');
    await expect(teaser).toHaveText('Zurück zum Anfang');
});

test('time controls', async ({ app, page }) => {
    const [speed, slider, live] = [page.locator('#speed'), page.locator('#speed-slider'), page.locator('#go-live')];

    // It starts at the current date and time
    const behind = await app.run(app => Math.abs(Date.now() - app.clock.date));
    expect(behind).toBeLessThan(1000);
    await expect(page.locator('#date-main')).toHaveText(await page.evaluate(() =>
        new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format()));
    await expect(live).toHaveText('Live');
    await expect(live).toBeDisabled();

    await page.locator('#play-pause').click();
    expect((await app.state()).paused).toBe(true);
    await expect(page.locator('#time')).toHaveClass(/is-paused/);
    const pausedAt = (await app.state()).elapsed;
    await page.waitForTimeout(300);
    expect((await app.state()).elapsed).toBe(pausedAt);
    await page.keyboard.press('s');
    expect((await app.state()).paused).toBe(false);

    await expect(page.locator('#slower')).toBeDisabled();
    await page.locator('#faster').click();
    await expect(speed).toHaveText('1 minute / s');
    await page.locator('#slower').click();
    await expect(speed).toHaveText('Real time');
    await page.keyboard.press('.');
    await page.keyboard.press('.');
    await expect(speed).toHaveText('1 hour / s');
    await page.keyboard.press(',');
    await expect(speed).toHaveText('1 minute / s');
    // The slider goes to any speed, and its keys from one standard speed to the next
    await slider.fill(Math.log10(3 * 3600).toFixed(4));
    await expect(speed).toHaveText('3 hours / s');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(speed).toHaveText('1 day / s');
    await page.keyboard.press('ArrowLeft');
    await expect(speed).toHaveText('1 hour / s');
    await page.keyboard.press('End');
    await expect(speed).toHaveText('1 trillion years / s');
    await expect(page.locator('#faster')).toBeDisabled();
    await expect(page.locator('#date-main')).toHaveText(/T years$/);

    // Back to now, with every planet where it is now
    await expect(live).toHaveText('Now');
    await live.click();
    await expect(live).toHaveText('Live');
    await expect(speed).toHaveText('Real time');
    expect(await app.run(app => Math.abs(Date.now() - app.clock.date))).toBeLessThan(1000);
    await page.keyboard.press('.');
    await page.keyboard.press('n');
    await expect(live).toHaveText('Live');
});

test('the date does not flicker at high speeds', async ({ app, page }) => {
    await app.run(app => app.clock.setSpeed(6));
    const changes = await page.evaluate(() => new Promise(resolve => {
        let count = 0;
        new MutationObserver(() => count++).observe(document.getElementById('date-main'), { childList: true, characterData: true, subtree: true });
        setTimeout(() => resolve(count), 3000);
    }));
    expect(changes).toBeGreaterThan(0);
    expect(changes).toBeLessThanOrEqual(4);
});

test('the time panel suggests speeds for the followed body, and its slider lands on standard speeds', async ({ app, page }) => {
    const panel = page.locator('#time-panel');
    await page.locator('#speed-menu').click();
    await expect(panel).toBeVisible();
    await expect(page.locator('#speed-menu')).toHaveAttribute('aria-expanded', 'true');
    // Without a followed body, for the Solar System: the planets' years
    await expect(page.locator('#time-suggestions-title')).toHaveText('For the Solar System');
    await expect(page.locator('#time-suggestions .suggestion', { hasText: 'A year on Earth' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await page.keyboard.press('t');
    await expect(panel).toBeVisible();
    await expect(page.locator('#time-suggestions-title')).toHaveText('For Jupiter');
    const year = page.locator('#time-suggestions .suggestion', { hasText: 'A year on Jupiter' });
    await expect(year).toContainText('in 10 s · 1.19 years / s');
    // Paused, a suggested speed starts time again
    await app.run(app => { app.clock.paused = true; });
    await year.click();
    const rate = await app.run(app => ({ seconds: app.clock.seconds, period: app.followed.orbit.period, paused: app.clock.paused }));
    expect(rate.seconds).toBeCloseTo(rate.period / 10, 0);
    expect(rate.paused).toBe(false);
    await expect(page.locator('#speed')).toHaveText('1.19 years / s');
    await expect(year).toHaveClass(/is-active/);

    // Dragged near a standard speed, the slider lands on it exactly; the labels under it set one too
    const slider = page.locator('#rate-slider');
    const box = await slider.boundingBox();
    const max = Number(await slider.getAttribute('max'));
    const xOf = seconds => box.x + 9 + Math.log10(seconds) / max * (box.width - 18);
    const day = 86400;
    const y = box.y + box.height / 2;
    await page.mouse.move(xOf(rate.seconds), y);
    await page.mouse.down();
    await page.mouse.move(xOf(day) + 3, y, { steps: 4 });
    await page.mouse.up();
    expect(await app.run(app => app.clock.seconds)).toBe(day);
    await expect(page.locator('#time-panel-value')).toHaveText('1 day / s');
    await page.locator('#rate-marks .mark', { hasText: '1 Myr' }).click();
    await expect(page.locator('#speed')).toHaveText('1 million years / s');
    await expect(page.locator('#rate-marks .mark', { hasText: '1 Myr' })).toHaveClass(/is-on/);
});

test('the zoom panel jumps to scale levels around the followed body', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await app.settle();
    const panel = page.locator('#zoom-panel');
    await page.keyboard.press('l');
    await expect(panel).toBeVisible();
    await expect(page.locator('#zoom-value')).toHaveAttribute('aria-expanded', 'true');
    // From the largest to the smallest, with the view now among them
    const sizes = await page.locator('#zoom-levels .level').evaluateAll(rows => rows.map(row => row.textContent));
    expect(sizes.some(text => text.startsWith('Milky Way'))).toBe(true);
    expect(sizes.at(-1)).toMatch(/^Jupiter up close/);
    await expect(page.locator('#zoom-levels .level-here')).toHaveCount(1);
    await expect(page.locator('#zoom-levels .level.is-own')).not.toHaveCount(0);

    await page.locator('#zoom-levels .level', { hasText: 'Jupiter out to Io' }).click();
    await app.settle();
    await expect(page.locator('#zoom-value')).toHaveText('Jupiter out to Io');
    const fit = await app.run(app => {
        const io = app.universe.get('Io');
        const reach = io.orbit.a + io.orbit.c;
        const { free } = app.camera;
        return { followed: app.followed.name, shown: .9 * Math.min(free.width, free.height) / 2 / app.camera.scale / reach };
    });
    expect(fit.followed).toBe('Jupiter');
    expect(fit.shown).toBeCloseTo(1.1, 2);

    // A level of another body follows it
    await page.locator('#zoom-levels .level', { hasText: /^Milky Way/ }).click();
    await app.settle();
    expect((await app.state()).followed).toBe('Milky Way');
    await expect(page.locator('#zoom-value')).toHaveText('All of Milky Way');

    // A point between a far star and the Sun keeps its name while the view stays there
    await page.locator('.nav-item', { hasText: 'Proxima Centauri' }).click();
    await expect(panel).toBeHidden();
    await app.settle();
    await page.keyboard.press('l');
    await page.locator('#zoom-levels .level', { hasText: 'Proxima Centauri and the Sun' }).click();
    await app.settle();
    expect((await app.state()).followed).toBe(null);
    await expect(page.locator('#zoom-value')).toHaveText('Proxima Centauri and the Sun');

    // The slider zooms anywhere from the smallest to the largest scale
    await page.locator('#zoom-slider').fill('-3');
    expect((await app.state()).scale).toBeCloseTo(1e-3, 8);
});

test('the stars of a region are in bands by how far they are, nearest first', async ({ app, page }) => {
    const stars = page.locator('.band:not(.is-minor) .nav-item');
    await expect(stars.first()).toHaveText('Proxima Centauri4.25 ly');
    // Only the nearest band is open
    const bands = page.locator('.band:not(.is-minor) details');
    await expect(page.locator('.band:not(.is-minor) .band-name')).toHaveText(['Within 10 ly', '10–20 ly', '20–50 ly', '50–100 ly',
        '100–1,000 ly', '1,000–10,000 ly', '10,000–100,000 ly']);
    expect(await bands.evaluateAll(list => list.map(details => details.open))).toEqual([true, false, false, false, false, false, false]);
    const betelgeuse = page.locator('.band .nav-item', { hasText: 'Betelgeuse' });
    await expect(betelgeuse).toBeHidden();
    await page.locator('.band summary', { hasText: '100–1,000 ly' }).click();
    await expect(betelgeuse).toBeVisible();
    // R136a1, in another galaxy, is listed with it, not with the stars nearby
    await expect(page.locator('.region', { hasText: 'Local Group' }).locator('.nav-item', { hasText: 'R136a1' })).toHaveText('R136a1163K ly');
});

test('a band of stars zooms out to them around the Sun', async ({ app, page }) => {
    await page.locator('.band', { hasText: '100–1,000 ly' }).locator('.band-zoom').click();
    await app.run(app => app.camera.land());
    await app.frames(2);
    const state = await app.state();
    expect(state.followed).toBe(null);
    await expect(page.locator('#zoom-value')).toHaveText('Solar neighborhood');
    expect(await app.run(app => Math.hypot(app.camera.x, app.camera.y))).toBeLessThan(1e15);
});

test('the search finds bodies by name, other name and constellation', async ({ app, page }) => {
    await page.keyboard.press('/');
    await expect(page.locator('#find')).toBeFocused();
    await page.keyboard.type('vega');
    await expect(page.locator('#found-note')).toContainText('found');
    await expect(page.locator('#found-list .nav-item').first()).toContainText('Vega');
    await expect(page.locator('#ladder-far')).toBeHidden();
    // Arrow keys go through the results, Enter follows
    await page.keyboard.press('Enter');
    await app.frames(2);
    expect((await app.state()).followed).toBe('Vega');
    await expect(page.locator('#focus-card .stat', { hasText: 'Seen in' })).toContainText('Lyra');

    await page.locator('#find').fill('north star');
    await expect(page.locator('#found-list .nav-item').first()).toContainText('Polaris');
    // Escape clears the search, and the lists are back
    await page.locator('#find').press('Escape');
    await expect(page.locator('#find')).toHaveValue('');
    await expect(page.locator('#ladder-far')).toBeVisible();
    // Keys typed into the field don't drive the app
    await page.locator('#find').press('s');
    await expect(page.locator('#find')).toHaveValue('s');
    expect((await app.state()).paused).toBe(false);
});

test('zoom buttons and keys', async ({ app, page }) => {
    const scale = async () => (await app.state()).scale;

    await page.locator('#zoom-in').click();
    expect(await scale()).toBeCloseTo(2 * DEFAULT_SCALE, 20);
    await page.locator('#zoom-out').click();
    await page.locator('#zoom-out').click();
    expect(await scale()).toBeCloseTo(DEFAULT_SCALE / 2, 20);
    // The zoom opens its panel, which can reset it
    await page.locator('#zoom-value').click();
    await expect(page.locator('#zoom-panel')).toBeVisible();
    await page.locator('#zoom-reset').click();
    expect(await scale()).toBe(DEFAULT_SCALE);
    await page.keyboard.press('Escape');
    await expect(page.locator('#zoom-panel')).toBeHidden();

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
    // Away from any scale level, the zoom says how wide the view is
    await expect(page.locator('#zoom-value')).toHaveText(/^0\.\d+ AU$/);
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

test('the wheel zooms around the focus, not the mouse, but scrolls the panels', async ({ app, page }) => {
    await page.mouse.move(400, 300);
    const focus = await app.focus();
    const before = await app.run((app, { x, y }) => app.camera.toWorld(x, y), focus);
    await page.mouse.wheel(0, -100);
    await app.frames(1);
    const state = await app.state();
    expect(state.scale).toBeCloseTo(DEFAULT_SCALE / .9, 20);
    // What was at the focus still is; the Sun there stays put
    const after = await app.run((app, { x, y }) => app.camera.toWorld(x, y), focus);
    expect(Math.hypot(after.x - before.x, after.y - before.y) * state.scale).toBeLessThan(.01);
    const sun = await app.fromFocus('Sun');
    expect(near(sun.x, 0) && near(sun.y, 0)).toBe(true);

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
    await app.settle();
    for (let frame = 0; frame < 10; frame++) {
        await app.frames(1);
        const offset = await app.fromFocus('Proxima Centauri b');
        expect(near(offset.x, 0) && near(offset.y, 0), `frame ${frame}: ${offset.x}, ${offset.y}`).toBe(true);
    }
    expect((await app.state()).elapsed).toBeGreaterThan(0);
});

// Record a flight in the page, frame by frame, from when `start()` sets it off until it lands:
// where the body is on screen, the zoom, and how long it took
async function recordFlight(page, name, start) {
    const recording = page.evaluate(name => new Promise(resolve => {
        const { app } = window.celestial;
        const body = app.universe.get(name);
        const frames = [];
        let started = null;
        const frame = () => {
            if (app.flying && started === null) started = performance.now();
            if (started !== null) {
                frames.push({ x: app.camera.screenX(body.x) - app.camera.focusX, y: app.camera.screenY(body.y) - app.camera.focusY, scale: app.camera.scale });
                if (!app.flying) {
                    resolve({ frames, seconds: (performance.now() - started) / 1000 });
                    return;
                }
            }
            requestAnimationFrame(frame);
        };
        frame();
    }), name);
    await start();
    return recording;
}

// Seconds from now until the camera lands, measured in the page
function landing(page) {
    return page.evaluate(() => new Promise(resolve => {
        const { app } = window.celestial;
        const started = performance.now();
        const frame = () => (app.flying ? requestAnimationFrame(frame) : resolve((performance.now() - started) / 1000));
        frame();
    }));
}

test('selecting a body flies there smoothly', async ({ app, page }) => {
    const { frames, seconds } = await recordFlight(page, 'Saturn', async () => {
        await page.locator('.nav-item', { hasText: 'Saturn' }).click();
        // The HUD switches at once; the camera takes its time
        expect((await app.state()).followed).toBe('Saturn');
        await expect(page.locator('#follow-chip')).toHaveText('Saturn');
        await expect(page.locator('#focus-name')).toHaveText('Saturn');
    });
    // How smooth each frame is depends on the frame rate here; the unit tests check that
    // At 1× it takes 1 to 3.5 s; the default camera speed makes it quicker
    expect(seconds).toBeGreaterThan(1 / DEFAULT_FLIGHT_SPEED);
    expect(seconds).toBeLessThan(3.5 / DEFAULT_FLIGHT_SPEED);
    expect(frames.length).toBeGreaterThan(5);
    // It zooms out on the way, then Saturn comes to the center, framed with its moons
    expect(Math.min(...frames.map(f => f.scale))).toBeLessThan(DEFAULT_SCALE);
    const last = frames.at(-1);
    expect(near(last.x, 0) && near(last.y, 0)).toBe(true);
    expect(last.scale / await app.run(app => app.frameScale(app.universe.get('Saturn')))).toBeCloseTo(1, 1);
});

test('a flight can be skipped, and then lands quickly', async ({ app, page }) => {
    const godScale = await app.run(app => 40 / app.universe.get('God').radius);
    const skips = {
        // Right after clicking a panel button, Space must skip rather than press the button again
        Space: () => page.keyboard.press(' '),
        Escape: () => page.keyboard.press('Escape'),
        'a click on the sky': () => page.mouse.click(1000, 160),
        'the wheel': async () => {
            // Over the sky, not the panel button just clicked
            await page.mouse.move(1000, 160);
            await page.mouse.wheel(0, -300);
        },
        'a zoom key': () => page.keyboard.press('+'),
        'the zoom button': () => page.locator('#zoom-in').click()
    };
    for (const [name, skip] of Object.entries(skips)) {
        await app.run(app => app.camera.flyTo(0, 0, 1e-9, { instant: true }));
        await page.locator('.nav-item', { hasText: 'God' }).click();
        await app.frames(5);
        expect((await app.state()).flying, name).toBe(true);
        await skip();
        expect(await app.run(app => app.camera.flight?.skipped ?? true), name).toBe(true);
        expect(await landing(page), name).toBeLessThan(.45);
        // The input only hurried the flight: it still lands on God, at the zoom it was going to
        const state = await app.state();
        expect(state.followed, name).toBe('God');
        expect(state.scale / godScale, name).toBeCloseTo(1, 9);
    }
});

test('stopping during a flight leaves the camera where it is', async ({ app, page }) => {
    // Where the Sun is on screen: the view stays put while the focus moves on for the closed card
    const sun = () => app.run(app => ({ x: app.camera.screenX(0), y: app.camera.screenY(0), scale: app.camera.scale }));
    await page.locator('.nav-item', { hasText: 'Neptune' }).click();
    await app.frames(20);
    await page.locator('#focus-close').click();
    const stopped = await app.state();
    expect(stopped.flying).toBe(false);
    expect(stopped.followed).toBe(null);
    const before = await sun();
    await app.frames(5);
    const later = await sun();
    expect(later.x).toBeCloseTo(before.x, 3);
    expect(later.y).toBeCloseTo(before.y, 3);
    expect(later.scale).toBe(before.scale);
});

test('with reduced motion the camera goes there at once', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/');
    await page.waitForFunction(() => window.celestial?.app);
    await page.locator('.nav-item', { hasText: 'Jupiter' }).click();
    await frames(page, 1);
    const result = await page.evaluate(() => {
        const { app } = window.celestial;
        const jupiter = app.universe.get('Jupiter');
        return { flying: app.flying, x: app.camera.screenX(jupiter.x) - app.camera.focusX, y: app.camera.screenY(jupiter.y) - app.camera.focusY };
    });
    expect(result.flying).toBe(false);
    expect(near(result.x, 0) && near(result.y, 0)).toBe(true);
    await context.close();
});

test('dragging pans and stops following', async ({ app, page }) => {
    await page.locator('.nav-item', { hasText: 'Mars' }).click();
    await app.settle();
    await page.keyboard.press('z');
    // Paused, so Mars doesn't move the camera while we measure
    await page.keyboard.press('s');
    await app.settle();
    // Somewhere with nothing to pick
    const spot = { x: 1000, y: 160 };
    expect(await app.run((app, p) => app.pick(p.x, p.y)?.name ?? null, spot)).toBe(null);

    // The Sun on screen moves with the drag, also while the focus moves on for the closed card
    const sun = () => app.run(app => ({ x: app.camera.screenX(0), y: app.camera.screenY(0) }));
    const before = await sun();
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await page.mouse.move(spot.x + 100, spot.y + 50, { steps: 5 });
    await page.mouse.up();
    expect((await app.state()).followed).toBe(null);
    await page.waitForTimeout(500);
    const after = await sun();
    expect(after.x - before.x).toBeCloseTo(100, 1);
    expect(after.y - before.y).toBeCloseTo(50, 1);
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
    await app.settle();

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

test('the settings set the camera speed and remember it', async ({ app, page }) => {
    const settings = page.locator('#settings');
    const gear = page.locator('#toggle-settings');
    await expect(settings).toBeHidden();
    await gear.click();
    await expect(settings).toBeVisible();
    await expect(gear).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#flight-speed-value')).toHaveText('1.5×');

    // Slowest: a flight takes four times its 1× length
    await page.locator('#flight-speed').fill('0');
    await expect(page.locator('#flight-speed-value')).toHaveText('0.25×');
    expect(await app.run(app => app.camera.flightSpeed)).toBe(.25);
    await page.keyboard.press('ArrowRight');
    expect(await app.run(app => app.camera.flightSpeed)).toBe(.5);

    // Escape closes the settings, and doesn't also stop following
    await app.run(app => app.follow(app.universe.get('Mars')));
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();
    expect((await app.state()).followed).toBe('Mars');

    await page.reload();
    await page.waitForFunction(() => window.celestial);
    expect(await app.run(app => app.camera.flightSpeed)).toBe(.5);
    await page.locator('#toggle-settings').click();
    await expect(page.locator('#flight-speed-value')).toHaveText('0.5×');
    // A click outside closes it
    await page.mouse.click(700, 500);
    await expect(settings).toBeHidden();
});

test('the language switches between English and German, and stays', async ({ app, page }) => {
    await app.run(app => app.follow(app.universe.get('Io'), { zoom: true }));
    await app.settle();
    const sub = page.locator('#focus-sub');
    const wiki = page.locator('#focus-wiki');
    await expect(sub).toHaveText('Moon · orbits Jupiter');
    await expect(wiki).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Io_(moon)');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.locator('#toggle-settings').click();
    await page.locator('input[name="language"][value="de"]').check();
    // What the HUD writes and what index.html says, at once
    await expect(sub).toHaveText('Mond · umkreist den Jupiter');
    await expect(wiki).toHaveAttribute('href', 'https://de.wikipedia.org/wiki/Io_(Mond)');
    await expect(page.locator('#settings-title')).toHaveText('Einstellungen');
    await expect(page.locator('#find')).toHaveAttribute('placeholder', 'Stern, Planet suchen');
    await expect(page.locator('.region-name').first()).toHaveText('Innere Planeten');
    await expect(page.locator('#speed')).toHaveText('Echtzeit');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    expect(await page.title()).toBe('Celestial · Sonnensystem');

    await page.reload();
    await page.waitForFunction(() => window.celestial?.app);
    await expect(page.locator('.region-name').first()).toHaveText('Innere Planeten');
    await expect(page.locator('input[name="language"][value="de"]')).toBeChecked();

    // Back to English
    await page.locator('#toggle-settings').click();
    await page.locator('input[name="language"][value="en"]').check();
    await expect(page.locator('.region-name').first()).toHaveText('Inner planets');
    await expect(page.locator('#settings-title')).toHaveText('Settings');
});

test('a browser that prefers German starts in German', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('celestial.quality', 'high'));
    await page.goto('/');
    await page.waitForFunction(() => window.celestial?.app);
    await expect(page.locator('.region-name').first()).toHaveText('Innere Planeten');
    await expect(page.locator('#follow-chip')).toContainText('Sonnensystem');
    expect(errors).toEqual([]);
    await context.close();
});

test('stellar evolution: the Sun ages with the time, and its life bar moves the time', async ({ app, page }) => {
    const sub = page.locator('#focus-sub');
    await page.locator('#toggle-settings').click();
    await expect(page.locator('#evolution-options')).toBeHidden();
    await page.locator('#evolution').check();
    await expect(page.locator('#evolution-options')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.locator('#ladder-near .nav-item', { hasText: 'Sun' }).click();
    await expect(sub).toHaveText('Star · Main sequence');
    await expect(page.locator('#focus-life')).toBeVisible();
    await expect(page.locator('.stat', { hasText: 'Luminosity' })).toBeVisible();

    // Near the end of its life bar the Sun is a white dwarf: Mercury is gone, the Earth is farther out
    await page.locator('#life-age').fill('900');
    await expect(sub).toHaveText('Star · White dwarf');
    await expect(page.locator('#date-detail')).toHaveText('from now');
    await expect(page.locator('#ladder-near .nav-item', { hasText: 'Mercury' })).toHaveClass(/is-gone/);
    const earth = await app.run(app => app.universe.get('Earth').orbit.a / 1.495978707e11);
    expect(earth).toBeGreaterThan(1.7);

    await page.locator('#life-chart-toggle').click();
    await expect(page.locator('#life-hrd')).toBeVisible();
    await expect(page.locator('#life-legend')).toContainText('Red giant');

    // Back to now, and evolution off again: the Sun as it is in the data
    await page.keyboard.press('n');
    await expect(sub).toHaveText('Star · Main sequence');
    await page.keyboard.press('e');
    await expect(page.locator('#focus-life')).toBeHidden();
    await expect(sub).toHaveText('Yellow dwarf');
    expect(await app.run(app => app.universe.get('Sun').radius)).toBe(6.96342e8);

    // The setting is remembered
    await page.keyboard.press('e');
    await page.reload();
    await page.waitForFunction(() => window.celestial);
    expect(await app.run(app => app.universe.evolution.enabled)).toBe(true);
});

test('slow motion holds time back while the Sun becomes a red giant, and the news is told', async ({ app, page }) => {
    await page.keyboard.press('e');
    await app.run(app => {
        const sun = app.universe.get('Sun');
        app.follow(sun);
        app.setStarAge(sun, sun.life.track.phases.find(p => p.kw === 3).start - 30);
        app.clock.setSpeed(11);   // 1 billion years per second
    });
    await expect(page.locator('#toast')).toHaveText(/The Sun is swelling into a red giant/, { timeout: 8000 });
    await expect(page.locator('#speed')).toHaveText('Slow motion');
    await expect(page.locator('#time')).toHaveClass(/is-slow/);
    expect(await app.run(app => app.universe.get('Sun').life.state.kw)).toBeGreaterThanOrEqual(3);
});

test('past the edge of the observable universe there is only black', async ({ app, page }) => {
    await page.keyboard.press('s');
    // The observable universe 200 px across, around the Sun in the middle of the free view
    await app.run(app => app.camera.setScale(100 / app.universe.edge.radius));
    await app.frames(2);
    // The lower left of the canvas, far outside it (and away from its label on the lower right)
    const notBlack = await page.evaluate(() => {
        const canvas = document.getElementById('canvas');
        const { width, height } = canvas;
        const { data } = canvas.getContext('2d').getImageData(0, Math.round(height * .7), Math.round(width * .2), Math.round(height * .3));
        let count = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] || data[i + 1] || data[i + 2] || data[i + 3] !== 255) count++;
        return count;
    });
    expect(notBlack).toBe(0);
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
    await app.run(app => app.clock.setSpeed(Infinity));
    await page.waitForTimeout(1000);
    const broken = await app.run(app => {
        return app.universe.bodies
            .filter(body => !Number.isFinite(body.x) || !Number.isFinite(body.y))
            .map(body => body.name);
    });
    expect(broken).toEqual([]);
});

test('the focus card numbers update while time runs', async ({ app, page }) => {
    await app.run(app => app.follow(app.universe.get('Halley'), { zoom: true }));
    await app.run(app => app.clock.setSpeed(6));   // 1 year per second
    const distance = page.locator('.stat', { hasText: 'Distance' }).locator('.stat-value');
    const first = await distance.textContent();
    await expect(distance).not.toHaveText(first, { timeout: 3000 });
});

test('the canvas follows the window size and is sharp on HiDPI screens', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 2 });
    await context.addInitScript(() => {
        if (!localStorage.getItem('celestial.quality')) localStorage.setItem('celestial.quality', 'high');
    });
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

    // Low detail draws one device pixel per CSS pixel, and drops the blur behind the HUD
    await page.locator('#toggle-settings').click();
    await page.locator('.segmented label', { hasText: 'Low' }).click();
    await frames(page, 2);
    expect(await size()).toEqual([800, 600, 800, 600]);
    await expect(page.locator('body')).toHaveClass(/low-detail/);
    await expect(page.locator('#quality-value')).toHaveText('Low');
    expect(await page.locator('.zoom').evaluate(el => getComputedStyle(el).backdropFilter)).toBe('none');

    // Remembered on the next visit
    await page.reload();
    await page.waitForFunction(() => window.celestial?.app);
    await frames(page, 2);
    expect(await size()).toEqual([800, 600, 800, 600]);
    await page.locator('#toggle-settings').click();
    await expect(page.locator('input[name="quality"][value="low"]')).toBeChecked();
    await page.locator('.segmented label', { hasText: 'High' }).click();
    await frames(page, 2);
    expect(await size()).toEqual([1600, 1200, 800, 600]);
    await expect(page.locator('body')).not.toHaveClass(/low-detail/);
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
