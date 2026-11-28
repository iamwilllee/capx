// 配方市场的纯策略：风险评估、提交体积。无 Worker 依赖，可直接单测。
import type { Recipe } from '@capx/recipe-core'

export const marketLimits = {
  maxRecipeBytes: 12_000,
  maxNote: 500,
  maxPending: 200,
  submitPerMinute: 3,
  adminPerMinute: 30,
  installPerMinute: 30,
} as const

/** 域名里出现这些词，说明可能是银行、支付、邮箱、登录或密码类站点：隐藏元素可能遮住安全提示。 */
const sensitiveHost =
  /(bank|banking|pay|wallet|login|signin|sso|auth|account|mail|secure|vault|passw|crypto|exchange|gov)/i
/** 过宽的选择器会把整页内容都当成条目。 */
const broadSelector =
  /^\s*(\*|html|body|main|header|footer|div|span|p|a|section|article|ul|li)\s*$/i

/** 返回需要人工重点审核的原因；没有则 null。不会自动拒绝。 */
export function assessRisk(recipe: Recipe): string | null {
  const reasons: string[] = []
  const hits = recipe.hosts.filter((h) => sensitiveHost.test(h))
  if (hits.length) reasons.push(`sensitive host: ${hits.join(', ')}`)
  const selectors = [
    recipe.item,
    ...(recipe.adSelectors ?? []),
    ...(recipe.nonPostHide ?? []),
    ...(recipe.hideBlocks ?? []),
    ...(recipe.hide ?? []).map((h) => h.selector),
  ].filter((s): s is string => !!s)
  const broad = selectors.filter((s) => broadSelector.test(s))
  if (broad.length) reasons.push(`overly broad selector: ${broad.join(', ')}`)
  if ((recipe.adLabels?.length ?? 0) > 20) reasons.push('many ad labels')
  if ((recipe.hide?.length ?? 0) > 50) reasons.push(`many hide rules: ${recipe.hide!.length}`)
  return reasons.length ? reasons.join('; ') : null
}

export function summarize(recipe: Recipe) {
  return {
    id: recipe.id,
    name: recipe.name,
    description: recipe.description ?? '',
    author: recipe.author ?? '',
    version: recipe.version ?? '',
    hosts: recipe.hosts,
  }
}
