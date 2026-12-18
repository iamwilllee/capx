import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { componentRows, parseComponent, parseComponentCatalog, parsePreset } from '../src/index.ts';
const directory = new URL('../../../recipes/components/', import.meta.url);
const sample = { id: 'daily', title: '回顾', source: 'inspiration', view: 'gallery' };
test('market components are data-only, valid and unique', () => {
  const files = readdirSync(directory).filter((f) => f.endsWith('.json'));
  const catalog = parseComponentCatalog(files.map((f) => JSON.parse(readFileSync(new URL(f, directory)))));
  assert.deepEqual(parseComponentCatalog(catalog), catalog);
  assert.throws(() => parseComponentCatalog([sample, sample]));
  assert.equal(parseComponent(sample).version, '1.0.0');
});
test('reject unsupported capabilities, malformed fields and unsafe links', () => {
  const link = { ...sample, source: 'links', links: [{ title: 'a', url: 'https://example.org' }] };
  assert.equal(parseComponent(link).links[0].url, 'https://example.org/');
  for (const change of [
    { schema: 2 },
    { script: 'x' },
    { css: 'body{}' },
    { id: '../id' },
    { version: '1' },
    { actions: ['save'] },
    { source: 'cookie' },
    { filter: 'all' },
    { view: 'iframe' },
    { limit: 0 },
    { limit: 13 },
    { sort: 'eval' },
    { actions: ['fetch'] },
    { ...link, actions: ['edit'] },
    { ...link, links: [{ title: 'a', url: 'https://a:b@example.org' }] },
    { ...link, links: [{ title: 'a', url: 'javascript:void(0)' }] },
  ])
    assert.throws(() => parseComponent({ ...sample, ...change }));
});
test('v3 presets reference optional IDs only', () => {
  for (const id of ['x-pulse', 'github-pilot']) {
    const preset = JSON.parse(
      readFileSync(new URL('../../../skills/capx/assets/' + id + '.capx.json', import.meta.url)),
    );
    assert.deepEqual(parsePreset({ ...preset, components: ['daily'] }).components, ['daily']);
    for (const components of [
      'daily',
      ['a', 'a'],
      [sample],
      ['/path'],
      Array.from({ length: 7 }, (_, i) => 'a' + i),
    ])
      assert.throws(() => parsePreset({ ...preset, components }));
  }
});

test('preview and installed views filter before limiting and preserve the source order', () => {
  const rows = [{ id: 'a' }, { id: 'b', note: 'idea' }, { id: 'c', note: 'more' }];
  const notes = parseComponent({ ...sample, filter: 'note', limit: 1 });
  const link = ({ title }) => ({ id: title });
  assert.deepEqual(componentRows(notes, rows, link), [rows[1]]);
  const daily = parseComponent({ ...sample, sort: 'random', limit: 2 });
  assert.deepEqual(
    componentRows(daily, rows, link, 'day'),
    componentRows(daily, [...rows].reverse(), link, 'day'),
  );
  assert.deepEqual(
    rows.map((r) => r.id),
    ['a', 'b', 'c'],
  );
  const links = parseComponent({
    ...sample,
    source: 'links',
    links: [{ title: 'public', url: 'https://example.org' }],
  });
  assert.deepEqual(componentRows(links, rows, link), [{ id: 'public' }]);
});
