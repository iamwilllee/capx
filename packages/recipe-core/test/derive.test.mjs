import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { derive } from '../../../skills/capx/scripts/derive.mjs';
import { parsePreset } from '../src/preset.ts';

const read = (path) => JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'));
const quiet = read('skills/capx/assets/x-reader.capx.json');
const patch = read('recipes/x-gallery.derive.json');
const muse = read('skills/capx/assets/x-gallery.capx.json');

test('X Muse is the standalone result of extending X Quiet', () => {
  assert.deepEqual(derive(quiet, patch), muse, 'Run pnpm recipes:build after editing the parent or patch');
  assert.equal(quiet.reading, true);
  assert.equal(muse.timeline, 'for-you');
  assert.throws(() => parsePreset({ ...muse, timeline: 'unknown' }));
  assert.deepEqual(quiet.widgets, []);
  assert.deepEqual(
    muse.widgets.map((w) => [w.position, w.type, w.limit]),
    [
      ['left', 'gallery', 5],
      ['right', 'gallery', 5],
    ],
  );
  assert.equal('extends' in parsePreset(muse), false);
  assert.throws(() => parsePreset(patch));
});

test('inherit nested styles and parent changes, replace lists, omit parent attribution', () => {
  const parent = structuredClone(quiet);
  parent.layout.feedWidth = 710;
  const p = derive(parent, {
    extends: parent.id,
    id: 'my-copy',
    name: 'My copy',
    version: '1.0.0',
    hide: [],
    styles: { postText: { fontSize: 19 } },
  });
  assert.deepEqual(p.styles.postText, { fontSize: 19, lineHeight: 165 });
  assert.equal(p.author, undefined);
  assert.deepEqual(p.hide, []);
  assert.equal(p.layout.feedWidth, 710);
  p.layout.feedWidth = 900;
  assert.equal(parent.layout.feedWidth, 710);
  assert.deepEqual(parent.hide, quiet.hide);
});

test('reject cross-site, self, unknown and invalid overrides', () => {
  for (const change of [
    { extends: 'other' },
    { id: quiet.id },
    { hosts: ['github.com'] },
    { schema: 1 },
    { base: 'web' },
    { reading: 'true' },
    { script: 'alert(1)' },
    { styles: { postText: { fontSize: 32 } } },
    { theme: [] },
    { widgets: [{ type: 'gallery', source: 'secret' }] },
  ])
    assert.throws(() => derive(quiet, { ...patch, ...change }));
  assert.throws(() => parsePreset({ ...read('skills/capx/assets/github-focus.capx.json'), reading: true }));
});
