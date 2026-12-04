# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Celestial is a to-scale, zoomable simulation of the solar system and larger structures (stars, black holes, galaxies, the observable universe). It is drawn on one HTML `<canvas>`, written as browser ES modules with no build step. Node only serves the static files and runs the tests.

## Commands

- `npm install`, then `npx playwright install chromium` once per machine for the end-to-end tests.
- `npm start`: serves the site on `PORT` from `.env` (see `.env.example`), default 3000. The page must be loaded over HTTP, because opening `index.html` from disk can't load ES modules or `data/bodies.json`. `index.js` serves only `index.html`, `src/`, `style/`, `data/` and `img/`; a new top-level folder the page needs has to be added there.
- `npm test`: unit tests, run with Node's built-in runner. Run one file with `node --test test/unit/orbit.test.js`, or one test by name with `node --test --test-name-pattern="periodic" test/unit/*.test.js`.
- `npm run test:e2e`: Playwright tests in Chromium, at desktop size (`desktop.spec.js`) and on an emulated Pixel 7 (`phone.spec.js`). They start a server on port 4321, or reuse one already running there. They run on 3 workers, because each one renders a full-screen canvas in software and more of them starve each other into timeouts. Run one with `npx playwright test -g "time controls"`.

There is no linter or bundler.

## Architecture

`index.html` loads `src/main.js` as a module, with a `modulepreload` link for every other module and a preload for `data/bodies.json`, so they download in parallel. **A new module needs a `modulepreload` link**; `test/unit/preload.test.js` fails otherwise. `main.js` fetches the data and wires the parts together. The two images load alongside and don't hold up the start: a body is drawn as a disc until its picture is ready.

- **Model** (no DOM; runs in Node, which is how the unit tests cover it):
  - `universe.js`: builds the `Universe`.
  - `bodies/*`: the body classes.
  - `orbit.js`: Kepler math.
  - `camera.js` and `flight.js` (smooth camera moves).
  - `clock.js`: the simulated date. It starts now and is `live`, following the real time, until time is paused or sped up. `app.goLive()` brings it back, and `universe.seek(seconds)` puts every body where it is at that time.
  - `quality.js`: the graphics quality setting and the `FrameMeter` behind 'auto'.
  - `describe.js` and `format.js`: text for the HUD and labels.
  - `constants.js`.

  Keep DOM and canvas calls out of these files.
- **Rendering** (`src/render/`): `Renderer` draws a frame and is the `view` that bodies draw themselves with. `Starfield` is the screen-space background. `textures.js` paints the pictures of galaxies, larger structures and black holes. `labels.js` and `color.js` handle label placement and readable label colors.
- **UI** (`src/ui/`): `Hud` drives the HTML overlay. `Input` turns pointer, wheel and keyboard events into calls on the app.
- **`App`** (`src/app.js`): the `requestAnimationFrame` loop, which caps a frame's real time at 0.1 s. `step(seconds)` runs the frame in this order:
  1. resize
  2. clock tick
  3. universe update
  4. hold-zoom
  5. camera update (advances a flight)
  6. hover pick
  7. render
  8. `onFrame` (`hud.update()`)

  The app also holds the view state (`showOrbits`, `pointer`, `hovered`; `followed` is `camera.target`) and the actions the UI calls (`follow`, `unfollow`, `zoom`, `pan`, `resetView` and so on).

`main.js` sets `window.celestial = { app, hud }`. The e2e tests drive and inspect the app through it, and it is handy in the console.

### Data: `data/bodies.json`

- Each entry names its parent in `center` (`"Center"` is the root). **A parent must come before its children.**
- Names must be unique, and the `Sun`, `Earth` and `God` entries are required. `createUniverse` throws on a broken entry.
- **Positions are real.** Planets, dwarf planets, Halley and most moons have `longitude` and `periapsisLongitude` (ecliptic degrees at `DATA_EPOCH`, 2026-01-01) and `motion` (degrees per day, negative if retrograde), from which `orbitAt()` in `universe.js` works out where they are at the start date. The Moon also has `precession` of its periapsis. The numbers come from JPL's mean elements; those on inclined orbits (Pluto, Haumea, Makemake, Eris, Halley) are shifted to match NASA Horizons in December 2026. `universe.test.js` checks the planets against Horizons positions.
- Everything else starts at `phi`, its screen angle in degrees, which is random if left out.
- Units depend on `type`; `createBody` in `universe.js` is the reference:
  - `Star`: radius in solar radii, distance in light-years, mass in solar masses
  - `Black Hole` and `God`: distance in ly, mass in solar masses; the radius is the Schwarzschild radius
  - `Galaxy`: meters and kg
  - `Planet`, `Exoplanet`, `Dwarf`, `Moon`: radius, `periapsis` and `apoapsis` in meters, mass in kg
- `look` (Galaxy): what it is painted as: `spiral`, `elliptical`, `group`, `web`, `cloud`, or an empty `bubble` or `region`.
- Optional fields: `rings` (Planet), `colors` (black holes), `count` (galaxy stars), `velocity` in m/s (circular motion for the types that don't use apsides).

`createUniverse(data, { random, date })` also generates bodies in code:

- the main, Kuiper and Oort belts
- Voyager 1 and the photon "C"
- the ISS and GOES-16

Pass a seeded `random` for repeatable tests.

### Bodies (`src/bodies/`)

- `Body` sits at `distance` and `angle` from its `parent` and can circle it at a constant `velocity`.
  - `update(dt)` moves it in simulated seconds, `seek(seconds)` jumps to a time after the start.
  - `draw(view)` draws it.
  - `extent` is how far out it is drawn; labels go outside it.
- `OrbitingBody` follows a Kepler ellipse (`orbit.js`). It advances its mean anomaly and solves Kepler's equation, so the speed follows Kepler's second law. Orbits are seen from the north with the vernal equinox on the right, so the screen angle is the negative ecliptic longitude and orbits run counterclockwise, or clockwise if `retrograde`.
  - `drawOrbit` draws the orbit as a fading trail along the ellipse behind the body, not as a record of where it has been, so it is there from the first frame. When a body circles more than about once per real second (`view.timeSpeed`), its trail closes into an even ring, because a spinning trail would flicker.
- `Asteroid` and `GalaxyStar` are decorative: they are not pickable. Galaxy stars stay small points however far you zoom in.
  - There are about 5,000 of them (belts, galaxy stars), so they are lazy: `update()` only advances the mean anomaly, and Kepler's equation is solved when `x`, `y`, `angle` or `distance` is read. `draw()` first checks the orbit's ring against the screen (`camera.isRingOnScreen`), so off-screen ones are never solved. Read their position only when you need it.
- `BlackHole` draws a turning disc of gas, light bent around the shadow, and the part of the disc in front of it. `Galaxy` is any large structure (heliosphere through supercluster), drawn as a picture in a circle; it gets stars only if it has mass, and they show along with "Show all orbits". `Star` adds a glow, and `Satellite` is an `OrbitingBody` drawn as a picture.
- `FlyingBody` (with `Probe` and `Photon`) moves in a straight line away from its parent.

`Universe` keeps:

- `groups`: named lists that the renderer and HUD read
- `pickable`: what can be hovered and followed
- `bodies`: everything that updates, sorted by depth so a parent is always updated before its children
- `get(name)` and `orbitersOf(body)`

### Coordinates and rendering

- World coordinates are meters with the Sun at the origin. The camera holds a world center `x, y` and a `scale` in px per meter. **World-to-screen conversion is done in JavaScript doubles** (`camera.screenX/Y`, `view.sx/sy`), not with `ctx.scale`, because canvas transforms are float32 and jitter at solar-system distances. Draw bodies in screen pixels.
- Following sets `camera.target` at once, so the HUD switches right away, and starts a `Flight` there (`flight.js`). Far apart views zoom out, across and back in along the van Wijk–Nuij path. A flight measures from whichever end is nearer, so it lands without jitter even light-years away. Once landed, `camera.update()` centers the target every frame. Panning stops following.
- A flight's length depends on the path (`flightSeconds`), divided by `camera.flightSpeed`. That speed is one of `FLIGHT_SPEEDS` (default `DEFAULT_FLIGHT_SPEED`, 1.5×) and is set by the slider in the settings popover (the gear in the top right, a `popover` element). `Hud` saves it in `localStorage`.
- **Graphics quality** (`quality.js`, also in the settings popover): 'auto' (default), 'high' or 'low'. Low detail caps the canvas at 1 device pixel per CSS pixel, draws half the background stars, and adds `body.low-detail`, which turns off the HUD's `backdrop-filter` (it is redrawn with every canvas frame, which is costly on phones). On 'auto', `App` feeds frame times to a `FrameMeter`, which switches to low detail for the rest of the visit once the median frame is slower than 26 ms. The e2e fixture sets 'high', since parallel software-rendered pages are slow enough to trip it.
- Flights can be skipped: `skip()` speeds the rest up to finish in about 0.25 s rather than jumping. User input that changes the view goes through `app.steer(fn)`, which skips a flight instead of running `fn`. Direct calls (`camera.setScale`, `zoom`, `pan`) land the flight at its destination first, and `unfollow()` stops it where it is. With `prefers-reduced-motion`, the app moves instantly (`App.still`).
- The canvas is HiDPI: its backing store is CSS px × `devicePixelRatio`, capped at 2 (1 at low detail), and `render()` sets that base transform each frame. All layout math is in CSS px (`camera.width/height`). The context isn't saved around each body, so restore any state you change (`globalAlpha`, shadows, composite op).
- What gets drawn depends on the zoom. The thresholds are constants at the top of `Renderer.js`:
  - belts above 1e-12 px/m
  - the Oort cloud between 5e-14 and 1e-12
  - moon orbits above 1e-8
  - structures only while their screen radius is between 5 px and 10 viewport widths
  - a body smaller than 1.5 px is drawn as a dot, but only if it is at least 4 px from its parent

  Check these first when something "doesn't render".
- The view interface bodies draw with:
  - `sx`, `sy`, `scale`, `camera`, `ctx`, `timeSpeed` (simulated seconds per real second, 0 while paused)
  - `motion` (real seconds that time has been running, for things that turn at their own pace) and `frameSeconds`
  - `disc`, `fillCircle`, `strokeCircle`, `picture`, `glow`, `bubble` (a structure's edge), `dashes`
  - `textures` and `image`: pictures from `textures.js`. Each is painted once, spread over frames within 3 ms per frame (the painters are generators), and is null until it is finished. Pictures that fill the screen are the most expensive thing to draw on slow phones, so `Galaxy.detail()` fades out structures larger than the screen.
  - `batch(fn)`: circles filled inside `fn` are grouped by color and drawn when it returns, each group setting the canvas state once, and dots up to 1.5 px across become squares. Use it around any loop over many small bodies (belts, galaxy stars). Drawing order inside a batch isn't kept, and `globalAlpha` set inside it is ignored.
  - `isNearPointer`, `isSeparated`
- Distances: each structure has a dashed line from its center to its edge with its size (`queueReach`), and another one runs from the Sun to the followed or hovered star or black hole and to other galaxies (`drawDistance`).
- Labels are queued during the frame with `view.label()`, then placed so they don't overlap. Higher `rank` goes first: bodies that are bigger on screen win, the followed body ranks above them, and `Infinity` (the hovered body's details and its size comparison) always shows. Label colors go through `labelColor()`, which lightens dark body colors to stay readable. A label without a backdrop is drawn once, with its shadow, into a small cached canvas that later frames copy (up to 8 new ones per frame; the rest are drawn directly until their turn). Only the hovered body's details are drawn directly every frame.

### HUD and input

- The HUD is HTML over the canvas (`index.html`, `style/style.css`, whose design tokens are custom properties at the top). It has a top bar (follow chip, time bar, actions), body lists in two side panels, a focus card for the followed body (stats, plus chips for what orbits it), a scale bar, zoom controls and a `<dialog>` of shortcuts.
- The time bar shows the date, a button back to now, and the speed as a slider with steps. `formatDate` shows the date only as exactly as it can be read at the current speed, so it changes about once a second and doesn't flicker.
- `Hud.update()` runs every frame but only touches the DOM when a value changed. It picks up changes made anywhere (panels, canvas, keyboard), so actions only need to change app state.
- Below 720px wide (the `matchMedia` query in `hud.js`, which must match the CSS breakpoint), the panels become a drawer that starts closed, and choosing a body closes it.
- `Input` uses Pointer Events, so mouse, touch and pen go through one path: drag to pan, two-finger pinch, click or tap a body to follow it. The wheel zooms toward the cursor and only over the canvas, so the panels can scroll.
- Keys:
  - `+`/`-` zoom, `a`/`d` zoom ×10
  - `z` reset zoom, `1` sets 1 px per meter
  - `,`/`.` slower and faster, `s` pause, `n` back to now
  - `o` orbits, `h` panels
  - `c` back to the Solar System, `f` random planet
  - `Space` skip a flight, `Esc` skip a flight or stop following, `?` help

  Toggle keys ignore auto-repeat, and while the help dialog is open, only `?` works. Space on a focused control presses it, so the HUD blurs buttons after a pointer click.

### Tests

- **Unit** (`test/unit/`): the model modules plus label layout and colors. The `universe.test.js` tests use the real `data/bodies.json` with a seeded random.
- **E2E** (`test/e2e/`): `fixtures.js` fails any test whose page logs an error, and its `app` fixture gives:
  - `state()`
  - `run(fn, arg)`, which runs a function with the page's `app`
  - `screenPosition(name)`
  - `frames(n)`
  - `paintedPixels()`

  After following a body, `await app.settle()` waits for the flight to land, or `app.run(app => app.camera.land())` lands it at once. To measure the camera while time runs, pause first (`s`), since followed bodies keep moving. Measure flight timing inside the page (see `recordFlight` in `desktop.spec.js`): Playwright round-trips are too slow and uneven for it.
- The tests check behavior and numbers, not how a frame looks. After rendering changes, take screenshots with Playwright at a few zoom levels (solar system, a planet with moons, a black hole, galaxies) and look at them.
