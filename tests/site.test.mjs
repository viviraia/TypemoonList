import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import '../js/store.js';
import '../js/i18n.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const TM = globalThis.TM;

test('opening the page contacts no other site', () => {
  const html = read('index.html');
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)\b[^>]*?(?:href|src)="([^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('data:'));
  assert.ok(loaded.includes('css/style.css'));
  for (const u of loaded) {
    assert.doesNotMatch(u, /^(https?:)?\/\//, u);
    assert.ok(existsSync(new URL(u, root)), `${u} is missing`);
  }
  for (const f of loaded.filter(u => u.endsWith('.css'))) assert.doesNotMatch(read(f), /https?:|@import/, f);
});

test('every font file is there, with its licence', () => {
  const css = read('fonts/fonts.css');
  const files = [...css.matchAll(/url\("([^"]+)"\)/g)].map(m => m[1]);
  assert.equal(files.length, 5);
  for (const f of files) assert.equal(readFileSync(new URL('fonts/' + f, root)).subarray(0, 4).toString(), 'wOFF', f);
  for (const name of ['shippori-mincho', 'zen-kaku-gothic-new']) assert.match(read(`fonts/OFL-${name}.txt`), /SIL Open Font License/);
});

test('the local server sends the fonts', async () => {
  const server = spawn(process.execPath, [new URL('tools/serve.mjs', root).pathname.replace(/^\/(\w:)/, '$1'), '8139']);
  try {
    await new Promise((ok, no) => { server.stdout.once('data', ok); server.once('exit', no); });
    const res = await fetch('http://127.0.0.1:8139/fonts/shippori-mincho-500.woff');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'font/woff');
  } finally { server.kill(); }
});

test('only Safari is warned that it can delete progress', () => {
  const { mayExpire } = TM.store;
  assert.equal(mayExpire({ vendor: 'Apple Computer, Inc.' }), true);
  assert.equal(mayExpire({ vendor: 'Google Inc.' }), false);
  assert.equal(mayExpire({ vendor: '' }), false);
  assert.equal(mayExpire({}), false);
  // Opened from the home screen, the page keeps its own storage and isn't affected.
  assert.equal(mayExpire({ vendor: 'Apple Computer, Inc.', standalone: true }), false);
});

test('the warning and the backup panel say it in both languages', () => {
  for (const lang of ['en', 'pt']) {
    for (const k of ['safari.warn', 'data.text']) assert.match(TM.i18n.text[lang][k], /Safari/, `${lang} ${k}`);
    assert.ok(TM.i18n.text[lang]['safari.ok']);
  }
});
