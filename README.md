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

When time runs so fast that a planet or moon goes round quicker than the eye can follow, it is drawn as
its motion: first a streak along its orbit, the longer the faster, and at a few orbits a second a band
of dashes that flow the way it goes, labeled with how many times it goes round each second.

#### Take the tour

For anyone who doesn't know their way around the universe yet, a button at the bottom always suggests
the next station, with a line on why it is worth a look: from the Sun past the planets, the asteroid
belt, Voyager 1 and the Oort cloud to the nearest stars, the Pleiades, the black hole at the heart of
the Milky Way, our neighbor galaxies and out to the edge of the observable universe. It goes on from
wherever you are, so after looking around on your own it picks up from there, and a small button beside
it goes back to the station before. A thin line shows how far along the tour you are.

#### Jump between scales and speeds

The zoom names the scale you are looking at. Open it (or press `L`) for scale levels to jump to, from the
followed body up close, out to its moons and along its orbit, to where it sits in the universe: the
planets, the nearest stars, the Milky Way, the observable universe. The speed opens the time panel (or
press `T`): a slider for any speed from real time to a trillion years a second, which lands on the
standard speeds as you drag it, and speeds that fit the followed body, such as one of its years or one
orbit of its quickest moon in ten seconds, or the light from a star on its way to us. Away from the
inner planets, the house button by the zoom (or `C`) flies back to them.

It works on phones and tablets, upright and lying down: the followed body stays in the middle of the
part of the screen that the bars, the panels and its card leave free.

#### Visit the stars around us

More than 220 real stars surround the Sun, each in the direction it is seen in and at its distance:
every system within 20 light-years with its companions and white dwarfs, the brightest stars of the sky,
the Pleiades, stars with known planets (TRAPPIST-1, 51 Pegasi, Kepler-452 and more) and record holders
such as UY Scuti, Eta Carinae and R136a1. The map is seen from above the plane of the Earth's orbit, with
the direction of the vernal equinox to the right, so the zodiac runs around the Sun and Orion's stars
lie together. A star's color follows its temperature and its dot grows with its luminosity; dashed rings
mark 1 to 50,000 light-years.

The stars move: each one has its real motion through space, from its proper motion and radial
velocity, and goes its way around the galaxy beside the Sun (in the epicycle approximation, with the
Milky Way's rotation). Speed up time to watch Barnard's Star pass within 3.8 light-years in about
10,000 years, or Gliese 710 through the Oort cloud in 1.3 million years. Hover or follow a star for the
trail it leaves; its card says how fast it moves and when it comes nearest.

The two side panels are one ladder of regions out from the Sun: the inner planets, the asteroid belt,
the outer planets, the Kuiper belt and the Oort cloud on the left, and on from there on the right the
nearest stars, the solar neighborhood, the Milky Way, the Local Group, the superclusters and the
observable universe. Each region says how far it reaches and zooms out to it, the one in view lights up
on the rail, and its bodies are listed with how far out they are: the planets by their mean distance
from the Sun, a structure the Sun is in by its size, a black hole under its galaxy, the stars in bands
by distance. The mark beside a name tells stars, planets, small bodies, spacecraft, black holes,
galaxies and regions apart. A search field (press `/`) finds any body by its name, another name
("North Star"), its cluster or the constellation it is seen in. Follow a star for its type, size, mass,
luminosity, temperature and constellation. On a phone held upright, tabs switch between the two panels.

#### Explore all moons of each planet in the solar system

![Snapshot of Jupiter](img/jupiter.png)

Choose a planet, on the map or in the panels, and it is framed with all its moons. Choose it again, or
click its name in its card, for its whole orbit around the Sun (a moon's around its planet, a star's way
to us), and once more to go back. Next to the name, the card suggests a speed for what you see: up close
an orbit of its quickest moon, in its context one of its years. Click it to run time at that speed, and
again for real time.
Under the name, a small W after what the body is opens its article on Wikipedia.

#### In English or German

The settings switch everything between English and German: the panels, the cards and their texts, the
names of bodies and constellations ("Großer Bär"), numbers and dates as each language writes them, and
the Wikipedia links, which open the German article where there is one. The first visit follows the
browser's language.

#### Asteroids, comets and spacecraft

Beside the planets and dwarf planets there are asteroids (Vesta, Pallas, Psyche, Bennu, Apophis...),
comets (Halley, Encke, 67P, Hale–Bopp), far small worlds (Quaoar, Gonggong, Arrokoth, Sedna) and the
spacecraft people sent out: the ISS, Tiangong, Hubble, a GPS and a weather satellite around Earth, JWST
at L2, the Mars Reconnaissance Orbiter, the Parker Solar Probe, and Voyager 1 and 2, Pioneer 10 and 11
and New Horizons on their way out, each where it is today. They are named quietly on the map, and each
region of the panels keeps them in a group of their own that opens.

#### Explore the largest objects known to man

![Snapshot of Black Hole](img/m87.png)

### Explore large structures

![Snapshot of Galaxies](img/fancy-galaxies.png)

Follow one of the scales the Sun sits in, from the heliosphere and the reach of its gravity (the Hill
sphere) to the Local Group, the Laniakea Supercluster and the observable universe, and its card says
what it is. Past the edge of the observable universe there is only black.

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
npm start          # http://localhost:3000 (PORT=8000 npm start for another port)
```

Press `?` in the app for the keyboard and mouse controls.

## Develop

The site is plain ES modules in `src/` with no build step. The bodies are defined in `data/bodies.json`.

```sh
npm test                          # unit tests (Node's test runner)
npm install                       # once, for the end-to-end tests
npx playwright install chromium   # once, for the end-to-end tests
npm run test:e2e                  # end-to-end tests on desktop, phone and tablet sizes
```

The stars are written into `data/bodies.json` from `tools/stars.csv`, which is the list to edit:

```sh
npm run stars                     # after changing tools/stars.csv
npm run wiki                      # checks the English and German Wikipedia links of all bodies
```

## Data

- Positions, distances and spectral types of the stars come from the
  [HYG Database](https://github.com/astronexus/HYG-Database) v4.1 by David Nash, licensed
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `tools/stars.csv` and the star entries
  of `data/bodies.json` adapt it and are shared under the same license.
- Radii, masses, temperatures and ages of named stars are published measurements and estimates. For
  faint red dwarfs without them, the mass comes from the brightness (Delfosse et al. 2000), the radius
  from the mass (Boyajian et al. 2012).
- Proper motions and radial velocities of the stars come from the HYG Database too, corrected from
  Gaia DR3 and published measurements where it is off (Barnard's Star, Alpha Centauri, Proxima).
- Planet positions follow JPL's mean orbital elements, checked against NASA Horizons. The orbits of
  the small bodies and moons added later, and where the spacecraft are, come from NASA Horizons.
