# Capx — 让常用网站变成你喜欢的样子

Chrome MV3 扩展。按站启用，精简干扰、调整布局、换肤，给 X 添加侧栏组件。
## 仓库结构（monorepo）

| 路径 | 内容 |
|---|---|
| `apps/extension` | Chrome 扩展（WXT + React）。`pnpm ext:dev` / `pnpm ext:build` / `pnpm ext:zip` |
| `apps/market` | 独立的旧版市场网站与 API，扩展已不依赖此服务。独立锁文件，在该目录内运行 `pnpm dev`、`pnpm check` |
| `packages/recipe-core` | 配方类型、校验与内置配方，扩展与市场共用。`pnpm --filter @capx/recipe-core test` |
| `docs/`、`store-assets/`、`index.html`、`privacy.html` | 文档、商店素材、官网与隐私政策（Cloudflare Workers 静态资源） |

旧版市场本地开发：`cd apps/market && pnpm db:migrate && pnpm market:seed && pnpm dev`，管理后台在 `/admin`，令牌在 `.dev.vars` 的 `ADMIN_TOKEN`。云端部署（D1、Turnstile、`ADMIN_TOKEN` 密钥、域名）需要先授权，见 `apps/market/PROJECT.md`。扩展默认指向 `https://capx-market.olvvlo-cn.workers.dev`；换域名后构建扩展时用 `WXT_MARKET_ORIGIN` 覆盖，同时更新 Worker 的 `APP_ORIGIN` 与 Turnstile 小组件的域名。

## 安装（开发者模式加载）

项目用 **WXT** 构建，加载的是构建产物而不是源码目录：

```bash
pnpm install       # 首次安装依赖
pnpm ext:dev       # 开发：自动起浏览器 + 热更新（产物 apps/extension/.output/chrome-mv3-dev）
pnpm ext:build     # 生产构建 → apps/extension/.output/chrome-mv3
pnpm ext:zip       # 打包上架用的 zip
```

1. 打开 Chrome，地址栏输入 `chrome://extensions/`
2. 右上角打开 **开发者模式**
3. 点 **加载已解压的扩展程序**，选择 `apps/extension/.output/chrome-mv3/`
4. 工具栏出现 Capx 图标即安装成功（可点拼图图标把它固定出来）

> `ext/` 是接入 WXT 之前的旧版直装目录，已停止维护，仅作对照保留；新版一律从 `apps/extension/.output/chrome-mv3/` 加载。

## 插件内置页面

从弹窗底部打开「配方市场」或「使用说明」。两个页面均在插件内加载，无需部署域名。内置配方随插件更新，支持搜索、按站筛选和导出文件，不提供在线投稿或安装统计。

点「去网站试用」后，在目标标签页打开 Capx。首次使用先授权本站，10 分钟内打开即可进入所选配方详情。点击「预览效果」，满意后才安装。试用选择仅暂存在浏览器会话中，绑定标签和域名。

## 使用自己的 Agent 改造网页

在目标 HTTPS 网站点击「启用本站」。GitHub、YouTube、Reddit 有各自的样例，其他普通域名可试用「舒适阅读」。试用会展示预设详情，点「预览效果」查看当前页，确认安装后在同一域名上持续生效。子域、配方库和最近十次操作按完整域名隔离。刷新、关闭或切换到另一个域名后，需要在目标页面重新连接 MCP。

- [GitHub 文档阅读](skills/capx/assets/github-focus.capx.json) 调整 README 段落和代码块，主内容上限 900px。
- [YouTube 专注观看](skills/capx/assets/youtube-focus.capx.json) 隐藏观看页的相关推荐与评论。
- [Reddit 紧凑浏览](skills/capx/assets/reddit-focus.capx.json) 精简侧栏并调整帖子排版。
- 通用 v3 采用 base web，支持导航、主栏、文章、正文、侧栏、评论、页脚和代码块的受限样式。使用标准语义元素和站点规则匹配，预览会提示未找到的区域。第三方组件、嵌套框架和 Shadow DOM 可能无法匹配。

## 用自己的 Agent 创建 X 预设

每个域名自动保留最近一次成功的 MCP 预览作为本机草稿。刷新或撤销后，在插件首页点「继续预览 → 预览效果」或删除草稿。确认启用相同内容时自动清除草稿。市场试用和文件预览不占用草稿。

从 3.10.0 开始，同一配方 ID 的内容变化会单独保留最近 10 个不同的旧版。打开「切换配方 → 版本历史 → 预览旧版」，预览后点「替换并启用」。切换和停用不占版本名额。移除配方且超出撤销范围后会清理对应历史。

要直接预览和请求保存，请看 [Capx MCP 本机连接](apps/mcp/README.md)。文件导入可独立使用。

在 Codex 中安装 [Capx Skill](skills/capx/SKILL.md)（复制整个 `skills/capx` 目录到用户技能目录）。其他 Agent 可直接阅读同一文件。示例请求：

> 用 $capx 为 x.com 生成非会员预设。隐藏 Premium、订阅卡和推广，信息流 760px，左边放快捷链接，右边放常看博主。校验后交付 .capx.json。

1. 先用 [非会员宽屏](skills/capx/assets/x-free.capx.json) 或 [会员创作](skills/capx/assets/x-premium.capx.json) 试用。在 x.com 启用本站，打开「切换配方」，从文件导入或粘贴 JSON。
2. 点「预览效果」，可点「查看原样」对比。关闭弹窗或取消会撤销预览。预览期间 X 页面可看到所选组件的内容。
3. 点「安装并启用」。同一 ID 替换旧版，不同 ID 可并存。「回滚上次操作」可逐次恢复最近十次配方库改动。停用即可恢复手动配置。组件内容仍在本机管理，导出只包含布局、颜色、隐藏选项、组件位置和文件元数据。
4. X 使用 v2/v3 的 base x，通用站点使用 v3 的 base web，支持文件分享。插件内置市场使用 v2/v3。v2/v3 不支持外部脚本、CSS、任意网址和个人数据字段。改造效果会随 X 页面结构及可用空间而变。

Node 22.18+ 可在仓库根目录执行 `node skills/capx/scripts/validate.mjs skills/capx/assets/*.capx.json`。更新 `packages/recipe-core/src/preset.ts` 时同步复制到 `skills/capx/scripts/preset.mts`，单测会检查二者一致。

### 用自己的 Agent 设计页面

在 X 首页打开扩展，点「本站推荐配方」，选择[精简阅读版](skills/capx/assets/x-reader.capx.json)或[创作者版](skills/capx/assets/x-creator.capx.json)试用。两者均跟随原站配色，信息流宽度为 600 px，无附加组件。精简阅读版只隐藏会员、创作入口和订阅卡片。创作者版保留会员和创作入口，隐藏推广、订阅卡片、热门趋势和推荐关注。也可以连接 MCP，点「选择页面元素」，选择一段帖子正文后点「交给 Agent」，再对 Agent 说「基于当前配方，把刚才选中的区域改成 18px 衬线字体、165% 行高，预览给我看」。精确点选返回该元素的结构路径，Agent 也可按明确要求修改同类区域。按 Esc 取消。用 inspect_page 检查渲染结果，只有在需要视觉检查且用户同意时，才请求分享页面缩略图。

v3 的 styles 支持七类固定区域，字段与范围见 [Skill](skills/capx/SKILL.md)。旧版 v2 无需迁移。历史在本机保留最近十次配方库操作，回滚不会恢复个人名单。

### 点选、排版与跨站组件（3.7.0）

在「连接我的 Agent」后点「选择页面元素」，选中目标后点「交给 Agent」。inspect_page 返回 element.target（单个结构位置）与 selected（所属区域）。路径以 body 为起点，不包含标签文字、页面网址、ID 或 class。它按同级位置匹配，页面改版或排序变化后可能匹配不同内容。预设仍按完整域名启用。输入区域、跨框架内容和 Shadow DOM 内部暂不支持精确点选。

v3 的 elements 可在指定位置设置样式和布局，或在前后插入页面目录、阅读进度、本地时钟。目录只读取目标中的 h1–h4，点击标题跳转。参考 [GitHub 文档阅读](skills/capx/assets/github-focus.capx.json)，完整字段见 [Skill](skills/capx/SKILL.md)。应用后可在配方库回滚。原始 CSS、JavaScript 和任意 HTML 不属于该协议。

### 通用列表和画廊（3.5.0）

在 X 打开「本站推荐配方 → 试用阅读清单 → X Library · 本机内容」，选择 [示例 JSON 清单](skills/capx/assets/reading-list.json) 并确认导入，再添加几个话题。点「预览效果」，检查左侧阅读清单和右侧话题卡。清单替换前请自行保留原文件，预设回滚不会回滚清单。

[阅读清单配方](skills/capx/assets/x-library.capx.json) 和 X Muse 共用 list、gallery 组件。Agent 可通过 list_widgets 查看支持的数据源，调整每页数量、排序、标题、位置和搜索开关。本机的清单、话题、链接、常看博主只在渲染时使用，不随预设导出。X 网页脚本能读取显示的内容。外部自动请求仍限指定的画廊 CDN。

### 自定义 X Muse 预设

点任意一侧博主画廊的箭头，或按 Option / Alt + Shift + G，同时收起或展开全部博主画廊。收起时会关闭详情，状态在本机保存并同步到其他 X 标签页。

在 x.com 启用本站后，通过「切换配方 → 从文件导入」选择 [X Muse](skills/capx/assets/x-gallery.capx.json)。左侧热门显示 8 位博主，按归档粉丝数降序，右侧发现以 4 张封面卡展示，可按昵称或账号搜索，留白不足时合并至 X 侧栏。单击博主卡片可在当前页查看归档详情，按 Esc 或点击遮罩返回画廊。点击「查看 X 主页」才会进入该博主的 X 主页。点击书签可加入或移出 Capx 常看名单，不会自动关注账号。

名单来自 [画廊](https://nv-pu-sa.pages.dev/) [公开配置](https://nv-pu-sa.pages.dev/runtime-config.json) 指定的 [公开归档](https://img.boomboom.nyc.mn/data/archive.json)。扩展固定使用此地址，按需读取，不带 Cookie、仅按需加载头像和封面、不上报点击。六小时内复用缓存，离线时回退至上次成功同步的数据。运行 `CAPX_GALLERY_QA=/tmp/capx-gallery node apps/mcp/test/chrome.mjs` 可用真实归档和模拟 X 验证双栏。

## 使用

在目标页启用本站。首页展示当前配方的布局示意图。点击「查看原站」临时对比，点「返回我的设计」或关闭弹窗即可恢复。

- 「切换配方」管理已保存的配方、文件导入和回滚。使用组件的 X 配方可展开「本机内容」管理数据。展开「本机改造」可管理隐藏规则与旧改造。
- 「本站推荐配方」提供站点样例和社区配方。会员与非会员配方由你选择，不读取账号会员状态。
- 「连接我的 Agent」用于授权当前标签页的本机连接。首次授权后若提示接口不可用，点「重新加载 Capx」，刷新网页再连接。
- 右上角设置内可停用本站、查看旧版笔记、移除旧版 AI 配置和导出历史截图。

### 隐藏页面元素

1. 点「选择页面元素」，选中页面内容，点「隐藏它」。不支持 Agent 的站点可直接使用「隐藏页面元素」。
2. 进入隐藏模式后可连续点选，滚轮调整范围。点「撤销」或按 Ctrl+Z 恢复最后一项，「明细」可逐项恢复。
3. 点「保存」写入本机规则，点「退出」还原未保存的隐藏。

之后打开该站点的任何页面，这些元素在页面加载时就会自动隐藏；JS 异步渲染出来的元素也会被补隐藏。按 Esc 可随时退出拾取模式，不影响已保存的规则。

### 为什么刷新后要能自动生效

授权站点的隐藏脚本用 `chrome.scripting.registerContentScripts` **动态注册**（不是每次导航手动注入）。浏览器会在该站点的每次页面加载（含刷新）时自动注入脚本，脚本启动时读取规则并静默隐藏——这样不受事件竞态影响。撤销授权时自动注销。

### 规则匹配诊断

动态页面（如 X/Twitter）的 class 名刷新后会变，可能导致选择器失效。为此：

- 生成选择器时**剔除构建工具动态 class**（`css-xxx`、`r-xxx`、`sc-xxx` 等），优先用稳定 id / 语义 class / 结构路径
- 每条规则同时记录**文本锚点**：普通页面的选择器失效时，只找回标签和完整文本一致的唯一叶节点。若出现多个同名节点或原选择器恢复，撤回临时匹配。
- 弹窗「本站规则」每条都显示实测状态：当前页匹配几个、还有几个没隐藏、是否靠文本匹配兜底
- 如果显示「匹配 0 个 · 选择器已失效」，删掉旧规则重新拾取即可
- 点「重新应用」可让当前页面立刻重新跑一遍规则

### 规则管理

- **本站规则**：查看选择器、匹配数、作用域（普通 DOM / Shadow DOM）；每条可临时禁用（不删规则）、删除；一键清空本站
- **所有站点**：展开查看全部站点的规则，可跨站删除
- 规则只存本机 `chrome.storage.local`，不上传

### 权限说明

- 安装时**不申请任何网站权限**
- 用 `optional_host_permissions` + 按站授权：只有你点「启用本站」并同意后，该站点的页面加载才会注入隐藏脚本
- 想停用：在弹窗设置中点「停用本站」，或到 `chrome://extensions` 的站点访问设置里撤销

## 测试

根目录运行 `pnpm typecheck`、`pnpm test` 和 `pnpm ext:build`。安装市场依赖和 Chrome 后，可运行 `node apps/extension/test/browser/x-profile.test.mjs` 验证 X 预设和留白布局，运行 `node apps/extension/test/browser/magic-overlay.test.mjs` 检查改造遮罩。

## 技术要点

- **拾取器的稳定选择器（v3.3）**：React 站点的 class 都是构建生成的，拾取器依次优先：元素自身的 `data-testid` / `aria-label`（不含数字）/ 站内链接 `href` / `name` → 唯一 id → 「包含独有 `data-testid` 的区块」（`:has()`）→ 最后才用 `nth-of-type`。在真实 X 上，侧栏 NFL 卡片消失后，旧算法会把位置顺延的「推荐关注」误隐藏，新算法不会。注意 `aria-label` 随界面语言变化，含它的规则分享给其他语言的用户可能失效。
- **换肤（v3.3）**：`src/content/skin.js`，由配方引擎驱动，对任何站点通用。站点知识写在配方的 `skin` 里（去哪里取色、哪些弹层保持不透明、内容栏是谁、站点原生明暗的 cookie），你的选择存在本机配方的 `theme` / `css` 里。做法是**运行时取色**：临时停用自己的样式，读出站点当前主题的背景 / 正文 / 次要 / 边框 / 主题色，再扫描样式表规则与元素行内样式，把用到这些颜色的地方生成 `!important` 覆盖，所以浅色、暗色、纯黑主题和站点改版都能自适应，不依赖会变的 class 名。背景按层级处理：最外层背景块（主栏、侧栏卡片）成为「卡片」，可半透明 + 毛玻璃；嵌套的同色背景变透明，避免越叠越暗；菜单、对话框、悬浮卡里的卡片始终不透明。反色按钮保持对比（背景里的正文色 → 你的正文色，文字里的背景色 → 你的背景色）。调宽时，内容栏里凡是写死成原宽度的规则一并解除。背景图压缩后单独存在 `capxSkinImage:<配方 id>`，只在本机；自定义 CSS 只存在本机配方，导入、导出、提交都会去掉（CSS 可借 `url()` 外泄页面内容）。站点原生明暗通过站点自己的 cookie 切换（X 是 `night_mode`），同一个值 30 秒内只刷新一次，防止循环。在真实 X 上滚动 25 屏，样式重算由 14ms 增至 18ms。
## 商店发布

素材与文案见 [`store-assets/`](store-assets/)：

- 文案（名称 / 简短说明 / 详情 / 权限说明）：[`store-assets/STORE_LISTING.md`](store-assets/STORE_LISTING.md)
- 旧版宣传图片仍展示截图功能，发布前需替换。
- 隐私政策：[`privacy.html`](privacy.html)

官网 [capx.iamwilllee.com](https://capx.iamwilllee.com/) · [隐私政策](https://capx.iamwilllee.com/privacy)

## 官网开发

官网源文件在 `apps/market/src/home.tsx` 与 `site/`，复用 Aster 组件进行静态渲染。安装 apps/market 的独立依赖后，在仓库根目录运行 `pnpm --dir apps/market home:build` 生成 `index.html` 和 `en.html`。可直接打开 HTML 预览，运行 `node apps/market/scripts/check-home.mjs` 使用本机 Chrome 检查。官网不依赖旧市场服务器。

在根目录执行 `pnpm --dir apps/market home:build` 后，检查 `.output/home/` 的公开文件。使用 `apps/market/node_modules/.bin/wrangler deploy --config wrangler.home.jsonc` 发布到独立的 `capx-home` Worker。旧市场的配置用于另一个服务。
