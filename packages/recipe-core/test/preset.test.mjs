import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parsePreset } from '../src/preset.ts';
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
test('Skill 与扩展共享同一校验逻辑', () => {
  assert.equal(read('../src/preset.ts'), read('../../../skills/capx/scripts/preset.mts'));
});
test('拒绝额外字段、跨域、私有数据与不可渲染的输入', () => {
  const example = JSON.parse(read('../../../skills/capx/assets/x-reader.capx.json'));
  const widget = { type: 'favorites', position: 'left' };
  for (const patch of [
    { schema: 1 },
    { schema: 2 },
    { html: '<div></div>' },
    { widgets: [{ type: 'gallery-discover', position: 'right' }] },
    { hosts: ['x.com', 'example.com'] },
    { hosts: ['foo.x.com'] },
    { id: '../a' },
    { hide: ['premium', 'premium'] },
    { hide: ['unknown'] },
    { edits: [] },
    { css: 'body{}' },
    { script: 'test' },
    { follows: [] },
    { layout: { feedWidth: 1201 } },
    { layout: { feedWidth: 760, density: 'tight' } },
    { theme: { bg: 'url(https://example.com)' } },
    { theme: { mode: 'dark' } },
    { widgets: [widget, widget] },
    { widgets: [{ ...widget, url: 'https://example.com' }] },
    { widgets: [{ ...widget, position: 'other' }] },
  ]) {
    assert.throws(() => parsePreset({ ...example, ...patch }), undefined, JSON.stringify(patch));
  }
});
test('v3 region styles are bounded and never accept selectors, scripts or arbitrary CSS', () => {
  const paper = JSON.parse(read('../../../skills/capx/assets/x-reader.capx.json'));
  paper.styles.post = { radius: 14 };
  assert.equal(parsePreset(paper).styles.post.radius, 14);
  assert.throws(() => parsePreset({ ...paper, schema: 2 }));
  for (const styles of [
    { body: {} },
    { post: { padding: 33 } },
    { post: { color: 'url(test)' } },
    { feed: { font: 'url(foo)' } },
    { sidebar: { shadow: 1 } },
    { postText: { fontSize: 0 } },
    { widgets: { css: 'display:none' } },
  ])
    assert.throws(() => parsePreset({ ...paper, styles }));
});
test('v3 通用组件仅绑定指定来源，支持画廊', async () => {
  const { asPanel, widgetSource } = await import('../src/preset.ts');
  const preset = JSON.parse(read('../../../skills/capx/assets/x-gallery.capx.json'));
  const [list, gallery] = parsePreset(preset).widgets;
  assert.equal(widgetSource(list), 'inspiration');
  assert.equal(widgetSource(gallery), 'rediscover');
  const { marketItem } = await import('../src/market.ts');
  const privatePreset = parsePreset({ ...preset, widgets: [{ ...list, source: 'creators' }] });
  assert.throws(() => marketItem(privatePreset, 'test', '#ffffff'), /私人博主/);
  assert.deepEqual(asPanel(gallery), gallery);
  for (const patch of [
    { source: 'https://example.com' },
    { source: 'collection', sort: 'followers' },
    { title: '' },
    { limit: 0 },
    { limit: 13 },
    { limit: 1.2 },
    { sort: 'new' },
    { search: 'yes' },
    { url: 'secret' },
    { rows: [] },
    { position: 'top' },
  ])
    assert.throws(() => parsePreset({ ...preset, widgets: [{ ...list, ...patch }] }));
  assert.throws(() => parsePreset({ ...preset, schema: 2 }));
  assert.throws(() => parsePreset({ ...preset, widgets: Array(7).fill(list) }));
});
test('通用预设仅允许一个精确站点，不接受 X 私有组件和任意选择器', () => {
  const github = JSON.parse(read('../../../skills/capx/assets/github-pilot.capx.json'));
  assert.equal(parsePreset(github).hosts[0], 'github.com');
  for (const patch of [
    { schema: 2 },
    { base: 'x' },
    { hosts: ['x.com'] },
    { hosts: ['a.example', 'b.example'] },
    { hosts: ['*.example.com'] },
    { hosts: ['example.com/'] },
    { hosts: ['a:123'] },
    { hosts: ['a@github.com'] },
    { hosts: ['EXAMPLE.ORG'] },
    { hide: ['premium'] },
    { styles: { composer: { radius: 1 } } },
    { styles: { '#app': {} } },
    { widgets: [{ type: 'topics', position: 'left' }] },
  ])
    assert.throws(() => parsePreset({ ...github, ...patch }));
});
test('元素定位只接受受限结构路径与已知区域，组件和布局均限制取值', () => {
  const p = JSON.parse(read('../../../skills/capx/assets/github-pilot.capx.json'));
  const rule = {
    target: 'main:1/*:2/div:4',
    style: { columns: 2, gap: 14, maxWidth: 540, marginBlock: 12 },
    insert: { type: 'progress', position: 'before' },
  };
  const parse = (elements) => parsePreset({ ...p, elements });
  assert.deepEqual(parse([rule]).elements, [rule]);
  for (const target of [
    '*',
    'body',
    'main:0',
    'main:1/',
    'p:1:nth-child(2)',
    'a[href]:2',
    'main:1{display:none}',
    '__proto__',
    'iframe:1',
    'input:1',
    'div:1/'.repeat(48) + 'p:1',
  ])
    assert.throws(() => parse([{ ...rule, target }]));
  for (const patch of [
    { style: { columns: 7 } },
    { style: { gap: -1 } },
    { style: { css: 'display:none' } },
    { insert: { type: 'html', position: 'after' } },
    { insert: { type: 'clock', position: 'inside' } },
    { insert: { type: 'clock', position: 'before', url: 'https://example.org' } },
  ])
    assert.throws(() => parse([{ ...rule, ...patch }]));
  assert.throws(() => parse([rule, rule]));
  assert.throws(() =>
    parsePreset({ ...p, schema: 2, base: 'x', hosts: ['x.com'], styles: {}, elements: [rule] }),
  );
});
