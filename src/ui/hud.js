// The HTML controls over the canvas. update() runs every frame and only writes to the DOM when a value changed.
import { TIME_SPEEDS } from '../clock.js';
import { FLIGHT_SPEEDS, DEFAULT_FLIGHT_SPEED } from '../flight.js';
import { QUALITIES, DEFAULT_QUALITY } from '../quality.js';
import { formatDate, formatSci, formatSolar, scaleBar } from '../format.js';
import { distanceFromSun, lifeText, stats, subtitle } from '../describe.js';
import { WINDS, DEFAULT_WIND } from '../evolution.js';
import { phaseName } from '../stellar.js';
import { drawHrd } from '../render/hrd.js';

const ZOOM_STEP = 2;          // zoom factor of one click on + or −
const ZOOM_HOLD_RATE = 4;     // zoom factor per second while + or − is held
const HOLD_DELAY = 300;       // ms before a press counts as holding
const STATS_INTERVAL = 250;   // ms between updates of the focus card's numbers
const TOAST_SECONDS = 4;      // how long news about a star stays
// localStorage keys for the settings
const FLIGHT_SPEED_KEY = 'celestial.flightSpeed';
const QUALITY_KEY = 'celestial.quality';
const EVOLUTION_KEY = 'celestial.evolution';
const WIND_KEY = 'celestial.wind';
const SLOW_MOTION_KEY = 'celestial.slowMotion';

// Colors of the stages of a star's life on its life bar, by SSE type
const PHASE_COLORS = ['#ffd86b', '#ffd86b', '#ffb35c', '#ff7a5c', '#ffa86b', '#ff5c7a', '#ff7aa8', '#c4a5ff', '#c4a5ff', '#c4a5ff',
    '#e9eef6', '#e9eef6', '#e9eef6', '#6be4ff', '#7a6a99', '#666'];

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
    #liveStats = new Map();      // stat label -> [value, note] elements, for numbers that change
    #statsAt = 0;
    #lifeTrack = null;           // the track the life bar shows
    #draggingAge = false;
    #toastUntil = 0;
    #toastRank = 0;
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
            evolution: $('evolution'),
            evolutionOptions: $('evolution-options'),
            wind: $('wind'),
            windValue: $('wind-value'),
            slowMotion: $('slow-motion'),
            focusLife: $('focus-life'),
            lifeStage: $('life-stage'),
            lifeStageTime: $('life-stage-time'),
            lifeAbout: $('life-about'),
            lifePhases: $('life-phases'),
            lifeAge: $('life-age'),
            lifeBorn: $('life-born'),
            lifeEnd: $('life-end'),
            lifeNote: $('life-note'),
            lifeChartToggle: $('life-chart-toggle'),
            lifeChart: $('life-chart'),
            lifeLegend: $('life-legend'),
            lifeHrd: $('life-hrd'),
            toast: $('toast'),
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

    // Stellar evolution on or off, remembered between visits
    setEvolution(on, { save = true } = {}) {
        this.app.setEvolution(on);
        if (save) storage()?.setItem(EVOLUTION_KEY, on ? '1' : '0');
    }

    toggleEvolution() {
        this.setEvolution(!this.app.universe.evolution.enabled);
    }

    // How strong the winds of giants are: an index of WINDS
    setWind(index, { save = true } = {}) {
        if (!WINDS[index]) return;
        this.app.setWind(index);
        this.el.wind.value = String(index);
        this.el.wind.setAttribute('aria-valuetext', WINDS[index].label);
        this.el.windValue.textContent = WINDS[index].label;
        if (save) storage()?.setItem(WIND_KEY, String(index));
    }

    setSlowMotion(on, { save = true } = {}) {
        this.app.setSlowMotion(on);
        this.el.slowMotion.checked = on;
        if (save) storage()?.setItem(SLOW_MOTION_KEY, on ? '1' : '0');
    }

    // Show or hide the stages and the HR diagram of the followed star
    setLifeChart(open) {
        const e = this.el;
        e.lifeChart.hidden = !open;
        e.lifeChartToggle.setAttribute('aria-expanded', String(open));
        e.focusCard.classList.toggle('chart-open', open);
        this.#renderLife(this.app.followed);
    }

    #loadSettings() {
        const saved = Number(storage()?.getItem(FLIGHT_SPEED_KEY));
        this.setFlightSpeed(FLIGHT_SPEEDS.includes(saved) ? saved : DEFAULT_FLIGHT_SPEED, { save: false });
        const quality = storage()?.getItem(QUALITY_KEY);
        this.setQuality(QUALITIES.includes(quality) ? quality : DEFAULT_QUALITY, { save: false });
        const wind = storage()?.getItem(WIND_KEY);
        this.setWind(wind !== null && WINDS[Number(wind)] ? Number(wind) : DEFAULT_WIND, { save: false });
        this.setSlowMotion(storage()?.getItem(SLOW_MOTION_KEY) !== '0', { save: false });
        if (storage()?.getItem(EVOLUTION_KEY) === '1') this.setEvolution(true, { save: false });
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
        e.evolution.addEventListener('change', () => this.setEvolution(e.evolution.checked));
        // Every life is worked out again for other winds: only once the slider is let go
        e.wind.addEventListener('input', () => { e.windValue.textContent = WINDS[Number(e.wind.value)].label; });
        e.wind.addEventListener('change', () => this.setWind(Number(e.wind.value)));
        e.slowMotion.addEventListener('change', () => this.setSlowMotion(e.slowMotion.checked));

        // The life bar moves the time to an age of the followed star
        e.lifeAge.addEventListener('input', () => {
            const star = app.followed;
            if (!star?.life?.track) return;
            app.setStarAge(star, star.life.track.lifeline().toAge(Number(e.lifeAge.value) / 1000));
        });
        e.lifeAge.addEventListener('pointerdown', () => { this.#draggingAge = true; });
        for (const type of ['pointerup', 'pointercancel', 'change']) {
            e.lifeAge.addEventListener(type, () => { this.#draggingAge = false; });
        }
        e.lifeAge.addEventListener('pointerup', () => e.lifeAge.blur());
        e.lifeChartToggle.addEventListener('click', () => this.setLifeChart(e.lifeChart.hidden));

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
            e.speed.textContent = app.slowMotion ? 'Slow motion' : label;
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

        const evolution = app.universe.evolution;
        if (this.#changed('evolution', evolution.enabled)) {
            e.evolution.checked = evolution.enabled;
            e.evolutionOptions.hidden = !evolution.enabled;
            this.doc.body.classList.toggle('evolution-on', evolution.enabled);
            if (app.followed) this.#renderFocus(app.followed);
            this.#refreshLists();
        }
        if (this.#changed('slowMotion', app.slowMotion)) {
            e.time.classList.toggle('is-slow', app.slowMotion);
            e.speed.textContent = app.slowMotion ? 'Slow motion' : clock.speed.label;
        }
        this.#updateToast();

        if (this.#changed('live', clock.live)) {
            e.goLive.classList.toggle('is-live', clock.live);
            e.goLive.textContent = clock.live ? 'Live' : 'Now';
            e.goLive.disabled = clock.live;
        }

        // While paused the date is exact; otherwise it changes about once a second. In slow motion it
        // goes by how fast time really runs.
        const step = clock.paused ? 1 : app.slowMotion ? Math.max(1, 10 ** Math.floor(Math.log10(Math.max(app.timeRate, 1)))) : clock.speed.seconds;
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
        } else if (now - this.#statsAt > STATS_INTERVAL) {
            this.#statsAt = now;
            if (app.followed) this.#refreshStats(app.followed);
            if (evolution.enabled) this.#refreshLists();
        }
    }

    // News about stars: the most important of what happened since the last frame
    #updateToast() {
        const { app, el: e } = this;
        const now = performance.now();
        if (app.news.length > 0) {
            const news = app.news.sort((a, b) => b.rank - a.rank);
            app.news = [];
            // Less important news doesn't push away what is still shown
            if (now < this.#toastUntil && news[0].rank < this.#toastRank) return;
            e.toast.textContent = news.length === 1 ? news[0].text : `${news[0].text}, and ${news.length - 1} more`;
            e.toast.classList.add('is-shown');
            this.#toastUntil = now + TOAST_SECONDS * 1000;
            this.#toastRank = news[0].rank;
        } else if (this.#toastUntil && now > this.#toastUntil) {
            this.#toastUntil = 0;
            e.toast.classList.remove('is-shown');
        }
    }

    // Star colors change with their age, and bodies come and go
    #refreshLists() {
        for (const [body, button] of this.#navButtons) {
            if (body.life) button.style.setProperty('--c', body.color);
            button.classList.toggle('is-gone', body.hidden);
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
            this.#lifeTrack = null;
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

        this.#renderStats(stats(body));
        this.#lifeTrack = null;
        this.#renderLife(body);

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

    #renderStats(rows) {
        const e = this.el;
        e.focusStats.replaceChildren();
        this.#liveStats.clear();
        for (const [label, value, note = ''] of rows) {
            const valueEl = el('span', 'stat-value', value);
            const noteEl = el('small', '', note);
            noteEl.hidden = !note;
            const dd = el('dd');
            dd.append(valueEl, noteEl);
            const stat = el('div', 'stat');
            stat.append(el('dt', '', label), dd);
            e.focusStats.append(stat);
            this.#liveStats.set(label, [valueEl, noteEl]);
        }
    }

    #refreshStats(body) {
        const e = this.el;
        const rows = stats(body);
        // Other rows (a star was born or died, a planet swallowed): build them anew
        if (rows.map(([label]) => label).join() !== [...this.#liveStats.keys()].join()) this.#renderStats(rows);
        for (const [label, value, note = ''] of rows) {
            const [valueEl, noteEl] = this.#liveStats.get(label);
            if (valueEl.textContent !== value) valueEl.textContent = value;
            if (noteEl.textContent !== note) {
                noteEl.textContent = note;
                noteEl.hidden = !note;
            }
        }
        const sub = subtitle(body);
        if (e.focusSub.textContent !== sub) {
            e.focusSub.textContent = sub;
            e.focusSub.hidden = !sub;
        }
        if (body.life) {
            e.focusCard.style.setProperty('--c', body.color);
            e.followChip.style.setProperty('--c', body.color);
        }
        this.#renderLife(body);
    }

    // The life of the followed star: its stage, a bar of its life that moves the time, and the HR diagram
    #renderLife(body) {
        const e = this.el;
        const life = body?.life;
        const text = life ? lifeText(life) : null;
        e.focusLife.hidden = !text;
        e.focusCard.classList.toggle('has-life', !!text);
        if (!text) return;
        const set = (node, value) => {
            if (node.textContent !== value) node.textContent = value;
        };
        const track = life.track;
        const line = track.lifeline();
        if (this.#lifeTrack !== track) {
            this.#lifeTrack = track;
            e.lifePhases.replaceChildren(...line.segments.map(segment => {
                const part = el('span');
                part.style.width = `${(segment.to - segment.from) * 100}%`;
                part.style.setProperty('--c', PHASE_COLORS[segment.kw]);
                part.title = phaseName(segment.kw);
                return part;
            }));
            const names = [...new Set(line.segments.map(segment => phaseName(segment.kw)))];
            e.lifeLegend.replaceChildren(...names.map(name => {
                const kw = line.segments.find(segment => phaseName(segment.kw) === name).kw;
                const item = el('span', '', name);
                item.style.setProperty('--c', PHASE_COLORS[kw]);
                return item;
            }));
            const note = life.beyondModel
                ? `Heavier than the model goes (100 M☉): it lives the life of a 100 M☉ star, ${formatSolar(life.scale)} times as heavy.`
                : '';
            set(e.lifeNote, note);
            e.lifeNote.hidden = !note;
        }
        set(e.lifeStage, text.stage);
        set(e.lifeStageTime, text.stageTime);
        set(e.lifeAbout, text.about);
        set(e.lifeBorn, text.born);
        set(e.lifeEnd, text.end);
        e.lifeStage.style.setProperty('--c', life.state.kw >= 0 ? PHASE_COLORS[life.state.kw] : 'var(--text-faint)');
        if (!this.#draggingAge) {
            const value = String(Math.round(line.toPos(life.state.age) * 1000));
            if (e.lifeAge.value !== value) e.lifeAge.value = value;
        }
        e.lifeAge.setAttribute('aria-valuetext', `${text.stage}, ${text.born}`);
        if (!e.lifeChart.hidden) {
            const evolution = this.app.universe.evolution;
            const others = evolution.lives.filter(other => other !== life && other.state?.kw >= 0).map(other => other.state);
            drawHrd(e.lifeHrd, { model: evolution.model(life.z), track, age: life.state.age, others });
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
