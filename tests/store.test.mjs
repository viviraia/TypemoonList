import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/store.js';

const { createStore, KEY } = globalThis.TM.store;
const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)) };
};

test('progress is saved and read back', () => {
  const mem = memory();
  createStore(mem).update('kagetsu', { status: 'done', score: 9, note: 'ótimo', finished: '2026-01-02' });
  assert.deepEqual(createStore(mem).get('kagetsu'), { status: 'done', score: 9, note: 'ótimo', finished: '2026-01-02' });
});

test('clearing every field removes the record', () => {
  const s = createStore(memory());
  s.update('a', { status: 'done' });
  s.update('a', { status: 'none' });
  assert.equal(s.count(), 0);
});

test('a score of zero is kept, and bad scores are dropped', () => {
  const s = createStore(memory());
  s.update('a', { score: 0 });
  assert.equal(s.get('a').score, 0);
  s.update('b', { score: 99 });
  assert.equal(s.count(), 1);
  s.update('c', { score: '7.4' });
  assert.equal(s.get('c').score, 7.5);
});

test('damaged data is set aside, not lost', () => {
  const mem = memory({ [KEY]: '{oops' });
  const problems = [];
  const s = createStore(mem, p => problems.push(p));
  assert.equal(s.count(), 0);
  assert.deepEqual(problems, ['damaged']);
  assert.equal(mem.m.get(KEY + '.damaged'), '{oops');
});

test('a full or blocked storage is reported', () => {
  const problems = [];
  const s = createStore({ getItem: () => null, setItem() { throw new Error('quota'); } }, p => problems.push(p));
  assert.equal(s.update('a', { status: 'done' }), false);
  assert.deepEqual(problems, ['save']);
});

test('export then import restores progress and keeps other records', () => {
  const a = createStore(memory());
  a.updateMany(['x', 'y'], { status: 'done' });
  const b = createStore(memory());
  b.update('z', { status: 'planned' });
  assert.equal(b.importText(a.exportText()), 2);
  assert.equal(b.count(), 3);
});

test('importing something else fails without touching progress', () => {
  const s = createStore(memory());
  s.update('a', { status: 'done' });
  assert.throws(() => s.importText('{"items":{}}'));
  assert.throws(() => s.importText('nonsense'));
  assert.equal(s.count(), 1);
});

test('ids that match built-in object names are not confused with records', () => {
  assert.deepEqual(createStore(memory()).get('constructor'), {});
});
