# Celestial

![Snapshot of Solar System](img/solar-system.png)

#### Explore the solar system to scale

![Snapshot of the center solar system](img/center.png)

#### Navigate to all planets

![Snapshot of Navigation Bar](img/planets.png)

#### Control flow of time

![Snapshot of Start Button](img/start.png)
![Snapshot of Stop Button](img/stop.png)
![Snapshot of Time HUD](img/hud.png)

#### Jump between scales and speeds

The zoom names the scale you are looking at. Open it (or press `L`) for scale levels to jump to, from the
followed body up close, out to its moons and along its orbit, to where it sits in the universe: the
planets, the nearest stars, the Milky Way, the observable universe. The speed opens the time panel (or
press `T`): a slider for any speed from real time to a trillion years a second, which lands on the
standard speeds as you drag it, and speeds that fit the followed body, such as one of its years or one
orbit of its quickest moon in ten seconds, or the light from a star on its way to us.

It works on phones and tablets, upright and lying down: the followed body stays in the middle of the
part of the screen that the bars, the panels and its card leave free.

#### Explore all moons of each planet in the solar system

![Snapshot of Jupiter](img/jupiter.png)

#### Explore the largest objects known to man

![Snapshot of Black Hole](img/m87.png)

### Explore large structures

![Snapshot of Galaxies](img/fancy-galaxies.png)

#### Watch stars live and die

Turn on **stellar evolution** in the settings (or press `E`) and speed up time. The stars age with the
date: the Sun brightens, swells into a red giant that swallows Mercury, blows off its envelope and cools
as a white dwarf, while the planets drift out as it loses mass. Massive stars explode as supernovae
within a few million years and leave neutron stars or black holes. Follow a star to see its stage, mass,
radius, luminosity and temperature, a bar of its whole life that moves the time when dragged, and a
Hertzsprung–Russell diagram; planets show their sunlight, temperature and year. Time slows down while
the star in focus changes fast. The stars follow SSE, the single-star evolution formulae of Hurley, Pols
& Tout (2000).

## Run it

Requires Node 20 or newer.

```sh
npm install
npm start          # http://localhost:3000 (set PORT in .env to change it)
```

Press `?` in the app for the keyboard and mouse controls.

## Develop

The site is plain ES modules in `src/` with no build step. The bodies are defined in `data/bodies.json`.

```sh
npm test                          # unit tests (Node's test runner)
npx playwright install chromium   # once, for the end-to-end tests
npm run test:e2e                  # end-to-end tests on desktop, phone and tablet sizes
```
