import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/filters.js';
import '../js/moon.js';
import '../js/store.js';
import '../js/catalogue.js';

const TM = globalThis.TM;
const F = TM.filters;
const TODAY = '2026-12-24';

// A few sample stories and works, separate from the real data.
const work = (id, o = {}) => ({
  id, index: 0, title: id, titleJa: '', aliases: [], series: 'fate-grand-order', type: 'manga', official: 'official', release: 'released', date: '2018',
  dateEnd: null, writers: [], artists: [], studios: [], platforms: [], adult: false, english: 'unknown', parent: null, verified: true, ...o,
});
const story = (id, order, o = {}) => ({ ...work(id), index: order, order, type: 'story-chapter', part: 'part-1', date: '2015-07-30', dateEn: '2017-06-25', dateEndEn: null, ...o });
const works = [
  work('fate-grand-order', { type: 'game' }),
  work('fgo-part-1-observer-on-timeless-temple', { type: 'game', parent: 'fate-grand-order' }),
  work('comic', { parent: 'fate-grand-order' }),
  work('comic-2', { parent: 'comic' }),
  work('tsuki', { series: 'tsukihime' }),
];
const stories = [
  story('septem', 1),
  story('orleans', 0),
  story('party', 2, { type: 'story-event', date: '2015-10-21', dateEn: '2017-10-17' }),
  story('late', 3, { part: 'part-2', date: '2025-12-20', dateEn: null }),
  story('late-2', 4, { part: 'part-2', date: '2026-01-07', dateEn: '2027-02-01' }),
  story('future', 5, { part: 'part-2', date: '2027-01-01', dateEn: null }),
];
const pool = server => F.fgoPool(works, stories, { server, today: TODAY, headings: TM.FGO_HEADINGS });
const find = (list, id) => list.find(e => e.id === id);
const ids = list => list.map(e => e.id);

test('FGO mode holds the stories and the FGO works, but not the game or its parts', () => {
  assert.deepEqual(ids(pool('jp')).sort(), ['comic', 'comic-2', 'future', 'late', 'late-2', 'orleans', 'party', 'septem']);
  assert.equal(find(pool('jp'), 'comic').part, 'other');
});

test('a work under the game stands alone, and one under another work stays there', () => {
  assert.equal(find(pool('jp'), 'comic').parent, null);
  assert.equal(find(pool('jp'), 'comic-2').parent, 'comic');
});

test('the main list is left untouched', () => {
  const before = JSON.stringify([works, stories]);
  pool('en');
  assert.equal(JSON.stringify([works, stories]), before);
});

test('the Japanese release counts everything out in Japan', () => {
  assert.equal(find(pool('jp'), 'late').release, 'released');
  assert.equal(find(pool('jp'), 'future').release, 'upcoming');
  assert.deepEqual(F.completion(pool('jp'), {}), { done: 0, total: 7, share: 0 });
});

test('the English release uses English dates and leaves out what is not there yet', () => {
  const en = pool('en');
  assert.equal(find(en, 'orleans').date, '2017-06-25');
  for (const id of ['late', 'late-2', 'future']) {
    assert.equal(find(en, id).release, 'upcoming');
    assert.equal(find(en, id).waiting, true);
  }
  assert.equal(find(en, 'late').date, null);
  assert.equal(find(en, 'late').dateJp, '2025-12-20');
  assert.equal(F.completion(en, {}).total, 5);
});

test('a story ticked before it reaches English still counts', () => {
  assert.deepEqual(F.completion(pool('en'), { late: { status: 'done' } }), { done: 1, total: 6, share: 1 / 6 });
});

test('works other than stories keep their own dates on the English release', () => {
  assert.equal(find(pool('en'), 'comic').date, '2018');
  assert.equal(find(pool('en'), 'comic').release, 'released');
});

test('stories released the same day, or still waiting, keep the story order', () => {
  const s = F.emptyState('fgo');
  assert.deepEqual(ids(F.sortEntries(pool('jp').filter(e => e.order !== undefined), s, {})), ['orleans', 'septem', 'party', 'late', 'late-2', 'future']);
  assert.deepEqual(ids(F.sortEntries(pool('en').filter(e => e.waiting && !e.date), s, {})), ['late', 'future']);
});

test('grouping by part follows the order of the parts, chapters before events', () => {
  const s = F.emptyState('fgo');
  const { groups } = F.groupEntries(F.sortEntries(pool('jp'), s, {}), s, { part: TM.FGO_PARTS });
  assert.deepEqual(groups.map(g => g.key), ['part-1', 'part-2', 'other']);
  assert.deepEqual(F.blocks(groups[0].entries, TM.ALL_TYPES).map(b => [b.key, ids(b.entries)]),
    [['story-chapter', ['orleans', 'septem']], ['story-event', ['party']]]);
});

test('stories waiting for English get their own group when grouped by year', () => {
  const s = { ...F.emptyState('fgo'), group: 'year' };
  const keys = F.groupEntries(F.sortEntries(pool('en'), s, {}), s, {}).groups.map(g => g.key);
  assert.deepEqual(keys, ['2017', '2018', '2027', 'waiting']);
});

test('the part filter narrows the list', () => {
  const s = { ...F.emptyState('fgo'), facets: { part: ['part-2'] } };
  assert.deepEqual(ids(F.apply(pool('jp'), s, {})), ['late', 'late-2', 'future']);
});

test('the next chapter is the first one out and not finished or dropped, never an event', () => {
  assert.equal(F.nextChapter(pool('jp'), {}).id, 'orleans');
  assert.equal(F.nextChapter(pool('jp'), { orleans: { status: 'done' }, septem: { status: 'dropped' } }).id, 'late');
  assert.equal(F.nextChapter(pool('en'), { orleans: { status: 'done' }, septem: { status: 'done' } }), null);
});

test('a part is complete only once all its chapters are done, even ones not out in English', () => {
  const p = { orleans: { status: 'done' }, septem: { status: 'done' }, late: { status: 'done' } };
  assert.equal(F.partComplete(pool('jp'), 'part-1', p), true);
  assert.equal(F.partComplete(pool('en'), 'part-2', p), false);
  assert.equal(F.partComplete(pool('jp'), 'after-time', p), false);
});

test('the mode survives a round trip through the address', () => {
  assert.deepEqual(F.fromHash('#mode=fgo'), F.emptyState('fgo'));
  assert.equal(F.emptyState('fgo').group, 'part');
  assert.equal(F.emptyState().group, 'year');
  assert.equal(F.toHash(F.emptyState('fgo')), 'mode=fgo');
  assert.equal(F.toHash(F.emptyState()), '');
  const s = { ...F.emptyState('fgo'), group: 'year', q: 'x', facets: { part: ['part-2'] } };
  assert.deepEqual(F.fromHash('#' + F.toHash(s)), s);
});

test('each mode ignores groupings and filters that only the other one has', () => {
  assert.deepEqual(F.fromHash('#group=part&part=part-1'), F.emptyState());
  assert.deepEqual(F.fromHash('#mode=fgo&group=series&series=tsukihime'), F.emptyState('fgo'));
  assert.ok(!F.facetKeys('all').includes('part') && F.facetKeys('all').includes('series'));
  assert.ok(F.facetKeys('fgo').includes('part') && !F.facetKeys('fgo').includes('series'));
});

test('the ring has one arc per part, lit by its share', () => {
  const arcs = TM.moon.ringArcs([0, 0.5, 1], 100);
  assert.equal(arcs.length, 3);
  assert.equal(arcs[0].lit, '');
  assert.notEqual(arcs[1].lit, arcs[1].track);
  assert.equal(arcs[2].lit, arcs[2].track);
  for (const a of arcs) assert.match(a.track, /^M-?[\d.]+ -?[\d.]+A100 100 0 0 1 -?[\d.]+ -?[\d.]+$/);
});

test('progress saved before FGO mode existed loads unchanged', () => {
  const old = JSON.stringify({ version: 1, items: { 'fate-grand-order': { status: 'done', score: 9 }, comic: { note: 'hi' } } });
  const make = text => TM.store.createStore({ getItem: () => text, setItem() {} });
  const s = make(old);
  assert.equal(s.count(), 2);
  s.update('fgo-orleans', { status: 'done' });
  const other = make(null);
  assert.equal(other.importText(s.exportText()), 3);
  assert.deepEqual(other.all(), { ...JSON.parse(old).items, 'fgo-orleans': { status: 'done' } });
});
