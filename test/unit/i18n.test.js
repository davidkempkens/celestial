import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DE } from '../../src/lang/de.js';
import { nameIn, preferredLanguage, setLanguage, language, t } from '../../src/i18n.js';
import { createUniverse } from '../../src/universe.js';
import { subtitle, stats, typeLabel, wikiLink, starKind } from '../../src/describe.js';
import { REGIONS, minorName, zoomLevels } from '../../src/levels.js';
import { STATIONS } from '../../src/tour.js';
import { TIME_SPEEDS } from '../../src/clock.js';
import { WINDS } from '../../src/evolution.js';
import { TYPES, phaseName } from '../../src/stellar.js';
import { formatAge, formatDate, formatLength, formatNumber, formatRate, formatSci, scaleBar } from '../../src/format.js';
import { AU, LY } from '../../src/constants.js';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const data = JSON.parse(read('data/bodies.json'));
const de = JSON.parse(read('data/de.json'));
const universe = () => createUniverse(data, { random: () => .5, translations: { de } });

// In German for the length of fn, then back to English
function inGerman(fn) {
    setLanguage('de');
    try {
        return fn();
    } finally {
        setLanguage('en');
    }
}

const sourceFiles = (dir = 'src/') => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? sourceFiles(`${dir}${entry.name}/`) : entry.name.endsWith('.js') ? [`${dir}${entry.name}`] : []);

// The English texts the code passes to t() as they are written
function literalKeys() {
    const keys = new Set();
    for (const file of sourceFiles()) {
        for (const m of read(file).matchAll(/(?<![\w.])t\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) keys.add((m[1] ?? m[2]).replace(/\\(.)/g, '$1'));
    }
    return keys;
}

// The English text of index.html that the HUD puts into the language chosen: text and the attributes
// people read, but not the names of the languages (in an element with its own lang) or keys alone
function staticTexts() {
    const html = read('index.html');
    const body = html.slice(html.indexOf('<body'))
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<script[\s\S]*?<\/script>/g, '')
        .replace(/<(\w+)[^>]*\slang="[^"]*"[^>]*>[^<]*<\/\1>/g, '');
    const decode = text => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const texts = new Set([/<title>([^<]*)<\/title>/.exec(html)[1]]);
    for (const [, text] of body.matchAll(/>([^<]+)</g)) texts.add(decode(text.trim().replace(/\s+/g, ' ')));
    for (const [, text] of body.matchAll(/\s(?:aria-label|data-tip|placeholder|title)="([^"]*)"/g)) texts.add(decode(text));
    return [...texts].filter(text => /[A-Za-z]/.test(text));
}

// The same in any language: the names, keys, a letter
const SAME = new Set(['Celestial', 'kempkens', '.dev', 'Wikipedia', 'Esc', 'W']);
const placeholders = text => [...text.matchAll(/\{(\d)/g)].map(m => m[1]).sort().join();

test('every text the code writes has a German one, with the same placeholders', () => {
    const missing = [...literalKeys()].filter(key => !(key in DE));
    assert.deepEqual(missing, []);
    for (const [key, value] of Object.entries(DE)) {
        assert.equal(placeholders(value), placeholders(key), key);
        assert.ok(value.trim() === value && value, key);
    }
});

test('every text of index.html has a German one', () => {
    const missing = staticTexts().filter(text => !(text in DE) && !SAME.has(text) && !/^[A-Z]$/.test(text));
    assert.deepEqual(missing, []);
});

test('the names of the panels, speeds, stages, winds, kinds, constellations and tour stations are in German', () => {
    const keys = [
        ...REGIONS.flatMap(region => [region.name, ...(region.bands ?? []).map(band => band.label)]),
        ...TIME_SPEEDS.flatMap(speed => [speed.label, speed.short]),
        ...WINDS.map(wind => wind.label),
        ...TYPES.flatMap((type, kw) => [phaseName(kw), type.about]),
        ...data.flatMap(entry => [entry.constellation, entry.group]).filter(Boolean),
        ...STATIONS.flatMap(station => [station.teaser, station.region ?? station.group]).filter(Boolean)
    ];
    for (const entry of data) {
        const label = typeLabel({ type: entry.type });
        if (label) keys.push(label);
    }
    assert.deepEqual([...new Set(keys)].filter(key => !(key in DE)), []);
    assert.equal(inGerman(() => minorName([{ type: 'Satellite' }, { kind: 'Comet' }, { kind: 'Kuiper belt object' }])), 'Kometen, kleine Welten & Raumfahrzeuge');
    assert.equal(minorName([{ type: 'Satellite' }, { kind: 'Comet' }]), 'Comets & spacecraft');
});

test('data/de.json speaks of bodies there are, and has German for every kind and about', () => {
    const names = new Set(data.map(entry => entry.name));
    for (const [name, entry] of Object.entries(de)) {
        assert.ok(names.has(name), name);
        assert.deepEqual(Object.keys(entry).filter(key => !['name', 'article', 'forms', 'kind', 'about', 'aka', 'wiki'].includes(key)), [], name);
        if (entry.article) assert.ok(['der', 'die', 'das'].includes(entry.article), name);
        if ('wiki' in entry) assert.ok(typeof entry.wiki === 'string' && entry.wiki, name);
    }
    for (const entry of data) {
        if (entry.kind) assert.ok(de[entry.name]?.kind, `${entry.name}: kind`);
        if (entry.about) assert.ok(de[entry.name]?.about, `${entry.name}: about`);
    }
    // The bodies every view needs
    assert.equal(de.Sun.name, 'Sonne');
    assert.equal(de.Earth.name, 'Erde');
});

test('the language is the one chosen, else the browser\'s, else English', () => {
    assert.equal(language(), 'en');
    assert.equal(preferredLanguage(['de-AT', 'en']), 'de');
    assert.equal(preferredLanguage(['fr-FR', 'en-US', 'de']), 'en');
    assert.equal(preferredLanguage(['fr']), 'en');
    assert.equal(preferredLanguage([]), 'en');
    setLanguage('fr');
    assert.equal(language(), 'en');
});

test('a body in a German sentence gets its article, declined', () => {
    const u = universe();
    const get = name => u.get(name);
    inGerman(() => {
        assert.equal(nameIn(get('Sun'), 'nom'), 'die Sonne');
        assert.equal(nameIn(get('Moon'), 'acc'), 'den Mond');
        assert.equal(nameIn(get('Local Group'), 'dat'), 'der Lokalen Gruppe');
        assert.equal(nameIn(get('Io'), 'dat'), 'Io');
        assert.equal(t("{0}'s orbit", get('Earth')), 'Umlauf der Erde');
        assert.equal(t("{0}'s orbit", get('Moon')), 'Umlauf vom Mond');
        assert.equal(t("{0}'s orbit", get('Io')), 'Umlauf von Io');
        assert.equal(t('Orbiting {0:acc}', get('Jupiter')), 'Um den Jupiter');
        assert.equal(t('Light crosses {0:acc}', get('Observable Universe')), 'Licht durchquert das beobachtbare Universum');
        assert.equal(t('{0:nom} is born', get('Sun')), 'Die Sonne entsteht');
        assert.equal(t('{0} out to {1}', get('Earth'), get('Moon')), 'Erde bis zum Mond');
    });
    assert.equal(t('{0:nom} is born', get('Sun')), 'The Sun is born');
    assert.equal(t("{0}'s orbit", get('Moon')), "Moon's orbit");
});

test('numbers, lengths, times and speeds are written the German way', () => {
    inGerman(() => {
        assert.equal(formatNumber(143000), '143.000');
        assert.equal(formatNumber(1234567), '1,23 Millionen');
        assert.equal(formatLength(4.2 * LY), '4,2 Lj');
        assert.equal(formatLength(5.2 * AU), '5,2 AE');
        assert.equal(formatSci(1.9e27, 'kg'), '1,90 × 10²⁷ kg');
        assert.equal(formatAge(4570), '4,57 Milliarden Jahre');
        assert.equal(formatAge(3e-6, { dative: true }), '3 Jahren');
        assert.equal(formatAge(1e-6), '1 Jahr');
        assert.equal(formatRate(7200), '2 Stunden / s');
        assert.equal(formatRate(1), 'Echtzeit');
        assert.equal(formatRate(1e6 * 365.25 * 86400), '1 Million Jahre / s');
        assert.deepEqual(formatDate(Date.UTC(2026, 11, 11), 5e5 * 365.25 * 86400, 1e3 * 365.25 * 86400), ['500.000 Jahre', 'in der Zukunft']);
        assert.equal(formatDate(Date.UTC(2026, 11, 11, 12), 0, 1)[0], '11. Dez. 2026');
        assert.equal(scaleBar(1 / AU, 100).label, '100 AE');
    });
    // English stays as it was
    assert.equal(formatAge(3e-6, { dative: true }), '3 years');
    assert.equal(formatNumber(143000), '143 thousand');
});

test('the focus card and the Wikipedia link are in German, or English where German Wikipedia has nothing', () => {
    const u = universe();
    inGerman(() => {
        assert.equal(subtitle(u.get('Io')), 'Mond · umkreist den Jupiter');
        assert.equal(subtitle(u.get('Earth')), 'Planet · umkreist die Sonne');
        assert.equal(subtitle(u.get('Milky Way')), 'Balkenspiralgalaxie');
        assert.equal(starKind('G2V'), 'Gelber Zwerg');
        assert.equal(starKind('M2Iab'), 'Roter Überriese');
        assert.deepEqual(stats(u.get('Earth')).map(([label]) => label).slice(0, 4), ['Durchmesser', 'Masse', 'Entfernung', 'Tempo']);
        assert.deepEqual(stats(u.get('Polaris')).find(([label]) => label === 'Auch genannt'), ['Auch genannt', 'Nordstern']);
        assert.equal(wikiLink(u.get('Io')), 'https://de.wikipedia.org/wiki/Io_(Mond)');
        assert.equal(wikiLink(u.get('Milky Way')), 'https://de.wikipedia.org/wiki/Milchstra%C3%9Fe');
        assert.equal(wikiLink(u.get('Sirius B')), 'https://de.wikipedia.org/wiki/Sirius');
        // No article of its own on the German Wikipedia
        assert.equal(wikiLink(u.get('Wolf 424 A')), 'https://en.wikipedia.org/wiki/Wolf_424_A');
        assert.equal(wikiLink(u.get('God')), null);
        const labels = zoomLevels(u, u.get('Jupiter')).map(level => level.label);
        assert.ok(labels.includes('Jupiter aus der Nähe') && labels.includes('Innere Planeten'), labels.join());
    });
    assert.equal(subtitle(u.get('Io')), 'Moon · orbits Jupiter');
    assert.equal(wikiLink(u.get('Io')), 'https://en.wikipedia.org/wiki/Io_(moon)');
});
