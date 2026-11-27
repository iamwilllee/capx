// 站点改造（Remix）配置：目前只有 X（x.com / twitter.com）。
// 弹窗与内容脚本共用同一份存储：chrome.storage.local['capxRemix'].x

export const REMIX_KEY = 'capxRemix';

export interface Follow {
  /** 小写、不带 @ */
  handle: string;
  name?: string;
  /** 头像 URL（从页面里读到的 twimg 地址，只用于在 X 页面里显示） */
  avatar?: string;
  addedAt: number;
}

export interface XRemix {
  /** 隐藏推广推文 */
  hideAds: boolean;
  /** 在右侧栏显示「常看博主」卡片 */
  widget: boolean;
  /** 专注模式：首页时间线只显示常看博主的推文 */
  focus: boolean;
  follows: Follow[];
}

export const DEFAULT_X: XRemix = { hideAds: true, widget: true, focus: false, follows: [] };

export function isXHost(host: string): boolean {
  return /(^|\.)(x|twitter)\.com$/i.test(host);
}

/** 解析用户输入：@name、name、https://x.com/name 都接受；非法返回 null */
export function parseHandle(input: string): string | null {
  let s = input.trim();
  const m = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#\s]+)/i);
  if (m?.[1]) s = m[1];
  s = s.replace(/^@/, '');
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s.toLowerCase() : null;
}

export async function loadX(): Promise<XRemix> {
  const res = await browser.storage.local.get({ [REMIX_KEY]: {} as any });
  const saved = ((res[REMIX_KEY] as any)?.x || {}) as Partial<XRemix>;
  return { ...DEFAULT_X, ...saved, follows: Array.isArray(saved.follows) ? saved.follows : [] };
}

export async function saveX(x: XRemix): Promise<void> {
  const res = await browser.storage.local.get({ [REMIX_KEY]: {} as any });
  await browser.storage.local.set({ [REMIX_KEY]: { ...(res[REMIX_KEY] as any), x } });
}
