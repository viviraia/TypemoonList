import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../js/i18n.js';
import { check, checkStory } from '../tools/validate.mjs';
import * as U from '../tools/update.mjs';

const TODAY = '2027-03-01';
const at = d => Date.parse(d + 'T09:00:00Z') / 1000;
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

/* Reading the wiki */

const page = (title, text, cats = [], pageid = 7) => ({ pageid, title, text, categories: cats });
const SONG = `{{Song
|name=AVALONIAN
|kanji=アヴァロニアン
|series=[[Fate/strange Fake (anime)|''Fate/strange Fake'']]
|artist=Mica Caldito
|lyricist=Benjamin
|composer={{WPlink|Hiroyuki Sawano}}<br>[[Someone Else|S. Else]]<!-- check -->
|release=February 08, 2027
}}
AVALONIAN is a song.`;

test('a wiki song becomes a song entry with only the facts on the page', () => {
  const { entry } = U.readPage(page('AVALONIAN', SONG, ['Music', 'Fate/strange Fake songs', 'Released in 2027']), TODAY);
  assert.deepEqual(entry, { id: 'wiki-7', title: 'AVALONIAN', titleJa: 'アヴァロニアン', series: 'fate-other', type: 'song', release: 'released', date: '2027-02-08',
    writers: ['Benjamin'], artists: ['Mica Caldito'], composers: ['Hiroyuki Sawano', 'S. Else'], source: 'https://typemoon.fandom.com/wiki/AVALONIAN' });
});

test('the kind of work comes from the info box, the text and the categories', () => {
  const kind = (text, cats = []) => U.readPage(page('X', text, [...cats, 'Released in 2027']), TODAY).entry?.type;
  const media = caption => `{{media|\n|caption=${caption}\n|title=X\n}}\nX is new.`;
  assert.equal(kind(media('Book')), 'book');
  assert.equal(kind(media('Magazine')), 'magazine');
  assert.equal(kind(media('Action RPG Video Game')), 'game');
  assert.equal(kind(media('Stage Play')), 'stage');
  assert.equal(kind(media(''), ['Anime']), 'anime');
  assert.equal(kind(media(''), ['Anime', 'Films']), 'film');
  assert.equal(kind(media(''), ['Drama CDs']), 'drama');
  assert.equal(kind('{{MangaInfobox\n|Author=A\n}}\nX is a manga by A.'), 'manga');
  assert.equal(kind('{{MangaInfobox\n|Author=A\n}}\nX is a manga anthology by many.'), 'anthology');
  assert.equal(kind('{{MangaInfobox\n|Author=A\n}}\nX is a light novel by A.', ['Novels']), 'novel');
  assert.equal(kind('{{Album\n|title=X\n}}\nX is an album.'), 'album');
});

test('interviews, streams, lists, redirects and pages without a kind are left out, with a reason', () => {
  for (const text of ['{{Interview\n|title=X\n}}', '{{Video\n|title=X\n|type=Stage program\n}}', "'''X''' is an advertising campaign.", '#REDIRECT [[Y]]', '{{media|\n|title=X\n}}\nX is new.']) {
    const r = U.readPage(page('X', text, ['Released in 2027']), TODAY);
    assert.equal(r.entry, undefined, text);
    assert.ok(r.reason, text);
  }
});

test('wiki dates are read in every form the wiki uses, and nothing is made up', () => {
  const d = text => U.wikiDate(text);
  assert.deepEqual(d('March 07, 2026'), { date: '2026-03-07' });
  assert.deepEqual(d("'''February 04, 2023 - July 30, 2023''' {{japanese}} (Season 1)<br> August 03, 2024"), { date: '2023-02-04', dateEnd: '2023-07-30' });
  assert.deepEqual(d('July 21, 2021 {{japanese}}<br>June 02, 2022 {{US}}'), { date: '2021-07-21' });
  assert.deepEqual(d('September 26, 2025 - {{japanese}}'), { date: '2025-09-26', ongoing: true });
  assert.deepEqual(d('April 2027'), { date: '2027-04' });
  assert.deepEqual(d('2027'), { date: '2027' });
  assert.deepEqual(d('TBA'), {});
  assert.deepEqual(d('February 31, 2026'), {});
});

test('an unread date falls back to the year the wiki files the work under', () => {
  const r = (cat, date = '') => U.readPage(page('X', `{{Song\n|release=${date}\n}}`, ['Music', cat]), TODAY).entry;
  assert.deepEqual([r('Released in 2026').date, r('Released in 2026').release], ['2026', 'released']);
  assert.deepEqual([r('Released in 2028').date, r('Released in 2028').release], ['2028', 'upcoming']);
  assert.equal(r('Released in 2027', 'April 15, 2027').release, 'upcoming');
});

test('the series comes from the categories, the most specific one first', () => {
  const s = (...c) => U.seriesOf(c);
  assert.equal(s('Fate', 'Fate/Grand Order media'), 'fate-grand-order');
  assert.equal(s('Tsukihime Remake', 'Melty Blood'), 'melty-blood');
  assert.equal(s('Mahou Tsukai no Yoru'), 'mahoyo');
  assert.equal(s('Lord El-Melloi II Case Files media'), 'fate-el-melloi');
  assert.equal(s('Fate/Samurai Remnant'), 'fate-other');
  assert.equal(s('Magazines', 'Books'), 'crossover');
  assert.equal(s('Books'), 'related');
});

test('joint credits are split and notes after a name are dropped', () => {
  const by = v => U.readPage(page('X', `{{Song\n|composer=${v}\n|release=2026\n}}`, ['Music']), TODAY).entry.composers;
  assert.deepEqual(by('Benjamin + cAnON'), ['Benjamin', 'cAnON']);
  assert.deepEqual(by('Folium × A-1 Pictures'), ['Folium', 'A-1 Pictures']);
  assert.deepEqual(by('Pan（LIVE LAB.）<br>Raito.'), ['Pan', 'Raito']);
  assert.deepEqual(by('Aniplex Inc.'), ['Aniplex']);
});

test('a game without a caption is known by its category', () => {
  for (const c of ['Fighting Game', 'Games', 'Mobile games']) assert.equal(U.readPage(page('X', '{{media|\n|title=X\n}}\nX.', [c, 'Released in 2026']), TODAY).entry?.type, 'game', c);
});

test('a hostile wiki page cannot bring in markup or huge values', () => {
  const text = `{{Song\n|kanji=<img src=x onerror=alert(1)>\n|artist=<script>alert(1)</script>Real Name<br>${'x'.repeat(500)}\n|composer={{Broken|{{{\n|release=2026\n}}`;
  const { entry } = U.readPage(page('X" onclick="x', text, ['Music', 'Released in 2026']), TODAY);
  assert.doesNotMatch(JSON.stringify(entry), /<|\{\{|xxxxx/);
  assert.match(entry.source, /^https:\/\/typemoon\.fandom\.com\/wiki\/[^\s"<>]+$/);
});

test('a wiki answer split into parts is put back together', async () => {
  const parts = [{ continue: { clcontinue: 'x' }, query: { pages: [{ pageid: 1, title: 'A', revisions: [{ slots: { main: { content: 'text' } } }], categories: [{ title: 'Category:Music' }] }, { pageid: 2, title: 'B' }] } },
    { query: { pages: [{ pageid: 1, title: 'A', categories: [{ title: 'Category:Released in 2026' }] }, { pageid: 2, title: 'B', missing: true }] } }];
  const asked = [];
  const pages = await U.getPages(['A', 'B'], async q => { asked.push(q.clcontinue); return parts[asked.length - 1]; });
  assert.deepEqual(pages, [{ pageid: 1, title: 'A', text: 'text', categories: ['Music', 'Released in 2026'] }]);
  assert.deepEqual(asked, [undefined, 'x']);
});

/* Choosing what is new on the wiki */

const member = (title, days = 30, pageid = 7) => ({ pageid, ns: 0, title, timestamp: new Date(Date.parse(TODAY) - days * 864e5).toISOString() });
const hand = (id, o = {}) => ({ id, title: id, titleJa: '', aliases: [], type: 'song', series: 'fate-other', release: 'released', date: '2026', dateEnd: null, source: '', ...o });

test('only pages listed for a week, not on the site and not skipped are read', () => {
  const list = [member('New'), member('Too new', 6), member('Skipped'), member('Have it'), member('Talk')];
  list[4].ns = 1;
  const works = [hand('a', { source: 'https://typemoon.fandom.com/wiki/Have_it' })];
  assert.deepEqual(U.newPages(list, works, { Skipped: 'no' }, TODAY).map(m => m.title), ['New']);
});

test('a page about a work the site has under another source is not added twice', () => {
  const works = [hand('a', { title: 'AVALONIAN', source: 'https://example.com/' })];
  const entry = o => ({ id: 'wiki-7', title: 'Avalonian', type: 'song', ...o });
  assert.equal(U.isListed(entry(), works), true);
  assert.equal(U.isListed(entry({ type: 'manga' }), works), false);
});

test('only works still to come get a new date from the wiki, and never a vaguer one', () => {
  const src = 'https://typemoon.fandom.com/wiki/Game';
  const p = page('Game', '{{media|\n|caption=Video Game\n|release_date=June 10, 2027\n}}', ['Released in 2027']);
  const patch = o => U.datePatches([hand('g', { type: 'game', release: 'upcoming', date: '2027-05-01', source: src, ...o })], [p], TODAY);
  assert.deepEqual(patch(), { g: { date: '2027-06-10' } });
  assert.deepEqual(patch({ date: null }), { g: { date: '2027-06-10' } });
  assert.deepEqual(patch({ release: 'released' }), {});
  assert.deepEqual(patch({ date: '2027-06-10' }), {});
  const vague = { ...p, text: p.text.replace('June 10, 2027', '2027') };
  assert.deepEqual(U.datePatches([hand('g', { release: 'upcoming', date: '2027-05-01', source: src })], [vague], TODAY), {});
});

/* Reading the game data */

const war = (id, eventId = 0, longName = `章${id}`) => ({ id, eventId, longName, name: longName });
const event = (id, date, name, warIds = []) => ({ id, name, startedAt: at(date), warIds });
const scenes = (date, n = 2) => ({ spots: [{ quests: [{ type: 'main', openedAt: at(date), phaseScripts: n ? [{ scripts: Array(n).fill({}) }] : [] }, { type: 'free', openedAt: at('2020-01-01'), phaseScripts: [{ scripts: [{}] }] }] }] });
const known = (id, warId, o = {}) => ({ id, title: id, titleJa: '古い話', aliases: [], type: 'story-event', part: 'after-time', date: '2026-12-17', dateEn: null, source: `https://apps.atlasacademy.io/db/JP/war/${warId}`, ...o });
const fgo = (o = {}) => {
  const asked = [];
  const data = { jp: { wars: [war(8414, 1), ...(o.wars || [])], events: [event(1, '2026-12-17', '古い話', [8414]), ...(o.events || [])] },
    en: { wars: o.enWars || [], events: o.enEvents || [] } };
  const getWar = async (region, id) => { asked.push(`${region}/${id}`); return (o.maps || {})[`${region}/${id}`] || scenes('2027-02-10'); };
  return U.updateFgo({ data, getWar, hand: o.hand || [known('old', 8414)], auto: o.auto || [], skip: { fgoSince: '2026-12-18', wars: {}, ...o.skip }, today: TODAY }).then(r => ({ ...r, asked }));
};

test('a new event with story scenes is added once, under the event\'s own name', async () => {
  const r = await fgo({ wars: [war(9210, 5, 'GUNMA'), war(9211, 5, 'GUNMA 2')], events: [event(5, '2027-02-10', '新しい\nイベント', [9210, 9211])] });
  assert.deepEqual(r.stories, [{ id: 'fgo-war-9210', title: '新しい イベント', titleJa: '新しい イベント', type: 'story-event', part: 'after-time', date: '2027-02-10',
    source: 'https://apps.atlasacademy.io/db/JP/war/9210' }]);
});

test('a new chapter is recognised by its number and dated by its first quest', async () => {
  const r = await fgo({ wars: [war(502, 0, '新章')], maps: { 'JP/502': scenes('2027-01-20') } });
  assert.deepEqual(r.stories.map(s => [s.id, s.type, s.titleJa, s.date]), [['fgo-war-502', 'story-chapter', '新章', '2027-01-20']]);
});

test('reruns, replays, previews of old events, battle maps, placeholders and other maps are left out', async () => {
  const names = ['復刻:なにか', '復刻版:なにか', '螺旋証明世界 アンケート復刻版', 'メイン・インタールード なにか', '夏予習版:古い話', '古い話 ライト版'];
  const wars = names.map((n, i) => war(9300 + i, 100 + i, n));
  const events = names.map((n, i) => event(100 + i, '2027-02-01', n, [9300 + i]));
  wars.push(war(9400, 200, '戦い'), war(503, 0, '-'), war(504, 0, ''), war(1099, 0, '強化'), war(40501, 0, '章'), war(9401, 201, '前の話'));
  events.push(event(200, '2027-02-01', '戦い', [9400]), event(201, '2026-10-01', '前の話', [9401]));
  const r = await fgo({ wars, events, maps: { 'JP/9400': scenes('2027-02-01', 0) } });
  assert.deepEqual(r.stories, []);
  assert.deepEqual(r.asked, ['JP/9400']);
});

test('an event told in event quests counts, a battle festival with a few lines does not', async () => {
  const told = n => ({ spots: [{ quests: [{ type: 'event', openedAt: at('2027-02-10'), phaseScripts: [{ scripts: Array(n).fill({}) }] }, { type: 'free', openedAt: 0, phaseScripts: [{ scripts: Array(20).fill({}) }] }] }] });
  const wars = [war(9210, 5), war(9211, 6)], events = [event(5, '2027-02-10', '物語', [9210]), event(6, '2027-02-10', '祭り', [9211])];
  const r = await fgo({ wars, events, maps: { 'JP/9210': told(10), 'JP/9211': told(4) } });
  assert.deepEqual(r.stories.map(s => s.id), ['fgo-war-9210']);
});

test('an English chapter ignores quests dated around the Japanese release, which are leftovers', async () => {
  const map = { spots: [{ quests: ['2026-12-18', '2027-02-27', '2027-02-25'].map(d => ({ type: 'main', openedAt: at(d), phaseScripts: [{ scripts: [{}] }] })) }] };
  const o = { wars: [war(405)], enWars: [war(405, 0, 'Trinity')] };
  const r = date => fgo({ ...o, hand: [known('ch', 405, { type: 'story-chapter', date })], maps: { 'EN/405': map } });
  assert.equal((await r('2026-12-17')).patches.ch, undefined);
  assert.equal((await r('2026-10-01')).patches.ch.dateEn, '2027-02-25');
});

test('stories that have not started yet wait, and skipped maps never come back', async () => {
  const wars = [war(9210, 5), war(9211, 6), war(502)];
  const events = [event(5, '2027-03-05', 'まだ', [9210]), event(6, '2027-02-01', 'いらない', [9211])];
  const r = await fgo({ wars, events, maps: { 'JP/502': scenes('2030-01-01') }, skip: { wars: { 9211: 'not wanted' } } });
  assert.deepEqual(r.stories, []);
});

test('a new story goes into the newest part', async () => {
  const r = await fgo({ hand: [known('old', 8414), known('older', 1, { part: 'part-1', date: '2016-01-01' })], wars: [war(502)] });
  assert.equal(r.stories[0].part, 'after-time');
});

test('a story released in English gets its date and official name', async () => {
  const r = await fgo({ enWars: [war(8414, 9, 'Old Map')], enEvents: [event(9, '2027-02-20', 'The Old Tale', [8414])] });
  assert.deepEqual(r.patches, { old: { dateEn: '2027-02-20', nameEn: 'The Old Tale' } });
});

test('an English date is only taken once it has arrived, and never replaces one we have', async () => {
  const enWars = [war(8414, 9, 'Old Map')];
  assert.deepEqual((await fgo({ enWars, enEvents: [event(9, '2027-03-20', 'Soon', [8414])] })).patches, {});
  assert.deepEqual((await fgo({ enWars, enEvents: [event(9, '2027-02-20', 'Now', [8414])], hand: [known('old', 8414, { dateEn: '2027-01-01' })] })).patches, {});
  assert.deepEqual((await fgo({ enWars, enEvents: [event(9, '2025-02-20', 'Wrong', [8414])] })).patches, {});
});

test('an English chapter without an event uses its first main quest', async () => {
  const r = await fgo({ hand: [known('ch', 405, { type: 'story-chapter', date: '2025-04-30' })], wars: [war(405)], enWars: [war(405, 0, 'Trinity')], maps: { 'EN/405': scenes('2027-02-25') } });
  assert.deepEqual(r.patches, { ch: { dateEn: '2027-02-25', nameEn: 'Trinity' } });
});

test('stories listed without a map in their source can be linked in the skip file', async () => {
  const r = await fgo({ hand: [known('old', 8414), known('snow', 0, { source: 'https://news.fate-go.jp/x' })], wars: [war(9198, 7)], events: [event(7, '2027-01-01', '雪', [9198])],
    enWars: [war(9198, 9)], enEvents: [event(9, '2027-02-20', 'Snow', [9198])], skip: { storyWars: { snow: 9198 } } });
  assert.deepEqual(r.stories, []);
  assert.equal(r.patches.snow.dateEn, '2027-02-20');
});

test('an automatic story keeps its id and takes the official English title later', async () => {
  const auto = [{ id: 'fgo-war-9210', title: '新', titleJa: '新', type: 'story-event', part: 'after-time', date: '2027-02-10', source: 'https://apps.atlasacademy.io/db/JP/war/9210' }];
  const same = { wars: [war(9210, 5)], events: [event(5, '2027-02-10', '新', [9210])], auto };
  assert.deepEqual((await fgo(same)).stories, auto);
  const r = await fgo({ ...same, enWars: [war(9210, 5)], enEvents: [event(5, '2027-02-28', 'New One', [9210])] });
  assert.deepEqual(r.stories, [{ ...auto[0], title: 'New One', dateEn: '2027-02-28' }]);
});

/* Putting it together */

const empty = { checked: { fgo: '2027-02-22', wiki: '2027-02-22' }, works: [], stories: [], patches: {} };
const story = (n, date = '2027-02-10') => ({ id: `fgo-war-${n}`, title: '新', titleJa: '新', type: 'story-event', part: 'after-time', date, source: 'https://apps.atlasacademy.io/db/JP/war/' + n });
const work = n => ({ id: `wiki-${n}`, title: `Song ${n}`, series: 'related', type: 'song', release: 'released', date: '2027', source: `https://typemoon.fandom.com/wiki/Song_${n}` });

test('a source that is down leaves its entries and its check date alone', () => {
  const before = { ...empty, works: [work(1)], stories: [story(1)], patches: { a: { date: '2027-05-01' }, b: { dateEn: '2027-01-01' } } };
  const next = U.combine(before, { fgo: { stories: [story(1), story(2)], patches: { c: { dateEn: '2027-02-01' } } }, wiki: null }, TODAY);
  assert.deepEqual(next.works, before.works);
  assert.deepEqual(next.stories.map(s => s.id), ['fgo-war-1', 'fgo-war-2']);
  assert.deepEqual(next.patches, { a: { date: '2027-05-01' }, b: { dateEn: '2027-01-01' }, c: { dateEn: '2027-02-01' } });
  assert.deepEqual(next.checked, { fgo: TODAY, wiki: '2027-02-22' });
  assert.throws(() => U.combine(before, { fgo: null, wiki: null }, TODAY), /neither/i);
});

test('too many new entries at once stops the run', () => {
  const many = n => Array.from({ length: n }, (_, i) => work(i + 1));
  assert.equal(U.combine(empty, { fgo: null, wiki: { works: many(25), patches: {} } }, TODAY).works.length, 25);
  assert.throws(() => U.combine(empty, { fgo: null, wiki: { works: many(26), patches: {} } }, TODAY), /26 new/);
  // Entries added in earlier weeks don't count.
  assert.equal(U.combine({ ...empty, works: many(20) }, { fgo: null, wiki: { works: many(40), patches: {} } }, TODAY).works.length, 40);
});

test('damaged or half-empty answers from a source are refused', () => {
  assert.throws(() => U.needList([], 100, 'events'), /events/);
  assert.throws(() => U.needList({ error: 1 }, 1, 'events'), /events/);
  assert.equal(U.needList([1, 2], 2, 'events').length, 2);
});

test('the written file loads back the same, and running again changes only the date', () => {
  const state = { ...empty, works: [work(1)], stories: [story(1)], patches: { a: { date: '2027-05-01' } } };
  const text = U.render(state);
  assert.deepEqual(U.parse(text), state);
  assert.equal(U.render(U.parse(text)), text);
  assert.doesNotMatch(U.render({ ...empty, works: [{ ...work(1), title: '</script>\u2028' }] }), /<\/script>|\u2028/);
});

/* Loading it on the page */

function load(auto, before = () => {}) {
  const box = vm.createContext({});
  vm.runInContext(read('js/catalogue.js'), box);
  before(box.TM);
  box.auto = structuredClone(auto);
  vm.runInContext('TM.auto(auto)', box);
  return box.TM;
}
const text = { en: 'A story about something.', pt: 'Uma história sobre algo.' };
const listed = TM => {
  TM.add([{ id: 'game', title: 'Game', series: 'related', type: 'game', release: 'upcoming', date: '2027-05-01', desc: text, source: 'https://example.com/' },
    { id: 'out', title: 'Out', series: 'related', type: 'game', date: '2020', desc: text, source: 'https://example.com/' }]);
  TM.addStory([{ id: 's1', title: 'My title', type: 'story-event', part: 'after-time', date: '2027-01-01', desc: text, source: 'https://example.com/' },
    { id: 's2', title: 'Later', type: 'story-event', part: 'after-time', date: '2027-02-20', dateEn: '2027-02-21', desc: text, source: 'https://example.com/' }]);
};

test('automatic entries are marked, described in both languages and valid', () => {
  const TM = load({ ...empty, works: [work(1)], stories: [story(1)] }, listed);
  const w = TM.byId.get('wiki-1'), s = TM.story.find(e => e.id === 'fgo-war-1');
  for (const e of [w, s]) {
    assert.equal(e.verified, false);
    assert.equal(e.auto, true);
    assert.match(e.desc.en, /added automatically/i);
    assert.match(e.desc.pt, /automaticamente/i);
  }
  assert.deepEqual(check(TM.entries), []);
  assert.equal(TM.story.map(e => [e.id, e.order, e.index].join(' ')).join(), 's1 0 0,fgo-war-1 1 1,s2 2 2');
  assert.equal(TM.checked.fgo, '2027-02-22');
});

test('entries written by hand always win', () => {
  const TM = load({ ...empty, works: [{ ...work(1), id: 'out' }], stories: [{ ...story(1), id: 's1' }],
    patches: { out: { date: '1999' }, game: { date: '2027-06-10' }, s1: { dateEn: '2027-02-02', nameEn: 'Official' }, s2: { dateEn: '2030-01-01', nameEn: 'Later' }, gone: { date: '2027' } } }, listed);
  assert.equal(TM.entries.length, 2);
  assert.equal(TM.story.length, 2);
  assert.equal(TM.byId.get('out').date, '2020');
  assert.equal(TM.byId.get('game').date, '2027-06-10');
  assert.deepEqual([TM.story[0].title, TM.story[0].dateEn, [...TM.story[0].aliases].join()], ['My title', '2027-02-02', 'Official']);
  assert.deepEqual([TM.story[1].dateEn, TM.story[1].aliases.length], ['2027-02-21', 0]);
});

test('works to come turn released on their day, but only with a full date', () => {
  const add = (TM, id, date) => TM.add([{ id, title: id, series: 'related', type: 'game', release: 'upcoming', date, desc: text, source: 'https://example.com/' }]);
  const TM = load(empty, TM => { add(TM, 'today', TODAY); add(TM, 'tomorrow', '2027-03-02'); add(TM, 'month', '2027-02'); add(TM, 'none', null); });
  TM.settle(TODAY);
  assert.deepEqual(TM.entries.map(e => e.release).join(), 'released,upcoming,upcoming,upcoming');
});

/* The files in the project */

test('the page loads the automatic file last, and it is well formed', () => {
  const scripts = [...read('index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.equal(scripts.at(-2), 'data/auto.js');
  const state = U.parse(read('data/auto.js'));
  assert.deepEqual(Object.keys(state), ['checked', 'works', 'stories', 'patches']);
  assert.match(state.checked.fgo, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(checkStory(), []);
});

test('the footer says when each source was last checked', () => {
  const { checkedText } = globalThis.TM.i18n;
  const show = d => `<${d}>`;
  assert.equal(checkedText({ fgo: '2027-03-01', wiki: '2027-03-01' }, show), globalThis.TM.i18n.t('site.checked', { date: '<2027-03-01>' }));
  const both = checkedText({ fgo: '2027-03-01', wiki: '2027-02-01' }, show);
  assert.match(both, /<2027-03-01>.*<2027-02-01>/);
  assert.equal(checkedText({ fgo: null, wiki: null }, show), '');
  assert.match(read('index.html'), /<footer>[\s\S]*id="checked"[\s\S]*<\/footer>/);
});

test('the skip file only names things that exist, with a reason each', () => {
  const skip = JSON.parse(read('tools/skip.json'));
  assert.match(skip.fgoSince, /^\d{4}-\d\d-\d\d$/);
  for (const [k, why] of [...Object.entries(skip.wars), ...Object.entries(skip.wiki)]) assert.ok(why.length > 5, k);
  for (const id of Object.keys(skip.storyWars)) assert.ok(globalThis.TM.story.some(e => e.id === id), id);
});

test('the job runs every Monday, checks before publishing and uploads only the site', () => {
  assert.ok(existsSync(new URL('.github/workflows/update.yml', root)));
  const yml = read('.github/workflows/update.yml');
  assert.match(yml, /cron: '17 12 \* \* 1'/);
  assert.match(yml, /workflow_dispatch/);
  const order = ['node tools/update.mjs', 'node tools/validate.mjs', 'node --test', 'git push', 'upload-pages-artifact', 'deploy-pages'].map(s => yml.indexOf(s));
  assert.ok(order.every((n, i) => n > 0 && (!i || n > order[i - 1])), order.join());
  assert.match(yml, /cp -r index\.html css js data fonts _site/);
});
