# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Celestial is a to-scale, zoomable simulation of the solar system and larger structures (stars, black holes, galaxies, the observable universe). It is drawn on one HTML `<canvas>`, written as browser ES modules with no build step. Node only serves the static files and runs the tests.

## Commands

- `npm install`, then `npx playwright install chromium` once per machine: only the end-to-end tests need it. Playwright is the only package; the site and its server have none.
- `npm start`: serves the site on the port in the environment variable `PORT`, default 3000, with nothing but Node. The page must be loaded over HTTP, because opening `index.html` from disk can't load ES modules or `data/bodies.json`. `index.js` serves only `index.html`, `src/`, `style/`, `data/` and `img/`; a new top-level folder the page needs has to be added there.
- `npm run stars`: writes the stars of `tools/stars.csv` into `data/bodies.json` (see Data below).
- `npm run wiki`: asks Wikipedia whether every body's link (`wiki`, see Data) leads to an article of its own, not a missing or disambiguation page; `--all` lists each with Wikipedia's short description, to see it is about the right thing. Run it after adding bodies. It needs the network, so it is not part of `npm test`.
- `npm test`: unit tests, run with Node's built-in runner. Run one file with `node --test test/unit/orbit.test.js`, or one test by name with `node --test --test-name-pattern="periodic" test/unit/*.test.js`.
- `npm run test:e2e`: Playwright tests in Chromium, at desktop size (`desktop.spec.js`), on an emulated Pixel 7 (`phone.spec.js`), and in four more formats (`formats.spec.js`: iPhone SE, Pixel 7 lying down, iPad Mini both ways), which check that the HUD fits and leaves the followed body in the open. They start a server on port 4321, or reuse one already running there. They run on 3 workers, because each one renders a full-screen canvas in software and more of them starve each other into timeouts. Run one with `npx playwright test -g "time controls"`.

There is no linter or bundler.

## Architecture

`index.html` loads `src/main.js` as a module, with a `modulepreload` link for every other module and a preload for `data/bodies.json`, so they download in parallel. **A new module needs a `modulepreload` link**; `test/unit/preload.test.js` fails otherwise. `main.js` fetches the data and wires the parts together. The two images load alongside and don't hold up the start: a body is drawn as a disc until its picture is ready.

- **Model** (no DOM; runs in Node, which is how the unit tests cover it):
  - `universe.js`: builds the `Universe`.
  - `bodies/*`: the body classes.
  - `orbit.js`: Kepler math.
  - `camera.js` and `flight.js` (smooth camera moves).
  - `clock.js`: the simulated date. It starts now and is `live`, following the real time, until time is paused or sped up. `app.goLive()` brings it back, and `universe.seek(seconds)` puts every body where it is at that time. The speed is `seconds` (simulated per real second), any value from `MIN_RATE` to `MAX_RATE`; `TIME_SPEEDS` are the standard steps that `faster()`/`slower()` go through, and `speedIndex` is the fastest one not above the speed.
  - `quality.js`: the graphics quality setting and the `FrameMeter` behind 'auto'.
  - `describe.js` and `format.js`: text for the HUD and labels.
  - `i18n.js`: the language, English or German (`LANGUAGES`). The English text in the code is the key: `t(text, ...args)` gives it in the language chosen, from `src/lang/de.js` (`DE`), with `{0}`, `{1}` filled in. A body passed for `{0}` is its name (`nameOf`), and `{0:nom}`, `{0:acc}`, `{0:dat}` or `{0:of}` its name in a sentence: in English "the Sun" and other names as they are, in German with its article from `data/de.json`, declined ("dem Mond", "der Lokalen Gruppe", "vom Jupiter"), or as its `forms` there say. `kindText`, `aboutText` and `akaText` give a body's `kind`, `about` and `aka` in the language chosen. `format.js` writes numbers, units (Lj, AE) and dates the German way in German; German needs the dative after "in" and "vor" (`formatAge(myr, { dative: true })`). **Every user-visible text goes through `t()`**, and every key needs a German text in `de.js`: `i18n.test.js` checks the literal keys in `src`, the static text of `index.html` and the names of regions, speeds, stages, winds and constellations and the tour's teasers.
  - `levels.js`: what the zoom and time panels suggest. `zoomLevels(universe, focus)` gives views to jump to (a radius to fit into the free part of the screen, and a body to follow or a point), along the universe and for the followed body; `timeSuggestions` gives speeds (an orbit in `SHOW_SECONDS`, light or a probe crossing a distance, a star's life), each with a `kind`, and `suggestionFor(list, inContext)` picks the one for the focus card: up close the quickest of what goes around the body, in its context its own orbit. `REGIONS` are the ladder of the side panels: regions around the Sun by how far out they reach (`to`), from the inner planets to the observable universe, `near` ones in the left panel, and `bands` of stars by distance in some. `ladder(universe)` sorts every listed body into them by `ladderDistance` (a Solar System body by its semi-major axis, the photon C into the Oort cloud, a structure the Sun is in by its radius, anything else, probes too, by its distance), with the Sun and the structures it is in first and a black hole right under its galaxy (`inner`); small bodies and spacecraft (`minor`) are apart, and `minorName()` names their group by what is in it ("Asteroids & comets"). `systemReach(universe, body)` is how far a body's moons, planets or companion stars reach (0 for the Sun, and satellites don't count): what following a body frames. `regionInView(radius)` is the region a view radius around the Sun shows. A region is also a scale level around the Sun where no other level is within `REGION_GAP` or has its name.
  - `tour.js`: the tour for who doesn't know their way around: `STATIONS` from the Sun out to the observable universe, each a body to follow (framed as from the panels, `context` in its context, `whole` all of it in view), a `region` around the Sun (its own `radius` and `at`) or a `group` of stars (seen around the brightest), with a `teaser` line. `tour(universe)` finds them, with how far out each is (`at`: `tourDistance`, a moon or satellite as far out as its planet). `tourPosition` says where along the tour the view is: the index of a station it follows or shows, between two (+0.5) by how far out the followed body or the view is, -0.5 at the start view; `nextStation` (after the last, the first again, `again`) and `previousStation` pass over stations whose body is `hidden`.
  - `search.js`: `findBodies(universe, query)` for the search field: by name, `aka`, `group` or `constellation`, a word that starts so before a match inside a word, nearer bodies first (an exoplanet as near as its star, after it).
  - `drift.js`: how a star near the Sun moves through space. `Drift` takes its position and velocity relative to the Sun and solves Hill's equations (the epicycle approximation, with Oort's constants) in a frame that turns with the galaxy, so the centre of the Milky Way stays put on the map; over a few thousand years that is a straight line. `closest(t, span)` finds when it comes nearest.
  - `stellar.js`: a port of SSE (Hurley, Pols & Tout 2000), the life of a star of any mass (0.1–100 M☉) and metallicity as a `Track`. The same file as in the Gravity project (no semicolons).
  - `evolution.js`: stellar evolution in the universe (see below).
  - `constants.js`.

  Keep DOM and canvas calls out of these files.
- **Rendering** (`src/render/`): `Renderer` draws a frame and is the `view` that bodies draw themselves with. `Starfield` is the screen-space background. `textures.js` paints the pictures of galaxies, larger structures and black holes. `labels.js` and `color.js` handle label placement and readable label colors. `hrd.js` draws the HR diagram of the focus card.
- **UI** (`src/ui/`): `Hud` drives the HTML overlay. `Input` turns pointer, wheel and keyboard events into calls on the app.
- **`App`** (`src/app.js`): the `requestAnimationFrame` loop, which caps a frame's real time at 0.1 s. `step(seconds)` runs the frame in this order:
  1. resize
  2. clock tick, at most as far as slow motion allows (`evolution.maxStep`)
  3. universe update, then star events (effects and news for the HUD)
  4. hold-zoom
  5. camera update (advances a flight)
  6. hover pick
  7. render
  8. `onFrame` (`hud.update()`)

  The app also holds the view state (`showOrbits`, `pointer`, `hovered`; `followed` is `camera.target`) and the actions the UI calls (`follow`, `unfollow`, `zoom`, `pan`, `goHome` and so on). `goHome()` flies back to the start view, the inner planets around the Sun at `DEFAULT_SCALE`; `isHome` is whether the view is there or on its way (within `HOME_SCALE` and `HOME_PX`). `follow(body, { zoom })` frames the body (`frameScale`): with all its moons (`systemReach`, `SYSTEM_MARGIN`) if it has any, else at `FOLLOW_SIZE` px, the same from the panels and the map; without `zoom` it keeps the zoom. Once the focus card has opened and the HUD has measured it, `refit()` frames it again if the free part of the screen changed the fit by more than `REFIT`. Chosen again (a click on it on the map, its panel button or its name in the focus card while it is followed), the body switches between that view and its context (`showContext`, `contextLevel` in `levels.js`: the largest of its own zoom levels, such as its whole orbit centered on what it goes around, or it and the Sun; for the Sun the inner planets). It stays followed with its card open: the camera follows it while it keeps `camera.around`, the parent or point, centered (`camera.centered`).

`main.js` sets `window.celestial = { app, hud }`. The e2e tests drive and inspect the app through it, and it is handy in the console.

### Data: `data/bodies.json`

- Each entry names its parent in `center` (`"Center"` is the root). **A parent must come before its children.**
- Names must be unique, and the `Sun`, `Earth` and `God` entries are required. `createUniverse` throws on a broken entry.
- **Positions are real.** Planets, dwarf planets, the small bodies, the Parker Solar Probe and most moons have `longitude` and `periapsisLongitude` (ecliptic degrees at `DATA_EPOCH`, 2026-01-01) and `motion` (degrees per day, negative if retrograde), from which `orbitAt()` in `universe.js` works out where they are at the start date. The Moon also has `precession` of its periapsis. The planets' numbers come from JPL's mean elements; the rest from NASA Horizons osculating elements (prograde: ϖ = Ω + ω, L = ϖ + M; retrograde: ϖ = Ω − ω, L = ϖ − M). Those on inclined orbits (Pluto, Haumea, Makemake, Eris, Halley, the comets and far small worlds) are shifted to match the direction Horizons gives in December 2026, and moons whose osculating period is off have their mean motion fitted (Nix and Hydra are circular). `universe.test.js` checks the planets against Horizons positions.
- Everything else starts at `phi`, its screen angle in degrees, which is random if left out.
- **Stars are written by a tool.** Every star but the Sun comes from `tools/stars.csv` (the list to edit: name, other names, RA/Dec, distance, constellation, spectral type, radius, mass, temperature, optional age, birth mass, metallicity, cluster, proper motion `pmra`/`pmdec` in mas/yr and radial velocity `rv` in km/s, and at the end `wiki`) through `tools/stars.mjs` (`npm run stars`), which replaces the star entries of `bodies.json` and keeps the text of all others. It works out:
  - `phi` from RA/Dec: the screen angle is the negative ecliptic longitude (J2000), the same view as the planets, so a star is drawn in the direction it is seen in, at its real distance in ly. A star with a `center` in the CSV is a companion: its distance there is in AU, and it is spread around its primary.
  - `color` from the temperature (`colorOf` in `stellar.js`).
  - `latitude` (ecliptic, degrees) and `drift`, its velocity relative to the Sun in ecliptic km/s (`spaceMotion`), for a star with a known motion within `DRIFT_REACH` (3,000 ly) that is not a companion. A companion moves with its primary.
  - `age`, if the CSV leaves it empty, so that the SSE model has the star's radius today (`fitAge`); a given age is kept if it fits well enough.
  Edit the CSV and run the tool rather than editing star entries by hand; `stars.test.js` checks that the two agree. The positions, distances and spectral types come from the HYG Database (CC BY-SA 4.0, credited in the README).
- Units depend on `type`; `createBody` in `universe.js` is the reference:
  - `Star`: radius in solar radii, distance in light-years, mass in solar masses, `temperature` in K; `spectral` (type), `constellation`, `aka` (other names) and `group` (a cluster) are for the focus card and the search. For stellar evolution also `age` (Myr, today), and optionally `birthMass` (solar masses, default `mass`) and `metallicity` (Z, default 0.02). The ages are chosen so that the model's radius today is close to `radius`; `evolution.test.js` checks it.
  - `Black Hole` and `God`: distance in ly, mass in solar masses; the radius is the Schwarzschild radius
  - `Galaxy`: meters and kg
  - `Planet`, `Exoplanet`, `Dwarf`, `Moon`: radius, `periapsis` and `apoapsis` in meters, mass in kg
  - `Satellite` (a spacecraft on an orbit): the same as a moon, around a planet or the Sun; with `lagrange: "L2"` it sits `distance` m beyond its parent on the line from the Sun instead (JWST)
  - `Probe` (leaving the Solar System): `distance` in AU at `DATA_EPOCH`, ecliptic `longitude` in degrees, `velocity` outward in m/s, `radius` is only its drawing size
  - `Photon`: light leaving its parent's surface when the simulation starts (no numbers)
- `look` (Galaxy): what it is painted as: `spiral`, `elliptical`, `group`, `web`, `cloud`, or an empty `bubble` or `region`.
- Optional fields: `rings` (Planet), `colors` (black holes), `velocity` in m/s (circular motion for the types that don't use apsides), and for any type `kind` (what it is, the focus card's subtitle in place of the type) and `about` (a few sentences on what it is, shown in the focus card). Every structure has both; `universe.test.js` checks it. `wiki` is the title of its article on the English Wikipedia, which the focus card links (`wikiLink` in `describe.js`): left out, it is the name; `null` (`-` in `stars.csv`) is none. In German the card links the German article `data/de.json` names, else the English one. Give it wherever the name leads elsewhere, such as `Io (moon)`, `Alpha Pavonis` for Peacock or `Speed of light` for C. `minor: true` marks a small body or spacecraft: it is listed in its region's own group in the panels, named quietly on the map, and its orbit is drawn only while it is followed or hovered.

`createUniverse(data, { random, date, translations })` also generates the main, Kuiper (30–50 AU) and Oort belts in code. Pass a seeded `random` for repeatable tests.

### German: `data/de.json`

`main.js` loads it with `bodies.json` and passes it as `translations: { de }`; each body gets its entry as `body.de`. An entry, by the body's English name, has any of: `name` (where German says it otherwise: Sonne, Erde, Mond, Merkur, Beteigeuze, Milchstraße), `article` (`der`, `die` or `das`, for the name in a sentence: "die Sonne", "den Jupiter"; names without one stand alone, as most stars do), `forms` (`nom`, `acc`, `dat`, `gen` written out, where declining the article and adjectives isn't enough: "dem beobachtbaren Universum"), `kind`, `about` and `aka` in German, and `wiki`, the title of its German Wikipedia article (left out where there is none). Every body with a `kind` or `about` needs it in German; `i18n.test.js` checks that, and `npm run wiki` checks the German titles too. A body added to `bodies.json` needs its entry here.

### Bodies (`src/bodies/`)

- `Body` sits at `distance` and `angle` from its `parent` and can circle it at a constant `velocity`.
  - `update(dt)` moves it in simulated seconds, `seek(seconds)` jumps to a time after the start.
  - `draw(view)` draws it.
  - `extent` is how far out it is drawn; labels go outside it.
- `OrbitingBody` follows a Kepler ellipse (`orbit.js`). It advances its mean anomaly and solves Kepler's equation, so the speed follows Kepler's second law. Orbits are seen from the north with the vernal equinox on the right, so the screen angle is the negative ecliptic longitude and orbits run counterclockwise, or clockwise if `retrograde`.
  - `drawOrbit` draws the orbit as a fading trail along the ellipse behind the body, not as a record of where it has been, so it is there from the first frame. When a body circles more than about once per real second (`view.timeSpeed`), its trail closes into an even ring, because a spinning trail would flicker.
  - A body too fast to follow by eye is drawn as its motion (`drawMotion`, also used by `Satellite`): a streak over the arc it covers in `SHUTTER` real seconds, and from `SMEAR[0]` turns a second it dissolves into its orbit (`smear`): a band with dashes that flow the way it goes, quicker the faster (`FLOW`), and the renderer puts its name with how many orbits a second at the top of the orbit (`labelAnchor`). A followed body, and orbits under `MIN_SMEAR_ORBIT` px, stay a point.
- `Asteroid` is decorative: asteroids are not pickable.
  - There are thousands of them (the belts and the Oort cloud), so they are lazy: `update()` only advances the mean anomaly, and Kepler's equation is solved when `x`, `y`, `angle` or `distance` is read. `draw()` first checks the orbit's ring against the screen (`camera.isRingOnScreen`), so off-screen ones are never solved. Read their position only when you need it.
- `BlackHole` draws a turning disc of gas, light bent around the shadow, and the part of the disc in front of it. `Galaxy` is any large structure (heliosphere through supercluster), drawn as a picture in a circle (its stars are part of the picture). `Star` is a dot whose size grows with its luminosity (`dot`), with a glow for bright ones; a star with a `drift` moves (`Body.update` follows `drift.at`, so the map shows its 3D distance) and, hovered or followed, draws a trail behind it (`drawTrack`), where it was over a round number of years, which fades out as the planets' do. `Satellite` is an `OrbitingBody` drawn as a picture, `LagrangeSatellite` keeps to its parent's L2.
- `FlyingBody` (with `Probe` and `Photon`) moves in a straight line away from its parent.

`Universe` keeps:

- `groups`: named lists that the renderer and HUD read
- `pickable`: what can be hovered and followed
- `bodies`: everything that updates, sorted by depth so a parent is always updated before its children
- `get(name)` and `orbitersOf(body)`
- `edge`: the largest structure, the observable universe

### Stellar evolution (`evolution.js`)

Off by default; the settings popover and `E` turn it on (`universe.setEvolution({ enabled, wind })`), and `Hud` remembers it. Every star with an `age` has a `StarLife`; `Evolution` works out its track (within 8 ms per frame, the Sun first) and puts each star where its life is at `universe.elapsed`, a pure function of the date, so `seek` works as for orbits:

- Mass, radius, luminosity, temperature and color follow the track. Near today the radius and color of bodies.json count, and the model's take over as the star changes (`ANCHOR_FADE`, `COLOR_FADE`), so turning it on changes nothing today. Stars above 100 M☉ follow the 100 M☉ track with their masses scaled.
- What orbits a star (`orbit` and the star as `parent`: planets, dwarfs, asteroids, exoplanets) moves out as it loses mass: `KeplerOrbit.resize(k)` with a·M constant. A body whose periapsis the star's radius has reached (at its largest so far, `life.reach`) is `gone`; tides are left out.
- `body.hidden` is `gone` or a hidden parent: unborn stars, swallowed planets and their moons, a probe before its launch. The renderer, `pick` and labels skip hidden bodies.
- Slow motion: `maxStep` lets the star in focus (`app.starInFocus`: the followed star, or the one the followed body belongs to, or the Sun) change only a little per frame, and stops just past each change of type.
- Changes of type become `evolution.events`; `App` turns them into effects (`Renderer.addEffect`: nebula, supernova) and `news`, which `Hud` shows as a toast.
- The focus card of a star shows its life: a bar that moves the time (`app.setStarAge`), and the HR diagram.

### Coordinates and rendering

- World coordinates are meters with the Sun at the origin. The camera holds a world point `x, y` and a `scale` in px per meter. That point is drawn at the **focus** (`camera.focusX/Y`), the middle of what the HUD leaves free, on every layout: `Hud` measures the bars, zoom, scale bar, focus card and (where they aren't a drawer) the side panels about every 200 ms, `insetsAround()` in `camera.js` turns their boxes into how far the HUD reaches in from each side (each box pushes in the side that leaves the most room, so a card on the right of a phone lying down takes the right), and the focus glides there (`FOCUS_EASE`; at once with reduced motion; `camera.gliding` while it moves). Following nothing, a point flown to (`flyTo`, such as `C`) moves with the focus, and after panning or stopping the view stays put while the focus moves. `camera.free` is the size of that free part, which `fitScale()` in `levels.js` fits views into. Use `focusX/Y`, not `width / 2`, for the place the followed body is drawn. **World-to-screen conversion is done in JavaScript doubles** (`camera.screenX/Y`, `view.sx/sy`), not with `ctx.scale`, because canvas transforms are float32 and jitter at solar-system distances. Draw bodies in screen pixels.
- Following sets `camera.target` at once (and `camera.around`, if the view is centered on something else while following), so the HUD switches right away, and starts a `Flight` there (`flight.js`). Far apart views zoom out, across and back in along the van Wijk–Nuij path. A flight measures from whichever end is nearer, so it lands without jitter even light-years away. Once landed, `camera.update()` centers the target every frame. Panning stops following.
- A flight's length depends on the path (`flightSeconds`), divided by `camera.flightSpeed`. That speed is one of `FLIGHT_SPEEDS` (default `DEFAULT_FLIGHT_SPEED`, 1.5×) and is set by the slider in the settings popover (the gear in the top right, a `popover` element). `Hud` saves it in `localStorage`.
- **Language** (first in the settings popover): English or German, saved in `localStorage`; the first visit takes the browser's (`preferredLanguage(navigator.languages)`). `Hud` keeps the English text of `index.html` (text nodes and `aria-label`, `data-tip`, `placeholder`, `title`, not inside an element with its own `lang`) and puts it into the language chosen (`#translateStatic`); `Hud.setLanguage` also rebuilds the panels, the focus card and any open panel, and makes `update()` write its texts again. The e2e tests run with the `en-US` locale.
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
  - `batch(fn)`: circles filled inside `fn` are grouped by color and drawn when it returns, each group setting the canvas state once, and dots up to 1.5 px across become squares. Use it around any loop over many small bodies (the belts). Drawing order inside a batch isn't kept, and `globalAlpha` set inside it is ignored.
  - `isNearPointer`, `isSeparated`
- Past the edge of the observable universe (`universe.edge`) there is nothing: `drawVoid` paints the screen around it `VOID` black, over the background stars and the canvas's CSS gradient, once its edge comes into view.
- Distances: each structure has a dashed line from its center to its edge with its size (`queueReach`), and another one runs from the Sun to the followed or hovered star or black hole and to other galaxies (`drawDistance`). Dashed rings around the Sun mark 1 to 50,000 ly (`RINGS`, at most `MAX_RINGS` at a time, each at least `MIN_RING` px).
- Labels are queued during the frame with `view.label()`, then placed so they don't overlap. Higher `rank` goes first: bodies that are bigger on screen win, the followed body ranks above them, and `Infinity` (the hovered body's details and its size comparison) always shows. Label colors go through `labelColor()`, which lightens dark body colors to stay readable. Small bodies and spacecraft (`minor`) are named in `MINOR_COLOR` at rank 0, so they only fill room the rest leave, and probes then show only their name; followed, they are named like the rest. A label without a backdrop is drawn once, with its shadow, into a small cached canvas that later frames copy (up to 8 new ones per frame; the rest are drawn directly until their turn). Only the hovered body's details are drawn directly every frame.

### HUD and input

- The HUD is HTML over the canvas (`index.html`, `style/style.css`, whose design tokens are custom properties at the top). It has a top bar (follow chip, time bar, actions), body lists in two side panels, a focus card for the followed body (its name, a button that switches between it up close and in its context, next to a speed that fits the view, `App.focusSuggestion`, which runs time at it or, lit, back at real time; under it what it is and a small W that opens its article on Wikipedia; its `about` text, stats, plus chips for what orbits it; on phones the text shows three lines and a More button, `#fitAbout`), a scale bar, zoom controls, the tour and a `<dialog>` of shortcuts.
- The two side panels are one ladder of `REGIONS` (`#buildLadder`): a rail with a node per region, its name and a pill with how far it reaches that zooms out to it, and its bodies, each with a mark of its kind (`kindOf`: star, planet, small body, craft, black hole, galaxy, region) and how far out it is (`#meta`). Small bodies and spacecraft follow in a group that starts closed (`#group`, styled as a `.band.is-minor`); following one opens it. The left panel ("Solar System") ends with a button on to the right one. The region in view (`regionInView`) is lit up and `aria-current`, and on a phone upright the tab of its panel gets a dot.
- The right panel ("Stars & beyond") starts with a search field in a bar that stays at its top (`/` focuses it; Enter follows the first result, arrows move through them, Esc clears and then leaves). While it has text, the results replace the ladder. The stars of a region with bands are listed in them by distance, nearest open, each with a button that flies to the Sun's point at that scale; following a star opens its band and scrolls to it (`#reveal`), also when a closed drawer is opened. Jumping to a point (a band, a zoom level without a body) stops following first and re-measures the free part of the screen, so the view fits the room the closed focus card leaves (`Hud.#goTo`).
- The **tour** (`tour.js`) is a button at the bottom (`#tour`): the next station from where the view is (or where a flight goes), with its mark, name, teaser and a hairline of how far along the tour that is, and left of it a small button back to the station before (hidden at the start). `Hud.#visit` goes there: a body with `app.follow(body, { zoom: true })` or `showContext`, a whole structure or group with `#goTo` its radius, a region by flying to the Sun's point; once its focus card is open, `#refitStation` fits a fitted view into what the card leaves. It sits at the bottom in the middle under the focus card (whose bottom is `--card-bottom`), as a row of its own over the scale bar and zoom on tablets and phones upright (the card above it), and between the scale bar and zoom on phones lying down (`--tour-left`, `--tour-right`, which `#updateInsets` measures). It counts in the insets.
- Away from the start view (`app.isHome`), a house button slides in at the left of the zoom (`.zoom.is-away`) and calls `app.goHome()`, as do the follow chip and `C`.
- The time bar shows the date, a button back to now, and the speed as a slider over log10 of the speed. `formatDate` shows the date only as exactly as it can be read at the current speed, so it changes about once a second and doesn't flicker.
- Two popovers (`popover` attribute, light dismiss like the settings): the **time panel**, opened from the speed (`T`), has a slider with the standard speeds marked under it and the speeds `timeSuggestions()` gives for the followed body; the **zoom panel**, opened from the zoom (`L`), lists `zoomLevels()` largest first with a row for the view now, plus a zoom slider and reset. A dragged speed slider snaps to a standard speed within `SNAP_PX`; its keys step through the standard speeds. The zoom button shows the name of the level within `LEVEL_MATCH` of the view, or how wide the view is. On a phone, choosing a level or speed closes its panel.
- `Hud.update()` runs every frame but only touches the DOM when a value changed. It picks up changes made anywhere (panels, canvas, keyboard), so actions only need to change app state.
- Layouts (`DRAWER` and `PHONE` in `hud.js` must match the media queries in `style.css`):
  - up to 900px wide or 520px high (tablets upright, phones): the panels are a drawer that starts closed, and choosing a body, a scale level or a suggested speed closes it; touch-sized controls; the focus card sits above the scale bar and zoom (upright, above the tour's row too);
  - phones upright (up to 720px wide and over 520px high): the time bar is a second row, the focus card spans the width, and the drawer shows one panel at a time, chosen with tabs (`setDrawerSide`; it opens on the panel of the followed body);
  - up to 520px high (phones lying down): one row at the top with the speed as a button (its slider is in the time panel), and the focus card on the right.

  Check changes in all of these, with screenshots, not only on desktop and the Pixel 7.
- `Input` uses Pointer Events, so mouse, touch and pen go through one path: drag to pan, two-finger pinch, click or tap a body to follow it. The wheel zooms around the focus (as the buttons and keys do, not toward the mouse), and only over the canvas, so the panels can scroll. A pinch zooms around the fingers.
- Keys:
  - `+`/`-` zoom, `a`/`d` zoom ×10
  - `z` reset zoom, `1` sets 1 px per meter, `l` the zoom panel (scale levels)
  - `,`/`.` slower and faster, `s` pause, `n` back to now, `t` the time panel
  - `o` orbits, `h` panels, `e` stellar evolution, `/` search
  - `c` back to the inner planets (`goHome`), `f` random planet
  - `Space` skip a flight, `Esc` skip a flight or stop following, `?` help

  Toggle keys ignore auto-repeat, keys typed into a text field (the search) stay there, and while the help dialog is open, only `?` works. While a popover is open, Esc closes it and keys pressed inside it go to its controls. Space on a focused control presses it, so the HUD blurs buttons after a pointer click.

### Tests

- **Unit** (`test/unit/`): the model modules plus label layout and colors. The `universe.test.js` and `evolution.test.js` tests use the real `data/bodies.json` with a seeded random. `stars.test.js` checks the stars against `tools/stars.csv`: the same names in order, each star's `phi` from its RA/Dec, companions near their primary, every star with type, constellation and temperature.
- **E2E** (`test/e2e/`): `fixtures.js` fails any test whose page logs an error, and its `app` fixture gives:
  - `state()`
  - `run(fn, arg)`, which runs a function with the page's `app`
  - `screenPosition(name)`
  - `frames(n)`
  - `paintedPixels()`

  After following a body, `await app.settle()` waits for the flight to land and the focus to stop gliding, or `app.run(app => app.camera.land())` lands it at once. A followed body is drawn at the focus, not the middle of the screen: check it with `app.fromFocus(name)`, which measures in one frame. To measure the camera while time runs, pause first (`s`), since followed bodies keep moving. Measure flight timing inside the page (see `recordFlight` in `desktop.spec.js`): Playwright round-trips are too slow and uneven for it.
- The tests check behavior and numbers, not how a frame looks. After rendering changes, take screenshots with Playwright at a few zoom levels (solar system, a planet with moons, a black hole, galaxies) and look at them.
