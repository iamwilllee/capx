import type { XHidden } from './recipe';

export const labels: Record<XHidden, string> = {
  premium: '隐藏 Premium 导航',
  creator: '隐藏创作者入口',
  grok: '隐藏 Grok 导航',
  subscribe: '隐藏订阅卡片',
  trends: '隐藏热门趋势',
  suggestions: '隐藏推荐关注',
};

export function webLink(raw: string) {
  try {
    const url = new URL(raw);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    /* 无效地址 */
  }
  return null;
}
