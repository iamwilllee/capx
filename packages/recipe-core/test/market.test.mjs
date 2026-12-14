import test from 'node:test';
import { readdirSync } from 'node:fs';
import official from '../../../recipes/official.json' with { type: 'json' };
import assert from 'node:assert/strict';
import { marketItem, readMarket, newer } from '../src/market.ts';
import preset from '../../../skills/capx/assets/github-focus.capx.json' with { type: 'json' };
const row = { preset, description: 'Read', color: '#25242b' };
test('catalog derives the destination from the validated preset', () => {
  assert.equal(readMarket([{ ...row, host: 'wrong.example' }])[0].host, 'github.com');
  assert.throws(() => readMarket([row, row]));
  assert.throws(() => readMarket([]));
  assert.throws(() => readMarket([{ ...row, color: 'url(x)' }]));
  for (const patch of [
    { id: 'submit' },
    { id: 'index' },
    { script: 'x' },
    { hosts: ['bad/x'] },
    { hosts: ['x.com'] },
  ]) {
    assert.throws(() => marketItem({ ...preset, ...patch }, 'test', '#ffb5d4'));
  }
});
test('market update comparisons are numeric', () => {
  assert(newer('1.10.0', '1.9.9'));
  assert(!newer('1.10.0', '1.10.0'));
  assert(!newer('1.10.0', '2.0.0'));
});

test('Skill 只随附官方目录登记的配方', () => {
  const assets = new URL('../../../skills/capx/assets/', import.meta.url);
  const expected = official.map(([file]) => file + '.capx.json');
  assert.deepEqual(readdirSync(assets).filter(name => name.endsWith('.capx.json')).sort(), expected.sort());
});
