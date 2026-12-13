// 站点配方（Recipe）核心：类型、校验、内置配方。纯函数，无浏览器 API 依赖；
// 扩展（浏览器）与配方市场（Cloudflare Worker）共用同一份校验。
// 站点配方（Recipe）：声明式的「页面改造」描述，只有数据，没有代码。
// 引擎（src/content/recipe-engine.js）按配方里的选择器去：隐藏推广 / 插入名单模块 / 专注模式。
// 配方可以内置、导入、导出，也可以来自配方市场；所有来源都必须先过 validateRecipe。

export interface RecipeProfile {
  /** 匹配主页路径的正则源码，第 1 个捕获组是作者标识 */
  path: string;
  reserved?: string[];
  /** 只有出现这个元素才认为是主页 */
  marker?: string;
  name?: string;
  avatar?: string;
}

/** 一条拾取出来的隐藏规则（原「隐藏元素」功能），属于某份配方 */
export interface HideSpec {
  id: string;
  /** CSS 选择器；shadow 作用域时在各个 open shadowRoot 内查询 */
  selector: string;
  scope: 'light' | 'shadow';
  /** 人类可读的简短描述 */
  label: string;
  /** 元素标签名，配合 anchor 做兜底匹配 */
  tag?: string;
  /** 文本锚点：选择器匹配 0 个时用它找回元素 */
  anchor?: string;
  /** 临时禁用（不删规则） */
  enabled?: boolean;
  createdAt?: number;
  /** 创建时命中的元素数量 */
  matches?: number;
}

/**
 * 一条「页面编辑」：删除 / 改样式 / 替换 / 插入。
 * 手动拾取的隐藏是 action='remove' 的特例；AI 可以产出全部四种。
 * 与 HideSpec 并存：HideSpec 是历史数据，edits 是新的统一模型。
 */
export type EditAction = 'remove' | 'style' | 'replace' | 'insert';

export interface EditSpec {
  id: string;
  action: EditAction;
  /** 目标选择器；style 作用于整页时可省略 */
  selector?: string;
  scope?: 'light' | 'shadow';
  /** 人类可读描述，用于列表 */
  label: string;
  /** AI 给出的理由；手动创建时为空 */
  reason?: string;
  /** action='style'：CSS 文本 */
  css?: string;
  /** action='replace' / 'insert'：HTML 片段 */
  html?: string;
  /** action='insert'：插到目标之前还是之后（默认 after） */
  position?: 'before' | 'after' | 'prepend' | 'append';
  /** 元素标签 + 文本锚点，选择器失效时兜底 */
  tag?: string;
  anchor?: string;
  enabled?: boolean;
  createdAt?: number;
  /** 创建时命中的元素数 */
  matches?: number;
  /** 来源：手动拾取 / 本地算法 / AI */
  origin?: 'manual' | 'local' | 'ai';
}

/** 换肤的站点知识：去哪里取色、哪些弹层保持不透明、内容栏是谁、站点原生明暗怎么切 */
export interface SkinProbe { selector: string; prop: string }
export interface SkinSpec {
  /** 各角色的取色点：运行时读出站点当前主题的实际颜色 */
  probes?: Partial<Record<'bg' | 'text' | 'muted' | 'border' | 'accent', SkinProbe[]>>;
  /** 固定算作主题色的颜色（'r,g,b'），如 X 的默认蓝 */
  accent?: string[];
  /** 这些弹层（菜单、对话框、悬浮卡）里的卡片永远不透明，保证可读 */
  solid?: string[];
  /** 自己没有背景色、但上面有文字的区域（如 X 的左侧导航），也当卡片处理，避免文字直接压在背景图上 */
  surfaces?: string[];
  /** 内容栏（调宽度用） */
  content?: string;
  /** 内容栏的外层容器：调宽时解除它们的宽度限制 */
  contentParents?: string[];
  /** 站点原生明暗：通过站点自己的 cookie 切换 */
  nativeMode?: { cookie: string; options: Partial<Record<'light' | 'dim' | 'dark', string>> };
}

/** 换肤的取值（你的选择）。颜色都是 #rrggbb；没填的项保持站点原样 */
export interface Theme {
  enabled: boolean;
  /** 是否替换站点颜色（关掉时只改字体、宽度、背景图等） */
  recolor?: boolean;
  bg?: string;
  surface?: string;
  /** 卡片不透明度 0.2–1 */
  surfaceAlpha?: number;
  /** 卡片毛玻璃 0–40px（不透明度 < 1 时才生效） */
  blur?: number;
  text?: string;
  muted?: string;
  border?: string;
  accent?: string;
  font?: string;
  /** 内容栏宽度 480–1200px */
  width?: number;
  /** 站点原生明暗 */
  mode?: 'light' | 'dim' | 'dark';
  /** 是否使用本机上传的背景图（图片本身只存在本机，不随配方导出） */
  image?: boolean;
  /** 选中的预设名，仅用于界面回显 */
  preset?: string;
}

/** 本机自定义配方的 id 前缀：每个站点一份，存放你拾取的隐藏规则；外部配方不能用这个前缀 */
export const LOCAL_PREFIX = 'my-';

export interface Recipe {
  schema: 1;
  id: string;
  name: string;
  description?: string;
  author?: string;
  version?: string;
  hosts: string[];
  /** 信息流里的一条内容（要隐藏的最小单元，如 X 的 cellInnerDiv）。只做隐藏规则的配方可以没有 */
  item?: string;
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
  /** 内容里「缺少」这个元素就当作推广（X 的推广推文没有发布时间 <time>） */
  adWhenMissing?: string;
  /** 非内容条目里匹配这些选择器时，在专注模式下折叠（如推荐关注） */
  nonPostHide?: string[];
  /** 名单卡片的插入位置：容器选择器（沿单子节点下探到并列区块，插在第 2 个位置） */
  slot?: string;
  /** 更精确的插入位置：卡片插在包含它的那个并列区块之后（跳过紧随其后的空白占位块） */
  slotAnchor?: string;
  /** 「隐藏推广」开启时，整块隐藏这些页面模块（如侧栏推广卡）。匹配到的元素本身被隐藏 */
  hideBlocks?: string[];
  /** 专注模式只在这些路径前缀下生效 */
  focusPaths?: string[];
  profile?: RecipeProfile;
  /** 名单卡片标题，如「常看博主」 */
  listTitle?: string;
  /** 拾取出来的隐藏规则 */
  hide?: HideSpec[];
  /** 统一编辑规则（删/改/替/插）。只存本机配方，导入导出与提交都会剥离 */
  edits?: EditSpec[];
  /** 换肤：站点知识 */
  skin?: SkinSpec;
  /** 换肤：取值 */
  theme?: Theme;
  /** 自定义 CSS：只存在本机配方里，导入 / 导出 / 提交都会去掉（CSS 可借 url() 外泄页面内容） */
  css?: string;
}

export interface Follow {
  /** 作者标识，小写 */
  key: string;
  name?: string;
  avatar?: string;
  addedAt: number;
}

export type XProfile = 'free' | 'premium';
export type XHidden = 'premium' | 'creator' | 'grok' | 'subscribe' | 'trends' | 'suggestions';

export interface RecipeState {
  // 个人设置仅存本机，独立于可分享的配方内容
  xProfile?: XProfile;
  xHidden?: Partial<Record<XProfile, XHidden[]>>;
  widgetPosition?: 'sidebar' | 'left' | 'right';
  shortcuts?: { title: string; url: string }[];
  topics?: string[];
  collection?: {title:string; url:string; description?:string}[];
  /** 瀑布流（实验，目前只有内置 X 配方支持） */
  masonry?: boolean;
  enabled: boolean;
  hideAds: boolean;
  widget: boolean;
  focus: boolean;
  follows: Follow[];
}

export const DEFAULT_STATE: RecipeState = { enabled: true, hideAds: true, widget: true, focus: false, follows: [] };

// ---------- 内置配方 ----------
export const BUILTIN_RECIPES: Recipe[] = [
  {
    schema: 1,
    id: 'x',
    name: 'X（Twitter）',
    description: '隐藏推广推文；右侧栏常看博主名单；首页专注模式。',
    author: 'Capx',
    version: '4',
    hosts: ['x.com', 'twitter.com'],
    item: '[data-testid="cellInnerDiv"]',
    post: 'article',
    authorRef: { selector: '[data-testid="User-Name"] a[href^="/"]', from: 'href-path' },
    nameSel: '[data-testid="User-Name"] a[href^="/"] span span',
    avatarSel: '[data-testid="Tweet-User-Avatar"] img',
    adLabels: ['Ad', 'Promoted', '广告', '推广', '廣告', '推廣', 'Anzeige', 'Annonce', 'Anuncio', 'Publicidad', 'プロモーション', '広告', '광고'],
    // 2026-11 在真实页面核对：推广推文没有发布时间 <time>，普通推文都有。
    // 注意 placementTracking 出现在所有视频推文里，不能当推广标记。
    adWhenMissing: 'time',
    // /i/chat/bots/ 是时间线里的 Grok Bot 购物推广模块（不是推文）
    adSelectors: ['a[href^="/i/chat/bots/"]'],
    nonPostHide: ['[data-testid="UserCell"]'],
    // 侧栏里的 Premium / Grok Bot 推广卡。grokBotMark 只是卡片里一个 0×0 的 <span>，
    // 要隐藏的是包着它的 <aside>；Premium 订阅卡单独由预设控制
    hideBlocks: [
      '[data-testid="sidebarColumn"] aside:has([data-testid="grokBotMark"])',

    ],
    slot: '[data-testid="sidebarColumn"]',
    // 侧栏顶部的搜索框是 position:fixed，后面跟一个空白占位块；卡片插在它们之后
    slotAnchor: '[data-testid="SearchBox_Search_Input"]',
    focusPaths: ['/home'],
    listTitle: '常看博主',
    skin: {
      // 运行时取色：浅色 / 暗色 / 纯黑三种主题都能自适应
      probes: {
        bg: [{ selector: 'body', prop: 'background-color' }],
        text: [{ selector: 'body', prop: 'color' }],
        muted: [{ selector: 'article [data-testid="User-Name"] time', prop: 'color' }],
        border: [
          { selector: '[data-testid="primaryColumn"]', prop: 'border-left-color' },
          { selector: '[data-testid="sidebarColumn"] form[role="search"] [data-testid="SearchBox_Search_Input_label"]', prop: 'border-bottom-color' },
        ],
        accent: [{ selector: '[data-testid="tweetText"] a', prop: 'color' }],
      },
      accent: ['29,155,240'],
      // 左栏（导航 + 账号按钮）和右下页脚自己没有背景，换背景图后文字会直接压在图上
      surfaces: ['header[role="banner"] > div > div', '[data-testid="sidebarColumn"] nav'],
      solid: ['[role="menu"]', '[role="dialog"]', '[role="listbox"]', '[data-testid="HoverCard"]', '[data-testid="Dropdown"]', '[data-testid="sheetDialog"]'],
      content: '[data-testid="primaryColumn"]',
      nativeMode: { cookie: 'night_mode', options: { light: '0', dim: '1', dark: '2' } },
    },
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
const MAX_HIDE = 200;

function str(v: unknown, max = 200): string | undefined {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined;
}

export interface ValidateOptions {
  /** 选择器是否能被解析。默认：有 document 时用浏览器的 querySelector，否则用保守的语法检查（服务端） */
  checkSelector?: (sel: string) => boolean;
}

/** 无 DOM 环境（Worker）下的保守语法检查：禁止控制字符与 { } ;，括号必须配对 */
export function looksLikeSelector(sel: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f{};]/.test(sel)) return false;
  let sq = 0, rd = 0;
  for (const ch of sel) {
    if (ch === '[') sq++; else if (ch === ']') sq--;
    else if (ch === '(') rd++; else if (ch === ')') rd--;
    if (sq < 0 || rd < 0) return false;
  }
  return sq === 0 && rd === 0;
}

function defaultCheck(sel: string): boolean {
  if (typeof document !== 'undefined' && typeof document.createDocumentFragment === 'function') {
    try { document.createDocumentFragment().querySelector(sel); return true; } catch { return false; }
  }
  return looksLikeSelector(sel);
}

let activeCheck: (sel: string) => boolean = defaultCheck;

function validSelector(sel: unknown): string | null {
  if (typeof sel !== 'string' || !sel || sel.length > MAX_SEL) return null;
  return activeCheck(sel) ? sel : null;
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
export function validateRecipe(raw: unknown, opts: ValidateOptions = {}): Validated {
  activeCheck = opts.checkSelector ?? defaultCheck;
  const bad = (error: string): Validated => ({ ok: false, error });
  if (!raw || typeof raw !== 'object') return bad('不是有效的配方');
  const r = raw as Record<string, any>;
  if (r.schema !== 1) return bad('不支持的配方版本（schema 需为 1）');

  const id = typeof r.id === 'string' && /^[a-z0-9-]{1,40}$/.test(r.id) ? r.id : null;
  if (!id) return bad('id 只能包含小写字母、数字和连字符，最长 40 位');
  if (id.startsWith(LOCAL_PREFIX)) return bad(`id 不能以 ${LOCAL_PREFIX} 开头（保留给本机自定义）`);
  const name = str(r.name, 60);
  if (!name) return bad('缺少 name');

  if (!Array.isArray(r.hosts) || r.hosts.length < 1 || r.hosts.length > 5) return bad('hosts 需要 1–5 个域名');
  const hosts: string[] = [];
  for (const h of r.hosts) {
    if (typeof h !== 'string' || !HOST_RE.test(h)) return bad(`域名不合法：${String(h).slice(0, 40)}`);
    hosts.push(h);
  }

  const out: Recipe = { schema: 1, id, name, hosts };
  if (r.item != null) {
    const item = validSelector(r.item);
    if (!item) return bad('item 选择器不合法');
    out.item = item;
  }
  const d = str(r.description, 200); if (d) out.description = d;
  const a = str(r.author, 60); if (a) out.author = a;
  const v = str(r.version, 20); if (v) out.version = v;
  const lt = str(r.listTitle, 20); if (lt) out.listTitle = lt;

  if (r.post != null) { const s = validSelector(r.post); if (!s) return bad('post 选择器不合法'); out.post = s; }
  if (r.nameSel != null) { const s = validSelector(r.nameSel); if (!s) return bad('nameSel 选择器不合法'); out.nameSel = s; }
  if (r.avatarSel != null) { const s = validSelector(r.avatarSel); if (!s) return bad('avatarSel 选择器不合法'); out.avatarSel = s; }
  if (r.slot != null) { const s = validSelector(r.slot); if (!s) return bad('slot 选择器不合法'); out.slot = s; }
  if (r.adWhenMissing != null) { const s = validSelector(r.adWhenMissing); if (!s) return bad('adWhenMissing 选择器不合法'); out.adWhenMissing = s; }
  if (r.slotAnchor != null) { const s = validSelector(r.slotAnchor); if (!s) return bad('slotAnchor 选择器不合法'); out.slotAnchor = s; }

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
  const hideBlocks = selList(r.hideBlocks); if (!hideBlocks) return bad('hideBlocks 不合法');
  if (hideBlocks.length) out.hideBlocks = hideBlocks;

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

  if (r.hide != null) {
    if (!Array.isArray(r.hide) || r.hide.length > MAX_HIDE) return bad(`hide 最多 ${MAX_HIDE} 条`);
    const seen = new Set<string>();
    const list: HideSpec[] = [];
    for (const h of r.hide as Record<string, unknown>[]) {
      const hid = typeof h?.id === 'string' && /^[\w-]{1,40}$/.test(h.id) ? h.id : null;
      const sel = validSelector(h?.selector);
      const label = str(h?.label, 80);
      if (!hid || !sel || !label || (h.scope !== 'light' && h.scope !== 'shadow')) return bad('hide 规则不合法');
      if (seen.has(hid)) return bad('hide 规则 id 重复');
      seen.add(hid);
      const spec: HideSpec = { id: hid, selector: sel, scope: h.scope, label };
      if (h.tag != null) {
        if (typeof h.tag !== 'string' || !/^[a-z][a-z0-9-]{0,30}$/i.test(h.tag)) return bad('hide 规则的 tag 不合法');
        spec.tag = h.tag.toLowerCase();
      }
      if (h.anchor != null) { const a = str(h.anchor, 60); if (!a) return bad('hide 规则的 anchor 不合法'); spec.anchor = a; }
      if (h.enabled === false) spec.enabled = false;
      list.push(spec);
    }
    if (list.length) out.hide = list;
  }

  if (r.skin != null) {
    const sk = validateSkin(r.skin);
    if (typeof sk === 'string') return bad(sk);
    out.skin = sk;
  }
  if (r.theme != null) {
    const th = validateTheme(r.theme);
    if (typeof th === 'string') return bad(th);
    out.theme = th;
  }
  // 注意：css 与 edits 字段故意不在白名单里。
  // edits 可含任意 HTML/JS/CSS，外部配方一律丢弃，只允许本机创建。

  if (!out.item && !out.hide?.length && !out.hideBlocks?.length && !out.skin && !out.theme)
    return bad('配方至少要有 item、hide、hideBlocks、skin 或 theme 之一');
  return { ok: true, recipe: out };
}

// ---------- 编辑规则（只在本机创建，不参与外部配方校验） ----------
export const MAX_EDITS = 100;
const MAX_CODE = 20000;

/** 截断而非拒绝：这些字段只是给人看的标签，AI 写的长说明不该让整条规则作废 */
function clip(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

/**
 * 校验一条本机编辑规则。与 validateRecipe 分开：
 * edits 允许任意代码，因此永远不能来自导入 / 市场，只能由本机手动或 AI 产出。
 */
export function validateEdit(raw: unknown): { ok: true; edit: EditSpec } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  if (!raw || typeof raw !== 'object') return bad('编辑规则不合法');
  const e = raw as Record<string, unknown>;

  const id = typeof e.id === 'string' && /^[\w-]{1,40}$/.test(e.id) ? e.id : null;
  if (!id) return bad('编辑规则 id 不合法');
  const action = e.action;
  if (action !== 'remove' && action !== 'style' && action !== 'replace' && action !== 'insert')
    return bad('未知的编辑动作');
  const label = clip(e.label, 80);
  if (!label) return bad('编辑规则缺少描述');

  const out: EditSpec = { id, action, label };

  // style 可以作用于整页（无 selector）；其余动作必须有目标
  if (e.selector != null) {
    const sel = validSelector(e.selector);
    if (!sel) return bad('编辑规则的选择器不合法');
    out.selector = sel;
  } else if (action !== 'style') {
    return bad('该动作必须指定目标元素');
  }
  // scope 写错意味着规则找错树、永远不会命中，必须报错而不是悄悄丢掉（与 hide 规则一致）
  if (e.scope != null && e.scope !== 'light' && e.scope !== 'shadow') return bad('编辑规则的 scope 只能是 light / shadow');
  if (e.scope === 'light' || e.scope === 'shadow') out.scope = e.scope;

  if (action === 'style') {
    const css = typeof e.css === 'string' ? e.css : '';
    if (!css.trim()) return bad('样式内容为空');
    if (css.length > MAX_CODE) return bad('样式内容过长');
    out.css = css;
  }
  if (action === 'replace' || action === 'insert') {
    const html = typeof e.html === 'string' ? e.html : '';
    if (!html.trim()) return bad('内容为空');
    if (html.length > MAX_CODE) return bad('内容过长');
    out.html = html;
  }
  if (action === 'insert') {
    const p = e.position;
    out.position = p === 'before' || p === 'prepend' || p === 'append' ? p : 'after';
  }

  if (e.reason != null) { const s = clip(e.reason, 80); if (s) out.reason = s; }
  if (e.tag != null && typeof e.tag === 'string' && /^[a-z][a-z0-9-]{0,30}$/i.test(e.tag)) out.tag = e.tag.toLowerCase();
  if (e.anchor != null) { const a = clip(e.anchor, 60); if (a) out.anchor = a; }
  if (e.enabled === false) out.enabled = false;
  if (typeof e.createdAt === 'number' && Number.isFinite(e.createdAt)) out.createdAt = e.createdAt;
  if (typeof e.matches === 'number' && Number.isFinite(e.matches)) out.matches = Math.max(0, Math.floor(e.matches));
  if (e.origin === 'manual' || e.origin === 'local' || e.origin === 'ai') out.origin = e.origin;

  return { ok: true, edit: out };
}

/** 把旧的隐藏规则转成统一编辑规则（向后兼容，不改动原数据） */
export function hideToEdit(h: HideSpec): EditSpec {
  return {
    id: h.id,
    action: 'remove',
    selector: h.selector,
    scope: h.scope,
    label: h.label,
    tag: h.tag,
    anchor: h.anchor,
    enabled: h.enabled,
    createdAt: h.createdAt,
    matches: h.matches,
    origin: 'manual',
  };
}


export function hostMatches(hosts: string[], host: string): boolean {
  const h = host.toLowerCase();
  return hosts.some((x) => h === x || h.endsWith('.' + x));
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

/** 配方市场对外的列表条目（API 返回） */
export interface MarketEntry {
  id: string;
  name: string;
  description?: string;
  author?: string;
  version?: string;
  hosts: string[];
  installs?: number;
}

const HEX = /^#[0-9a-f]{6}$/i;
const RGB_KEY = /^\d{1,3},\d{1,3},\d{1,3}$/;
const COLOR_PROPS = ['background-color', 'color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'fill'];
export const SAFE_FONT = /^[\w\s,'"\-\u3040-\u30ff\u3400-\u9fff]{1,120}$/;

function validateSkin(raw: any): SkinSpec | string {
  if (!raw || typeof raw !== 'object') return 'skin 不合法';
  const out: SkinSpec = {};
  if (raw.probes != null) {
    if (typeof raw.probes !== 'object') return 'skin.probes 不合法';
    out.probes = {};
    for (const role of ['bg', 'text', 'muted', 'border', 'accent'] as const) {
      const list = raw.probes[role];
      if (list == null) continue;
      if (!Array.isArray(list) || list.length > 6) return `skin.probes.${role} 最多 6 个`;
      const probes: SkinProbe[] = [];
      for (const p of list) {
        const sel = validSelector(p?.selector);
        if (!sel || !COLOR_PROPS.includes(p?.prop)) return `skin.probes.${role} 不合法`;
        probes.push({ selector: sel, prop: p.prop });
      }
      out.probes[role] = probes;
    }
  }
  if (raw.accent != null) {
    if (!Array.isArray(raw.accent) || raw.accent.length > 6 || !raw.accent.every((k: unknown) => typeof k === 'string' && RGB_KEY.test(k.replace(/\s/g, ''))))
      return 'skin.accent 需为 r,g,b 列表';
    out.accent = raw.accent.map((k: string) => k.replace(/\s/g, ''));
  }
  const solid = selList(raw.solid, 12); if (!solid) return 'skin.solid 不合法';
  if (solid.length) out.solid = solid;
  const surfaces = selList(raw.surfaces, 12); if (!surfaces) return 'skin.surfaces 不合法';
  if (surfaces.length) out.surfaces = surfaces;
  if (raw.content != null) { const c = validSelector(raw.content); if (!c) return 'skin.content 不合法'; out.content = c; }
  const parents = selList(raw.contentParents, 6); if (!parents) return 'skin.contentParents 不合法';
  if (parents.length) out.contentParents = parents;
  if (raw.nativeMode != null) {
    const nm = raw.nativeMode;
    if (typeof nm?.cookie !== 'string' || !/^[\w-]{1,40}$/.test(nm.cookie) || !nm.options || typeof nm.options !== 'object') return 'skin.nativeMode 不合法';
    const options: Partial<Record<'light' | 'dim' | 'dark', string>> = {};
    for (const k of ['light', 'dim', 'dark'] as const) {
      const v = nm.options[k];
      if (v == null) continue;
      if (typeof v !== 'string' || !/^[\w-]{1,20}$/.test(v)) return 'skin.nativeMode.options 不合法';
      options[k] = v;
    }
    out.nativeMode = { cookie: nm.cookie, options };
  }
  return out;
}

function validateTheme(raw: any): Theme | string {
  if (!raw || typeof raw !== 'object') return 'theme 不合法';
  const out: Theme = { enabled: raw.enabled === true };
  for (const k of ['bg', 'surface', 'text', 'muted', 'border', 'accent'] as const) {
    if (raw[k] == null || raw[k] === '') continue;
    if (typeof raw[k] !== 'string' || !HEX.test(raw[k])) return `theme.${k} 需为 #rrggbb`;
    out[k] = raw[k].toLowerCase();
  }
  const num = (k: 'surfaceAlpha' | 'blur' | 'width', min: number, max: number) => {
    if (raw[k] == null) return null;
    if (typeof raw[k] !== 'number' || !Number.isFinite(raw[k]) || raw[k] < min || raw[k] > max) return `theme.${k} 需在 ${min}–${max} 之间`;
    out[k] = raw[k];
    return null;
  };
  const e = num('surfaceAlpha', 0.2, 1) || num('blur', 0, 40) || num('width', 480, 1200);
  if (e) return e;
  if (raw.font != null && raw.font !== '') {
    if (typeof raw.font !== 'string' || !SAFE_FONT.test(raw.font)) return 'theme.font 含不允许的字符';
    out.font = raw.font;
  }
  if (raw.mode != null) {
    if (!['light', 'dim', 'dark'].includes(raw.mode)) return 'theme.mode 不合法';
    out.mode = raw.mode;
  }
  if (raw.recolor === false) out.recolor = false;
  const preset = str(raw.preset, 30); if (preset) out.preset = preset;
  // image 不接受外部值：背景图只能是你本机上传的
  return out;
}

/** 本机自定义配方的 id：my-<域名> */
export function localRecipeId(host: string): string {
  return LOCAL_PREFIX + host.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 37);
}

export function isLocal(id: string): boolean {
  return id.startsWith(LOCAL_PREFIX);
}
export * from './preset.ts';
