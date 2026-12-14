import { test } from 'node:test';
import assert from 'node:assert/strict';
const { normalizeGallery, loadGallery } = await import(process.env.BUNDLE);
const user = {
  screen_name: 'alex',
  name: 'Alex',
  is_suspended: 0,
  is_blocked: 0,
  followers_count: 42,
  description: 'Public bio',
  extra: 'private',
};
test('画廊只保留有效账号，大小写去重、按粉丝数排序并丢弃多余字段', () => {
  const raw = [
    user,
    { ...user, screen_name: 'ALEX' },
    { ...user, screen_name: '../bad' },
    { ...user, screen_name: 'gone', is_suspended: 2 },
    { ...user, screen_name: 'blocked', is_blocked: 1 },
    { ...user, screen_name: 'top', followers_count: 99 },
  ];
  assert.deepEqual(normalizeGallery(raw), [
    { handle: 'top', name: 'Alex', followers: 99, bio: 'Public bio' },
    { handle: 'ALEX', name: 'Alex', followers: 42, bio: 'Public bio' },
  ]);
  assert.throws(() => normalizeGallery([]));
});
test('两栏共用请求，六小时缓存，失败时回退', async () => {
  let store = {},
    calls = 0;
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => store,
        set: async (data) => {
          store = data;
        },
      },
    },
  };
  globalThis.fetch = async (url, opts) => {
    calls++;
    assert.equal(opts.credentials, 'omit');
    return { ok: true, json: async () => [user] };
  };
  await Promise.all([loadGallery(), loadGallery()]);
  assert.equal((await loadGallery()).rows.length, 1);
  assert.equal(calls, 1);
  store.capxGalleryV2.at = 0;
  globalThis.fetch = async () => {
    throw Error('offline');
  };
  assert.equal((await loadGallery()).stale, true);
});
test('本地清单丢弃额外字段并拒绝凭据、非法网址或超限数据', async () => {
  const { parseCollection } = await import(process.env.BUNDLE);
  const item = { title: ' Title ', url: 'https://example.org', token: 'hidden' };
  assert.deepEqual(parseCollection([item]), [
    { title: 'Title', url: 'https://example.org/', description: '' },
  ]);
  for (const raw of [
    [],
    null,
    Array(501).fill(item),
    [{ ...item, description: 2 }],
    [{ ...item, url: 'javascript:alert(1)' }],
    [{ ...item, url: 'https://a:b@example.org' }],
  ])
    assert.throws(() => parseCollection(raw));
});

test('只根据归档明确给出的保护状态标记账号', () => {
  for (const value of [true, 1]) assert.equal(normalizeGallery([{ ...user, protected: value }])[0].protected, true);
  for (const value of [undefined, false, 0, 'false']) assert.equal(normalizeGallery([{ ...user, protected: value }])[0].protected, undefined);
});
