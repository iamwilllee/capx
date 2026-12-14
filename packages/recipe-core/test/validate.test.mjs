import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_RECIPES, hostMatches, localRecipeId, parseAuthorKey } from '../src/index.ts';

test('内置模板按域名边界匹配', () => {
  for (const recipe of BUILTIN_RECIPES) {
    for (const host of recipe.hosts) {
      assert(hostMatches(recipe.hosts, host));
      assert(hostMatches(recipe.hosts, 'www.' + host));
      assert(!hostMatches(recipe.hosts, 'fake' + host));
    }
  }
});

test('解析作者名称与主页链接', () => {
  assert.equal(parseAuthorKey('@Alice'), 'alice');
  assert.equal(parseAuthorKey('https://x.com/Bob?s=1'), 'bob');
  assert.equal(parseAuthorKey('a b'), null);
  assert.equal(parseAuthorKey('<script>'), null);
});

test('本机配方按域名生成 ID', () => {
  assert.equal(localRecipeId('www.Example.com'), 'my-www-example-com');
  assert.equal(localRecipeId('127.0.0.1'), 'my-127-0-0-1');
  assert.ok(localRecipeId('a'.repeat(80) + '.com').length <= 40);
});
