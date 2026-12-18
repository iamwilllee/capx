import { test } from 'node:test';
import assert from 'node:assert/strict';
const { normalizeGallery, loadGallery, fillGalleryImages } = await import(process.env.BUNDLE);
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
test('名单只取手动导入的记录，不复用旧远程缓存或访问网络', async () => {
  const local = { rows: normalizeGallery([{ ...user, cover: 'https://example.org/a.png' }]) };
  const store = { capxGalleryV2: {rows:[user]} };
  globalThis.chrome = { storage: { local: { get: async () => store } } };
  assert.equal(await loadGallery(), null);
  store['capx:local-roster'] = local;
  assert.deepEqual(await loadGallery(), local);
  assert.equal(local.rows[0].cover, undefined);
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

test('按账号补图，保留已有头像、名单顺序和资料，忽略外链和陌生账号', () => {
  const avatar = 'data:image/png;base64,AAAA';
  const cover = 'data:image/webp;base64,BBBB';
  const rows = normalizeGallery([{ ...user, avatar }, { screen_name: 'beta' }]);
  const patch = [{ screen_name: 'ALEX', name: 'Changed', avatar: cover, cover },
    { screen_name: 'beta', avatar: 'https://example.org/image.jpg' },
    { screen_name: 'unknown', cover }];
  const result = fillGalleryImages(rows, patch);
  assert.deepEqual(result, { rows: [{ ...rows[0], avatar, cover }, rows[1]], added: 1 });
  assert.equal(rows[0].cover, undefined);
  assert.equal(fillGalleryImages(result.rows, patch).added, 0);
});
