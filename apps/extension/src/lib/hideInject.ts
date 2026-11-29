// 隐藏脚本的按需注入工具，popup 与 background 共用。
// 只有用户授予了对应站点权限，注入才会成功。

export interface HideInjectResult {
  ok: boolean;
  error?: string;
}

async function pingHide(tabId: number): Promise<boolean> {
  try {
    const pong = await browser.tabs.sendMessage(tabId, { type: 'capx:hide-ping' });
    return !!pong?.ok;
  } catch {
    return false;
  }
}

/** 确保隐藏脚本已注入当前标签页（已注入则直接返回） */
export async function ensureHideInjected(tabId: number): Promise<HideInjectResult> {
  if (await pingHide(tabId)) return { ok: true };

  try {
    await browser.scripting.insertCSS({
      target: { tabId },
      files: ['/content-scripts/hide.css'],
    });
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/content-scripts/hide.js'],
    });
  } catch (e: any) {
    const raw = e?.message || '';
    return {
      ok: false,
      error: /cannot access|permission/i.test(raw)
        ? '无权限注入此页面，请重新点击图标授权'
        : '无法注入此页面：' + (raw || '未知错误'),
    };
  }

  if (await pingHide(tabId)) return { ok: true };
  return { ok: false, error: '隐藏脚本注入后未响应' };
}

/** 进入拾取模式 */
export async function startHidePicking(tabId: number): Promise<HideInjectResult> {
  const injected = await ensureHideInjected(tabId);
  if (!injected.ok) return injected;
  try {
    const res = await browser.tabs.sendMessage(tabId, { type: 'capx:hide-pick' });
    return (res as HideInjectResult) || { ok: true };
  } catch (e: any) {
    return { ok: false, error: '启动拾取失败：' + (e?.message || '未知错误') };
  }
}

export interface RuleProbe {
  /** 选择器在当前页面匹配到的元素数 */
  matches: number;
  /** 其中仍然可见（未被隐藏）的数量 */
  visible: number;
  /** 是否靠文本锚点兜底才找到 */
  viaAnchor: boolean;
}

/** 在当前页面实测一条规则的命中情况，用于弹窗诊断 */
export async function probeRule(
  tabId: number,
  selector: string,
  scope: 'light' | 'shadow',
  anchor?: string,
  tag?: string,
): Promise<RuleProbe | null> {
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId },
      func: (sel: string, sc: string, anch: string, tg: string) => {
        try {
          let els: Element[] = [];
          if (sc === 'shadow') {
            const walk = (root: Document | ShadowRoot) => {
              let hosts: Element[] = [];
              try { hosts = Array.from(root.querySelectorAll('*')); } catch { /* ignore */ }
              for (const host of hosts) {
                if (!host.shadowRoot) continue;
                try { els.push(...Array.from(host.shadowRoot.querySelectorAll(sel))); } catch { /* ignore */ }
                walk(host.shadowRoot);
              }
            };
            walk(document);
          } else {
            els = Array.from(document.querySelectorAll(sel));
          }
          let viaAnchor = false;
          // 与内容脚本保持一致：选择器匹配 0 个时用文本锚点兜底
          if (!els.length && anch) {
            let pool: Element[] = [];
            try { pool = Array.from(document.querySelectorAll(tg || '*')); } catch { pool = []; }
            els = pool.filter((el) => (el.textContent || '').replace(/\s+/g, ' ').trim().includes(anch));
            viaAnchor = els.length > 0;
          }
          let visible = 0;
          for (const el of els) {
            if (getComputedStyle(el).display !== 'none') visible++;
          }
          return { matches: els.length, visible, viaAnchor };
        } catch {
          return { matches: -1, visible: -1, viaAnchor: false };
        }
      },
      args: [selector, scope, anchor || '', tag || ''],
    });
    const r = res?.result as RuleProbe | undefined;
    return r ?? null;
  } catch {
    return null;
  }
}

async function pingRecipe(tabId: number): Promise<boolean> {
  try {
    const pong = await browser.tabs.sendMessage(tabId, { type: 'capx:recipe-ping' });
    return !!pong?.ok;
  } catch {
    return false;
  }
}

/** 确保站点配方引擎已注入当前标签页（已注入则直接返回） */
export async function ensureRecipeInjected(tabId: number): Promise<HideInjectResult> {
  if (await pingRecipe(tabId)) return { ok: true };
  try {
    await browser.scripting.insertCSS({ target: { tabId }, files: ['/content-scripts/recipe.css'] });
    await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/recipe.js'] });
  } catch (e: any) {
    return { ok: false, error: '无法注入配方引擎：' + (e?.message || '未知错误') };
  }
  return (await pingRecipe(tabId)) ? { ok: true } : { ok: false, error: '配方引擎注入后未响应' };
}

export interface RecipeDiag {
  /** 引擎在页面里留下的标记；没有说明引擎没在运行（页面是装扩展前打开的，或配方被禁用） */
  engine: boolean;
  items: number;
  posts: number;
  slot: boolean;
  widget: boolean;
  hidden: number;
}

/** 在当前页面实测一份配方的命中情况，让「没变化」不再是黑盒 */
export async function probeRecipe(
  tabId: number,
  recipe: { id: string; item?: string; post?: string; slot?: string },
): Promise<RecipeDiag | null> {
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId },
      func: (id: string, item: string, post: string, slot: string) => {
        const count = (sel: string, root: ParentNode = document) => {
          if (!sel) return 0;
          try { return root.querySelectorAll(sel).length; } catch { return 0; }
        };
        const marker = (document.documentElement.getAttribute('data-capx-recipes') || '').split(',');
        let posts = 0;
        if (post && item) {
          try { document.querySelectorAll(item).forEach((i) => { if (i.querySelector(post)) posts++; }); } catch { /* ignore */ }
        }
        let slotEl: Element | null = null;
        try { slotEl = slot ? document.querySelector(slot) : null; } catch { slotEl = null; }
        return {
          engine: marker.includes(id),
          items: count(item),
          posts,
          slot: !!slotEl,
          widget: !!document.querySelector('.capx-r-widget[data-capx-recipe="' + id + '"]'),
          hidden: count('[data-capx-r-hide]'),
        };
      },
      args: [recipe.id, recipe.item || '', recipe.post || '', recipe.slot || ''],
    });
    return (res?.result as RecipeDiag | undefined) ?? null;
  } catch {
    return null;
  }
}

/** 授权匹配模式（https://*.x.com/*、https://x.com/*）是否覆盖某个主机名 */
export function originCovers(pattern: string, host: string): boolean {
  const m = /^(\*|https?):\/\/([^/]+)\//.exec(pattern);
  if (!m) return false;
  const h = host.toLowerCase();
  const p = m[2]!.toLowerCase();
  if (p === '*') return true;
  if (p.startsWith('*.')) { const base = p.slice(2); return h === base || h.endsWith('.' + base); }
  return h === p;
}

/**
 * 停用本站：先让页面里的脚本立即拆除（恢复被隐藏的元素、移除换肤），
 * 再撤销所有覆盖这个站点的授权（启用配方时可能申请过 *.域名 和关联域名）。
 * 返回撤销了哪些授权；ok=false 表示浏览器拒绝了撤销。
 */
export async function disableSite(tabId: number, host: string, keep: string[] = []): Promise<{ ok: boolean; removed: string[] }> {
  try { await browser.tabs.sendMessage(tabId, { type: 'capx:site-off' }); } catch { /* 页面里没有脚本 */ }
  let origins: string[] = [];
  try { origins = (await browser.permissions.getAll()).origins || []; } catch { origins = []; }
  const removed = origins.filter((o) => !keep.includes(o) && originCovers(o, host));
  if (!removed.length) return { ok: true, removed };
  let ok = false;
  try { ok = await browser.permissions.remove({ origins: removed }); } catch { ok = false; }
  return { ok, removed };
}
