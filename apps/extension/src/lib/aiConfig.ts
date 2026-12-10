// AI 助手配置：用户自带 API Key，只存本机；调用在 background 完成。
import type { Candidate } from './aiLocal';

export type Provider = 'openai' | 'deepseek' | 'anthropic' | 'custom';

export interface AiConfig {
  provider: Provider;
  apiKey: string;
  model: string;
  baseUrl: string; // custom 用
}

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'openai',
  apiKey: '',
  model: 'gpt-4o-mini',
  baseUrl: '',
};

export const PROVIDER_PRESETS: Record<Exclude<Provider, 'custom'>, { name: string; base: string; model: string; origin: string }> = {
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', origin: 'https://api.openai.com/*' },
  deepseek: { name: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', origin: 'https://api.deepseek.com/*' },
  anthropic: { name: 'Anthropic', base: 'https://api.anthropic.com/v1', model: 'claude-3-5-haiku-latest', origin: 'https://api.anthropic.com/*' },
};

const KEY = 'capxAiConfig';

export async function loadAiConfig(): Promise<AiConfig> {
  const res = await browser.storage.local.get({ [KEY]: DEFAULT_AI_CONFIG });
  return { ...DEFAULT_AI_CONFIG, ...(res[KEY] as Partial<AiConfig>) };
}

export async function saveAiConfig(cfg: AiConfig): Promise<void> {
  await browser.storage.local.set({ [KEY]: cfg });
}

export function apiOrigin(cfg: AiConfig): string | null {
  if (cfg.provider === 'custom') {
    try { return new URL(cfg.baseUrl).origin + '/*'; } catch { return null; }
  }
  return PROVIDER_PRESETS[cfg.provider].origin;
}

export interface AiDecision { id: number; reason: string }

/** AI 产出的一条编辑指令：id 指向页面骨架里的元素编号 */
export interface AiEdit {
  action: 'remove' | 'style' | 'replace' | 'insert';
  /** 目标元素编号；style 作用于整页时为 -1 */
  id: number;
  reason: string;
  css?: string;
  html?: string;
  position?: 'before' | 'after' | 'prepend' | 'append';
}

const CLEAN_PROMPT = `你在帮用户清理网页上不想看的内容。我会给你一份页面元素清单，每个元素有编号 id、标签、class、可见文本片段、定位方式和位置尺寸。

请挑出属于「广告 / 推广 / 赞助 / 弹窗 / 悬浮条 / 推荐位 / 侧边广告 / Cookie 提示 / 订阅框」这类干扰内容的元素。

严格规则：
- 只返回干扰元素的 id，不要返回正文、文章、评论、帖子、导航菜单、按钮或用户想看的信息。
- 拿不准就不要选，宁可漏掉也不要误伤。
- 只返回 JSON，不要任何解释文字，格式：{"items":[{"id":12,"reason":"顶部广告横幅"},{"id":34,"reason":"右侧推荐"}]}
- 如果没有符合条件的元素，返回 {"items":[]}`;

const EDIT_PROMPT = `你在帮用户改造网页。用户会用一句话说明想要什么，你要把它变成一组可执行的编辑指令。

我会给你页面元素清单，每个元素有：编号 id、标签 tag、class、可见文本 text、定位方式 pos、位置尺寸 rect（[左,上,宽,高]）、role。
清单按文档顺序排列。请结合 rect 判断布局：左中右三栏看 rect[0] 和 rect[2]，顶部看 rect[1]。

你可以输出四种动作：
- remove：隐藏元素。给 id。
- style：注入 CSS。给 css 字符串；作用于整页时 id 用 -1，作用于某元素时给它的 id（CSS 里用 [data-capx-edit="编号"] 选中它）。
- replace：把元素内容替换成你写的 HTML。给 id 和 html。
- insert：在元素旁边插入 HTML。给 id、html、position（before/after/prepend/append）。

规则：
- 只做用户要求的事，不要顺手改别的。
- 定位要准：说「右栏」就找最右侧那一列的容器，不是里面的某个小元素。优先选能包住整个区域的容器。
- html 里可以带 <style> 和 <script>，脚本要自包含、不依赖外部库、不发网络请求、不读取 cookie。
- 需要计时器时用 setInterval，并在脚本里做好清理，避免重复注入后叠加。
- 样式尽量用作用域选择器，避免污染整站；除非用户明确要求改全站风格。
- 拿不准目标就不要输出那条指令。
- 只返回 JSON，不要解释文字：
{"edits":[{"action":"remove","id":12,"reason":"隐藏右侧推荐"},{"action":"replace","id":30,"reason":"右栏换成时钟","html":"<div>...</div>"}]}
- 无法完成时返回 {"edits":[],"note":"说明原因"}`;

/** 清理模式：挑干扰元素（兼容原行为） */
export async function callLlm(cfg: AiConfig, nodes: unknown[]): Promise<AiDecision[]> {
  const text = await request(cfg, CLEAN_PROMPT, JSON.stringify(nodes), 1024);
  return parseDecisions(text);
}

/** 改造模式：按用户一句话产出编辑指令 */
export async function callLlmEdit(cfg: AiConfig, nodes: unknown[], instruction: string): Promise<{ edits: AiEdit[]; note?: string }> {
  const user = `用户的要求：${instruction}\n\n页面元素清单：\n${JSON.stringify(nodes)}`;
  const text = await request(cfg, EDIT_PROMPT, user, 4096);
  return parseEdits(text);
}

async function request(cfg: AiConfig, system: string, userContent: string, maxTokens: number): Promise<string> {
  const isAnthropic = cfg.provider === 'anthropic';
  const base = cfg.provider === 'custom' ? cfg.baseUrl.replace(/\/$/, '') : PROVIDER_PRESETS[cfg.provider].base;
  const url = isAnthropic ? `${base}/messages` : `${base}/chat/completions`;

  let resp: Response;
  if (isAnthropic) {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: userContent }],
      }),
    });
  } else {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userContent },
        ],
      }),
    });
  }

  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    throw new Error(`API ${resp.status}: ${t.slice(0, 160)}`);
  }
  const data = await resp.json() as any;
  if (isAnthropic) return (data?.content || []).map((b: any) => b?.text || '').join('');
  return data?.choices?.[0]?.message?.content || '';
}

function stripFence(text: string): string {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) s = fence[1].trim();
  return s;
}

function parseEdits(text: string): { edits: AiEdit[]; note?: string } {
  try {
    const obj = JSON.parse(stripFence(text));
    const raw = Array.isArray(obj?.edits) ? obj.edits : [];
    const edits: AiEdit[] = [];
    for (const x of raw) {
      const action = x?.action;
      if (action !== 'remove' && action !== 'style' && action !== 'replace' && action !== 'insert') continue;
      const id = Number(x?.id);
      if (!Number.isFinite(id)) continue;
      const e: AiEdit = { action, id, reason: String(x.reason || 'AI 改造').slice(0, 80) };
      if (action === 'style') {
        if (typeof x.css !== 'string' || !x.css.trim()) continue;
        e.css = x.css.slice(0, 20000);
      }
      if (action === 'replace' || action === 'insert') {
        if (typeof x.html !== 'string' || !x.html.trim()) continue;
        e.html = x.html.slice(0, 20000);
      }
      if (action === 'insert') {
        const p = x.position;
        e.position = p === 'before' || p === 'prepend' || p === 'append' ? p : 'after';
      }
      edits.push(e);
    }
    const note = typeof obj?.note === 'string' ? obj.note.slice(0, 200) : undefined;
    return { edits, note };
  } catch {
    return { edits: [] };
  }
}

function parseDecisions(text: string): AiDecision[] {
  try {
    const obj = JSON.parse(stripFence(text));
    const items = Array.isArray(obj?.items) ? obj.items : [];
    return items
      .filter((x: any) => Number.isFinite(Number(x?.id)))
      .map((x: any) => ({ id: Number(x.id), reason: String(x.reason || 'AI 判定为干扰内容').slice(0, 40) }));
  } catch {
    return [];
  }
}

export interface AiPreview extends Candidate {
  reason: string;
}
