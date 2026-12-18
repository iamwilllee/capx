// 内置站点模板与本机隐藏规则仅供扩展内部使用。外部交换格式由 preset.ts 定义。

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
  /** 换肤：站点知识 */
  skin?: SkinSpec;
}

export interface Follow {
  /** 作者标识，小写 */
  key: string;
  name?: string;
  avatar?: string;
  addedAt: number;
}

export type XHidden = 'premium' | 'creator' | 'grok' | 'subscribe' | 'trends' | 'suggestions';

export interface RecipeState {
  // 个人设置仅存本机，独立于可分享的配方内容
  widgetPosition?: 'sidebar' | 'left' | 'right';
  shortcuts?: { title: string; url: string }[];
  topics?: string[];
  collection?: {title:string; url:string; description?:string}[];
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

export function hostMatches(hosts: string[], host: string): boolean {
  const h = host.toLowerCase();
  return hosts.some((x) => h === x || h.endsWith('.' + x));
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

/** 本机自定义配方的 id：my-<域名> */
export function localRecipeId(host: string): string {
  return LOCAL_PREFIX + host.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 37);
}

export function isLocal(id: string): boolean {
  return id.startsWith(LOCAL_PREFIX);
}
export * from './preset.ts';
export * from './market.ts';
export * from './component.ts';
