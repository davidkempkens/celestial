// The language people read: English, the text written in the code, or German (lang/de.js for the
// text of the code, data/de.json for the bodies). The model writes its text through t(), so it comes
// out in the language chosen; the HUD switches it (setLanguage) and draws its text anew.
import { DE } from './lang/de.js';

export const LANGUAGES = ['en', 'de'];
export const DEFAULT_LANGUAGE = 'en';

let current = DEFAULT_LANGUAGE;

export const language = () => current;

export function setLanguage(lang) {
    current = LANGUAGES.includes(lang) ? lang : DEFAULT_LANGUAGE;
}

// The language a browser asks for first, of the ones there are
export function preferredLanguage(languages = []) {
    for (const tag of languages) {
        const lang = String(tag).toLowerCase().split('-')[0];
        if (LANGUAGES.includes(lang)) return lang;
    }
    return DEFAULT_LANGUAGE;
}

// For Intl's number and date formats
export const locale = () => (current === 'de' ? 'de-DE' : 'en-US');

/**
 * `text`, English with {0}, {1}... for `args`, in the language chosen; English where German has no
 * translation for it. An argument that is a body stands for its name: {0} as in a label ("Jupiter",
 * "Sonne"), {0:nom}, {0:acc} or {0:dat} as in a sentence, with its article if it has one ("the Sun",
 * "die Sonne", "der Sonne"), and in German {0:of} for "of" it ("der Sonne", "von Jupiter").
 */
export function t(text, ...args) {
    const template = current === 'de' ? DE[text] ?? text : text;
    let out = template.replace(/\{(\d)(?::(\w+))?\}/g, (_, i, form) => fill(args[Number(i)], form));
    if (current === 'de') out = contract(out);
    // A sentence that starts with a name starts with a capital: "The Sun is born"
    return template.startsWith('{') ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}

const isBody = value => value !== null && typeof value === 'object' && 'name' in value;

function fill(value, form) {
    if (!isBody(value)) return String(value);
    return form ? nameIn(value, form) : nameOf(value);
}

// "von dem Mond" is "vom Mond", "zu der Erde" "zur Erde"
const CONTRACTIONS = [[/\b([Vv])on dem\b/g, '$1om'], [/\b([Zz])u dem\b/g, '$1um'], [/\b([Zz])u der\b/g, '$1ur'],
    [/\b([Ii])n dem\b/g, '$1m'], [/\b([Aa])n dem\b/g, '$1m'], [/\b([Bb])ei dem\b/g, '$1eim']];
const contract = text => CONTRACTIONS.reduce((out, [from, to]) => out.replace(from, to), text);

// ---- Bodies ----

// A body's name as a label: "Earth", "Erde"
export function nameOf(body) {
    return (current === 'de' && body.de?.name) || body.name;
}

const ARTICLES = {
    der: { nom: 'der', acc: 'den', dat: 'dem', gen: 'des' },
    die: { nom: 'die', acc: 'die', dat: 'der', gen: 'der' },
    das: { nom: 'das', acc: 'das', dat: 'dem', gen: 'des' }
};

/**
 * A body's name in a sentence, in the case `form` (nom, acc, dat; of): in English "the Sun" and other
 * names as they are; in German with its article, if data/de.json gives it one ("der Lokalen Gruppe"),
 * or as `forms` there say.
 */
export function nameIn(body, form = 'nom') {
    if (current !== 'de') {
        const name = body.name === 'Sun' ? 'the Sun' : body.name;
        return form === 'of' ? `of ${name}` : name;
    }
    const de = body.de ?? {};
    if (form === 'of') {
        // Of a feminine name, the genitive; of any other, "von"
        return de.article === 'die' ? nameIn(body, 'gen') : `von ${nameIn(body, 'dat')}`;
    }
    if (de.forms?.[form]) return de.forms[form];
    const name = de.name ?? body.name;
    const article = ARTICLES[de.article]?.[form];
    if (!article) return name;
    // An adjective before the name is weak after the article: "der Lokalen Gruppe", "den Virgo-Haufen"
    const words = name.split(' ');
    const weak = form === 'dat' || form === 'gen' || (form === 'acc' && de.article === 'der');
    const declined = words.map((word, i) => (weak && i < words.length - 1 && word.endsWith('e') ? `${word}n` : word));
    return `${article} ${declined.join(' ')}`;
}

// What it is, and a few sentences about it, as the data says, in the language chosen
export const kindText = body => (current === 'de' && body.de?.kind) || body.kind;
export const aboutText = body => (current === 'de' && body.de?.about) || body.about;
// A star's other names, where German calls them otherwise ("Nordstern")
export const akaText = body => (current === 'de' && body.de?.aka) || body.aka;
