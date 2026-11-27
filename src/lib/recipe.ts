// 站点配方（Recipe）：声明式的「页面改造」描述，只有数据，没有代码。
// 引擎（src/content/recipe-engine.js）按配方里的选择器去：隐藏推广 / 插入名单模块 / 专注模式。
// 配方可以内置、导入、导出，也可以来自配方市场；所有来源都必须先过 validateRecipe。

export const RECIPES_KEY = 'capxRecipes';
/** 配方市场：GitHub Pages 上的静态 JSON（见仓库 recipes/）。 */
export const MARKET_BASE = 'https://iamwilllee.github.io/capx/recipes/';
export const MARKET_ORIGIN = 'https://iamwilllee.github.io/*';

export interface RecipeProfile {
  /** 匹配主页路径的正则源码，第 1 个捕获组是作者标识 */
  path: string;
  reserved?: string[];
  /** 只有出现这个元素才认为是主页 */
  marker?: string;
  name?: string;
  avatar?: string;
}

export interface Recipe {
  schema: 1;
  id: string;
  name: string;
  description?: string;
  author?: string;
  version?: string;
  hosts: string[];
  /** 信息流里的一条内容（要隐藏的最小单元，如 X 的 cellInnerDiv） */
  item: string;
  /** 条目内必须包含它才算「内容」（X 的 article）；不含的条目只在专注模式下按 nonPostHide 处理 */
  post?: string;
  /** 从条目里取作者标识 */
  authorRef?: { selector: string; from: 'href-path' | 'text' };
  /** 条目里的显示名 / 头像（用于名单里展示，可选） */
  nameSel?: string;
  avatarSel?: string;
  /** 条目内叶子元素的文字等于其中之一，就当作推广 */
  adLabels?: string[];
  /** 条目内匹配这些选择器，也当作推广 */
  adSelectors?: string[];
  /** 非内容条目里匹配这些选择器时，在专注模式下折叠（如推荐关注） */
  nonPostHide?: string[];
  /** 名单卡片的插入位置：容器选择器（沿单子节点下探到并列区块，插在第 2 个位置） */
  slot?: string;
  /** 专注模式只在这些路径前缀下生效 */
  focusPaths?: string[];
  profile?: RecipeProfile;
  /** 名单卡片标题，如「常看博主」 */
  listTitle?: string;
}

export interface Follow {
  /** 作者标识，小写 */
  key: string;
  name?: string;
  avatar?: string;
  addedAt: number;
}

export interface RecipeState {
  enabled: boolean;
  hideAds: boolean;
  widget: boolean;
  focus: boolean;
  follows: Follow[];
}

export const DEFAULT_STATE: RecipeState = { enabled: true, hideAds: true, widget: true, focus: false, follows: [] };

export interface RecipeStore {
  installed: Recipe[];
  state: Record<string, RecipeState>;
}

// ---------- 内置配方 ----------
export const BUILTIN_RECIPES: Recipe[] = [
  {
    schema: 1,
    id: 'x',
    name: 'X（Twitter）',
    description: '隐藏推广推文；右侧栏常看博主名单；首页专注模式。',
    author: 'Capx',
    version: '1',
    hosts: ['x.com', 'twitter.com'],
    item: '[data-testid="cellInnerDiv"]',
    post: 'article',
    authorRef: { selector: '[data-testid="User-Name"] a[href^="/"]', from: 'href-path' },
    nameSel: '[data-testid="User-Name"] a[href^="/"] span span',
    avatarSel: '[data-testid="Tweet-User-Avatar"] img',
    adLabels: ['Ad', 'Promoted', '广告', '推广', '廣告', '推廣', 'Anzeige', 'Annonce', 'Anuncio', 'Publicidad', 'プロモーション', '広告', '광고'],
    adSelectors: ['[data-testid="placementTracking"]'],
    nonPostHide: ['[data-testid="UserCell"]'],
    slot: '[data-testid="sidebarColumn"]',
    focusPaths: ['/home'],
    listTitle: '常看博主',
    profile: {
      path: '^/([A-Za-z0-9_]{1,15})/?$',
      reserved: ['home', 'explore', 'notifications', 'messages', 'i', 'settings', 'search', 'compose', 'login', 'logout', 'signup', 'tos', 'privacy', 'about', 'jobs', 'hashtag', 'intent', 'share'],
      marker: '[data-testid="UserName"]',
      name: '[data-testid="UserName"] span span',
      avatar: '[data-testid^="UserAvatar-Container-"] img',
    },
  } as Recipe,
];

export function isBuiltin(id: string): boolean {
  return BUILTIN_RECIPES.some((r) => r.id === id);
}

// ---------- 校验 ----------
export type Validated = { ok: true; recipe: Recipe } | { ok: false; error: string };

const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const MAX_SEL = 300;

function str(v: unknown, max = 200): string | undefined {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined;
}

function validSelector(sel: unknown): string | null {
  if (typeof sel !== 'string' || !sel || sel.length > MAX_SEL) return null;
  try {
    document.createDocumentFragment().querySelector(sel);
    return sel;
  } catch {
    return null;
  }
}

function selList(v: unknown, max = 8): string[] | null {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > max) return null;
  const out: string[] = [];
  for (const s of v) {
    const ok = validSelector(s);
    if (!ok) return null;
    out.push(ok);
  }
  return out;
}

/** 正则只用于主页路径，且必须简单：长度受限、编译得过、拒绝嵌套量词（防 ReDoS） */
function safeRegexSource(src: unknown): string | null {
  if (typeof src !== 'string' || src.length === 0 || src.length > 100) return null;
  if (/\)[*+{]/.test(src) || /\(\?[=!<]/.test(src)) return null;
  try { new RegExp(src); } catch { return null; }
  return src;
}

/** 校验并「洗」一份外部配方：只保留已知字段，丢弃其余。 */
export function validateRecipe(raw: unknown): Validated {
  const bad = (error: string): Validated => ({ ok: false, error });
  if (!raw || typeof raw !== 'object') return bad('不是有效的配方');
  const r = raw as Record<string, any>;
  if (r.schema !== 1) return bad('不支持的配方版本（schema 需为 1）');

  const id = typeof r.id === 'string' && /^[a-z0-9-]{1,40}$/.test(r.id) ? r.id : null;
  if (!id) return bad('id 只能包含小写字母、数字和连字符，最长 40 位');
  const name = str(r.name, 60);
  if (!name) return bad('缺少 name');

  if (!Array.isArray(r.hosts) || r.hosts.length < 1 || r.hosts.length > 5) return bad('hosts 需要 1–5 个域名');
  const hosts: string[] = [];
  for (const h of r.hosts) {
    if (typeof h !== 'string' || !HOST_RE.test(h)) return bad(`域名不合法：${String(h).slice(0, 40)}`);
    hosts.push(h);
  }

  const item = validSelector(r.item);
  if (!item) return bad('item 选择器缺失或不合法');

  const out: Recipe = { schema: 1, id, name, hosts, item };
  const d = str(r.description, 200); if (d) out.description = d;
  const a = str(r.author, 60); if (a) out.author = a;
  const v = str(r.version, 20); if (v) out.version = v;
  const lt = str(r.listTitle, 20); if (lt) out.listTitle = lt;

  if (r.post != null) { const s = validSelector(r.post); if (!s) return bad('post 选择器不合法'); out.post = s; }
  if (r.nameSel != null) { const s = validSelector(r.nameSel); if (!s) return bad('nameSel 选择器不合法'); out.nameSel = s; }
  if (r.avatarSel != null) { const s = validSelector(r.avatarSel); if (!s) return bad('avatarSel 选择器不合法'); out.avatarSel = s; }
  if (r.slot != null) { const s = validSelector(r.slot); if (!s) return bad('slot 选择器不合法'); out.slot = s; }

  if (r.authorRef != null) {
    const sel = validSelector(r.authorRef?.selector);
    const from = r.authorRef?.from;
    if (!sel || (from !== 'href-path' && from !== 'text')) return bad('authorRef 不合法');
    out.authorRef = { selector: sel, from };
  }

  const adSelectors = selList(r.adSelectors); if (!adSelectors) return bad('adSelectors 不合法');
  if (adSelectors.length) out.adSelectors = adSelectors;
  const nonPostHide = selList(r.nonPostHide); if (!nonPostHide) return bad('nonPostHide 不合法');
  if (nonPostHide.length) out.nonPostHide = nonPostHide;

  if (r.adLabels != null) {
    if (!Array.isArray(r.adLabels) || r.adLabels.length > 30 || !r.adLabels.every((s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 20)) {
      return bad('adLabels 需为不超过 30 条、每条不超过 20 字的文字');
    }
    out.adLabels = r.adLabels.slice();
  }

  if (r.focusPaths != null) {
    if (!Array.isArray(r.focusPaths) || r.focusPaths.length > 10 || !r.focusPaths.every((p: unknown) => typeof p === 'string' && /^\/[\w\-./]{0,80}$/.test(p))) {
      return bad('focusPaths 需为以 / 开头的路径前缀');
    }
    out.focusPaths = r.focusPaths.slice();
  }

  if (r.profile != null) {
    const path = safeRegexSource(r.profile?.path);
    if (!path) return bad('profile.path 不是安全的正则（不能过长，不能含嵌套量词或环视）');
    const prof: RecipeProfile = { path };
    if (r.profile.reserved != null) {
      if (!Array.isArray(r.profile.reserved) || r.profile.reserved.length > 60 || !r.profile.reserved.every((s: unknown) => typeof s === 'string' && s.length <= 30)) return bad('profile.reserved 不合法');
      prof.reserved = r.profile.reserved.slice();
    }
    for (const k of ['marker', 'name', 'avatar'] as const) {
      if (r.profile[k] != null) {
        const s = validSelector(r.profile[k]);
        if (!s) return bad(`profile.${k} 选择器不合法`);
        prof[k] = s;
      }
    }
    out.profile = prof;
  }

  return { ok: true, recipe: out };
}

// ---------- 存储 ----------
export async function loadStore(): Promise<RecipeStore> {
  const res = await chrome.storage.local.get({ [RECIPES_KEY]: {} });
  const saved = (res[RECIPES_KEY] || {}) as Partial<RecipeStore>;
  return {
    installed: Array.isArray(saved.installed) ? saved.installed : [],
    state: saved.state && typeof saved.state === 'object' ? saved.state : {},
  };
}

export async function saveStore(store: RecipeStore): Promise<void> {
  await chrome.storage.local.set({ [RECIPES_KEY]: store });
}

export function allRecipes(store: RecipeStore): Recipe[] {
  return [...BUILTIN_RECIPES, ...store.installed];
}

export function stateOf(store: RecipeStore, id: string): RecipeState {
  const s = store.state[id];
  return { ...DEFAULT_STATE, ...(s || {}), follows: Array.isArray(s?.follows) ? s!.follows : [] };
}

export function recipesForHost(store: RecipeStore, host: string): Recipe[] {
  const h = host.toLowerCase();
  return allRecipes(store).filter((r) => r.hosts.some((x) => h === x || h.endsWith('.' + x)));
}

export type InstallResult = { ok: true; recipe: Recipe } | { ok: false; error: string };

/** 校验后安装（同 id 视为更新；不允许覆盖内置配方） */
export async function installRecipe(raw: unknown): Promise<InstallResult> {
  const v = validateRecipe(raw);
  if (!v.ok) return v;
  if (isBuiltin(v.recipe.id)) return { ok: false, error: '该 id 是内置配方，不能覆盖' };
  const store = await loadStore();
  store.installed = [...store.installed.filter((r) => r.id !== v.recipe.id), v.recipe];
  await saveStore(store);
  return v;
}

export async function uninstallRecipe(id: string): Promise<void> {
  if (isBuiltin(id)) return;
  const store = await loadStore();
  store.installed = store.installed.filter((r) => r.id !== id);
  delete store.state[id];
  await saveStore(store);
}

export async function updateState(id: string, patch: Partial<RecipeState>): Promise<void> {
  const store = await loadStore();
  store.state[id] = { ...stateOf(store, id), ...patch };
  await saveStore(store);
}

export function hostOrigins(hosts: string[]): string[] {
  return hosts.flatMap((h) => [`https://${h}/*`, `https://*.${h}/*`]);
}

/** 解析用户输入的作者：@name / name / 主页链接 */
export function parseAuthorKey(input: string): string | null {
  let s = input.trim();
  try {
    if (/^https?:\/\//i.test(s)) s = new URL(s).pathname.split('/').filter(Boolean)[0] || '';
  } catch { return null; }
  s = s.replace(/^@/, '');
  return /^[\w.\-]{1,40}$/.test(s) ? s.toLowerCase() : null;
}

// ---------- 配方市场 ----------
export interface MarketEntry {
  id: string;
  name: string;
  description?: string;
  author?: string;
  version?: string;
  hosts: string[];
  /** 相对 MARKET_BASE 的文件名 */
  file: string;
}

function safeFile(f: unknown): string | null {
  return typeof f === 'string' && /^[a-z0-9-]{1,40}\.json$/.test(f) ? f : null;
}

export async function fetchMarketIndex(): Promise<MarketEntry[]> {
  const resp = await fetch(MARKET_BASE + 'index.json', { cache: 'no-cache' });
  if (!resp.ok) throw new Error('市场暂时不可用（' + resp.status + '）');
  const data = await resp.json();
  const out: MarketEntry[] = [];
  for (const e of Array.isArray(data?.recipes) ? data.recipes : []) {
    const file = safeFile(e?.file);
    const name = str(e?.name, 60);
    if (!file || !name || typeof e?.id !== 'string') continue;
    out.push({
      id: String(e.id).slice(0, 40), name, file,
      description: str(e.description, 200), author: str(e.author, 60), version: str(e.version, 20),
      hosts: Array.isArray(e.hosts) ? e.hosts.filter((h: unknown) => typeof h === 'string' && HOST_RE.test(h)).slice(0, 5) : [],
    });
  }
  return out;
}

export async function fetchMarketRecipe(file: string): Promise<unknown> {
  const f = safeFile(file);
  if (!f) throw new Error('配方文件名不合法');
  const resp = await fetch(MARKET_BASE + f, { cache: 'no-cache' });
  if (!resp.ok) throw new Error('下载配方失败（' + resp.status + '）');
  return resp.json();
}
