// 扩展侧：配方存储（chrome.storage）与配方市场客户端。
// 类型、校验、内置配方来自 @capx/recipe-core（与市场站点共用同一份校验）。
import {
  type Recipe, type RecipeState, type MarketEntry,
  BUILTIN_RECIPES, DEFAULT_STATE, isBuiltin, validateRecipe, hostMatches,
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
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(recipe))));
  return `${MARKET_SITE}/submit#recipe=${b64}`;
}
