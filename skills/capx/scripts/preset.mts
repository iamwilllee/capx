// Standalone contract. The Capx skill ships the same file for offline validation.
export const hideKeys = ['premium', 'creator', 'grok', 'subscribe', 'trends', 'suggestions', 'ads'] as const;
const colors = ['bg', 'surface', 'text', 'muted', 'border', 'accent'] as const;
export const widgets = ['favorites', 'quick-links', 'topics'] as const;
const positions = ['sidebar', 'left', 'right'] as const;

export const views = ['list', 'gallery'] as const;
export const sources = ['inspiration', 'rediscover', 'creators', 'favorites', 'topics', 'quick-links', 'collection'] as const;
export const orders = ['default', 'alphabetical', 'random', 'followers'] as const;
type WidgetPosition = (typeof positions)[number];
export type Panel = {
  type: (typeof views)[number];
  position: WidgetPosition;
  source: (typeof sources)[number];
  title: string;
  limit: number;
  sort: (typeof orders)[number];
  search?: boolean;
};
// Pulse requests an extension UI entry, rendered in an extension frame without granting page access.
export const shortcuts = ['analyze','summary','translate','study'] as const;
export type Shortcut = (typeof shortcuts)[number];
export type PulseWidget = {
  type: 'pulse';
  position: 'right';
  context?: boolean;
  project?: boolean;
  actions?: Shortcut[];
};
export type Widget = Panel | PulseWidget | { type: (typeof widgets)[number]; position: WidgetPosition };

export function hasPulse(preset?: Preset | null) {
  return preset?.widgets?.some(w => w.type === 'pulse') ?? false;
}

export function widgetSource(widget: Widget) {
  return 'source' in widget ? widget.source : widget.type;
}

export function asPanel(widget: Widget): Panel | null {
  return 'source' in widget ? widget : null;
}

export const webRegions = [
  'navigation',
  'feed',
  'post',
  'postText',
  'sidebar',
  'comments',
  'footer',
  'code',
] as const;
export const webHide = ['sidebar', 'comments', 'footer'] as const;
export function validHost(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length > 253 ||
    !value.includes('.') ||
    !value.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
  )
    return false;
  try {
    return new URL('https://' + value).hostname === value;
  } catch {
    return false;
  }
}
export const regions = ['navigation', 'feed', 'post', 'postText', 'sidebar', 'composer', 'widgets'] as const;
export const fonts = ['system', 'serif', 'mono'] as const;
export const limits = {
  gap: [0, 64],
  columns: [1, 6],
  maxWidth: [120, 2400],
  marginBlock: [0, 80],
  radius: [0, 40],
  padding: [0, 32],
  fontSize: [12, 26],
  lineHeight: [120, 200],
} as const;
type Style = Partial<Record<keyof typeof limits, number>> & {
  background?: string;
  color?: string;
  border?: string;
  font?: (typeof fonts)[number];
  shadow?: boolean;
};
export type RegionStyles = Partial<Record<(typeof regions)[number] | (typeof webRegions)[number], Style>>;

export const inserts = ['outline', 'progress', 'clock'] as const;
export const pathTags = [
  'div',
  'main',
  'section',
  'article',
  'aside',
  'nav',
  'header',
  'footer',
  'span',
  'a',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'pre',
  'code',
  'blockquote',
  'figure',
  'figcaption',
  'img',
  'video',
  'button',
  'table',
  'tr',
  'td',
  'summary',
  'details',
  'form',
  'label',
  'strong',
  'time',
  '*',
] as const;

export function isElementPath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 640) return false;
  const segments = value.split('/');
  return (
    segments.length <= 48 &&
    segments.every((part) => {
      const [tag, index, ...extra] = part.split(':');
      return !extra.length && pathTags.some((t) => t === tag) && !!index && /^[1-9][0-9]{0,3}$/.test(index);
    })
  );
}
type ElementRule = {
  target: string;
  style?: Style;
  insert?: { type: (typeof inserts)[number]; position: 'before' | 'after'; title?: string };
};

export interface Preset {
  components?: string[];
  reading?: boolean;
  timeline?: 'following' | 'for-you';
  elements?: ElementRule[];
  schema: 3;
  styles?: RegionStyles;
  base: 'x' | 'web';
  hosts: [string];
  id: string;
  name: string;
  version: string;
  author?: string;
  hide: ((typeof hideKeys)[number] | (typeof webHide)[number])[];
  layout: { feedWidth: number };
  theme: Partial<Record<(typeof colors)[number], string>>;
  widgets: Widget[];
}

function fields(
  value: unknown,
  allowed: readonly string[],
  path: string,
): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(path + ' 需要对象');
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw Error(path + ' 不支持字段 ' + key);
}

function label(value: unknown) {
  return typeof value === 'string' && value.trim() && value.length <= 64 && !/[\p{Cc}\p{Cf}]/u.test(value);
}

function validateStyle(style: unknown, region: string) {
  fields(style, [...Object.keys(limits), 'background', 'color', 'border', 'font', 'shadow'], region);
  for (const [key, value] of Object.entries(style)) {
    if (key === 'font' && fonts.some((f) => f === value)) continue;
    if (key === 'shadow' && typeof value === 'boolean') continue;
    if (
      ['background', 'color', 'border'].includes(key) &&
      typeof value === 'string' &&
      /^#[0-9a-f]{6}$/i.test(value)
    )
      continue;
    const range = limits[key as keyof typeof limits];
    if (
      range &&
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= range[0] &&
      value <= range[1]
    )
      continue;
    throw Error(region + '.' + key + ' 样式无效');
  }
}

export function parsePreset(raw: unknown): Preset {
  fields(
    raw,
    [
      'components',
      'reading',
      'timeline',
      'schema',
      'base',
      'hosts',
      'id',
      'name',
      'version',
      'author',
      'hide',
      'layout',
      'theme',
      'widgets',
      'styles',
      'elements',
    ],
    '预设',
  );
  if (!Array.isArray(raw.hosts) || raw.hosts.length !== 1 || !validHost(raw.hosts[0]))
    throw Error('hosts 需要一个精确小写域名');
  const web = raw.base === 'web';
  if (raw.schema !== 3) throw Error('仅支持 Capx v3 配方');
  if (web ? raw.hosts[0] === 'x.com' : raw.base !== 'x' || raw.hosts[0] !== 'x.com')
    throw Error('x.com 使用 base x，其他域名使用 base web');
  if ('components' in raw && (!Array.isArray(raw.components) || raw.components.length > 6 ||
      new Set(raw.components).size !== raw.components.length ||
      raw.components.some(id => typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(id))))
    throw Error('components 最多引用 6 个不同的组件 ID');
  if ('reading' in raw && (web || typeof raw.reading !== 'boolean'))
    throw Error('reading 只支持 X，须为布尔值');
  if ('timeline' in raw && (!raw.reading || (raw.timeline !== 'following' && raw.timeline !== 'for-you')))
    throw Error('timeline 需要开启 X 阅读模式，可选 following 或 for-you');
  const allowedHide: readonly string[] = web ? webHide : hideKeys;
  if (typeof raw.id !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(raw.id))
    throw Error('id 需为 2–48 位小写字母、数字或短横线，以字母开头');
  if (!label(raw.name) || ('author' in raw && !label(raw.author)))
    throw Error('名称和作者须为 1–64 位可见文字');
  if (typeof raw.version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(raw.version))
    throw Error('版本格式示例 1.0.0');
  if (
    !Array.isArray(raw.hide) ||
    raw.hide.some((k) => !allowedHide.includes(k)) ||
    new Set(raw.hide).size !== raw.hide.length
  )
    throw Error('隐藏项重复或未知，可选 ' + allowedHide.join(', '));
  fields(raw.layout, ['feedWidth'], 'layout');
  const w = raw.layout.feedWidth;
  if (typeof w !== 'number' || !Number.isInteger(w) || w < 480 || w > 1200)
    throw Error('feedWidth 须为 480–1200 的整数');
  fields(raw.theme, colors, 'theme');
  for (const [key, color] of Object.entries(raw.theme))
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw Error(key + ' 需使用 #RRGGBB');
  if ('styles' in raw) {
    fields(raw.styles, web ? webRegions : regions, 'styles');
    for (const [region, style] of Object.entries(raw.styles)) {
      validateStyle(style, region);
    }
  }
  if ('elements' in raw) {
    if (!Array.isArray(raw.elements) || raw.elements.length > 12) throw Error('最多设置 12 个目标');
    const seenTargets = new Set();
    const named: readonly string[] = web ? webRegions : regions;
    for (const item of raw.elements) {
      fields(item, ['target', 'style', 'insert'], 'element');
      if (
        typeof item.target !== 'string' ||
        (!named.includes(item.target) && !isElementPath(item.target)) ||
        seenTargets.has(item.target)
      )
        throw Error('目标无效或重复');
      seenTargets.add(item.target);
      if (!('insert' in item || 'style' in item)) throw Error('缺少样式或组件');
      if ('style' in item) validateStyle(item.style, item.target);
      if ('insert' in item) {
        const c = item.insert;
        fields(c, ['type', 'position', 'title'], 'insert');
        if (!inserts.some((t) => t === c.type) || !['before', 'after'].some((v) => v === c.position))
          throw Error('组件类型或位置错误');
        if ('title' in c && (!label(c.title) || String(c.title).length > 32))
          throw Error('标题须为 1–32 个可见字符');
      }
    }
  }
  if (!Array.isArray(raw.widgets)) throw Error('widgets 需要数组');
  if (web && raw.widgets.some(w => w?.type !== 'pulse')) throw Error('通用网页侧栏仅支持 Pulse');
  if (raw.widgets.length > 6) throw Error('最多支持 6 个组件');
  const seen = new Set();
  for (const item of raw.widgets) {
    if (views.some((t) => item?.type === t)) {
      fields(item, ['type', 'position', 'source', 'title', 'limit', 'sort', 'search'], 'widget');
      if (!positions.some((k) => k === item.position)) throw Error('位置须为 left、right 或 sidebar');
      if (!sources.some((k) => k === item.source)) throw Error('不支持的数据源');
      if (!label(item.title) || String(item.title).length > 24) throw Error('标题须为 1–24 位可见文字');
      if (
        typeof item.limit !== 'number' ||
        !Number.isInteger(item.limit) ||
        item.limit < 1 ||
        item.limit > 12
      )
        throw Error('每页展示 1–12 项');
      if (!orders.some((k) => k === item.sort) || (item.sort === 'followers' && item.source !== 'creators'))
        throw Error('排序不适用于此数据源');
      if ('search' in item && typeof item.search !== 'boolean') throw Error('search 须为布尔值');
      continue;
    }
    if (item?.type === 'pulse') {
      fields(item, ['type','position','context','project','actions'], 'Pulse');
      for (const key of ['context','project']) {
        if (key in item && typeof item[key] !== 'boolean') throw Error('Pulse 开关须为布尔值');
      }
      const list = item.actions;
      if (list !== undefined && (!Array.isArray(list) || list.length > shortcuts.length ||
          new Set(list).size !== list.length || list.some(k => !shortcuts.includes(k))))
        throw Error('请选择不重复的内置快捷指令');
      if (item.position !== 'right' || seen.has('pulse')) throw Error('Agent 工作台只可添加一次，位于页面右侧');
      seen.add('pulse');
      continue;
    }
    fields(item, ['type', 'position'], 'widget');
    if (!widgets.some((k) => k === item.type) || seen.has(item.type))
      throw Error('组件重复或未知，可选 ' + widgets.join(', '));
    if (!positions.some((k) => k === item.position)) throw Error('位置须为 left、right 或 sidebar');
    seen.add(item.type);
  }
  return raw as unknown as Preset;
}

// Resolve a single local parent. Installers only receive the validated, standalone result.
export function derivePreset(parent: Preset, changes: unknown): Preset {
  const { author: _author, ...base } = parsePreset(parent);
  fields(changes, ['extends', 'id', 'name', 'version', 'author', 'components', 'reading', 'timeline', 'layout', 'theme',
    'styles', 'hide', 'widgets', 'elements'], '派生配方');
  const { extends: parentId, ...patch } = changes;
  if (parentId !== base.id) throw Error('extends 必须匹配父配方 ID');
  if (!patch.id || patch.id === base.id || !patch.name || !patch.version)
    throw Error('请指定不同的配方 ID、名称和版本');
  const result: Record<string, unknown> = { ...base, ...patch };
  if (patch.reading === false && !('timeline' in patch)) delete result.timeline;
  // Lists replace the parent list. Styles merge by region and property.
  for (const key of ['theme', 'layout', 'styles'] as const) {
    if (!(key in patch)) continue;
    const value = patch[key];
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('无效字段 ' + key);
    if (key !== 'styles') {
      result[key] = { ...base[key], ...value };
      continue;
    }
    const overrides = Object.entries(value).map(([region, style]) => {
      if (!style || typeof style !== 'object' || Array.isArray(style)) throw Error('无效区域 ' + region);
      return [region, { ...base.styles?.[region as keyof RegionStyles], ...style }];
    });
    result.styles = { ...base.styles, ...Object.fromEntries(overrides) };
  }
  const preset = parsePreset(result);
  if (new TextEncoder().encode(JSON.stringify(preset, null, 2) + '\n').length > 100000)
    throw Error('配方超过 100 KB');
  return structuredClone(preset);
}
