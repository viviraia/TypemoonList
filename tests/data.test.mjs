import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/i18n.js';
import '../js/filters.js';
import { check, checkStory, files } from '../tools/validate.mjs';

const TM = globalThis.TM;

test('the catalogue passes every check', () => {
  assert.deepEqual(check(), []);
  assert.deepEqual([...files.onDisk].sort(), [...files.listed].sort());
  assert.ok(TM.entries.length > 600);
});

test('the checks notice broken entries', () => {
  const good = { ...TM.entries[0] };
  const broken = [{ ...good, id: 'a' }, { ...good, id: 'a', type: 'opera' }, { ...good, id: 'b', date: '2004-02-31' },
    { ...good, id: 'c', parent: 'nobody' }, { ...good, id: 'd', source: '' }, { ...good, id: 'e', desc: { en: good.desc.en } }];
  const found = check(broken).join('\n');
  for (const text of ['used twice', 'opera', 'not a date', 'nobody', 'needs a source', 'description (pt)']) assert.match(found, new RegExp(text.replace(/[()]/g, '\\$&')));
});

test('the FGO stories pass every check', () => {
  assert.deepEqual(checkStory(), []);
  assert.ok(TM.story.filter(e => e.type === 'story-chapter').length >= 30);
  assert.ok(TM.story.filter(e => e.type === 'story-event').length >= 100);
  for (const p of TM.FGO_PARTS.filter(p => p !== 'other')) assert.ok(TM.story.some(e => e.part === p && e.type === 'story-chapter'), p);
});

test('the story checks notice broken entries', () => {
  const good = { ...TM.story[0] };
  const broken = [{ ...good, id: 'a' }, { ...good, id: 'a', type: 'manga' }, { ...good, id: 'b', part: 'part-9' }, { ...good, id: 'c', dateEn: '2017-02-31' },
    { ...good, id: 'd', dateEn: '2017-06-25', dateEndEn: '2017-06-01' }, { ...good, id: 'fate-grand-order' }, { ...good, id: 'e', dateEn: '2014-01-01' },
    { ...good, id: 'f', date: null }, { ...good, id: 'g', source: '' }, { ...good, id: 'h', date: '2010-01-01' }];
  const found = checkStory(broken).join('\n');
  for (const text of ['used twice', 'type "manga"', 'part "part-9"', 'dateEn "2017-02-31" is not a date', 'ends before it starts in English', 'already a work',
    'out in English before Japan', 'needs a full Japanese date', 'needs a source', 'out of order']) assert.ok(found.includes(text), text);
});

test('the stories leave the main list alone', () => {
  // Works the Monday job adds are not counted here.
  assert.equal(TM.entries.filter(e => !e.auto).length, 993);
  assert.ok(TM.entries.every(e => TM.TYPES.includes(e.type)));
  assert.ok(TM.story.every(e => !TM.byId.has(e.id)));
  for (const id of TM.FGO_HEADINGS) assert.ok(TM.byId.has(id), id);
});

test('Information Vol. 1 is another name for information R-cadia, not a second work', () => {
  const found = TM.filters.apply(TM.entries, { ...TM.filters.emptyState(), q: 'Information Vol. 1' }, {});
  assert.deepEqual(found.filter(e => !e.auto).map(e => e.id), ['information-r-cadia']);
});

test('both languages have the same interface text', () => {
  const { en, pt } = TM.i18n.text;
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  const holes = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(en)) assert.equal(holes(pt[k]), holes(en[k]), k);
  const wanted = [...TM.SERIES.map(v => 'series.' + v), ...TM.ALL_TYPES.map(v => 'type.' + v), ...TM.FGO_PARTS.map(v => 'partName.' + v), ...TM.OFFICIAL.map(v => 'official.' + v),
    ...TM.RELEASE.map(v => 'release.' + v), ...TM.ENGLISH.map(v => 'english.' + v), ...TM.filters.FACET_KEYS.map(v => 'facet.' + v)];
  for (const k of wanted) assert.ok(en[k], `missing text ${k}`);
});

// Every title from the handwritten notebook, as [words to search for, series or null].
const NOTEBOOK = `Carnival Phantasm;Take-Moon;All Around TYPE-MOON manga;All Around TYPE-MOON drama;Stardust Operetta;10th Anniversary Phantasm;10th Anniversary Drama CD
Chibi Chuki;Back Alley Satsuki;Streaming Servants;Tmitter;Hana no Miyako;Hana no Miyako Legends;Girls Work;World Conquest Zvezda Plot;Zvezda Plot manga;Katatsuki Kouhon
428;Canaan anime;Canaan manga;Canaan Sfill;Canaan light novel;Yuusha-bu Tadaima Katsudouchuu;Seena;Koori no Hana;Mahoutsukai no Yoru manuscript;Information Vol 1;Hunting Demons
Angel Voice;Clowick Canaan-vail;Notes;The Maid-san is a Witch;Valkyria;Lucky Maid-S;You-God;Information R-Capia;Tsuki no Sango;Tsuki no Sango manga;DDD;Room of the April Witch;Fire Girl
Starlit Marmalade drama;Starlit Marmalade manga;Hibichika Time;Ahnenerbe DJ;Clock Tower 2015;Mahoutsukai no Yoru;Adventure of First Love;Morning Scenery;Mahoutsukai no Yoru film
Melty Blood Official Strategy;Mahoutsukai no Yoru novel;Mahoutsukai no Yoru manga;Witch Records;Nursery Rhyme;Witchcraft
Melty Blood Re-ACT;Act Cadenza;Actress Again;Melty Blood manga;Melty Blood Act 2;Melty Blood X;Rojiura Nightmare;Rojiura Pyramid Night;Rojiura Doumei;Ladies in the Water;Type Lumina;Twi-Lumina
Tsukihime Tsushin 1;Tsukihime Tsushin 2;Tsukihime Tsushin 3;Tsukihime Tsushin 4;Tsukihime Hiyori Hisui;Tsukihime Hiyori Talk;Tsukihime Hiyori Akiha;Tsukihime Hiyori Dates;Colorful Moon Tsukihime
Tsukihime 2;Talk;Prelude;Plus Period;Kagetsu Tohya;Twilight Grass Moon;Ten Nights of Dream;Good Luck Ciel-sensei;A Story for the Evening;Crimson Moon;Red Demon God;Nanako-chan SOS;Imogirisou;Flower of Thanatos;Festivals;Drinking Dreaming Moon
Lunar Legend Tsukihime;Lunar Legend Tsukihime prologue;tale;Lunar Legend Tsukihime manga;Remake Arcueid;Remake Ciel;Tsukihime trial preview;Kurohon;Shirohon;Dokuhon;Clair de Lune
Arcueid route;Ciel route;Akiha route;Hisui route;Kohaku route;Eclipse;Plus-Disc;Alliance of Illusionary Eyes
1/Overlooking View;2/Murder Speculation Part 1;3/Remaining Sense of Pain;4/The Hollow Shrine;Intermission;5/Paradox Spiral Upper;5/Paradox Spiral Lower;6/Oblivion Recorder;Intermission Boundary Formula;7/Murder Speculation Part 2;Epilogue Boundary Formula;Kara no Kyoukai Future Gospel;Garden of Oblivion
Kara no Kyoukai manga;Future Gospel manga part 1;Future Gospel manga part 2;Future Gospel manga part 3;Movie 1;Movie 2;Movie 3;Movie 4;Movie 5;Movie 6;Kara no Kyoukai Remix;Movie 7;Movie 8;Movie 9;Extra Chorus;manner movies;Fukan Fuukei;Shuumatsu Rokuon;Garden of Listeners part 1 9;Garden of Listeners part 2 9`
  .split(/[;\n]/);

test('every notebook title has an entry', () => {
  const state = q => ({ ...TM.filters.emptyState(), q });
  const missing = NOTEBOOK.filter(q => !TM.filters.apply(TM.entries.map(e => ({ ...e, title: `${e.title} ${e.type}` })), state(q), {}).length);
  assert.deepEqual(missing, []);
  assert.ok(TM.byId.has('takeuchi-f'));
});
