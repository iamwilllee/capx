import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
const { changeLibrary, selected, emptyLibrary } = await import(process.env.BUNDLE);
const read = (name) =>
  JSON.parse(readFileSync(new URL('../../../../skills/capx/assets/' + name + '.capx.json', import.meta.url)));
const quiet = read('x-reader'),
  muse = read('x-gallery');
test('同站多预设、版本替换、停用与移除均可撤销', () => {
  const first = changeLibrary(emptyLibrary, { install: quiet });
  const both = changeLibrary(first, { install: muse });
  assert.equal(both.items.length, 2);
  const updated = changeLibrary(both, { install: { ...quiet, version: '2.0.0' } });
  assert.equal(updated.items.length, 2);
  assert.equal(selected(updated).version, '2.0.0');
  const restored = changeLibrary(updated, 'undo');
  assert.equal(selected(restored), muse);
  assert.equal(restored.items.find((p) => p.id === quiet.id).version, quiet.version);
  for (const action of [{ activate: null }, { remove: muse.id }]) {
    const paused = changeLibrary(both, action);
    assert.equal(selected(paused), undefined);
    assert.equal(selected(changeLibrary(paused, 'undo')), muse);
  }
  assert.equal(selected(changeLibrary(both, { activate: quiet.id })), quiet);
});
test('预设库保留最近十次改动，回滚不创建新的历史', () => {
  let state = emptyLibrary;
  for (let i=0; i<12; i++) state = changeLibrary(state, {install:{...quiet,version:'1.0.'+i}});
  for (let i=0; i<10; i++) state = changeLibrary(state,'undo');
  assert.equal(selected(state).version, '1.0.1');
  assert.equal(changeLibrary(state,'undo'),state);
});

test('版本历史按 ID 独立，忽略字段顺序，恢复旧版后可再切回', () => {
  const install = (s, p) => changeLibrary(s, { install: p });
  let state = install(emptyLibrary, quiet);
  const updated = { ...quiet, layout: { feedWidth: 720 } };
  state = install(state, updated);
  state = install(state, Object.fromEntries(Object.entries(updated).reverse()));
  state = install(state, muse);
  for (let i = 0; i < 12; i++)
    state = install(state, { ...muse, version: '1.1.' + i });
  assert.equal(state.revisions.filter(r => r.preset.id === muse.id).length, 10);
  const prior = state.revisions.filter(r => r.preset.id === quiet.id);
  assert.deepEqual(prior.map(r => r.preset), [quiet]);
  state = install(state, prior[0].preset);
  assert.equal(selected(state), quiet);
  assert.deepEqual(state.revisions[0].preset, updated);
  assert.equal(state.items.find(p => p.id === muse.id).version, '1.1.11');
  assert.equal(changeLibrary(state, 'undo').revisions[0].preset, quiet);
});

test('连续撤销后可重做，新操作会清除重做记录', () => {
  const a=changeLibrary(emptyLibrary,{install:quiet});
  const b=changeLibrary(a,{install:muse});
  const back=changeLibrary(changeLibrary(b,'undo'),'undo');
  assert.equal(selected(back),undefined);
  const next=changeLibrary(back,'redo');
  assert.equal(selected(next),quiet);
  assert.equal(selected(changeLibrary(next,'redo')),muse);
  const fork=changeLibrary(next,{activate:null});
  assert.equal(changeLibrary(fork,'redo'),fork);
});
