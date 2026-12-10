// 扩展侧：配方存储（chrome.storage）与配方市场客户端。
// 类型、校验、内置配方来自 @capx/recipe-core（与市场站点共用同一份校验）。
import {
  type Recipe, type RecipeState, type MarketEntry, type HideSpec, type EditSpec,
  BUILTIN_RECIPES, DEFAULT_STATE, isBuiltin, isLocal, localRecipeId, validateRecipe, hostMatches,
  validateEdit, MAX_EDITS,
} from '@capx/recipe-core';

export * from '@capx/recipe-core';

export const RECIPES_KEY = 'capxRecipes';

/** 配方市场站点（Cloudflare Worker）。构建时用 WXT_MARKET_ORIGIN 覆盖；绑定正式域名后改这里或环境变量。 */
export const MARKET_SITE: string =
  ((import.meta as any).env?.WXT_MARKET_ORIGIN as string | undefined)?.replace(/\/$/, '') ||
  'https://capx-market.olvvlo-cn.workers.dev';
export const MARKET_ORIGIN = MARKET_SITE + '/*';

export interface RecipeStore {
  installed: Recipe[];
  state: Record<string, RecipeState>;
}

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
  return allRecipes(store).filter((r) => hostMatches(r.hosts, host));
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

// ---------- 本机自定义配方（原「隐藏元素」规则的新家） ----------
/** 取出（必要时创建）某站点的本机配方。只改内存里的 store，调用方负责 saveStore */
export function ensureLocal(store: RecipeStore, host: string): Recipe {
  const id = localRecipeId(host);
  let r = store.installed.find((x) => x.id === id);
  if (!r) {
    r = { schema: 1, id, name: `${host} · 我的改造`, hosts: [host.toLowerCase()], hide: [] };
    store.installed.push(r);
  }
  if (!r.hide) r.hide = [];
  return r;
}

/** 换肤背景图单独存放（体积大，不放进配方存储，避免每次改配方都整块重写） */
export function skinImageKey(recipeId: string): string {
  return 'capxSkinImage:' + recipeId;
}

/** 更新本站本机配方的换肤取值与自定义 CSS */
export async function updateLocalSkin(host: string, patch: { theme?: Partial<NonNullable<Recipe['theme']>>; css?: string }): Promise<void> {
  const store = await loadStore();
  const local = ensureLocal(store, host);
  if (patch.theme) local.theme = { enabled: false, ...(local.theme || {}), ...patch.theme };
  if (patch.css !== undefined) local.css = patch.css.slice(0, 20_000);
  await saveStore(store);
}

// ---------- 编辑规则（删 / 改 / 替 / 插），只存本机配方 ----------

export function newEditId(): string {
  return `e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function editsForHost(host: string): Promise<EditSpec[]> {
  const store = await loadStore();
  const id = localRecipeId(host);
  const local = store.installed.find((x) => x.id === id);
  // 与隐藏规则一致：停用本站配方时，它的改造也不再生效
  if (!local || !stateOf(store, id).enabled) return [];
  return local.edits || [];
}

/** 追加编辑规则；同 action+selector+内容 视为重复，跳过 */
export async function addEdits(host: string, list: EditSpec[]): Promise<number> {
  const store = await loadStore();
  const local = ensureLocal(store, host);
  if (!local.edits) local.edits = [];
  let added = 0;
  for (const raw of list) {
    if (local.edits.length >= MAX_EDITS) break;
    const v = validateEdit(raw);
    if (!v.ok) continue;
    const e = v.edit;
    const dup = local.edits.some((x) =>
      x.action === e.action && x.selector === e.selector && x.css === e.css && x.html === e.html);
    if (dup) continue;
    local.edits.push(e);
    added++;
  }
  if (added) {
    // 停用过的本机配方，新保存的改造应当立即生效
    if (store.state[local.id]) store.state[local.id]!.enabled = true;
    await saveStore(store);
  }
  return added;
}

export async function removeEdit(host: string, id: string): Promise<void> {
  const store = await loadStore();
  const local = ensureLocal(store, host);
  local.edits = (local.edits || []).filter((e) => e.id !== id);
  await saveStore(store);
}

export async function setEditEnabled(host: string, id: string, enabled: boolean): Promise<void> {
  const store = await loadStore();
  const local = ensureLocal(store, host);
  const e = (local.edits || []).find((x) => x.id === id);
  if (!e) return;
  e.enabled = enabled;
  await saveStore(store);
}

export async function clearEdits(host: string): Promise<void> {
  const store = await loadStore();
  const local = ensureLocal(store, host);
  local.edits = [];
  await saveStore(store);
}

const LEGACY_HIDE_KEY = 'capxHideRules';

/** 把旧版 capxHideRules（按站点分组的隐藏规则）搬进各站点的本机配方，然后删除旧键。幂等。 */
export async function migrateLegacyHideRules(): Promise<number> {
  const res = await chrome.storage.local.get(LEGACY_HIDE_KEY);
  const legacy = res[LEGACY_HIDE_KEY] as Record<string, any[]> | undefined;
  if (!legacy || typeof legacy !== 'object') return 0;
  const store = await loadStore();
  let moved = 0;
  for (const [host, rules] of Object.entries(legacy)) {
    if (!Array.isArray(rules) || !rules.length) continue;
    const local = ensureLocal(store, host);
    for (const r of rules) {
      if (!r || typeof r.selector !== 'string') continue;
      if (local.hide!.some((h) => h.selector === r.selector && h.scope === r.scope)) continue;
      local.hide!.push({
        id: String(r.id || newHideId()), selector: r.selector, scope: r.scope === 'shadow' ? 'shadow' : 'light',
        label: String(r.label || r.selector).slice(0, 80), tag: r.tag, anchor: r.anchor,
        enabled: r.enabled !== false, createdAt: r.createdAt, matches: r.matches,
      } as HideSpec);
      moved++;
    }
  }
  await saveStore(store);
  await chrome.storage.local.remove(LEGACY_HIDE_KEY);
  return moved;
}

export function newHideId(): string {
  return `r_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 导出 / 提交用：本机配方换一个可分享的 id（my- 前缀保留给每台机器自己），去掉本机统计字段 */
export function shareable(recipe: Recipe): Recipe {
  const out: Recipe = JSON.parse(JSON.stringify(recipe));
  if (isLocal(out.id)) {
    const slug = out.id.slice(3).slice(0, 30) || 'site';
    out.id = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    out.name = out.name.replace(' · 我的改造', ' · 自定义隐藏');
  }
  out.hide = out.hide?.map(({ createdAt: _c, matches: _m, ...rest }) => rest);
  if (out.hide && !out.hide.length) delete out.hide;
  // 自定义 CSS、编辑规则与本机背景图不随配方分享（edits 可含任意代码）
  delete out.css;
  delete out.edits;
  if (out.theme) delete out.theme.image;
  return out;
}

export async function updateState(id: string, patch: Partial<RecipeState>): Promise<void> {
  const store = await loadStore();
  store.state[id] = { ...stateOf(store, id), ...patch };
  await saveStore(store);
}


// ---------- 配方市场客户端（直接调用 Worker API，不嵌入远程页面） ----------
export type { MarketEntry };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(MARKET_SITE + path, { cache: 'no-cache', ...init });
  if (!resp.ok) throw new Error(`市场暂时不可用（${resp.status}）`);
  return resp.json() as Promise<T>;
}

export async function fetchMarketIndex(q = ''): Promise<MarketEntry[]> {
  const data = await api<{ recipes?: MarketEntry[] }>('/api/recipes' + (q ? `?q=${encodeURIComponent(q)}` : ''));
  const out: MarketEntry[] = [];
  for (const e of Array.isArray(data?.recipes) ? data.recipes : []) {
    if (typeof e?.id !== 'string' || typeof e?.name !== 'string' || !Array.isArray(e.hosts)) continue;
    out.push({ ...e, hosts: e.hosts.filter((h) => typeof h === 'string').slice(0, 5) });
  }
  return out;
}

/** 下载配方正文。调用方必须再过一次 validateRecipe，不信任服务器 */
export async function fetchMarketRecipe(id: string): Promise<unknown> {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('配方 id 不合法');
  const data = await api<{ recipe?: unknown }>('/api/recipes/' + id);
  return data.recipe;
}

/** 安装后上报一次计数（只发 id，不带任何用户信息；失败不影响安装） */
export async function reportInstall(id: string): Promise<void> {
  try { await fetch(`${MARKET_SITE}/api/recipes/${id}/install`, { method: 'POST' }); } catch { /* ignore */ }
}

/** 「提交到市场」页面地址：配方放在 # 片段里，片段不会发给服务器 */
export function submitUrl(recipe: Recipe): string {
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(shareable(recipe)))));
  return `${MARKET_SITE}/submit#recipe=${b64}`;
}
