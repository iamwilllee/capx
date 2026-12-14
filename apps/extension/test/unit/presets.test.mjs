import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
const { changeLibrary, selected, emptyLibrary } = await import(process.env.BUNDLE);
const read = (name) =>
  JSON.parse(readFileSync(new URL('../../../../skills/capx/assets/' + name + '.capx.json', import.meta.url)));
const free = read('x-free'),
  premium = read('x-premium');
test('同站多预设、版本替换、停用与移除均可撤销', () => {
  const first = changeLibrary(emptyLibrary, { install: free });
  const both = changeLibrary(first, { install: premium });
  assert.equal(both.items.length, 2);
  const updated = changeLibrary(both, { install: { ...free, version: '2.0.0' } });
  assert.equal(updated.items.length, 2);
  assert.equal(selected(updated).version, '2.0.0');
  const restored = changeLibrary(updated, 'undo');
  assert.equal(selected(restored), premium);
  assert.equal(restored.items.find((p) => p.id === free.id).version, free.version);
  for (const action of [{ activate: null }, { remove: premium.id }]) {
    const paused = changeLibrary(both, action);
    assert.equal(selected(paused), undefined);
    assert.equal(selected(changeLibrary(paused, 'undo')), premium);
  }
  assert.equal(selected(changeLibrary(both, { activate: free.id })), free);
});
test('预设库保留最近十次改动，回滚不创建新的历史', () => {
  let state = emptyLibrary;
  for (let i=0; i<12; i++) state = changeLibrary(state, {install:{...free,version:'1.0.'+i}});
  for (let i=0; i<10; i++) state = changeLibrary(state,'undo');
  assert.equal(selected(state).version, '1.0.1');
  assert.equal(changeLibrary(state,'undo'),state);
});

test('版本历史按 ID 独立，忽略字段顺序，恢复旧版后可再切回', () => {
  const install = (s, p) => changeLibrary(s, { install: p });
  let state = install(emptyLibrary, free);
  const updated = { ...free, layout: { feedWidth: 720 } };
  state = install(state, updated);
  state = install(state, Object.fromEntries(Object.entries(updated).reverse()));
  state = install(state, premium);
  for (let i = 0; i < 12; i++)
    state = install(state, { ...premium, version: '1.1.' + i });
  assert.equal(state.revisions.filter(r => r.preset.id === premium.id).length, 10);
  const prior = state.revisions.filter(r => r.preset.id === free.id);
  assert.deepEqual(prior.map(r => r.preset), [free]);
  state = install(state, prior[0].preset);
  assert.equal(selected(state), free);
  assert.deepEqual(state.revisions[0].preset, updated);
  assert.equal(state.items.find(p => p.id === premium.id).version, '1.1.11');
  assert.equal(changeLibrary(state, 'undo').revisions[0].preset, free);
});
