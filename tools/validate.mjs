// Checks the catalogue. Run with: node tools/validate.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import '../js/catalogue.js';

const root = new URL('../', import.meta.url);
const TM = globalThis.TM;
const listed = [...readFileSync(new URL('index.html', root), 'utf8').matchAll(/src="(data\/[^"]+\.js)"/g)].map(m => m[1]);
for (const f of listed) await import(new URL(f, root));

const FIELDS = ['id', 'title', 'titleJa', 'aliases', 'series', 'type', 'official', 'release', 'date', 'dateEnd', 'writers', 'artists', 'directors',
  'composers', 'studios', 'platforms', 'adult', 'english', 'parent', 'desc', 'source', 'verified', 'index', 'auto'];
const STORY_FIELDS = [...FIELDS, 'part', 'dateEn', 'dateEndEn', 'order'];
const LISTS = ['aliases', 'writers', 'artists', 'directors', 'composers', 'studios', 'platforms'];

function validDate(d) {
  const m = /^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?$/.exec(d);
  if (!m || +m[1] < 1980 || +m[1] > 2035) return false;
  if (!m[2]) return true;
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1)));
  return t.getUTCMonth() === +m[2] - 1 && t.getUTCDate() === +(m[3] || 1);
}

export function check(entries = TM.entries, fields = FIELDS, types = TM.TYPES) {
  const problems = [];
  const byId = new Map();
  for (const e of entries) {
    const bad = text => problems.push(`${e.id || e.title}: ${text}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.id || '')) bad('id must be lower-case words joined by hyphens');
    if (byId.has(e.id)) bad('id is used twice');
    byId.set(e.id, e);
    for (const k of Object.keys(e)) if (!fields.includes(k) && !k.startsWith('_')) bad(`unknown field "${k}"`);
    if (!e.title || e.title !== e.title.trim()) bad('title is empty or has stray spaces');
    for (const [k, allowed] of [['series', TM.SERIES], ['type', types], ['official', TM.OFFICIAL], ['release', TM.RELEASE], ['english', TM.ENGLISH]]) {
      if (!allowed.includes(e[k])) bad(`${k} "${e[k]}" is not allowed`);
    }
    for (const k of LISTS) {
      if (!Array.isArray(e[k])) { bad(`${k} must be a list`); continue; }
      if (new Set(e[k]).size !== e[k].length) bad(`${k} repeats a value`);
      for (const v of e[k]) if (typeof v !== 'string' || !v || v !== v.trim() || /[{}|]|undefined/.test(v)) bad(`${k} has a bad value "${v}"`);
    }
    for (const k of ['date', 'dateEnd']) if (e[k] !== null && !validDate(e[k])) bad(`${k} "${e[k]}" is not a date`);
    if (e.date && e.dateEnd && e.dateEnd < e.date.slice(0, e.dateEnd.length)) bad('ends before it starts');
    for (const l of ['en', 'pt']) {
      const d = e.desc && e.desc[l];
      if (!d || d.length < 10 || d.length > 330 || !/[.!?]$/.test(d)) bad(`description (${l}) is missing or has an odd length or ending`);
      else if (/[{}@]|undefined|\[\[| {2}/.test(d)) bad(`description (${l}) has leftovers`);
    }
    if (/[{}]|\[\[|'''/.test(e.title + e.titleJa)) bad('title has leftovers');
    if (e.source ? !/^https:\/\/\S+$/.test(e.source) : e.verified) bad('needs a source, or verified: false');
  }
  for (const e of entries) {
    const seen = new Set([e.id]);
    for (let p = e.parent; p; p = byId.get(p)?.parent) {
      if (!byId.has(p)) { problems.push(`${e.id}: parent "${p}" does not exist`); break; }
      if (seen.has(p)) { problems.push(`${e.id}: is its own ancestor`); break; }
      seen.add(p);
    }
  }
  return problems;
}

// FGO's chapters and events: the checks above, plus the part, the English dates and the order.
export function checkStory(story = TM.story) {
  const problems = check(story, STORY_FIELDS, TM.STORY_TYPES);
  const parts = TM.FGO_PARTS.filter(p => p !== 'other');
  let last = '';
  for (const e of story) {
    const bad = text => problems.push(`${e.id}: ${text}`);
    if (TM.byId.has(e.id)) bad('id is already a work in the main list');
    if (!parts.includes(e.part)) bad(`part "${e.part}" is not allowed`);
    for (const k of ['dateEn', 'dateEndEn']) if (e[k] !== null && !validDate(e[k])) bad(`${k} "${e[k]}" is not a date`);
    if (e.dateEndEn && !(e.dateEn && e.dateEndEn >= e.dateEn)) bad('ends before it starts in English');
    if (!e.date || e.date.length !== 10) { bad('needs a full Japanese date'); continue; }
    if (e.dateEn && e.dateEn < e.date) bad('is out in English before Japan');
    if (e.date < last) bad('is out of order, the list follows the Japanese release');
    last = e.date;
  }
  return problems;
}

export const files = { listed, onDisk: readdirSync(new URL('data/', root)).filter(f => f.endsWith('.js')).map(f => 'data/' + f) };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = [...check(), ...checkStory()];
  for (const f of files.onDisk) if (!files.listed.includes(f)) problems.push(`${f} is not loaded by index.html`);
  console.log(TM.SERIES.map(s => `${s}: ${TM.entries.filter(e => e.series === s).length}`).join('\n'));
  console.log(`${TM.entries.length} entries (${TM.entries.filter(e => e.auto).length} automatic), ${TM.entries.filter(e => !e.verified).length} need checking, ${TM.entries.filter(e => !e.date).length} have no date`);
  const count = (part, type) => TM.story.filter(e => e.part === part && e.type === type).length;
  console.log('FGO mode: ' + TM.FGO_PARTS.filter(p => p !== 'other').map(p => `${p} ${count(p, 'story-chapter')} chapters + ${count(p, 'story-event')} events`).join(', '));
  if (problems.length) { console.error(problems.join('\n') + `\n${problems.length} problems`); process.exitCode = 1; } else console.log('No problems found');
}
