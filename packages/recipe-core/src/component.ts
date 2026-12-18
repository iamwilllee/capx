// Data only. Never accept expressions, templates or remote resources for rendering.
export interface ComponentSpec {
  schema: 1;
  id: string;
  version: string;
  title: string;
  view: 'list' | 'gallery';
  source: 'inspiration' | 'links';
  links?: { title: string; url: string }[];
  filter?: 'bookmark' | 'like' | 'note';
  sort: 'default' | 'random';
  limit: number;
  actions: ('open' | 'edit' | 'ask-agent' | 'save')[];
}

function fields(raw: unknown, allowed: string[]): Record<string, unknown> {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some((k) => !allowed.includes(k))
  )
    throw Error('组件格式错误或含不支持的字段，请检查 JSON 或更新 Capx');
  return raw as Record<string, unknown>;
}
function label(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 60 ||
    /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(value)
  )
    throw Error('组件标题须为 1–60 个字符');
  return value.trim();
}
export function parseComponent(raw: unknown): ComponentSpec {
  const {
    schema = 1,
    id,
    version = '1.0.0',
    title,
    view,
    source,
    links,
    filter,
    sort = 'default',
    limit = 3,
    actions = ['open'],
  } = fields(raw, [
    'schema',
    'id',
    'version',
    'title',
    'view',
    'source',
    'links',
    'filter',
    'sort',
    'limit',
    'actions',
  ]);
  if (
    schema !== 1 ||
    typeof id !== 'string' ||
    !/^[a-z][a-z0-9-]{0,47}$/.test(id) ||
    typeof version !== 'string' ||
    !/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(version)
  )
    throw Error('组件 ID、版本或协议不支持');
  if (
    (view !== 'list' && view !== 'gallery') ||
    (source !== 'links' && source !== 'inspiration') ||
    (sort !== 'default' && sort !== 'random') ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 12
  )
    throw Error('组件视图、来源、排序或数量不支持');
  const allowed = source === 'links' ? ['open', 'save'] : ['open', 'edit', 'ask-agent'];
  if (
    !Array.isArray(actions) ||
    !actions.length ||
    new Set(actions).size !== actions.length ||
    actions.some((a) => !allowed.includes(a))
  )
    throw Error('组件操作不支持');
  const spec: ComponentSpec = {
    schema,
    id,
    version,
    title: label(title),
    view,
    source,
    sort,
    limit,
    actions,
  };
  if (source === 'links') {
    if (filter !== undefined || !Array.isArray(links) || !links.length || links.length > 50)
      throw Error('链接组件须提供 1–50 条链接');
    spec.links = links.map((row) => {
      const { title, url } = fields(row, ['title', 'url']);
      if (typeof url !== 'string' || url.length > 2048 || !/^https:\/\//.test(url))
        throw Error('仅允许 HTTPS 链接');
      const u = new URL(url);
      if (u.username || u.password) throw Error('链接不得包含凭据');
      return { title: label(title), url: u.href };
    });
  } else {
    if (
      links !== undefined ||
      (filter !== undefined && filter !== 'bookmark' && filter !== 'like' && filter !== 'note')
    )
      throw Error('灵感筛选条件不支持');
    if (filter) spec.filter = filter;
  }
  if (JSON.stringify(spec).length > 32000) throw Error('组件过大');
  return spec;
}
export function parseComponentCatalog(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 100) throw Error('组件目录格式或数量错误');
  const specs = raw.map(parseComponent);
  if (new Set(specs.map((s) => s.id)).size !== specs.length) throw Error('组件 ID 重复');
  return specs;
}

// The storefront uses fixtures and the extension supplies local items.
export function componentRows<T extends { id: string; note?: string; bookmark?: boolean; like?: boolean }>(
  spec: ComponentSpec,
  items: T[],
  link: (entry: { title: string; url: string }, index: number) => T,
  day = new Date().toDateString(),
): T[] {
  const filter = spec.filter;
  const rows = spec.links?.map(link) ?? items.filter((item) => !filter || item[filter]);
  if (spec.sort === 'random') {
    const ranked = rows.map((item) => {
      let score = 2166136261;
      for (const char of item.id + spec.id + day) score = Math.imul(score ^ char.charCodeAt(0), 16777619);
      return { item, score: score >>> 0 };
    });
    return ranked
      .sort((a, b) => a.score - b.score)
      .slice(0, spec.limit)
      .map((row) => row.item);
  }
  return rows.slice(0, spec.limit);
}
