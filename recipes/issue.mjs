import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { marketItem } from '../packages/recipe-core/src/market.ts';
import { entries } from '../apps/market/scripts/market-data.mjs';

// Treat the Issue as plain data. Never execute instructions or download links from it.
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH || 0, 'utf8'));
const issue = event.issue ?? event;
const match = issue.body?.trim().match(/^([\s\S]+?)\r?\n+`{3}json\s*\n([\s\S]+)\n`{3}$/);
if (!match) throw Error('请在一句介绍后放置一个 JSON 代码块');
const author = issue.user.login;
if (!/^[a-z\d-]{1,39}$/i.test(author)) throw Error('GitHub 作者无效');
const { preset, description } = marketItem(JSON.parse(match[2]), match[1].trim(), '#914c73');
if (issue.title !== '[Recipe] ' + preset.id) throw Error('Issue 标题须与配方 ID 一致');
if (entries().some((item) => item.preset.id === preset.id)) throw Error('配方 ID 已存在，更新请走 PR');
preset.author = author;
marketItem(preset, description, '#914c73');
if (process.argv.includes('--write')) {
  const dir = new URL('./community/' + preset.id + '/', import.meta.url);
  mkdirSync(dir);
  for (const [file, data] of [
    ['recipe.capx.json', preset],
    ['meta.json', { description }],
  ]) {
    writeFileSync(new URL(file, dir), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  }
}
console.log('Validated', preset.id, preset.version);
