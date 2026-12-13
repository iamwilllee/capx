import { webLink } from './xProfile';
import type { RecipeState } from './recipe';

export function parseCollection(raw: unknown): NonNullable<RecipeState['collection']> {
  if (!Array.isArray(raw) || !raw.length || raw.length > 500) throw Error('请提供含 1–500 项的 JSON 数组');
  return raw.map((item, i) => {
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    const url = typeof item?.url === 'string' ? webLink(item.url) : null;
    const description = item?.description ?? '';
    if (
      !title ||
      title.length > 100 ||
      !url ||
      url.length > 2048 ||
      typeof description !== 'string' ||
      description.length > 240
    )
      throw Error('第 ' + (i + 1) + ' 项需提供标题和不含凭据的 HTTP(S) 链接，简介最多 240 字');
    return { title, url, description: description.trim() };
  });
}
