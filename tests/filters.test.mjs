import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/filters.js';
import '../js/moon.js';

const F = globalThis.TM.filters;
const make = (id, o = {}) => ({
  id, index: 0, title: id, titleJa: '', aliases: [], series: 's1', type: 'novel', official: 'official', release: 'released',
  date: null, writers: [], artists: [], studios: [], platforms: [], adult: false, english: 'unknown', parent: null, verified: true, ...o,
});
const list = [
  make('a', { title: 'Réalta Nua', date: '2007-04-19', type: 'game', writers: ['Nasu'], series: 's2' }),
  make('b', { title: 'Beta', titleJa: '月姫', date: '2007', writers: ['Nasu', 'Sanda'] }),
  make('c', { title: 'Gamma ☆ Illya', date: null, writers: ['Sanda'] }),
  make('d', { title: 'Delta', date: '2004-01', type: 'game', release: 'upcoming' }),
];
const state = o => ({ ...F.emptyState(), ...o });
const ids = l => l.map(e => e.id).join('');

test('search ignores accents, case and symbols, and reads Japanese titles', () => {
  assert.equal(ids(F.apply(list, state({ q: 'REALTA' }), {})), 'a');
  assert.equal(ids(F.apply(list, state({ q: 'gamma illya' }), {})), 'c');
  assert.equal(ids(F.apply(list, state({ q: '月姫' }), {})), 'b');
  assert.equal(ids(F.apply(list, state({ q: 'sanda beta' }), {})), 'b');
});

test('values in one filter widen the result, separate filters narrow it', () => {
  assert.equal(ids(F.apply(list, state({ facets: { writer: ['Nasu', 'Sanda'] } }), {})), 'abc');
  assert.equal(ids(F.apply(list, state({ facets: { writer: ['Nasu'], type: ['novel'] } }), {})), 'b');
});

test('year range leaves out works with no date', () => {
  assert.equal(ids(F.apply(list, state({ from: 2005 }), {})), 'ab');
  assert.equal(ids(F.apply(list, state({ to: 2004 }), {})), 'd');
});

test('own status and score can be filtered', () => {
  const p = { a: { status: 'done', score: 7.5 } };
  assert.equal(ids(F.apply(list, state({ facets: { my: ['done'] } }), p)), 'a');
  assert.equal(ids(F.apply(list, state({ facets: { score: ['7'] } }), p)), 'a');
  assert.equal(ids(F.apply(list, state({ facets: { score: ['none'] } }), p)), 'bcd');
});

test('option counts ignore their own filter but respect the others', () => {
  const c = F.facetCounts(list, state({ facets: { type: ['game'] } }), {});
  assert.equal(c.type.get('novel'), 2);
  assert.equal(c.writer.get('Nasu'), 1);
  assert.equal(c.writer.has('Sanda'), false);
});

test('a chosen option stays listed even when nothing matches', () => {
  const c = F.facetCounts(list, state({ q: 'delta', facets: { writer: ['Sanda'] } }), {});
  assert.equal(c.writer.get('Sanda'), 0);
});

test('date sorting copes with partial dates and keeps unknown dates last both ways', () => {
  assert.equal(ids(F.sortEntries(list, state(), {})), 'dbac');
  assert.equal(ids(F.sortEntries(list, state({ dir: 'desc' }), {})), 'abdc');
});

test('score sorting keeps unscored works last', () => {
  const p = { b: { score: 3 }, d: { score: 9 } };
  assert.equal(ids(F.sortEntries(list, state({ sort: 'score', dir: 'desc' }), p)).slice(0, 2), 'db');
});

test('parts nest under a parent in the results and stand alone otherwise', () => {
  const parent = make('p', { date: '2000', index: 0 });
  const k2 = make('k2', { parent: 'p', date: '2000', index: 2 });
  const k1 = make('k1', { parent: 'p', date: '2000', index: 1 });
  const both = F.groupEntries([k2, parent, k1], state());
  assert.equal(ids(both.groups[0].entries), 'p');
  assert.deepEqual(both.children.get('p').map(e => e.id), ['k1', 'k2']);
  assert.equal(ids(F.groupEntries([k2], state()).groups[0].entries), 'k2');
});

test('year groups run in order with unknown last', () => {
  const s = state();
  assert.deepEqual(F.groupEntries(F.sortEntries(list, s, {}), s).groups.map(x => x.key), ['2004', '2007', 'unknown']);
});

test('works not yet released do not count towards the total', () => {
  assert.deepEqual(F.completion(list, { a: { status: 'done' } }), { done: 1, total: 3, share: 1 / 3 });
  assert.equal(F.completion([], {}).share, 0);
});

test('filters survive a round trip through the address', () => {
  const s = state({ q: 'moon & sun', from: 2004, dir: 'desc', group: 'type', facets: { writer: ['A, B', 'C'] } });
  assert.deepEqual(F.fromHash('#' + F.toHash(s)), s);
  assert.deepEqual(F.fromHash('#sort=evil&from=abc'), F.emptyState());
});

test('moon outline: new, half and full', () => {
  const { litPath } = globalThis.TM.moon;
  assert.match(litPath(0, 10), /A10\.000 10 0 0 0/);
  assert.match(litPath(0.5, 10), /A0\.000/);
  assert.match(litPath(1, 10), /A10\.000 10 0 0 1/);
  assert.equal(litPath(5, 10), litPath(1, 10));
});

test('an excluded value hides every work that has it, even next to an included one', () => {
  assert.equal(ids(F.apply(list, state({ not: { writer: ['Sanda'] } }), {})), 'ad');
  assert.equal(ids(F.apply(list, state({ facets: { writer: ['Nasu'] }, not: { writer: ['Sanda'] } }), {})), 'a');
  assert.equal(ids(F.apply(list, state({ not: { type: ['game'], writer: ['Nasu'] } }), {})), 'c');
  assert.equal(ids(F.apply(list, state({ not: { my: ['done'] } }), { a: { status: 'done' } })), 'bcd');
});

test('counts leave out excluded works, and an excluded option shows how many it hides', () => {
  const counts = F.facetCounts(list, state({ not: { writer: ['Sanda'] } }), {});
  assert.equal(counts.writer.get('Sanda'), 2);
  assert.equal(counts.writer.get('Nasu'), 1);
  assert.equal(counts.type.get('novel'), undefined);
  assert.equal(counts.type.get('game'), 2);
  assert.equal(F.facetCounts(list, state({ not: { writer: ['Nobody'] } }), {}).writer.get('Nobody'), 0);
});

test('a value is included or excluded, never both, and choosing it again clears it', () => {
  const start = state();
  const inc = F.toggle(start, 'facets', 'type', 'game');
  assert.deepEqual([inc.facets, inc.not], [{ type: ['game'] }, {}]);
  const exc = F.toggle(inc, 'not', 'type', 'game');
  assert.deepEqual([exc.facets, exc.not], [{}, { type: ['game'] }]);
  assert.deepEqual(F.toggle(exc, 'not', 'type', 'game'), start);
  assert.deepEqual(F.toggle(exc, 'not', 'type', 'novel').not, { type: ['game', 'novel'] });
  assert.deepEqual(start, state());
});

test('excluded values survive a round trip through the address', () => {
  const s = state({ facets: { type: ['novel'] }, not: { type: ['game'], writer: ['A & B', 'Nasu'] } });
  assert.deepEqual(F.fromHash('#' + F.toHash(s)), s);
  assert.deepEqual(F.fromHash('#type=game&not-type=game&not-part=part-1'), state({ facets: { type: ['game'] } }));
});
