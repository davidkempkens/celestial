// The HTML controls over the canvas. update() runs every frame and only writes to the DOM when a value changed.
import { TIME_SPEEDS } from '../clock.js';
import { FLIGHT_SPEEDS, DEFAULT_FLIGHT_SPEED } from '../flight.js';
import { QUALITIES, DEFAULT_QUALITY } from '../quality.js';
import { formatDate, formatSci, scaleBar } from '../format.js';
import { distanceFromSun, parentName, stats, subtitle } from '../describe.js';

const ZOOM_STEP = 2;          // zoom factor of one click on + or −
const ZOOM_HOLD_RATE = 4;     // zoom factor per second while + or − is held
const HOLD_DELAY = 300;       // ms before a press counts as holding
const STATS_INTERVAL = 250;   // ms between updates of the focus card's numbers
// localStorage keys for the settings
const FLIGHT_SPEED_KEY = 'celestial.flightSpeed';
const QUALITY_KEY = 'celestial.quality';

const formatMultiplier = speed => `${speed}×`;

function storage() {
    try {
        return window.localStorage;
    } catch {
        return null;   // blocked, e.g. by privacy settings
    }
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export class Hud {
    #shown = {};                 // last values written to the DOM
    #navButtons = new Map();     // body -> its button in the side panels
    #liveStats = new Map();      // stat label -> element, for numbers that change
    #statsAt = 0;
    panelsHidden = false;

    constructor(doc, app) {
        this.app = app;
        this.doc = doc;
        const $ = id => {
            const node = doc.getElementById(id);
            if (!node) throw new Error(`Missing #${id} in index.html`);
            return node;
        };
        this.el = {
            followChip: $('follow-chip'),
            time: $('time'),
            playPause: $('play-pause'),
            dateMain: $('date-main'),
            dateDetail: $('date-detail'),
            goLive: $('go-live'),
            slower: $('slower'),
            speed: $('speed'),
            speedSlider: $('speed-slider'),
            faster: $('faster'),
            toggleOrbits: $('toggle-orbits'),
            toggleHelp: $('toggle-help'),
            togglePanels: $('toggle-panels'),
            toggleSettings: $('toggle-settings'),
            settings: $('settings'),
            flightSpeed: $('flight-speed'),
            flightSpeedValue: $('flight-speed-value'),
            qualityValue: $('quality-value'),
            qualityInputs: [...doc.querySelectorAll('input[name="quality"]')],
            zoomOut: $('zoom-out'),
            zoomValue: $('zoom-value'),
            zoomIn: $('zoom-in'),
            scaleLabel: $('scale-label'),
            scaleLine: $('scale-line'),
            focusCard: $('focus-card'),
            focusName: $('focus-name'),
            focusSymbol: $('focus-symbol'),
            focusSub: $('focus-sub'),
            focusStats: $('focus-stats'),
            focusClose: $('focus-close'),
            orbiters: $('focus-orbiters'),
            orbitersTitle: $('focus-orbiters-title'),
            orbitersCount: $('focus-orbiters-count'),
            orbitersList: $('focus-orbiters-list'),
            help: $('help'),
            helpClose: $('help-close'),
            lists: {
                planets: $('list-planets'),
                dwarfs: $('list-dwarfs'),
                craft: $('list-craft'),
                stars: $('list-stars'),
                blackHoles: $('list-black-holes'),
                structures: $('list-structures')
            }
        };
        // Phones get a compact layout, where the side panels are a drawer
        this.compact = window.matchMedia('(max-width: 720px)');

        this.#buildLists();
        this.#bindControls();
        this.#loadSettings();
        this.setPanelsHidden(this.compact.matches);

        // A button clicked with a pointer gives up focus, so a shortcut pressed next
        // (Space skips a flight) doesn't press the button again
        doc.addEventListener('click', event => {
            if (event.detail > 0) event.target.closest?.('button, summary')?.blur();
        });
    }

    get isCompact() {
        return this.compact.matches;
    }

    get helpOpen() {
        return this.el.help.open;
    }

    get settingsOpen() {
        return this.el.settings.matches(':popover-open');
    }

    // ---- Settings ----

    // The camera speed: one of FLIGHT_SPEEDS, remembered between visits
    setFlightSpeed(speed, { save = true } = {}) {
        const index = FLIGHT_SPEEDS.indexOf(speed);
        if (index < 0) return;
        this.app.camera.flightSpeed = speed;
        this.el.flightSpeed.value = String(index);
        this.el.flightSpeed.setAttribute('aria-valuetext', formatMultiplier(speed));
        this.el.flightSpeedValue.textContent = formatMultiplier(speed);
        if (save) storage()?.setItem(FLIGHT_SPEED_KEY, String(speed));
    }

    // Graphics quality: 'auto', 'high' or 'low', remembered between visits
    setQuality(quality, { save = true } = {}) {
        if (!QUALITIES.includes(quality)) return;
        this.app.setQuality(quality);
        for (const input of this.el.qualityInputs) input.checked = input.value === quality;
        if (save) storage()?.setItem(QUALITY_KEY, quality);
    }

    #loadSettings() {
        const saved = Number(storage()?.getItem(FLIGHT_SPEED_KEY));
        this.setFlightSpeed(FLIGHT_SPEEDS.includes(saved) ? saved : DEFAULT_FLIGHT_SPEED, { save: false });
        const quality = storage()?.getItem(QUALITY_KEY);
        this.setQuality(QUALITIES.includes(quality) ? quality : DEFAULT_QUALITY, { save: false });
    }

    // ---- Panels ----

    setPanelsHidden(hidden) {
        this.panelsHidden = hidden;
        this.doc.body.classList.toggle('hud-hidden', hidden);
        const button = this.el.togglePanels;
        button.classList.toggle('is-active', !hidden);
        button.setAttribute('aria-pressed', String(!hidden));
        button.setAttribute('aria-label', hidden ? 'Show panels' : 'Hide panels');
    }

    togglePanels() {
        this.setPanelsHidden(!this.panelsHidden);
    }

    toggleHelp() {
        if (this.el.help.open) this.el.help.close();
        else this.el.help.showModal();
    }

    #buildLists() {
        const g = this.app.universe.groups;
        const lists = this.el.lists;
        const distance = body => distanceFromSun(body, g.sun);
        this.#fillList(lists.planets, [g.sun, ...g.planets]);
        this.#fillList(lists.dwarfs, g.dwarfs);
        this.#fillList(lists.craft, g.craft, body => body.type);
        this.#fillList(lists.stars, [...g.stars].sort((a, b) => a.distanceTo(g.sun) - b.distanceTo(g.sun)), distance);
        this.#fillList(lists.blackHoles, g.blackHoles, distance);
        this.#fillList(lists.structures, [...g.structures, g.god], distance);
    }

    // A button per body; `meta` gives the faint text on the right
    #fillList(list, bodies, meta = body => body.symbol) {
        for (const body of bodies) {
            const button = el('button', 'nav-item');
            button.type = 'button';
            button.title = body.name;
            button.style.setProperty('--c', body.color);
            button.append(el('span', 'dot'), el('span', 'nav-name', body.name));
            if (meta(body)) button.append(el('span', 'nav-meta', meta(body)));
            button.addEventListener('click', () => {
                this.app.follow(body, { zoom: true });
                // On phones, close the drawer so the body can be seen
                if (this.isCompact) this.setPanelsHidden(true);
            });
            list.append(button);
            this.#navButtons.set(body, button);
        }
        const count = list.closest('details')?.querySelector('.count');
        if (count) count.textContent = bodies.length;
    }

    // ---- Controls ----

    #bindControls() {
        const { app, el: e } = this;
        e.followChip.addEventListener('click', () => app.resetView());
        e.focusClose.addEventListener('click', () => app.unfollow());

        e.playPause.addEventListener('click', () => app.clock.togglePause());
        e.goLive.addEventListener('click', () => app.goLive());
        e.slower.addEventListener('click', () => app.clock.slower());
        e.faster.addEventListener('click', () => app.clock.faster());
        e.speedSlider.max = TIME_SPEEDS.length - 1;
        e.speedSlider.addEventListener('input', () => app.clock.setSpeed(Number(e.speedSlider.value)));
        // Give up focus after dragging, so the arrow keys and Space work on the view again
        e.speedSlider.addEventListener('pointerup', () => e.speedSlider.blur());

        e.toggleOrbits.addEventListener('click', () => app.toggleOrbits());
        e.toggleHelp.addEventListener('click', () => this.toggleHelp());
        e.togglePanels.addEventListener('click', () => this.togglePanels());

        // The gear opens the settings popover itself (popovertarget); keep its state in step
        e.settings.addEventListener('toggle', event => {
            const open = event.newState === 'open';
            e.toggleSettings.classList.toggle('is-active', open);
            e.toggleSettings.setAttribute('aria-expanded', String(open));
        });
        e.flightSpeed.addEventListener('input', () => this.setFlightSpeed(FLIGHT_SPEEDS[Number(e.flightSpeed.value)]));
        for (const input of e.qualityInputs) input.addEventListener('change', () => this.setQuality(input.value));

        e.zoomValue.addEventListener('click', () => app.steer(() => app.resetZoom()));
        this.#bindZoomButton(e.zoomIn, ZOOM_STEP, ZOOM_HOLD_RATE);
        this.#bindZoomButton(e.zoomOut, 1 / ZOOM_STEP, 1 / ZOOM_HOLD_RATE);

        e.helpClose.addEventListener('click', () => e.help.close());
        // A click on the backdrop lands on the dialog itself
        e.help.addEventListener('click', event => {
            if (event.target === e.help) e.help.close();
        });
    }

    // A click zooms one step; holding the button zooms continuously. During a camera flight,
    // pressing it hurries the flight instead.
    #bindZoomButton(button, step, rate) {
        let timer = null;
        let used = false;   // the press already did its job: zoomed while held, or hurried a flight
        const release = () => {
            clearTimeout(timer);
            if (this.app.zoomRate === rate) this.app.zoomRate = 1;
        };
        button.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            used = this.app.flying;
            if (used) {
                this.app.skipFlight();
                return;
            }
            timer = setTimeout(() => {
                used = true;
                this.app.zoomRate = rate;
            }, HOLD_DELAY);
        });
        for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, release);
        button.addEventListener('click', () => {
            if (used) used = false;
            else this.app.steer(() => this.app.zoom(step));
        });
    }

    // ---- Every frame ----

    #changed(key, value) {
        if (this.#shown[key] === value) return false;
        this.#shown[key] = value;
        return true;
    }

    update() {
        const { app, el: e } = this;
        const { clock, camera } = app;

        const scaleChanged = this.#changed('scale', camera.scale);
        const layoutChanged = this.#changed('compact', this.isCompact);
        if (scaleChanged || layoutChanged) {
            e.zoomValue.textContent = formatSci(camera.scale);
            const bar = scaleBar(camera.scale, this.isCompact ? 90 : 130);
            e.scaleLabel.textContent = bar.label;
            e.scaleLine.style.width = `${bar.width}px`;
        }

        if (this.#changed('speed', clock.speedIndex)) {
            const { label } = clock.speed;
            e.speed.textContent = label;
            e.speedSlider.value = clock.speedIndex;
            e.speedSlider.setAttribute('aria-valuetext', label);
            e.speedSlider.style.setProperty('--filled', clock.speedIndex / (TIME_SPEEDS.length - 1));
            e.slower.disabled = clock.isSlowest;
            e.faster.disabled = clock.isFastest;
        }

        if (this.#changed('paused', clock.paused)) {
            e.time.classList.toggle('is-paused', clock.paused);
            e.playPause.dataset.tip = clock.paused ? 'Resume (S)' : 'Pause (S)';
            e.playPause.setAttribute('aria-label', clock.paused ? 'Resume time' : 'Pause time');
        }

        // Low detail also drops the blur behind the HUD, which is redrawn with every frame of the canvas
        if (this.#changed('lowDetail', app.lowDetail)) {
            this.doc.body.classList.toggle('low-detail', app.lowDetail);
            e.qualityValue.textContent = app.lowDetail ? 'Low' : 'High';
        }

        if (this.#changed('orbits', app.showOrbits)) {
            e.toggleOrbits.classList.toggle('is-active', app.showOrbits);
            e.toggleOrbits.setAttribute('aria-pressed', String(app.showOrbits));
        }

        if (this.#changed('live', clock.live)) {
            e.goLive.classList.toggle('is-live', clock.live);
            e.goLive.textContent = clock.live ? 'Live' : 'Now';
            e.goLive.disabled = clock.live;
        }

        // While paused the date is exact; otherwise it changes about once a second
        const step = clock.paused ? 1 : clock.speed.seconds;
        if (this.#changed('date', Math.floor(clock.date / 1000 / Math.min(step, 3600))) | this.#changed('dateStep', step)) {
            const [main, detail] = formatDate(clock.start, clock.elapsed, step);
            if (this.#changed('dateMain', main)) e.dateMain.textContent = main;
            if (this.#changed('dateDetail', detail)) e.dateDetail.textContent = detail;
        }

        if (this.#changed('hovering', app.hovered !== null)) {
            app.renderer.canvas.classList.toggle('over-body', app.hovered !== null);
        }

        // Following changes from the panels, the canvas and the keyboard
        const now = performance.now();
        if (this.#changed('followed', app.followed)) {
            this.#statsAt = now;
            this.#renderFocus(app.followed);
        } else if (app.followed && now - this.#statsAt > STATS_INTERVAL) {
            this.#statsAt = now;
            this.#refreshStats(app.followed);
        }
    }

    // ---- Focus card ----

    #renderFocus(body) {
        const e = this.el;
        for (const [navBody, button] of this.#navButtons) button.classList.toggle('is-active', navBody === body);
        e.followChip.classList.toggle('is-following', body !== null);
        e.focusCard.classList.toggle('is-open', body !== null);
        if (body === null) {
            e.followChip.querySelector('.chip-label').textContent = 'Solar System';
            return;   // the card fades out with its last content
        }

        e.followChip.style.setProperty('--c', body.color);
        e.followChip.querySelector('.chip-label').textContent = body.name;

        e.focusCard.style.setProperty('--c', body.color);
        e.focusName.textContent = body.name;
        e.focusSymbol.textContent = body.symbol;
        const sub = subtitle(body);
        e.focusSub.textContent = sub;
        e.focusSub.hidden = !sub;

        e.focusStats.replaceChildren();
        this.#liveStats.clear();
        for (const [label, value] of stats(body)) {
            const valueEl = el('span', 'stat-value', value);
            const dd = el('dd');
            dd.append(valueEl);
            if (label === 'Distance') dd.append(el('small', '', `from ${parentName(body)}`));
            const stat = el('div', 'stat');
            stat.append(el('dt', '', label), dd);
            e.focusStats.append(stat);
            this.#liveStats.set(label, valueEl);
        }

        // What orbits the body; for a moon or satellite, its siblings
        let parent = body;
        let orbiters = this.app.universe.orbitersOf(body);
        if (orbiters.length === 0 && (body.type === 'Moon' || body.type === 'Satellite')) {
            parent = body.parent;
            orbiters = this.app.universe.orbitersOf(parent);
        }
        e.orbitersList.replaceChildren(...orbiters.map(orbiter => this.#orbiterChip(orbiter, orbiter === body)));
        e.orbitersTitle.textContent = `Orbiting ${parent.name}`;
        e.orbitersCount.textContent = orbiters.length;
        e.orbiters.hidden = orbiters.length === 0;
    }

    #refreshStats(body) {
        for (const [label, value] of stats(body)) {
            const valueEl = this.#liveStats.get(label);
            if (valueEl && valueEl.textContent !== value) valueEl.textContent = value;
        }
    }

    #orbiterChip(body, active) {
        const chip = el('button', active ? 'moon-chip is-active' : 'moon-chip');
        chip.type = 'button';
        chip.style.setProperty('--c', body.color);
        chip.append(el('span', 'dot'), el('span', '', body.name));
        chip.addEventListener('click', () => this.app.follow(body));
        return chip;
    }
}
