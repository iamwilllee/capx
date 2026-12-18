import test from 'node:test';
import assert from 'node:assert/strict';
const { mergeIdea, ideaPrefix, linkIdea, ideaPrompt, snapshot, decode } = await import(process.env.BUNDLE);
const item = { id: '42', name: 'Post', handle: 'alex', url: 'https://x.com/alex/status/42' };
const update = (old, kind, value) => mergeIdea(old, { kind, value, item }, 123);
test('X 双标记去重、重复导入幂等，取消标记保留笔记与手动收藏', () => {
  const saved = update(undefined, 'bookmark', true);
  assert.equal(update(saved, 'bookmark', true), saved);
  const both = update(saved, 'like', true);
  assert(both.like && both.bookmark);
  assert.equal(update(update(both, 'bookmark', false), 'like', false), undefined);
  const notes = mergeIdea(saved, { kind: 'edit', note: ' 想法 ', tags: ['设计', '设计'] }, 125);
  const kept = update(notes, 'bookmark', false);
  assert.equal(kept.note, '想法');
  assert.deepEqual(kept.tags, ['设计']);
  assert(update(update(item, 'bookmark', true), 'bookmark', false).manual);
  assert.match(ideaPrompt([kept]), /我的想法：想法/);
});
test('跨站链接与 X 笔记可备份还原，拒绝非法协议、异常标签和跨站封面', async () => {
  const page = await linkIdea('https://example.org', '标题');
  assert.equal(page.id, (await linkIdea('https://example.org/', '')).id);
  const data = {
    [ideaPrefix + page.id]: page,
    [ideaPrefix + item.id]: { ...item, tags: ['设计'], note: '笔记', bookmark: true },
  };
  assert.deepEqual(decode(JSON.stringify({ version: 1, data: snapshot(data) })), data);
  await assert.rejects(linkIdea('javascript:alert(1)', ''));
  for (const bad of [
    { tags: [{}] },
    { url: 'javascript:alert(1)' },
    { cover: 'https://example.org/x' },
    { like: 'true' },
  ])
    assert.throws(() => snapshot({ [ideaPrefix + page.id]: { ...page, ...bad } }));
});
