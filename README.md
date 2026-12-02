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

#### Explore all moons of each planet in the solar system

![Snapshot of Jupiter](img/jupiter.png)

#### Explore the largest objects known to man

![Snapshot of Black Hole](img/m87.png)

### Explore large structures

![Snapshot of Galaxies](img/fancy-galaxies.png)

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
npm run test:e2e                  # end-to-end tests on desktop and phone sizes
```
