// Checks the Wikipedia links of the focus card against Wikipedia: `node tools/wiki.mjs` (npm run wiki).
//
// A body links the article its `wiki` names (in bodies.json, or the wiki column of stars.csv), or the one
// of its name; null ('-' in stars.csv) is none. In German it links the German article data/de.json names
// (`wiki` there), else the English one. This asks both Wikipedias for each and lists the ones that don't
// lead to an article of their own: missing pages and disambiguation pages. With --all it lists every
// link with Wikipedia's short description, to see that each is about the right thing (Peacock is a bird
// unless it says Alpha Pavonis).
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const BATCH = 50;   // titles per request, as many as the API takes
const PAUSE = 2500; // ms between requests, so the API doesn't turn them away

const all = process.argv.includes('--all');

// title → names of the bodies that link it, on the English and on the German Wikipedia
const english = new Map();
const german = new Map();
const add = (titles, title, name) => titles.set(title, [...(titles.get(title) ?? []), name]);
for (const entry of read('../data/bodies.json')) {
    const title = entry.wiki === undefined ? entry.name : entry.wiki;
    if (title) add(english, title, entry.name);
}
for (const [name, entry] of Object.entries(read('../data/de.json'))) {
    if (entry.wiki) add(german, entry.wiki, name);
}

let requests = 0;
// Asks one Wikipedia about the titles; returns how many lead to no article of their own
async function check(site, titles) {
    const list = [...titles.keys()];
    let bad = 0;
    for (let i = 0; i < list.length; i += BATCH) {
        const chunk = list.slice(i, i + BATCH);
        const params = new URLSearchParams({
            action: 'query', format: 'json', formatversion: '2', redirects: '1',
            prop: 'pageprops|description', ppprop: 'disambiguation', titles: chunk.join('|')
        });
        if (requests++ > 0) await new Promise(resolve => setTimeout(resolve, PAUSE));
        const response = await fetch(`https://${site}.wikipedia.org/w/api.php?${params}`, { headers: { 'User-Agent': 'celestial-link-check/1.0' } });
        if (!response.ok) throw new Error(`Wikipedia (${site}) answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
        const { query } = await response.json();
        const normalized = new Map((query.normalized ?? []).map(n => [n.from, n.to]));
        const redirects = new Map((query.redirects ?? []).map(r => [r.from, r.to]));
        const pages = new Map(query.pages.map(page => [page.title, page]));
        for (const title of chunk) {
            const name = normalized.get(title) ?? title;
            const page = pages.get(redirects.get(name) ?? name);
            const problem = !page || page.missing ? 'missing' : page.pageprops && 'disambiguation' in page.pageprops ? 'disambiguation' : '';
            if (problem) bad++;
            if (problem || all) {
                const via = redirects.has(name) ? ` → ${redirects.get(name)}` : '';
                console.log(`${site} ${problem ? `${problem.toUpperCase()}: ` : ''}${titles.get(title).join(', ')}: ${title}${via}${page?.description ? ` (${page.description})` : ''}`);
            }
        }
    }
    console.log(`${site}: ${list.length} articles, ${bad} without one of their own`);
    return bad;
}

const bad = await check('en', english) + await check('de', german);
process.exitCode = bad ? 1 : 0;
