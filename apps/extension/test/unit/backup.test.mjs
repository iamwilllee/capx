import test from 'node:test';
import assert from 'node:assert/strict';
const { snapshot, decode, restore } = await import(process.env.BUNDLE);
const preset = {
  schema: 3,
  id: 'sample',
  version: '1.0.0',
  name: '示例',
  base: 'x',
  hosts: ['x.com'],
  hide: [],
  layout: {feedWidth:600},
  theme: {},
  widgets: [],
};
const key = 'capxPresetsV3:x.com';
const data = {
  [key]: { items: [preset], active: 'sample' },
  'capx:muse:blocked:alex': true,
  'capx:muse:item:42': { id: '42', name: 'Post', handle: 'alex', url: 'https://x.com/alex/status/42' },
  capxRecipes: { installed: [], state: { x: { follows: [], topics: ['设计'] } } },
};
test('备份只保留已安装配方、启用状态和允许的个人数据', () => {
  const result = snapshot({
    ...data,
    [key + ':draft']: {},
    'capx:agent:1': {},
    'capx:design:x.com': 'private-thread',
    'capx:backup-config': {},
    cookie: 'private',
  });
  assert.deepEqual(Object.keys(result), Object.keys(data));
  assert.equal(result[key].active, 'sample');
  assert.deepEqual(decode(JSON.stringify({ version: 1, data: result })), result);
});
test('拒绝外部地址、未知字段和跨站配置', () => {
  for (const bad of [
    { cookie: 'test' },
    { [key]: { items: [{ ...preset, hosts: ['other.example'] }] } },
    { 'capx:muse:item:42': { ...data['capx:muse:item:42'], url: 'javascript:bad' } },
    {
      capxRecipes: {
        installed: [],
        state: { x: { shortcuts: [{ title: 'demo', url: 'https://user:secret@example.com' }] } },
      },
    },
  ])
    assert.throws(() => decode(JSON.stringify({ version: 1, data: bad })));
});
test('恢复预览后发生的本机变化不会被覆盖', async () => {
  const local = { 'capx:x:hide-reposts': true };
  globalThis.chrome = { storage: { local: { get: async () => local } } };
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: (_, run) => run() } });
  await assert.rejects(restore(data, {}), /重新预览/);
});
