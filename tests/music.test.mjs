import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../js/filters.js';
import '../js/store.js';
import '../js/i18n.js';
import '../js/catalogue.js';

const TM = globalThis.TM;
const F = TM.filters;
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
for (const [, file] of html.matchAll(/<script src="(data\/[^"]+)"/g)) await import('../' + file);

const work = (id, o = {}) => ({
  id, index: 0, title: id, titleJa: '', aliases: [], series: 'tsukihime', type: 'manga', official: 'official', release: 'released', date: '2018',
  dateEnd: null, writers: [], artists: [], studios: [], platforms: [], adult: false, english: 'unknown', parent: null, verified: true, ...o,
});
const list = [
  work('comic'), work('drama', { type: 'drama' }), work('song', { type: 'song' }), work('score', { type: 'album' }),
  work('fgo-song', { type: 'song', series: 'fate-grand-order' }),
];
const ids = l => l.map(e => e.id);

test('songs and albums are in the music list and nowhere in the main one', () => {
  assert.deepEqual(ids(F.musicPool(list)), ['song', 'score', 'fgo-song']);
  assert.deepEqual(ids(F.worksPool(list)), ['comic', 'drama']);
});

test('FGO mode keeps the songs of the game', () => {
  assert.deepEqual(ids(F.fgoPool(list, [], { server: 'jp', today: '2026-12-27', headings: [] })), ['fgo-song']);
});

test('every work in the catalogue is in exactly one of the two lists', () => {
  const works = F.worksPool(TM.entries), music = F.musicPool(TM.entries);
  assert.ok(music.length > 200 && works.length > 700);
  assert.deepEqual([...ids(works), ...ids(music)].sort(), ids(TM.entries).sort());
});

test('music mode opens grouped by series, albums before songs', () => {
  const s = F.emptyState('music');
  assert.equal(s.group, 'series');
  const { groups } = F.groupEntries(F.sortEntries(F.musicPool(list), s, {}), s, { series: TM.SERIES });
  assert.deepEqual(groups.map(g => g.key), ['tsukihime', 'fate-grand-order']);
  assert.deepEqual(F.blocks(groups[0].entries, TM.ALL_TYPES).map(b => b.key), ['album', 'song']);
});

test('music mode survives a round trip through the address', () => {
  assert.equal(F.toHash(F.emptyState('music')), 'mode=music');
  const s = { ...F.emptyState('music'), group: 'year', q: 'x', facets: { composer: ['KATE'] } };
  assert.deepEqual(F.fromHash('#' + F.toHash(s)), s);
  assert.deepEqual(F.fromHash('#mode=nonsense'), F.emptyState());
});

test('music mode offers only the filters that say something about music', () => {
  const keys = F.facetKeys('music');
  for (const k of ['series', 'type', 'my', 'score', 'writer', 'artist', 'composer', 'studio', 'release', 'checked']) assert.ok(keys.includes(k), k);
  for (const k of ['part', 'english', 'platform', 'director', 'adult']) assert.ok(!keys.includes(k), k);
  // A filter left out must have nothing to offer, or music would be hidden behind it.
  for (const e of F.musicPool(TM.entries)) {
    assert.ok(!e.adult && !e.platforms.length && !e.directors.length, e.id);
  }
});

test('the page has a button for each mode, and music has its own words', () => {
  assert.deepEqual([...html.matchAll(/data-mode="(\w+)"/g)].map(m => m[1]), Object.keys(F.GROUPS));
  assert.equal(TM.i18n.modeKey('music', 'head.progress'), 'music.head.progress');
  assert.equal(TM.i18n.modeKey('music', 'btn.stats'), 'btn.stats');
  assert.equal(TM.i18n.modeKey('fgo', 'head.progress'), 'fgo.head.progress');
  assert.equal(TM.i18n.modeKey('all', 'head.progress'), 'head.progress');
});
