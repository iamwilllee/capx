// 扩展侧：配方存储（chrome.storage）与本地导入。
// 类型、校验、内置配方来自 @capx/recipe-core（与市场站点共用同一份校验）。
import {
  type Recipe, type RecipeState,
  BUILTIN_RECIPES, DEFAULT_STATE, localRecipeId, hostMatches,
} from '@capx/recipe-core';

export * from '@capx/recipe-core';

export const RECIPES_KEY = 'capxRecipes';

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

export function newHideId(): string {
  return `r_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function updateState(id: string, patch: Partial<RecipeState>): Promise<void> {
  const store = await loadStore();
  store.state[id] = { ...stateOf(store, id), ...patch };
  await saveStore(store);
}
