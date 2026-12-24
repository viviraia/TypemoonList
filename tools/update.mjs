// Looks for new works and writes them to data/auto.js. Run with: node tools/update.mjs [--dry]
// FGO's chapters and events come from Atlas Academy's copy of the game data, everything else from the TYPE-MOON Wiki.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ATLAS = 'https://api.atlasacademy.io';
const WIKI = 'https://typemoon.fandom.com';
const MAX_NEW = 25;
const WAIT_DAYS = 7;

/* Reading the wiki */

const stripTags = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(ref|script|style|gallery)\b[^>]*?(\/>|>[\s\S]*?<\/\1>)/gi, '');
function plain(s) {
  const t = stripTags(s).replace(/\{\{\s*(?:WPlink|nihongo)\s*\|([^{}]*)\}\}/gi, (m, args) => (/^\{\{\s*n/i.test(m) ? args.split('|')[0] : args.split('|').at(-1)))
    .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').replace(/\[https?:\S+ ([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return t.replace(/\s+/g, ' ').trim();
}
// Anything that still looks like markup after cleaning is dropped rather than guessed at.
const usable = (s, max) => !!s && s.length <= max && !/[{}|<>[\]]|https?:|undefined/.test(s);
const lines = s => stripTags(s || '').split(/<br\s*\/?>|\n/i).map(plain);
const names = (...values) => [...new Set(values.flatMap(v => lines(v)).flatMap(v => v.replace(/\s*[(（][^)）]*[)）]/g, '').split(/\s*[,、]\s*|\s+[+&×]\s+/)).map(v => v.replace(/( Inc)?\.$/, '').trim()))]
  .filter(v => usable(v, 60)).slice(0, 12);

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function oneDate(s) {
  const m = /^(?:([A-Z][a-z]+) (?:(\d{1,2}), ?)?)?(\d{4})\b/.exec(s);
  if (!m) return null;
  if (!m[1]) return m[3];
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return null;
  const ym = `${m[3]}-${String(month + 1).padStart(2, '0')}`;
  if (!m[2]) return ym;
  const d = new Date(Date.UTC(+m[3], month, +m[2]));
  return d.getUTCMonth() === month ? d.toISOString().slice(0, 10) : null;
}
// The first date on the page is the Japanese one.
export function wikiDate(value) {
  const first = lines(value).find(Boolean) || '';
  const [from, to] = first.split(/\s+[-–~]\s*/);
  const date = oneDate(from);
  if (!date) return {};
  if (to === undefined) return { date };
  const dateEnd = oneDate(to);
  if (dateEnd) return dateEnd === date ? { date } : { date, dateEnd };
  return to === '' || /present|ongoing/i.test(to) ? { date, ongoing: true } : { date };
}

const SERIES = [
  ['melty-blood', /^Melty Blood/i], ['tsukihime', /^(Tsukihime|Kagetsu Tohya|Lunar Legend)/i], ['kara-no-kyoukai', /^Kara no Kyoukai/i],
  ['mahoyo', /^Mahou ?tsukai no Yoru/i], ['fate-illya', /PRISMA.ILLYA/i], ['fate-el-melloi', /El-Melloi/i], ['fate-zero', /^Fate\/Zero/i],
  ['fate-grand-order', /^(Fate\/Grand Order|Koha-Ace)/i], ['fate-extra', /^Fate\/(EXTRA|EXTELLA|EX\b)/i],
  ['fate-stay-night', /^Fate\/(stay night|hollow ataraxia)/i], ['fate-other', /^Fate([/:]|$)/i], ['crossover', /^(Magazines$|TYPE-MOON (works|materials)|Carnival Phantasm)/i],
];
export const seriesOf = categories => (SERIES.find(([, re]) => categories.some(c => re.test(c))) || ['related'])[0];

const BY_CATEGORY = [['drama', /^Drama CDs/], ['film', /^Films/], ['stage', /^Stage/], ['anime', /^Anime/], ['novel', /^Novels/], ['magazine', /^Magazines/],
  ['game', /\bgames?$/i], ['manga', /^Manga/], ['book', /^Books/]];
const BY_CAPTION = [['stage', /stage play/i], ['game', /game/i], ['drama', /drama cd|asmr/i], ['magazine', /magazine/i], ['book', /book|doujinshi/i]];
function kindOf(box, fields, text, categories) {
  const pick = (table, values) => (table.find(([, re]) => values.some(v => re.test(v))) || [])[0];
  if (box === 'song' || box === 'album') return box;
  const intro = plain(text.slice(text.indexOf('\n}}') + 3).split(/\n==/)[0]).slice(0, 400);
  if (box === 'mangainfobox') {
    if (/\banthology\b/i.test(intro)) return 'anthology';
    return categories.some(c => /^Novels/.test(c)) || /\b(light |web )?novel\b(?! adaptation)/i.test(intro.split('. ')[0]) && !/\bmanga\b/i.test(intro.split('. ')[0]) ? 'novel' : 'manga';
  }
  if (box === 'anime_series_info') return categories.some(c => /^Films/.test(c)) ? 'film' : 'anime';
  return pick(BY_CAPTION, [plain(fields.caption || '')]) || pick(BY_CATEGORY, categories);
}

function boxOf(text) {
  const m = /\{\{\s*(song|album|media|mangainfobox|anime_series_info|video|interview)\s*\|/i.exec(text.replace(/\{\{\s*(\w+)\s*\n/g, (s, n) => `{{${n}|`.padEnd(s.length)));
  if (!m) return null;
  const fields = {};
  const body = text.slice(m.index).split(/\n\s*\}\}/)[0];
  for (const f of body.matchAll(/^\s*\|\s*([\w ()]+?)\s*=((?:.*)(?:\n(?!\s*\|).*)*)/gm)) if (f[2].trim()) fields[f[1].toLowerCase()] ??= f[2].trim();
  return { kind: m[1].toLowerCase(), fields };
}

const stateOf = ({ date, dateEnd, ongoing }, today) => {
  if (date.length === 4 ? date > today.slice(0, 4) : date.length === 7 ? date >= today.slice(0, 7) : date > today) return 'upcoming';
  return ongoing || (dateEnd && dateEnd > today) ? 'ongoing' : 'released';
};
const datesOf = (fields) => wikiDate(fields.release_date || fields.release || fields.original_run || fields['original run'] || '');
export const wikiUrl = title => `${WIKI}/wiki/` + encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/'/g, '%27');

// Turns a wiki page into an entry, or says why it can't be one.
export function readPage(page, today) {
  const { pageid, text, categories } = page;
  if (/^\s*#REDIRECT/i.test(text)) return { reason: 'only points to another page' };
  const box = boxOf(text);
  if (!box) return { reason: 'has no info box' };
  if (box.kind === 'interview' || box.kind === 'video') return { reason: `is an ${box.kind === 'video' ? 'online video' : 'interview'}` };
  const f = box.fields;
  const type = kindOf(box.kind, f, text, categories);
  if (!type) return { reason: 'does not say what kind of work it is' };
  const title = page.title.replace(/ \((anime|manga|novel|light novel|song|album|film|movie|game|drama CD|book)\)$/i, '').replace(/["<>]/g, '').trim();
  if (!usable(title, 200)) return { reason: 'has a title that can\'t be used' };
  let when = datesOf(f);
  const years = categories.map(c => /^Released in (\d{4})$/.exec(c)?.[1]).filter(Boolean).sort();
  if (!when.date) when = years.length ? { date: years[0] } : {};
  if (!when.date) return { reason: 'has no date' };
  const kanji = lines(f.kanji || f.jname || /\{\{nihongo\|[^|{}]*\|([^|{}]+)/i.exec(text)?.[1]).find(v => usable(v, 200));
  const music = type === 'song' || type === 'album';
  const people = {
    writers: names(music ? f.lyricist : f.author || f.writer).filter(n => !/^TYPE-MOON/i.test(n)),
    artists: names(music ? f.artist : f.illustrator || f.artist),
    directors: names(f.director), composers: names(music ? f.composer : f.music), studios: names(f.studio, f.developer, f.publisher, f['publisher (ja)']),
  };
  const entry = { id: `wiki-${pageid}`, title, ...(kanji && kanji !== title ? { titleJa: kanji } : {}), series: seriesOf(categories), type, release: stateOf(when, today), date: when.date };
  if (when.dateEnd) entry.dateEnd = when.dateEnd;
  for (const [k, v] of Object.entries(people)) if (v.length) entry[k] = v;
  return { entry: { ...entry, source: wikiUrl(page.title) } };
}

/* Choosing what is new on the wiki */

const norm = s => String(s || '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
const pageName = source => (source.startsWith(`${WIKI}/wiki/`) ? decodeURIComponent(source.slice(WIKI.length + 6).split('#')[0]).replace(/_/g, ' ') : null);

export function newPages(members, works, skip, today) {
  const have = new Set(works.map(e => pageName(e.source)).filter(Boolean));
  const limit = Date.parse(today) - WAIT_DAYS * 864e5;
  const seen = new Set();
  return members.filter(m => m.ns === 0 && !have.has(m.title) && !Object.hasOwn(skip, m.title) && Date.parse(m.timestamp) <= limit && !seen.has(m.pageid) && seen.add(m.pageid));
}

export function isListed(entry, works) {
  const mine = [entry.title, entry.titleJa].map(norm).filter(Boolean);
  return works.some(e => e.type === entry.type && [e.title, e.titleJa, ...(e.aliases || [])].map(norm).some(t => mine.includes(t)));
}

// Entries that share a page with others can't be told apart there, so they are left alone.
const waitingFor = works => works.filter(e => e.release === 'upcoming' && !e.source.includes('#') && pageName(e.source) && works.filter(x => x.source === e.source).length === 1);
export function datePatches(works, pages, today) {
  const patches = {};
  for (const e of waitingFor(works)) {
    const p = pages.find(x => x.title === pageName(e.source));
    const { date } = (p && datesOf(boxOf(p.text)?.fields || {})) || {};
    if (!date || date === e.date || (e.date || '').startsWith(date)) continue;
    if (Math.abs(date.slice(0, 4) - today.slice(0, 4)) <= 6) patches[e.id] = { date };
  }
  return patches;
}

async function updateWiki({ getMembers, getPages, hand, auto, skip, today, log }) {
  const year = +today.slice(0, 4);
  const members = (await Promise.all([year - 1, year, year + 1].map(getMembers))).flat();
  needList(members, 5, 'wiki pages');
  const ids = new Set(hand.map(e => e.id)), sources = new Set(hand.map(e => e.source));
  let works = auto.filter(e => !ids.has(e.id) && !sources.has(e.source) && !Object.hasOwn(skip.wiki, pageName(e.source)));
  const fresh = newPages(members, [...hand, ...works], skip.wiki, today);
  const open = works.filter(e => e.release !== 'released');
  const pages = await getPages([...new Set([...fresh.map(m => m.title), ...open.map(e => pageName(e.source)), ...waitingFor(hand).map(e => pageName(e.source))])]);
  for (const m of fresh) {
    const page = pages.find(p => p.pageid === m.pageid);
    const { entry, reason } = page ? readPage(page, today) : { reason: 'could not be read' };
    if (!entry) log(`Left out: ${m.title} (${reason})`);
    else if (!isListed(entry, hand)) works.push(entry);
  }
  // Entries stay as they were first read, except the dates of works that are not finished coming out.
  works = works.map(e => {
    const now = open.includes(e) && pages.find(p => `wiki-${p.pageid}` === e.id);
    const again = now && readPage(now, today).entry;
    if (!again) return e;
    const { dateEnd, ...rest } = e;
    return { ...rest, release: again.release, date: again.date, ...(again.dateEnd ? { dateEnd: again.dateEnd } : {}) };
  });
  return { works, patches: datePatches(hand, pages, today) };
}

/* Reading the game data */

const day = seconds => new Date(seconds * 1000).toISOString().slice(0, 10);
const tidy = s => String(s || '').replace(/[\ue000-\uf8ff]/g, '').replace(/\[[^\]]*\]|[{}]/g, '').replace(/\s+/g, ' ').trim();
const isChapter = id => id >= 100 && id < 1000;
const isEvent = id => id >= 8000 && id < 9999;
const AGAIN = /復刻|ライト版|予習版|メイン・?インタールード/;
const questsOf = (map, type) => (map.spots || []).flatMap(s => s.quests || []).filter(q => q.type === type);
const scenesIn = quests => quests.flatMap(q => q.phaseScripts || []).reduce((n, p) => n + (p.scripts || []).length, 0);
// A story has scenes in its main quests, or plenty in its event quests. Battle events have none, or a few lines at most.
const hasStory = map => scenesIn(questsOf(map, 'main')) > 0 || scenesIn(questsOf(map, 'event')) >= 10;
// The first day a chapter could be played. In English some quests keep a date from around the Japanese release, 120 days are allowed for those.
function opened(map, after = '') {
  const days = questsOf(map, 'main').map(q => day(q.openedAt)).filter(d => !after || Date.parse(d) - Date.parse(after) > 120 * 864e5);
  return days.sort()[0] || null;
}

export async function updateFgo({ data, getWar, hand, auto, skip, today }) {
  const { jp, en } = data;
  const byId = list => new Map(list.map(x => [x.id, x]));
  const jpWar = byId(jp.wars), jpEvent = byId(jp.events), enWar = byId(en.wars), enEvent = byId(en.events);
  // The maps each listed story uses: named in its source or in the skip file.
  const mapsOf = e => {
    const m = /\/db\/\w+\/(war|event)\/(\d+)$/.exec(e.source);
    const own = skip.storyWars?.[e.id] ?? (m && m[1] === 'war' ? +m[2] : null);
    return own ? [own] : m ? jpEvent.get(+m[2])?.warIds || [] : [];
  };
  const taken = new Set(hand.map(e => e.id)), handMaps = new Set(hand.flatMap(mapsOf));
  let stories = auto.filter(e => !taken.has(e.id) && !mapsOf(e).some(id => handMaps.has(id) || Object.hasOwn(skip.wars, id)));
  const listed = [...hand, ...stories];
  const maps = new Set(listed.flatMap(mapsOf));
  const events = new Set([...maps].map(id => jpWar.get(id)?.eventId).filter(Boolean));
  const titles = new Set(listed.map(e => norm(e.titleJa)).filter(Boolean));
  const part = listed.reduce((a, b) => (b.date >= a.date ? b : a)).part;

  for (const w of jp.wars) {
    if (!(isChapter(w.id) || isEvent(w.id)) || maps.has(w.id) || Object.hasOwn(skip.wars, w.id) || (w.eventId && events.has(w.eventId))) continue;
    const event = jpEvent.get(w.eventId);
    const name = tidy(isEvent(w.id) && event ? event.name : w.longName);
    if (!norm(name) || AGAIN.test(name) || AGAIN.test(event?.name || '') || titles.has(norm(name))) continue;
    if (event && (day(event.startedAt) > today || day(event.startedAt) < skip.fgoSince)) continue;
    const map = await getWar('JP', w.id);
    if (!hasStory(map)) continue;
    const date = event ? day(event.startedAt) : opened(map);
    if (!date || date > today || date < skip.fgoSince) continue;
    stories.push({ id: `fgo-war-${w.id}`, title: name, titleJa: name, type: isChapter(w.id) ? 'story-chapter' : 'story-event', part, date,
      source: `https://apps.atlasacademy.io/db/JP/war/${w.id}` });
    if (w.eventId) events.add(w.eventId);
    titles.add(norm(name));
  }

  async function english(e) {
    const w = e.dateEn ? null : mapsOf(e).map(id => enWar.get(id)).find(Boolean);
    if (!w) return null;
    const event = enEvent.get(w.eventId);
    const map = event ? null : await getWar('EN', w.id);
    if (map && !hasStory(map)) return null;
    const dateEn = event ? day(event.startedAt) : opened(map, e.date);
    if (!dateEn || dateEn > today || dateEn < e.date) return null;
    const nameEn = tidy(e.type === 'story-event' && event ? event.name : w.longName);
    return { dateEn, ...(usable(nameEn, 200) ? { nameEn } : {}) };
  }
  const patches = {};
  for (const e of hand) { const p = await english(e); if (p) patches[e.id] = p; }
  stories = await Promise.all(stories.map(async e => {
    const p = await english(e);
    return p ? { ...e, title: p.nameEn || e.title, dateEn: p.dateEn } : e;
  }));
  return { stories, patches };
}

/* Putting it together */

export function needList(list, least, what) {
  if (!Array.isArray(list) || list.length < least) throw new Error(`The list of ${what} is missing or looks incomplete`);
  return list;
}

export function combine(before, { fgo, wiki }, today) {
  if (!fgo && !wiki) throw new Error('Neither source could be read');
  const have = new Set([...before.works, ...before.stories].map(e => e.id));
  const works = wiki ? wiki.works : before.works, stories = fgo ? fgo.stories : before.stories;
  const added = [...works, ...stories].filter(e => !have.has(e.id));
  if (added.length > MAX_NEW) throw new Error(`Found ${added.length} new entries at once, more than ${MAX_NEW}. Something is probably wrong, so nothing was changed.`);
  const patches = {};
  const merge = (list = {}, keep = () => true) => { for (const [id, p] of Object.entries(list)) if (keep(p)) patches[id] = { ...patches[id], ...p }; };
  // The wiki's dates are worked out afresh every time, so one that no longer applies goes away.
  merge(before.patches, p => !(wiki && p.date));
  merge(fgo?.patches);
  merge(wiki?.patches);
  const sorted = list => [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  return { checked: { fgo: fgo ? today : before.checked.fgo, wiki: wiki ? today : before.checked.wiki }, works: sorted(works), stories: sorted(stories),
    patches: Object.fromEntries(Object.entries(patches).sort(([a], [b]) => (a < b ? -1 : 1))) };
}

const HEAD = '// Written by tools/update.mjs every Monday. Changes made here by hand are lost: see "Automatic updates" in README.md.\nTM.auto(';
export function render(state) {
  const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16));
  const list = a => (a.length ? `[\n${a.map(e => '  ' + json(e)).join(',\n')}\n]` : '[]');
  const patches = Object.entries(state.patches).map(([id, p]) => `  ${json(id)}: ${json(p)}`);
  return `${HEAD}{"checked": ${json(state.checked)},\n"works": ${list(state.works)},\n"stories": ${list(state.stories)},\n"patches": {${patches.length ? `\n${patches.join(',\n')}\n` : ''}}});\n`;
}
export const parse = text => JSON.parse(text.slice(text.indexOf('TM.auto(') + 8, text.lastIndexOf(');')));

/* The internet */

async function getJson(url) {
  for (let left = 2; ; left--) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'catalogue-updater/1.0' }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw Object.assign(new Error(`${new URL(url).hostname} answered ${res.status}`), { refused: res.status === 401 || res.status === 403 });
      return await res.json();
    } catch (e) {
      if (!left || e.refused) throw e;
      await new Promise(ok => setTimeout(ok, 2000));
    }
  }
}
const wikiApi = params => getJson(`${WIKI}/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', action: 'query', ...params })}`);

async function getMembers(year) {
  const found = [];
  for (let more = {}; more;) {
    const r = await wikiApi({ list: 'categorymembers', cmtitle: `Category:Released in ${year}`, cmprop: 'ids|title|timestamp', cmlimit: '500', ...more });
    found.push(...needList(r.query?.categorymembers, 0, 'wiki pages'));
    more = r.continue;
  }
  return found;
}

// The wiki may split a long answer into parts, so each page is put together before it is read.
export async function getPages(titles, ask = wikiApi) {
  const pages = new Map();
  for (let i = 0; i < titles.length; i += 20) {
    for (let more = {}; more;) {
      const r = await ask({ prop: 'revisions|categories', rvprop: 'content', rvslots: 'main', cllimit: '500', titles: titles.slice(i, i + 20).join('|'), ...more });
      for (const p of needList(r.query?.pages, 0, 'wiki pages')) {
        const page = pages.get(p.pageid) || { pageid: p.pageid, title: p.title, text: null, categories: [] };
        if (p.revisions) page.text = p.revisions[0].slots.main.content;
        page.categories.push(...(p.categories || []).map(c => c.title.replace(/^Category:/, '')));
        pages.set(p.pageid, page);
      }
      more = r.continue;
    }
  }
  return [...pages.values()].filter(p => p.text !== null);
}

async function getGame() {
  const get = (region, kind, least) => getJson(`${ATLAS}/export/${region}/basic_${kind}.json`).then(l => needList(l, least, `${region} ${kind}s`));
  const [jpWars, jpEvents, enWars, enEvents] = await Promise.all([get('JP', 'war', 200), get('JP', 'event', 1000), get('NA', 'war', 150), get('NA', 'event', 700)]);
  return { jp: { wars: jpWars, events: jpEvents }, en: { wars: enWars, events: enEvents } };
}
const getWar = (region, id) => getJson(`${ATLAS}/nice/${region === 'EN' ? 'NA' : region}/war/${id}`);

async function main() {
  const root = new URL('../', import.meta.url), file = new URL('data/auto.js', root);
  const { check, files } = await import('./validate.mjs');
  const today = new Date().toISOString().slice(0, 10);
  const skip = JSON.parse(readFileSync(new URL('tools/skip.json', root), 'utf8'));
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const before = parse(text);
  // What people wrote, without anything this script added on top.
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL('js/catalogue.js', root), 'utf8'), context);
  for (const f of files.listed) if (f !== 'data/auto.js') vm.runInContext(readFileSync(new URL(f, root), 'utf8'), context);
  const byHand = context.TM;

  const attempt = async (name, run) => {
    try { return await run(); } catch (e) {
      console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'Warning: '}${name} could not be read (${e.message}). Its entries stay as they were.`);
      return null;
    }
  };
  const [fgo, wiki] = await Promise.all([
    attempt('The FGO game data', async () => updateFgo({ data: await getGame(), getWar, hand: byHand.story, auto: before.stories, skip, today })),
    attempt('The TYPE-MOON Wiki', () => updateWiki({ getMembers, getPages, hand: byHand.entries, auto: before.works, skip, today, log: console.log })),
  ]);
  // One unusable page must not hold up the rest, so entries that fail the checks are left out.
  const sound = e => {
    const problems = check([{ ...byHand.fill({ ...e, desc: byHand.AUTO_DESC, verified: false }), index: 0 }]);
    if (problems.length) console.log(`Left out: ${problems.join('; ')}`);
    return !problems.length;
  };
  if (wiki) wiki.works = wiki.works.filter(sound);
  const after = combine(before, { fgo, wiki }, today);
  const had = new Set([...before.works, ...before.stories].map(e => e.id));
  for (const e of [...after.works, ...after.stories]) if (!had.has(e.id)) console.log(`New: ${e.title} (${e.type}, ${e.date}) ${e.source}`);
  for (const [id, p] of Object.entries(after.patches)) if (JSON.stringify(p) !== JSON.stringify(before.patches[id])) console.log(`Updated: ${id} ${JSON.stringify(p)}`);
  console.log(`${after.works.length} automatic works, ${after.stories.length} automatic FGO stories, ${Object.keys(after.patches).length} filled-in dates`);
  if (!process.argv.includes('--dry')) writeFileSync(file, render(after));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e.message); process.exitCode = 1; });
