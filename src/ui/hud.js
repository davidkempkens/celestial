// The HTML controls over the canvas. update() runs every frame and only writes to the DOM when a value changed.
import { TIME_SPEEDS, MIN_RATE, MAX_RATE } from '../clock.js';
import { MIN_SCALE, MAX_SCALE } from '../constants.js';
import { FLIGHT_SPEEDS, DEFAULT_FLIGHT_SPEED } from '../flight.js';
import { QUALITIES, DEFAULT_QUALITY } from '../quality.js';
import { formatDate, formatLength, formatPlain, formatShort, formatSolar, scaleBar } from '../format.js';
import { LANGUAGES, aboutText, akaText, language, nameOf, preferredLanguage, setLanguage, t } from '../i18n.js';
import { REGIONS, fitScale, fittedRadius, holdsSun, ladder, ladderDistance, levelAt, minorName, regionInView } from '../levels.js';
import { nextStation, previousStation, tour, tourPosition } from '../tour.js';
import { findBodies } from '../search.js';
import { LabelLayout } from '../render/labels.js';
import { insetsAround } from '../camera.js';
import { distanceFromSun, lifeText, stats, subtitle, typeLabel, wikiLink } from '../describe.js';
import { WINDS, DEFAULT_WIND } from '../evolution.js';
import { phaseName } from '../stellar.js';
import { drawHrd } from '../render/hrd.js';

const ZOOM_STEP = 2;          // zoom factor of one click on + or −
const ZOOM_HOLD_RATE = 4;     // zoom factor per second while + or − is held
const HOLD_DELAY = 300;       // ms before a press counts as holding
const STATS_INTERVAL = 250;   // ms between updates of the focus card's numbers
const TOAST_SECONDS = 4;      // how long news about a star stays
// Layouts, as in style.css: where the side panels are a drawer, and phones upright
const DRAWER = '(max-width: 900px), (max-height: 520px)';
const PHONE = '(max-width: 720px) and (min-height: 521px)';
const SNAP_PX = 6;            // a dragged speed slider this close to a standard speed lands on it
const THUMB = 18;             // px: width of the thumb of the speed slider in the time panel
// Which labels of the standard speeds the time panel shows first, when not all fit (1 first)
const RATE_RANKS = [1, 3, 1, 2, 4, 3, 1, 2, 1, 4, 3, 1, 2];
const LEVELS_INTERVAL = 1000; // ms between working out the scale levels again (bodies move)
const LEVEL_MATCH = 1.6;      // the zoom is named after a scale level within this factor of it
const INSETS_INTERVAL = 200;  // ms between measuring what the HUD covers on a phone
const INSET_GAP = 8;          // px kept free between the HUD and what the camera fits into view
const REGION_COLOR = '#8cc8ff'; // the mark of a region around the Sun
const REFIT_STATION = .05;    // a station's view is fitted again into the room the focus card leaves if off by more
// localStorage keys for the settings
const FLIGHT_SPEED_KEY = 'celestial.flightSpeed';
const QUALITY_KEY = 'celestial.quality';
const EVOLUTION_KEY = 'celestial.evolution';
const WIND_KEY = 'celestial.wind';
const SLOW_MOTION_KEY = 'celestial.slowMotion';
const LANGUAGE_KEY = 'celestial.language';

// Colors of the stages of a star's life on its life bar, by SSE type
const PHASE_COLORS = ['#ffd86b', '#ffd86b', '#ffb35c', '#ff7a5c', '#ffa86b', '#ff5c7a', '#ff7aa8', '#c4a5ff', '#c4a5ff', '#c4a5ff',
    '#e9eef6', '#e9eef6', '#e9eef6', '#6be4ff', '#7a6a99', '#666'];

const formatMultiplier = speed => `${formatPlain(speed)}×`;
const sameRate = (a, b) => Math.abs(a / b - 1) < 1e-6;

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

// What kind of thing a body is, for the mark beside its name in the panels (.dot.is-<kind>)
function kindOf(body) {
    switch (body.type) {
        case 'Star': return 'star';
        case 'Planet': return 'planet';
        case 'Satellite':
        case 'Probe':
        case 'Photon': return 'craft';
        case 'Black Hole':
        case 'God': return 'hole';
        case 'Galaxy': return ['spiral', 'elliptical'].includes(body.look) ? 'galaxy' : 'region';
        default: return 'small';
    }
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
    #rateMarks = [];             // the standard speeds under the time panel's slider: { at, rank, seconds, label }
    #levels = [];                // scale levels for the zoom (levels.js), worked out now and then
    #levelsAt = -Infinity;
    #levelsFor;                  // the followed body they are for
    #levelsShown = '';           // what the zoom panel's list shows, to rebuild it only when that changes
    #levelRows = [];             // its rows, one per level: { button, size }
    #here = null;                // the zoom panel's row for the view now
    #insetsAt = -Infinity;
    #bands = new Map();          // body -> the <details> it is listed in: a band of stars, or small bodies
    #regions = [];               // the <section> of each of REGIONS in the panels
    #drawerSide = 'left';        // which panel the drawer shows on a phone upright
    #staticText = [];            // the text of index.html in English, to put into the language chosen:
    #staticAttributes = [];      // { node, before, text, after } and { element, name, text }
    #title = '';
    #built = false;              // the HUD is built, so a new language rebuilds it
    #stations = [];              // the tour's stations (tour.js)
    #tourNext = null;            // the station the tour suggests next, and the one before: { station, index }
    #tourBack = null;
    #fitting = null;             // a station gone to, to fit into view again once the focus card is open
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
            speedMenu: $('speed-menu'),
            speedSlider: $('speed-slider'),
            timePanel: $('time-panel'),
            timePanelValue: $('time-panel-value'),
            rateSlider: $('rate-slider'),
            rateMarks: $('rate-marks'),
            timeSuggestionsTitle: $('time-suggestions-title'),
            timeSuggestions: $('time-suggestions'),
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
            languageInputs: [...doc.querySelectorAll('input[name="language"]')],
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
            zoomHome: $('zoom-home'),
            zoom: document.querySelector('.zoom'),
            zoomIn: $('zoom-in'),
            zoomPanel: $('zoom-panel'),
            zoomPanelValue: $('zoom-panel-value'),
            zoomSlider: $('zoom-slider'),
            zoomLevels: $('zoom-levels'),
            zoomReset: $('zoom-reset'),
            panelLeft: $('panel-left'),
            panelRight: $('panel-right'),
            drawerTabs: $('drawer-tabs'),
            tabLeft: $('tab-left'),
            tabRight: $('tab-right'),
            find: $('find'),
            found: $('found'),
            foundNote: $('found-note'),
            foundList: $('found-list'),
            brand: doc.querySelector('.brand'),
            actions: doc.querySelector('.actions'),
            zoom: doc.querySelector('.zoom'),
            scaleBar: doc.querySelector('.scale-bar'),
            scaleLabel: $('scale-label'),
            scaleLine: $('scale-line'),
            focusCard: $('focus-card'),
            focusName: $('focus-name'),
            focusView: $('focus-view'),
            focusSymbol: $('focus-symbol'),
            focusWiki: $('focus-wiki'),
            focusTime: $('focus-time'),
            focusTimeLabel: $('focus-time-label'),
            focusSub: $('focus-sub'),
            focusAbout: $('focus-about'),
            focusMore: $('focus-more'),
            focusStats: $('focus-stats'),
            focusClose: $('focus-close'),
            orbiters: $('focus-orbiters'),
            orbitersTitle: $('focus-orbiters-title'),
            orbitersCount: $('focus-orbiters-count'),
            orbitersList: $('focus-orbiters-list'),
            help: $('help'),
            helpClose: $('help-close'),
            ladderNear: $('ladder-near'),
            ladderFar: $('ladder-far'),
            ladderNext: $('ladder-next'),
            tour: $('tour'),
            tourBack: $('tour-back'),
            tourNext: $('tour-next'),
            tourDot: $('tour-dot'),
            tourName: $('tour-name'),
            tourTeaser: $('tour-teaser'),
            tourProgress: $('tour-progress')
        };
        // Tablets upright and phones get the side panels as a drawer; phones upright also a smaller scale bar
        this.compact = window.matchMedia(DRAWER);
        this.phone = window.matchMedia(PHONE);

        // The language first, as the rest is built in it: the one chosen before, or the browser's
        this.#captureText();
        const saved = storage()?.getItem(LANGUAGE_KEY);
        this.setLanguage(LANGUAGES.includes(saved) ? saved : preferredLanguage(navigator.languages ?? [navigator.language]), { save: false });
        this.#buildLadder();
        this.#stations = tour(app.universe);
        this.#bindControls();
        this.#loadSettings();
        this.setDrawerSide('left');
        this.setPanelsHidden(this.compact.matches);
        this.#built = true;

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

    // Whether one of the popovers is open: settings, time or zoom panel
    get popoverOpen() {
        return this.settingsOpen || this.timePanelOpen || this.zoomPanelOpen;
    }

    get timePanelOpen() {
        return this.el.timePanel.matches(':popover-open');
    }

    get zoomPanelOpen() {
        return this.el.zoomPanel.matches(':popover-open');
    }

    // The speeds to choose from, under the time bar
    toggleTimePanel() {
        this.el.timePanel.togglePopover();
    }

    // The scale levels to jump to, over the zoom
    toggleZoomPanel() {
        this.el.zoomPanel.togglePopover();
    }

    // ---- Language ----

    /**
     * English or German (LANGUAGES), remembered between visits. The text of index.html is put into it,
     * and everything the HUD wrote is written anew: the panels, the focus card, the panels that are open.
     */
    setLanguage(lang, { save = true } = {}) {
        setLanguage(lang);
        for (const input of this.el.languageInputs) input.checked = input.value === language();
        if (save) storage()?.setItem(LANGUAGE_KEY, language());
        this.#translateStatic();
        if (!this.#built) return;
        this.#rebuildLadder();
        this.#relabelRateMarks();
        this.setFlightSpeed(this.app.camera.flightSpeed, { save: false });
        this.#labelWind(Number(this.el.wind.value));
        this.setPanelsHidden(this.panelsHidden);
        this.#openAbout(this.el.focusAbout.classList.contains('is-open'));
        // What update() writes when it changes, it writes again
        for (const key of ['scale', 'zoomName', 'region', 'tour', 'speed', 'paused', 'lowDetail', 'live', 'date', 'dateStep', 'dateMain', 'dateDetail', 'slowMotion', 'focusView', 'focusRate']) delete this.#shown[key];
        this.#levelsFor = undefined;
        this.#renderFocus(this.app.followed);
        this.#refreshLists();
        if (this.timePanelOpen) this.#renderTimeSuggestions();
        if (this.zoomPanelOpen) this.#renderLevels({ fresh: true });
        this.#renderFound();
        this.update();
    }

    // The text of index.html as it is written there, in English: text and the attributes people read
    #captureText() {
        const walker = this.doc.createTreeWalker(this.doc.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(node.nodeValue);
            // Not the names of the languages, which are in their own
            if (/[A-Za-z]/.test(text) && !node.parentElement.closest('body [lang]')) this.#staticText.push({ node, before, text, after });
        }
        for (const element of this.doc.body.querySelectorAll('[aria-label], [data-tip], [placeholder], [title]')) {
            for (const name of ['aria-label', 'data-tip', 'placeholder', 'title']) {
                const text = element.getAttribute(name);
                if (text && /[A-Za-z]/.test(text)) this.#staticAttributes.push({ element, name, text });
            }
        }
        this.#title = this.doc.title;
    }

    #translateStatic() {
        for (const { node, before, text, after } of this.#staticText) node.nodeValue = before + t(text) + after;
        for (const { element, name, text } of this.#staticAttributes) element.setAttribute(name, t(text));
        this.doc.title = t(this.#title);
        this.doc.documentElement.lang = language();
    }

    // The panels again, in the language chosen, with the same bands open
    #rebuildLadder() {
        const open = [...this.doc.querySelectorAll('.ladder details')].map(details => details.open);
        this.#navButtons.clear();
        this.#bands.clear();
        this.#regions = [];
        this.el.ladderNear.replaceChildren();
        this.el.ladderFar.replaceChildren();
        this.#buildLadder();
        this.doc.querySelectorAll('.ladder details').forEach((details, i) => {
            if (i < open.length) details.open = open[i];
        });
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
        this.#labelWind(index);
        if (save) storage()?.setItem(WIND_KEY, String(index));
    }

    #labelWind(index) {
        const label = t(WINDS[index].label);
        this.el.wind.setAttribute('aria-valuetext', label);
        this.el.windValue.textContent = label;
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
        // Opened on a phone, the drawer shows the panel the followed body is in
        const opening = !hidden && this.panelsHidden;
        if (opening && this.phone.matches && this.app.followed) {
            this.setDrawerSide(this.el.panelLeft.contains(this.#navButtons.get(this.app.followed) ?? null) ? 'left' : 'right');
        }
        this.panelsHidden = hidden;
        this.doc.body.classList.toggle('hud-hidden', hidden);
        const button = this.el.togglePanels;
        button.classList.toggle('is-active', !hidden);
        button.setAttribute('aria-pressed', String(!hidden));
        button.setAttribute('aria-label', hidden ? t('Show panels') : t('Hide panels'));
        // A body followed while they were closed is in view in its list
        if (opening && this.app.followed) this.#reveal(this.app.followed);
    }

    togglePanels() {
        this.setPanelsHidden(!this.panelsHidden);
    }

    // On a phone upright the drawer shows one panel at a time: 'left' (the Solar System) or 'right'
    setDrawerSide(side) {
        this.#drawerSide = side;
        this.doc.body.classList.toggle('drawer-right', side === 'right');
        const { tabLeft, tabRight } = this.el;
        tabLeft.setAttribute('aria-selected', String(side === 'left'));
        tabRight.setAttribute('aria-selected', String(side === 'right'));
        tabLeft.tabIndex = side === 'left' ? 0 : -1;
        tabRight.tabIndex = side === 'right' ? 0 : -1;
    }

    // The search field, with the panels shown (the key /)
    focusSearch() {
        if (this.panelsHidden) this.setPanelsHidden(false);
        this.setDrawerSide('right');
        this.el.find.focus();
        this.el.find.select();
    }

    toggleHelp() {
        if (this.el.help.open) this.el.help.close();
        else this.el.help.showModal();
    }

    // The panels as one ladder of regions from the inner planets out (REGIONS in levels.js): each a
    // section with its name, how far it reaches and a button that zooms out to it, then what is in it, of
    // any kind. Small bodies and spacecraft are in a group of their own that starts closed. Where there
    // are many stars they are in bands by distance; the nearest band is open.
    #buildLadder() {
        const { sun } = this.app.universe.groups;
        const { ladderNear, ladderFar } = this.el;
        let firstBand = true;
        for (const { region, rows, minor, bands } of ladder(this.app.universe)) {
            const section = el('section', 'region');
            section.style.setProperty('--step', String(this.#regions.length));
            const bodies = [...rows.map(row => row.body), ...minor, ...bands.flatMap(band => band.stars)];
            // How far it reaches; the last one, as far as anything can be seen
            const reach = Number.isFinite(region.to)
                ? region.to
                : Math.max(...bodies.filter(body => body.type === 'Galaxy' && holdsSun(body, sun)).map(body => body.radius));
            const size = formatLength(reach, formatShort);
            const head = el('div', 'region-head');
            // How far it reaches from the Sun, which zooms out to it
            const name = t(region.name);
            const zoom = this.#zoomButton(t('Zoom out to the {0}, {1} from the Sun', language() === 'de' ? name : name.toLowerCase(), size),
                { label: name, radius: reach * (Number.isFinite(region.to) ? 1 : 1.05) }, 'region-zoom');
            zoom.prepend(el('span', '', size));
            zoom.title = t('Out to {0} from the Sun: zoom out to see all of it', size);
            head.append(el('span', 'region-node'), el('h3', 'region-name', name), zoom);
            section.append(head);
            if (rows.length) {
                const list = el('div', 'nav-list');
                for (const { body, inner } of rows) {
                    const button = this.#navButton(body, this.#meta(body));
                    if (inner) button.classList.add('is-inner');
                    list.append(button);
                    this.#navButtons.set(body, button);
                }
                section.append(list);
            }
            if (minor.length) section.append(this.#group(minorName(minor), minor));
            for (const { band, stars } of bands) {
                const box = el('div', 'band');
                const details = el('details');
                details.open = firstBand;
                firstBand = false;
                const summary = el('summary');
                const bandName = t(band.label);
                summary.append(el('span', 'band-name', bandName), el('span', 'count', String(stars.length)));
                const list = el('div', 'nav-list');
                details.append(summary, list);
                // "the stars within 10 ly", "the stars 10–20 ly away"; "den Sternen bis 10 Lj"
                const lower = bandName.charAt(0).toLowerCase() + bandName.slice(1);
                const which = language() === 'de' ? lower : /^Within/.test(band.label) ? lower : `${band.label} away`;
                const zoom = this.#zoomButton(t('Zoom out to the stars {0}', which), { label: t('Stars {0}', lower), radius: band.to });
                zoom.addEventListener('click', () => { details.open = true; });
                box.append(details, zoom);
                section.append(box);
                for (const star of stars) {
                    const button = this.#navButton(star, this.#meta(star));
                    list.append(button);
                    this.#navButtons.set(star, button);
                    this.#bands.set(star, details);
                }
            }
            (region.near ? ladderNear : ladderFar).append(section);
            this.#regions.push(section);
        }
    }

    // A list of bodies that opens, under its name and how many there are
    #group(name, bodies) {
        const box = el('div', 'band is-minor');
        const details = el('details');
        const summary = el('summary');
        summary.append(el('span', 'band-name', name), el('span', 'count', String(bodies.length)));
        const list = el('div', 'nav-list');
        details.append(summary, list);
        box.append(details);
        for (const body of bodies) {
            const button = this.#navButton(body, this.#meta(body));
            list.append(button);
            this.#navButtons.set(body, button);
            this.#bands.set(body, details);
        }
        return box;
    }

    // A button that flies out to `radius` around the Sun, without following it, so no card covers the view
    #zoomButton(label, { label: name, radius }, className = 'band-zoom') {
        const { sun } = this.app.universe.groups;
        const button = el('button', className);
        button.type = 'button';
        button.setAttribute('aria-label', label);
        // A title rather than a tooltip, which the scrolling panel would cut off
        button.title = t('Zoom out to see all of it');
        button.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke-dasharray="2 3"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 3.5v-2M12 22.5v-2M3.5 12h-2M22.5 12h-2"/></svg>';
        button.addEventListener('click', () => {
            this.#goTo({ label: name, radius, x: sun.x, y: sun.y, color: '#8cc8ff' });
            if (this.isCompact) this.setPanelsHidden(true);
        });
        return button;
    }

    // The faint text right of a body in the panels: how far out it is, or how large a region it is
    #meta(body) {
        const { sun } = this.app.universe.groups;
        if (body === sun) return body.symbol;
        if (body.type === 'Photon') return typeLabel(body);
        if (body.type === 'Galaxy' && holdsSun(body, sun)) return `⌀ ${formatLength(2 * body.radius, formatShort)}`;
        return formatLength(ladderDistance(body, sun), formatShort);
    }

    // A button that follows a body; `meta` is the faint text on the right
    #navButton(body, meta) {
        const button = el('button', 'nav-item');
        button.type = 'button';
        const name = nameOf(body);
        button.title = body.aka ? `${name} (${akaText(body)})` : name;
        button.style.setProperty('--c', body.color);
        button.append(el('span', `dot is-${kindOf(body)}`), el('span', 'nav-name', name));
        if (meta) button.append(el('span', 'nav-meta', meta));
        button.addEventListener('click', () => {
            this.app.follow(body, { zoom: true });
            // On phones, close the drawer so the body can be seen
            if (this.isCompact) this.setPanelsHidden(true);
        });
        return button;
    }

    // ---- Search ----

    // The bodies whose names match what is typed in the search field, in place of the lists
    #renderFound() {
        const e = this.el;
        const query = e.find.value.trim();
        const searching = query.length > 0;
        e.panelRight.classList.toggle('is-searching', searching);
        e.found.hidden = !searching;
        if (!searching) {
            e.foundList.replaceChildren();
            return;
        }
        const { sun } = this.app.universe.groups;
        const far = ['Star', 'Black Hole', 'Galaxy', 'God'];
        const found = findBodies(this.app.universe, query);
        e.foundNote.textContent = found.length === 0 ? t('Nothing is called “{0}”', query) : found.length === 1 ? t('1 found') : t('{0} found', found.length);
        e.foundList.replaceChildren(...found.map(body => {
            const meta = far.includes(body.type) && body !== sun ? distanceFromSun(body, sun) || typeLabel(body) : typeLabel(body);
            const button = this.#navButton(body, meta);
            button.classList.toggle('is-active', body === this.app.followed);
            button.addEventListener('click', () => this.#clearSearch());
            return button;
        }));
    }

    #clearSearch() {
        if (!this.el.find.value) return;
        this.el.find.value = '';
        this.#renderFound();
    }

    // Open the band of the star list the body is in, and bring its button into view
    #reveal(body) {
        const details = this.#bands.get(body);
        if (details) details.open = true;
        const button = this.#navButtons.get(body);
        if (!button || this.panelsHidden || this.el.find.value) return;
        const panel = button.closest('.side-panel');
        const box = button.getBoundingClientRect();
        const view = panel.getBoundingClientRect();
        if (view.height === 0) return;
        if (box.top < view.top + 60 || box.bottom > view.bottom - 20) panel.scrollTop += box.top - view.top - view.height / 3;
    }

    // ---- Controls ----

    #bindControls() {
        const { app, el: e } = this;
        e.followChip.addEventListener('click', () => app.goHome());
        e.zoomHome.addEventListener('click', () => app.goHome());
        e.focusClose.addEventListener('click', () => app.unfollow());
        // The name switches the view between the body up close and in its context
        e.focusView.addEventListener('click', () => {
            if (app.followed) app.showContext(app.followed, !app.inContext);
        });
        // Its speed, or real time again if time runs at it already
        e.focusTime.addEventListener('click', () => {
            app.setRate(e.focusTime.classList.contains('is-active') ? MIN_RATE : Number(e.focusTime.dataset.rate));
        });
        e.focusMore.addEventListener('click', () => this.#openAbout(!e.focusAbout.classList.contains('is-open')));
        e.tourNext.addEventListener('click', () => {
            if (this.#tourNext) this.#visit(this.#tourNext.station);
        });
        e.tourBack.addEventListener('click', () => {
            if (this.#tourBack) this.#visit(this.#tourBack.station);
        });

        e.playPause.addEventListener('click', () => app.clock.togglePause());
        e.goLive.addEventListener('click', () => app.goLive());
        e.slower.addEventListener('click', () => app.clock.slower());
        e.faster.addEventListener('click', () => app.clock.faster());
        this.#bindRateSlider(e.speedSlider);
        this.#bindRateSlider(e.rateSlider);
        this.#buildRateMarks();
        e.timePanel.addEventListener('toggle', event => {
            const open = event.newState === 'open';
            e.speedMenu.classList.toggle('is-active', open);
            e.speedMenu.setAttribute('aria-expanded', String(open));
            if (open) {
                this.#renderTimeSuggestions();
                this.#layoutRateMarks();
            }
        });

        e.zoomSlider.min = String(Math.log10(MIN_SCALE));
        e.zoomSlider.max = String(Math.log10(MAX_SCALE));
        e.zoomSlider.addEventListener('input', () => app.setScale(10 ** Number(e.zoomSlider.value)));
        e.zoomSlider.addEventListener('pointerup', () => e.zoomSlider.blur());
        e.zoomReset.addEventListener('click', () => app.steer(() => app.resetZoom()));
        e.zoomPanel.addEventListener('toggle', event => {
            const open = event.newState === 'open';
            e.zoomValue.classList.toggle('is-active', open);
            e.zoomValue.setAttribute('aria-expanded', String(open));
            if (open) this.#renderLevels({ fresh: true });
        });

        e.toggleOrbits.addEventListener('click', () => app.toggleOrbits());
        e.toggleHelp.addEventListener('click', () => this.toggleHelp());
        e.togglePanels.addEventListener('click', () => this.togglePanels());
        e.tabLeft.addEventListener('click', () => this.setDrawerSide('left'));
        e.tabRight.addEventListener('click', () => this.setDrawerSide('right'));
        // The end of the Solar System's list leads on to the regions beyond it
        e.ladderNext.addEventListener('click', () => {
            this.#clearSearch();
            this.setDrawerSide('right');
            e.panelRight.scrollTo({ top: 0, behavior: this.app.still ? 'auto' : 'smooth' });
            const first = this.#regions.find(section => e.ladderFar.contains(section));
            first?.classList.remove('is-flash');
            void first?.offsetWidth;   // restart the animation
            first?.classList.add('is-flash');
        });
        e.drawerTabs.addEventListener('keydown', event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            const side = this.#drawerSide === 'left' ? 'right' : 'left';
            this.setDrawerSide(side);
            (side === 'left' ? e.tabLeft : e.tabRight).focus();
            event.preventDefault();
        });
        e.find.addEventListener('input', () => this.#renderFound());
        e.find.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                e.foundList.querySelector('.nav-item')?.click();
                event.preventDefault();
            } else if (event.key === 'ArrowDown') {
                e.foundList.querySelector('.nav-item')?.focus();
                event.preventDefault();
            } else if (event.key === 'Escape') {
                if (e.find.value) this.#clearSearch();
                else e.find.blur();
                event.preventDefault();
            }
        });
        // Arrow keys move through what was found
        e.foundList.addEventListener('keydown', event => {
            const item = event.target.closest('.nav-item');
            if (!item || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
            const next = event.key === 'ArrowDown' ? item.nextElementSibling : item.previousElementSibling ?? e.find;
            next?.focus();
            event.preventDefault();
        });

        // The gear opens the settings popover itself (popovertarget); keep its state in step
        e.settings.addEventListener('toggle', event => {
            const open = event.newState === 'open';
            e.toggleSettings.classList.toggle('is-active', open);
            e.toggleSettings.setAttribute('aria-expanded', String(open));
        });
        e.flightSpeed.addEventListener('input', () => this.setFlightSpeed(FLIGHT_SPEEDS[Number(e.flightSpeed.value)]));
        for (const input of e.qualityInputs) input.addEventListener('change', () => this.setQuality(input.value));
        for (const input of e.languageInputs) input.addEventListener('change', () => this.setLanguage(input.value));
        e.evolution.addEventListener('change', () => this.setEvolution(e.evolution.checked));
        // Every life is worked out again for other winds: only once the slider is let go
        e.wind.addEventListener('input', () => { e.windValue.textContent = t(WINDS[Number(e.wind.value)].label); });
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

    // ---- Time speeds ----

    // A slider over log10 of the speed, which goes to any speed. Dragged near one of TIME_SPEEDS, it
    // lands on it; the keys go from one of them to the next.
    #bindRateSlider(slider) {
        const { clock } = this.app;
        let dragging = false;
        slider.max = String(Math.log10(MAX_RATE));
        slider.addEventListener('pointerdown', () => { dragging = true; });
        for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { dragging = false; });
        const keys = {
            ArrowRight: () => clock.faster(),
            ArrowUp: () => clock.faster(),
            PageUp: () => clock.faster(),
            ArrowLeft: () => clock.slower(),
            ArrowDown: () => clock.slower(),
            PageDown: () => clock.slower(),
            Home: () => clock.setRate(MIN_RATE),
            End: () => clock.setRate(MAX_RATE)
        };
        slider.addEventListener('keydown', event => {
            if (!(event.key in keys)) return;
            event.preventDefault();
            keys[event.key]();
        });
        slider.addEventListener('input', () => {
            const value = Number(slider.value);
            const pxPerUnit = (slider.clientWidth - THUMB) / Number(slider.max);
            const near = dragging && TIME_SPEEDS.find(speed => Math.abs(Math.log10(speed.seconds) - value) * pxPerUnit <= SNAP_PX);
            clock.setRate(near ? near.seconds : 10 ** value);
        });
        // Give up focus after dragging, so the arrow keys and Space work on the view again
        slider.addEventListener('pointerup', () => slider.blur());
    }

    // A tick under the time panel's slider for each standard speed, with a label where there is room
    #buildRateMarks() {
        const top = Math.log10(MAX_RATE);
        for (const [i, speed] of TIME_SPEEDS.entries()) {
            const at = Math.log10(speed.seconds) / top;
            const tick = el('span', 'mark-tick');
            tick.style.setProperty('--at', at);
            const label = el('button', 'mark', t(speed.short));
            label.type = 'button';
            label.tabIndex = -1;   // the slider is what the keyboard moves
            label.title = t(speed.label);
            label.addEventListener('click', () => this.app.clock.setRate(speed.seconds));
            this.el.rateMarks.append(tick, label);
            this.#rateMarks.push({ at, rank: RATE_RANKS[i] ?? 4, seconds: speed.seconds, label, tick });
        }
    }

    #relabelRateMarks() {
        this.#rateMarks.forEach((mark, i) => {
            mark.label.textContent = t(TIME_SPEEDS[i].short);
            mark.label.title = t(TIME_SPEEDS[i].label);
        });
        if (this.timePanelOpen) this.#layoutRateMarks();
    }

    #layoutRateMarks() {
        const width = this.el.rateMarks.clientWidth;
        if (!width) return;
        const layout = new LabelLayout();
        // The speed time runs at shows its label first
        const rank = mark => mark.label.classList.contains('is-on') ? 0 : mark.rank;
        for (const mark of [...this.#rateMarks].sort((a, b) => rank(a) - rank(b))) {
            const w = mark.label.offsetWidth;
            const x = THUMB / 2 + mark.at * (width - THUMB);
            const left = Math.min(Math.max(x - w / 2, 0), width - w);
            const placed = layout.place({ left, right: left + w, top: 0, bottom: 1 });
            mark.label.classList.toggle('off', !placed);
            if (placed) mark.label.style.left = `${left}px`;
        }
    }

    // Speeds worth choosing for the followed body (or the Sun), as buttons
    #renderTimeSuggestions() {
        const { app, el: e } = this;
        const focus = app.followed;
        const list = app.timeSuggestions();
        e.timeSuggestionsTitle.textContent = !focus ? t('For the Solar System') : t('For {0:acc}', focus);
        e.timeSuggestionsTitle.hidden = list.length === 0;
        e.timeSuggestions.replaceChildren(...list.map(item => {
            const button = el('button', 'suggestion');
            button.type = 'button';
            button.dataset.rate = String(item.rate);
            button.append(el('span', 'suggestion-name', item.label), el('small', '', item.detail));
            button.addEventListener('click', () => {
                app.setRate(item.rate);
                // On a phone the panel covers what the speed was chosen for
                if (this.isCompact) e.timePanel.hidePopover();
            });
            return button;
        }));
        this.#markRate();
    }

    // Light up the suggestion and the standard speed that time runs at
    #markRate() {
        const seconds = this.app.clock.seconds;
        for (const button of this.el.timeSuggestions.children) button.classList.toggle('is-active', sameRate(Number(button.dataset.rate), seconds));
        for (const mark of this.#rateMarks) {
            const on = sameRate(mark.seconds, seconds);
            mark.label.classList.toggle('is-on', on);
            mark.tick.classList.toggle('is-on', on);
        }
        if (this.timePanelOpen) this.#layoutRateMarks();
    }

    // The name switches between the followed body up close and in its context (App.showContext), and
    // the speed next to it is the one that fits the view (App.focusSuggestion)
    #renderFocusView() {
        const { app, el: e } = this;
        const body = app.followed;
        if (!body) return;   // the card fades out with its last content
        const context = app.inContext ? null : app.contextOf(body);
        const tip = app.inContext ? t('Zoom back in') : context ? t('Zoom out: {0}', context.label) : t('Zoom in on {0:acc}', body);
        e.focusCard.classList.toggle('in-context', app.inContext);
        e.focusView.dataset.tip = tip;
        e.focusView.setAttribute('aria-label', `${nameOf(body)}: ${tip}`);
        const item = app.focusSuggestion();
        e.focusTime.hidden = !item;
        if (item) {
            e.focusTime.dataset.rate = String(item.rate);
            e.focusTime.dataset.detail = `${item.label} ${item.detail}`;
            e.focusTimeLabel.textContent = item.label;
        }
        this.#markFocusTime();
    }

    // The card's speed is lit while time runs at it; chosen then, it goes back to real time
    #markFocusTime() {
        const { app, el: e } = this;
        if (e.focusTime.hidden) return;
        const on = !app.clock.paused && sameRate(Number(e.focusTime.dataset.rate), app.clock.seconds);
        e.focusTime.classList.toggle('is-active', on);
        e.focusTime.setAttribute('aria-pressed', String(on));
        e.focusTime.dataset.tip = on ? t('Back to real time') : e.focusTime.dataset.detail;
    }

    // ---- Scale levels ----

    // Views worth jumping to (levels.js), worked out again for another followed body, and now and then
    #scaleLevels() {
        const now = performance.now();
        if (this.#levelsFor !== this.app.followed || now - this.#levelsAt > LEVELS_INTERVAL) {
            this.#levels = this.app.zoomLevels();
            this.#levelsAt = now;
            this.#levelsFor = this.app.followed;
        }
        return this.#levels;
    }

    // The levels from the largest down, with a row for the view now where it belongs. The rows are built
    // again only when the levels or that place change, so a row isn't replaced under the pointer; `fresh`
    // (when the panel opens) also scrolls the view now into the middle.
    #renderLevels({ fresh = false } = {}) {
        const { app, el: e } = this;
        const levels = this.#scaleLevels();
        const radius = fittedRadius(app.camera.scale, app.camera.free);
        const near = levelAt(levels, radius, LEVEL_MATCH);
        const hereIndex = levels.findIndex(level => level.radius < radius);
        const key = `${levels.map(level => level.label).join('|')}|${hereIndex}`;
        if (fresh || key !== this.#levelsShown) {
            this.#levelsShown = key;
            const focusColor = app.followed?.color;
            this.#levelRows = levels.map((level, i) => {
                const button = el('button', `level${level.own ? ' is-own' : ''}`);
                button.type = 'button';
                button.style.setProperty('--c', level.color ?? (level.own ? focusColor : level.target?.color) ?? 'var(--text-muted)');
                const name = el('span', 'level-name', level.label);
                if (level.detail) name.append(el('small', '', level.detail));
                const size = el('span', 'level-size');
                button.append(el('span', 'dot'), name, size);
                // The same row is the same level, worked out again since: bodies move
                button.addEventListener('click', () => {
                    this.#goTo(this.#levels[i] ?? level);
                    // On a phone the panel would cover the view that was chosen
                    if (this.isCompact) e.zoomPanel.hidePopover();
                });
                return { button, size };
            });
            this.#here = el('div', 'level-here');
            this.#here.append(el('span', 'level-name', t('Here')), el('span', 'level-size'));
            const rows = this.#levelRows.map(row => row.button);
            rows.splice(hereIndex < 0 ? rows.length : hereIndex, 0, this.#here);
            e.zoomLevels.replaceChildren(...rows);
        }
        levels.forEach((level, i) => {
            const { button, size } = this.#levelRows[i];
            const text = formatLength(2 * level.radius);
            if (size.textContent !== text) size.textContent = text;
            button.classList.toggle('is-near', level === near);
        });
        const here = formatLength(2 * radius);
        if (this.#here.lastChild.textContent !== here) this.#here.lastChild.textContent = here;
        if (fresh) e.zoomLevels.scrollTop = this.#here.offsetTop - (e.zoomLevels.clientHeight - this.#here.offsetHeight) / 2;
    }

    // The zoom is named after the level it is at, or else by how much it shows
    #zoomName() {
        const { camera } = this.app;
        const radius = fittedRadius(camera.scale, camera.free);
        return levelAt(this.#scaleLevels(), radius, LEVEL_MATCH)?.label ?? formatLength(2 * radius);
    }

    // Jump to a scale level (app.goTo). A point rather than a body stops following, which closes the
    // focus card: that happens first, so the view is fitted into the room the card leaves (much of a phone)
    #goTo(level) {
        if (!level.target && this.app.followed) {
            this.app.unfollow();
            this.update();
            this.#updateInsets(true);
        }
        this.app.goTo(level);
    }

    // ---- Tour ----

    // Where along the tour the view is (tour.js): at a station or between two, by what is followed or
    // else what the view shows; where a flight goes rather than where it is on the way
    #tourPosition() {
        const { app } = this;
        const { camera } = app;
        const to = camera.flight?.to;
        return tourPosition(this.#stations, {
            sun: app.universe.groups.sun,
            followed: app.followed,
            home: app.isHome,
            radius: fittedRadius(to?.scale ?? camera.scale, camera.free),
            center: to?.anchor ?? camera
        });
    }

    #stationName(station) {
        return station.region || station.group ? t(station.region ?? station.group) : nameOf(station.body);
    }

    // The button on to the next station: its mark, name and why to go there, and how far along the tour
    // that is; and the small one back, where there is a station before
    #renderTour(position) {
        const e = this.el;
        const next = nextStation(this.#stations, position);
        const back = previousStation(this.#stations, position);
        this.#tourNext = next;
        this.#tourBack = back;
        e.tour.hidden = !next;
        if (!next) return;
        const { station, again } = next;
        const name = this.#stationName(station);
        const teaser = again ? t('Back to the start') : t(station.teaser);
        e.tourNext.style.setProperty('--c', station.body?.color ?? REGION_COLOR);
        e.tourDot.className = `dot is-${station.body ? kindOf(station.body) : 'region'}`;
        e.tourName.textContent = name;
        e.tourTeaser.textContent = teaser;
        e.tourNext.setAttribute('aria-label', `${t('Next station: {0}', name)}. ${teaser}`);
        // The stations passed, the one the view is at included
        e.tourProgress.style.transform = `scaleX(${Math.max(0, Math.floor(position) + 1) / this.#stations.length})`;
        e.tour.classList.toggle('has-back', back !== null);
        e.tourBack.tabIndex = back ? 0 : -1;
        e.tourBack.setAttribute('aria-hidden', String(!back));
        if (back) {
            const label = t('Back: {0}', this.#stationName(back.station));
            e.tourBack.dataset.tip = label;
            e.tourBack.setAttribute('aria-label', label);
        }
    }

    // Go to a station: follow its body, framed as from the panels, or with all of it in view; or fly to
    // a region around the Sun
    #visit(station) {
        const { app } = this;
        const { body } = station;
        if (station.region) {
            const { sun } = app.universe.groups;
            this.#goTo({ label: this.#stationName(station), radius: station.radius, x: sun.x, y: sun.y, color: REGION_COLOR });
        } else if (station.radius) {
            this.#goTo({ label: this.#stationName(station), radius: station.radius, target: body });
        } else if (station.context) {
            app.showContext(body);
        } else if (app.followed === body) {
            app.showContext(body, false);
        } else {
            app.follow(body, { zoom: true });
        }
        this.#fitting = station.radius || station.context ? station : null;
        if (this.isCompact) this.setPanelsHidden(true);
    }

    // A station's view was fitted into the room the view had before its focus card opened: fit it into
    // what the card leaves (as app.refit does for a body framed up close)
    #refitStation() {
        const station = this.#fitting;
        this.#fitting = null;
        const { app } = this;
        if (!station || app.followed !== station.body) return;
        if (station.context) {
            app.showContext(station.body);
            return;
        }
        const planned = app.camera.flight?.to.scale ?? app.camera.scale;
        if (Math.abs(Math.log(fitScale(station.radius, app.camera.free) / planned)) > REFIT_STATION) {
            app.goTo({ label: this.#stationName(station), radius: station.radius, target: station.body });
        }
    }

    // ---- Room for the view ----

    // The HUD covers much of a phone or tablet, and some of a desktop: the camera keeps the followed body
    // in the middle of what it leaves free (insetsAround in camera.js), and fits scale levels into that
    #updateInsets(force = false) {
        const now = performance.now();
        if (!force && now - this.#insetsAt < INSETS_INTERVAL) return;
        this.#insetsAt = now;
        const { camera } = this.app;
        const e = this.el;
        const drawer = this.isCompact;
        const nodes = [e.brand, e.time, e.actions, e.zoom, e.scaleBar, e.tour];
        // The focus card hides with the panels, except where they are a drawer
        if (e.focusCard.classList.contains('is-open') && (drawer || !this.panelsHidden)) nodes.push(e.focusCard);
        // A drawer is open only for a moment, and the view shouldn't jump for it
        if (!drawer && !this.panelsHidden) nodes.push(e.panelLeft, e.panelRight);
        this.#fitAbout();
        const boxes = nodes.map(node => node.getBoundingClientRect());
        // On a phone lying down, the tour has the room between the scale bar and the zoom (style.css)
        const [zoom, scaleBar] = [boxes[3], boxes[4]];
        e.tour.style.setProperty('--tour-left', `${Math.round(scaleBar.right + INSET_GAP)}px`);
        e.tour.style.setProperty('--tour-right', `${Math.round(camera.width - zoom.left + INSET_GAP)}px`);
        // With reduced motion the view doesn't glide
        camera.setInsets(insetsAround(boxes, camera.width, camera.height, INSET_GAP), { instant: this.app.still });
    }

    // On a phone, the text about a structure shows its first lines and a button for the rest
    #openAbout(open) {
        const { focusAbout: about, focusMore: more } = this.el;
        about.classList.toggle('is-open', open);
        more.textContent = open ? t('Less') : t('More');
        more.setAttribute('aria-expanded', String(open));
        this.#fitAbout();
    }

    // The button only where the text is cut, or opened
    #fitAbout() {
        const { focusAbout: about, focusMore: more } = this.el;
        const open = about.classList.contains('is-open');
        const show = !about.hidden && (open || about.scrollHeight > about.clientHeight + 1);
        if (more.hidden === show) more.hidden = !show;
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

        const layoutChanged = this.#changed('layout', `${this.isCompact} ${this.phone.matches}`);
        const panelsChanged = this.#changed('panelsHidden', this.panelsHidden);
        this.#updateInsets(layoutChanged || panelsChanged || this.#shown.followed !== app.followed);
        const scaleChanged = this.#changed('scale', camera.scale);
        if (scaleChanged || layoutChanged) {
            const bar = scaleBar(camera.scale, this.phone.matches ? 90 : 130);
            e.scaleLabel.textContent = bar.label;
            e.scaleLine.style.width = `${bar.width}px`;
            const value = Math.log10(camera.scale);
            e.zoomSlider.value = String(value);
            e.zoomSlider.style.setProperty('--filled', (value - Math.log10(MIN_SCALE)) / Math.log10(MAX_SCALE / MIN_SCALE));
        }
        // Bodies move and the free part of the screen changes, so the name is checked every frame
        const zoomName = this.#zoomName();
        if (this.#changed('zoomName', zoomName)) {
            e.zoomValue.textContent = zoomName;
            e.zoomValue.setAttribute('aria-label', t('Scale levels: {0}', zoomName));
            e.zoomPanelValue.textContent = zoomName;
            e.zoomSlider.setAttribute('aria-valuetext', zoomName);
        }
        if (this.zoomPanelOpen) this.#renderLevels();

        // The region of the panels the view shows out to; on a phone upright, the tab it is under
        const inView = regionInView(fittedRadius(camera.scale, camera.free));
        if (this.#changed('region', inView)) {
            this.#regions.forEach((section, i) => {
                section.classList.toggle('is-here', i === inView);
                if (i === inView) section.setAttribute('aria-current', 'location');
                else section.removeAttribute('aria-current');
            });
            e.tabLeft.classList.toggle('has-view', REGIONS[inView].near === true);
            e.tabRight.classList.toggle('has-view', REGIONS[inView].near !== true);
        }

        // The tour's next station, and the one before, from where the view is or is going
        // (and again when stellar evolution has taken the next one away)
        const position = this.#tourPosition();
        if (this.#changed('tour', `${position} ${this.#tourNext?.station.body?.hidden}`)) this.#renderTour(position);

        if (this.#changed('speed', clock.seconds)) {
            const label = t(clock.speed.label);
            e.speed.textContent = app.slowMotion ? t('Slow motion') : label;
            e.timePanelValue.textContent = label;
            const value = Math.log10(clock.seconds);
            for (const slider of [e.speedSlider, e.rateSlider]) {
                slider.value = String(value);
                slider.setAttribute('aria-valuetext', label);
                slider.style.setProperty('--filled', value / Math.log10(MAX_RATE));
            }
            e.slower.disabled = clock.isSlowest;
            e.faster.disabled = clock.isFastest;
            this.#markRate();
        }

        if (this.#changed('paused', clock.paused)) {
            e.time.classList.toggle('is-paused', clock.paused);
            e.playPause.dataset.tip = clock.paused ? t('Resume (S)') : t('Pause (S)');
            e.playPause.setAttribute('aria-label', clock.paused ? t('Resume time') : t('Pause time'));
        }

        // Low detail also drops the blur behind the HUD, which is redrawn with every frame of the canvas
        if (this.#changed('lowDetail', app.lowDetail)) {
            this.doc.body.classList.toggle('low-detail', app.lowDetail);
            e.qualityValue.textContent = app.lowDetail ? t('Low') : t('High');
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
            if (this.timePanelOpen) this.#renderTimeSuggestions();
        }
        if (this.#changed('slowMotion', app.slowMotion)) {
            e.time.classList.toggle('is-slow', app.slowMotion);
            e.speed.textContent = app.slowMotion ? t('Slow motion') : t(clock.speed.label);
        }
        this.#updateToast();

        // The way back home shows while the view is away from where it starts
        const away = !app.isHome;
        if (this.#changed('away', away)) {
            e.zoom.classList.toggle('is-away', away);
            e.zoomHome.tabIndex = away ? 0 : -1;
            e.zoomHome.setAttribute('aria-hidden', String(!away));
        }

        if (this.#changed('live', clock.live)) {
            e.goLive.classList.toggle('is-live', clock.live);
            e.goLive.textContent = clock.live ? t('Live') : t('Now');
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
        // The card's name and speed fit the view: up close or in its context
        const focusView = app.followed && `${app.followed.name} ${app.inContext} ${evolution.enabled}`;
        if (this.#changed('followed', app.followed)) {
            this.#statsAt = now;
            this.#renderFocus(app.followed);
            // With them, as the speed may take another line of the card
            if (this.#changed('focusView', focusView)) this.#renderFocusView();
            // The card is open now: fit a chosen body's view into what it leaves free
            this.#updateInsets(true);
            app.refit();
            this.#refitStation();
            if (this.timePanelOpen) this.#renderTimeSuggestions();
        } else if (now - this.#statsAt > STATS_INTERVAL) {
            this.#statsAt = now;
            if (app.followed) this.#refreshStats(app.followed);
            if (evolution.enabled) this.#refreshLists();
        }

        if (this.#changed('focusView', focusView)) this.#renderFocusView();
        if (this.#changed('focusRate', `${clock.seconds} ${clock.paused}`)) this.#markFocusTime();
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
            e.toast.textContent = news.length === 1 ? news[0].text : t('{0}, and {1} more', news[0].text, news.length - 1);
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
        if (body) this.#reveal(body);
        e.followChip.classList.toggle('is-following', body !== null);
        e.focusCard.classList.toggle('is-open', body !== null);
        if (body === null) {
            e.followChip.querySelector('.chip-label').textContent = t('Solar System');
            this.#lifeTrack = null;
            return;   // the card fades out with its last content
        }

        e.followChip.style.setProperty('--c', body.color);
        e.followChip.querySelector('.chip-label').textContent = nameOf(body);

        e.focusCard.style.setProperty('--c', body.color);
        e.focusName.textContent = nameOf(body);
        e.focusSymbol.textContent = body.symbol;
        const sub = subtitle(body);
        e.focusSub.textContent = sub;
        e.focusSub.hidden = !sub;
        const link = wikiLink(body);
        e.focusWiki.hidden = !link;
        if (link) {
            // In German, the English article where there is no German one
            const english = language() !== 'en' && link.startsWith('https://en.');
            e.focusWiki.href = link;
            e.focusWiki.hreflang = english ? 'en' : language();
            e.focusWiki.dataset.tip = english ? t('Wikipedia (English)') : 'Wikipedia';
            e.focusWiki.setAttribute('aria-label', english ? t('{0} on the English Wikipedia', nameOf(body)) : t('{0} on Wikipedia', nameOf(body)));
        }
        const about = aboutText(body);
        e.focusAbout.textContent = about ?? '';
        e.focusAbout.hidden = !about;
        this.#openAbout(false);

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
        e.orbitersTitle.textContent = t('Orbiting {0:acc}', parent);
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
                part.title = t(phaseName(segment.kw));
                return part;
            }));
            const names = [...new Set(line.segments.map(segment => t(phaseName(segment.kw))))];
            e.lifeLegend.replaceChildren(...names.map(name => {
                const kw = line.segments.find(segment => t(phaseName(segment.kw)) === name).kw;
                const item = el('span', '', name);
                item.style.setProperty('--c', PHASE_COLORS[kw]);
                return item;
            }));
            const note = life.beyondModel
                ? t('Heavier than the model goes (100 M☉): it lives the life of a 100 M☉ star, {0} times as heavy.', formatSolar(life.scale))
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
        chip.append(el('span', 'dot'), el('span', '', nameOf(body)));
        chip.addEventListener('click', () => this.app.follow(body));
        return chip;
    }
}
