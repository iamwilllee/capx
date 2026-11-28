// 隐藏规则：底层已并入站点配方（chrome.storage['capxRecipes']）。
// 你拾取的规则存在每个站点的本机配方（id: my-<域名>）的 hide 字段里；
// 已安装配方自带的 hide 规则也会一起生效。对上层（hide.js / 弹窗）保持原来的接口。

import type { HideSpec } from '@capx/recipe-core';
import { ensureLocal, isLocal, loadStore, newHideId, recipesForHost, saveStore, stateOf } from './recipe';

export interface HideRule {
  id: string;
  host: string;
  /** CSS 选择器（light 用 document.querySelectorAll，shadow 在各 shadowRoot 内查询） */
  selector: string;
  scope: 'light' | 'shadow';
  /** 人类可读的简短描述 */
  label: string;
  /** 元素标签名，配合 anchor 做兜底匹配 */
  tag?: string;
  /** 文本锚点：选择器失效（匹配 0 个）时用它找回元素 */
  anchor?: string;
  createdAt: number;
  /** 创建时命中的元素数量 */
  matches: number;
  /** 临时禁用（不删规则，只是不生效） */
  enabled: boolean;
  /** 规则所属的配方 */
  recipeId?: string;
  /** 来自其他配方（不是你在本机拾取的）时的配方名 */
  fromRecipe?: string;
}

export type HideRuleMap = Record<string, HideRule[]>;

function toRule(spec: HideSpec, host: string, recipeId: string, recipeName: string): HideRule {
  return {
    id: spec.id, host, selector: spec.selector, scope: spec.scope, label: spec.label,
    tag: spec.tag, anchor: spec.anchor,
    createdAt: spec.createdAt ?? 0, matches: spec.matches ?? 0, enabled: spec.enabled !== false,
    recipeId, fromRecipe: isLocal(recipeId) ? undefined : recipeName,
  };
}

/** 当前站点生效的全部隐藏规则：本机拾取的 + 已启用配方自带的 */
export async function getRulesForHost(host: string): Promise<HideRule[]> {
  const store = await loadStore();
  const out: HideRule[] = [];
  for (const r of recipesForHost(store, host)) {
    if (!r.hide?.length || !stateOf(store, r.id).enabled) continue;
    for (const spec of r.hide) out.push(toRule(spec, host, r.id, r.name));
  }
  return out;
}

/** 所有站点上你在本机拾取的规则，按站点分组 */
export async function getAllRules(): Promise<HideRuleMap> {
  const store = await loadStore();
  const map: HideRuleMap = {};
  for (const r of store.installed) {
    if (!isLocal(r.id) || !r.hide?.length) continue;
    const host = r.hosts[0]!;
    map[host] = r.hide.map((h) => toRule(h, host, r.id, r.name));
  }
  return map;
}

/** 新拾取的规则写进该站点的本机配方（同选择器不重复） */
export async function addHideRule(rule: HideRule): Promise<void> {
  const store = await loadStore();
  const local = ensureLocal(store, rule.host);
  if (local.hide!.some((h) => h.selector === rule.selector && h.scope === rule.scope)) return;
  local.hide!.push({
    id: rule.id, selector: rule.selector, scope: rule.scope, label: rule.label,
    tag: rule.tag, anchor: rule.anchor, enabled: rule.enabled !== false,
    createdAt: rule.createdAt, matches: rule.matches,
  });
  // 本机配方被停用过的话，新拾取的规则应当生效
  if (store.state[local.id]) store.state[local.id]!.enabled = true;
  await saveStore(store);
}

function findSpec(store: Awaited<ReturnType<typeof loadStore>>, id: string) {
  for (const r of store.installed) {
    const i = r.hide?.findIndex((h) => h.id === id) ?? -1;
    if (i >= 0) return { recipe: r, index: i };
  }
  return null;
}

export async function removeHideRule(_host: string, id: string): Promise<void> {
  const store = await loadStore();
  const hit = findSpec(store, id);
  if (!hit) return;
  hit.recipe.hide!.splice(hit.index, 1);
  await saveStore(store);
}

export async function setRuleEnabled(_host: string, id: string, enabled: boolean): Promise<void> {
  const store = await loadStore();
  const hit = findSpec(store, id);
  if (!hit) return;
  hit.recipe.hide![hit.index]!.enabled = enabled;
  await saveStore(store);
}

/** 清空本机拾取的规则：指定站点，或全部站点。不动其他配方自带的规则 */
export async function clearHideRules(host?: string): Promise<void> {
  const store = await loadStore();
  for (const r of store.installed) {
    if (!isLocal(r.id)) continue;
    if (!host || r.hosts[0] === host.toLowerCase()) r.hide = [];
  }
  await saveStore(store);
}

export function newRuleId(): string {
  return newHideId();
}
