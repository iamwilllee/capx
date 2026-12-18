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
  assert.throws(() => parsePreset({ ...read('skills/capx/assets/github-pilot.capx.json'), reading: true }));
});

test('Pulse is an optional extension UI component on arbitrary X presets', () => {
  const pulse = { type: 'pulse', position: 'right' };
  const left = { ...muse.widgets[0], source: 'creators', sort: 'followers' };
  const fork = derive(quiet, { extends: quiet.id, id: 'custom-combo', name: 'Gallery chat', version:'1.0.0', widgets:[left,pulse] });
  assert.deepEqual(parsePreset(fork).widgets,[left,pulse]);
  assert.deepEqual(quiet.widgets,[]);
  for(const widgets of [[pulse,pulse],[{...pulse,position:'left'}],[{...pulse,threadId:'private'}],[{...pulse,autoConnect:true}]])
    assert.throws(()=>parsePreset({...fork,widgets}));
  const pilot = read('skills/capx/assets/github-pilot.capx.json');
  assert.deepEqual(parsePreset(pilot).widgets, [{...pulse,context:true,project:true,actions:['analyze','summary','translate']}]);
  const web = {...pilot, hosts:['example.org']};
  for (const config of [{}, {context:true}, {project:true}, {actions:['study','summary']}])
    assert.deepEqual(parsePreset({...web, widgets:[{...pulse,...config}]}).widgets,[{...pulse,...config}]);
  for (const cfg of [{project:'private'}, {context:'all'}, {actions:['unknown']}, {actions:['study','study']}, {text:'send'}])
    assert.throws(()=>parsePreset({...web,widgets:[{...pulse,...cfg}]}));
  assert.throws(() => parsePreset({...pilot, widgets:[left]}));
  assert.throws(() => parsePreset({...pilot, widgets:[{...pulse, autoConnect:true}]}));
});

test('disabling reading drops only the inherited timeline',()=>{
  const fork=derive(muse,{extends:muse.id,id:'no-reading',name:'No reading',version:'1.0.0',reading:false});
  assert.equal(fork.timeline,undefined);
  assert.equal(muse.timeline,'for-you');
  assert.deepEqual(fork.widgets,muse.widgets);
});
