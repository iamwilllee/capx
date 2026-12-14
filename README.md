# Capx — 让常用网站变成你喜欢的样子

Chrome MV3 扩展。按站启用，精简干扰、调整布局、换肤，给 X 添加侧栏组件。

## 快速安装

只用配方市场时，[下载扩展 ZIP](https://github.com/iamwilllee/capx/releases/latest/download/capx-chrome.zip)，解压到固定目录。在 `chrome://extensions` 启用开发者模式，点击「加载已解压的扩展程序」并选择解压目录。

要让 Agent 直接预览，首次安装可在 macOS 上运行以下命令。需要 Google Chrome、Node.js 22.18+，以及 Codex CLI 或 Claude Code。无需 npm 账号、源码或 pnpm。

```sh
curl -fsSL https://capx.iamwilllee.com/install.sh | bash
```

[查看脚本](site/install.sh) · [下载包与 SHA-256](https://github.com/iamwilllee/capx/releases/latest) · [配置、更新和卸载](apps/mcp/README.md)

按终端提示在 Chrome 加载扩展。已经装过 ZIP 版时，请从扩展「使用说明」复制带 ID 的安装命令。装好后可用 `capx doctor` 检查连接、`capx update` 更新、`capx uninstall` 卸载本机工具。

## 仓库结构（monorepo）

| 路径 | 内容 |
|---|---|
| `apps/extension` | Chrome 扩展（WXT + React）。`pnpm ext:dev` / `pnpm ext:build` / `pnpm ext:zip` |
| `apps/market` | 基于 Aster 的静态官网与配方市场，独立锁文件。 |
| `packages/recipe-core` | 配方类型、校验与内置配方，扩展与市场共用。`pnpm --filter @capx/recipe-core test` |
| `docs/`、`store-assets/`、`index.html`、`privacy.html` | 文档、商店素材、官网与隐私政策（Cloudflare Workers 静态资源） |

首次在仓库根目录执行 `pnpm --dir apps/market install --frozen-lockfile`，然后用 `pnpm market:dev` 预览 [配方市场](http://127.0.0.1:8793/market)。配方通过 [GitHub 投稿与审核](recipes/README.md)，无需站内账号或数据库。

## 从源码构建扩展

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

当前只接受 v3 配方。升级时不迁移旧 X 配方库、草稿或历史，测试数据如有需要请提前导出备份。

## 插件内置页面

从弹窗底部打开「配方市场」或「使用说明」。插件市场在打开时刷新公开目录，支持本地收藏、按站筛选、更新提示和下载，网络不可用时显示内置配方。官网与插件分别保存收藏。[市场与投稿说明](recipes/README.md)。

点「去网站试用」后，在目标标签页打开 Capx。首次使用先授权本站，10 分钟内打开即可进入所选配方详情。点击「预览效果」，满意后才安装。试用选择仅暂存在浏览器会话中，绑定标签和域名。

## 使用自己的 Agent 改造网页

在目标 HTTPS 网站点击「启用本站」。GitHub、YouTube、Reddit 有各自的样例，其他普通域名可试用「舒适阅读」。试用会展示预设详情，点「预览效果」查看当前页，确认安装后在同一域名上持续生效。子域、配方库和最近十次操作按完整域名隔离。刷新、关闭或切换到另一个域名后，需要在目标页面重新连接 MCP。

- [GitHub 文档阅读](skills/capx/assets/github-focus.capx.json) 调整 README 段落和代码块，主内容上限 900px。
- [YouTube 专注观看](skills/capx/assets/youtube-focus.capx.json) 隐藏观看页的相关推荐与评论。
- [Reddit 紧凑浏览](skills/capx/assets/reddit-focus.capx.json) 精简侧栏并调整帖子排版。
- 通用 v3 采用 base web，支持导航、主栏、文章、正文、侧栏、评论、页脚和代码块的受限样式。使用标准语义元素和站点规则匹配，预览会提示未找到的区域。第三方组件、嵌套框架和 Shadow DOM 可能无法匹配。

## 从源码连接 Agent

只使用市场配方时可跳过。要直接预览，在 macOS 上安装 Google Chrome、Node.js 22.18+、pnpm 和至少一种 Agent CLI。克隆仓库并完成上面的 `pnpm install` 后，在根目录执行

```sh
pnpm capx setup
```

命令会构建扩展，为检测到的 Codex CLI 和 Claude Code 安装 Skill、注册本机 MCP 并检查握手。只配置一个客户端可加 `--agent codex` 或 `--agent claude`。如果已有其他路径的扩展，请从扩展「使用说明」复制带实际 ID 的命令。

在 Chrome 加载或重新加载扩展，打开目标网站，启用本站并点击「连接我的 Agent」。打开新会话，运行 `pnpm capx doctor` 可检查连接。[本机配置、冲突处理和离线安装包](apps/mcp/README.md)。

## 用自己的 Agent 创建 X 预设

每个域名自动保留最近一次成功的 MCP 预览作为本机草稿。刷新或撤销后，在插件首页点「继续预览 → 预览效果」或删除草稿。确认启用相同内容时自动清除草稿。市场试用和文件预览不占用草稿。

从 3.10.0 开始，同一配方 ID 的内容变化会单独保留最近 10 个不同的旧版。打开「切换配方 → 版本历史 → 预览旧版」，预览后点「替换并启用」。切换和停用不占版本名额。移除配方且超出撤销范围后会清理对应历史。

要直接预览和请求保存，请看 [Capx MCP 本机连接](apps/mcp/README.md)。文件导入可独立使用。

### 只安装 Codex Skill（已运行 setup 可跳过）

在仓库根目录运行一条命令即可为当前用户安装 [Capx Skill](skills/capx/SKILL.md)。需要 Node.js 22.18+、npm 和 pnpm，首次运行会通过 npx 下载 skills CLI。

```sh
pnpm skill:install
```

没有克隆仓库时，可从 GitHub 默认分支直接安装已发布版本。

```sh
npx --yes skills add iamwilllee/capx --skill capx --agent codex --global --yes
```

两种方式任选一种。全局安装会更新同名 Skill。曾手动复制到 `~/.codex/skills/capx` 的用户请先备份并移出该副本，避免与 `~/.agents/skills/capx` 重复。打开新的 Codex 对话即可使用配方说明、示例和校验脚本。Chrome 扩展和本机 MCP 各自独立安装。

其他 Agent 可直接阅读同一文件。示例请求：

> 用 $capx 为 x.com 生成非会员预设。隐藏 Premium、订阅卡和推广，信息流 760px，左边放快捷链接，右边放常看博主。校验后交付 .capx.json。

1. 先用 [非会员宽屏](skills/capx/assets/x-free.capx.json) 或 [会员创作](skills/capx/assets/x-premium.capx.json) 试用。在 x.com 启用本站，打开「切换配方」，从文件导入或粘贴 JSON。
2. 点「预览效果」，可点「查看原样」对比。关闭弹窗或取消会撤销预览。预览期间 X 页面可看到所选组件的内容。
3. 点「安装并启用」。同一 ID 替换旧版，不同 ID 可并存。「回滚上次操作」可逐次恢复最近十次配方库改动。停用即可恢复手动配置。组件内容仍在本机管理，导出只包含布局、颜色、隐藏选项、组件位置和文件元数据。
4. X 使用 v3 的 base x，通用站点使用 v3 的 base web，支持文件分享。插件内置市场使用 v3。v3 不支持外部脚本、CSS、任意网址和个人数据字段。改造效果会随 X 页面结构及可用空间而变。

Node 22.18+ 可在仓库根目录执行 `node skills/capx/scripts/validate.mjs skills/capx/assets/*.capx.json`。更新 `packages/recipe-core/src/preset.ts` 时同步复制到 `skills/capx/scripts/preset.mts`，单测会检查二者一致。

### 用自己的 Agent 设计页面

在 X 首页打开扩展，点「本站推荐配方」，选择[精简阅读版](skills/capx/assets/x-reader.capx.json)或[创作者版](skills/capx/assets/x-creator.capx.json)试用。两者均跟随原站配色，信息流宽度为 600 px，无附加组件。精简阅读版只隐藏会员、创作入口和订阅卡片。创作者版保留会员和创作入口，隐藏推广、订阅卡片、热门趋势和推荐关注。也可以连接 MCP，点「选择页面元素」，选择一段帖子正文后点「交给 Agent」，再对 Agent 说「基于当前配方，把刚才选中的区域改成 18px 衬线字体、165% 行高，预览给我看」。精确点选返回该元素的结构路径，Agent 也可按明确要求修改同类区域。按 Esc 取消。用 inspect_page 检查渲染结果，只有在需要视觉检查且用户同意时，才请求分享页面缩略图。

v3 的 styles 支持七类固定区域，字段与范围见 [Skill](skills/capx/SKILL.md)。历史在本机保留最近十次配方库操作，回滚不会恢复个人名单。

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

- 「切换配方」管理已保存的配方、文件导入和回滚。使用组件的 X 配方可展开「本机内容」管理数据。展开「本机改造」可管理隐藏规则。
- 「本站推荐配方」提供站点样例和社区配方。会员与非会员配方由你选择，不读取账号会员状态。
- 「连接我的 Agent」用于授权当前标签页的本机连接。首次授权后若提示接口不可用，点「重新加载 Capx」，刷新网页再连接。
- 右上角设置内可停用本站。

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

- 安装时扩展会在 `capx.iamwilllee.com` 的中英文市场详情页运行试用脚本。
- 用 `optional_host_permissions` + 按站授权：只有你点「启用本站」并同意后，该站点的页面加载才会注入隐藏脚本
- 想停用：在弹窗设置中点「停用本站」，或到 `chrome://extensions` 的站点访问设置里撤销

## 测试

根目录运行 `pnpm typecheck`、`pnpm test` 和 `pnpm ext:build`。安装市场依赖和 Chrome 后，可运行 `node apps/extension/test/browser/x-profile.test.mjs` 验证 X 预设和留白布局，运行 `node apps/mcp/test/chrome.mjs` 检查元素选择、预览和授权保存。

## 技术要点

- **拾取器的稳定选择器（v3.3）**：React 站点的 class 都是构建生成的，拾取器依次优先：元素自身的 `data-testid` / `aria-label`（不含数字）/ 站内链接 `href` / `name` → 唯一 id → 「包含独有 `data-testid` 的区块」（`:has()`）→ 最后才用 `nth-of-type`。在真实 X 上，侧栏 NFL 卡片消失后，旧算法会把位置顺延的「推荐关注」误隐藏，新算法不会。注意 `aria-label` 随界面语言变化，含它的规则分享给其他语言的用户可能失效。
- 配方引擎在已授权页面应用主题、布局与组件。外部配方只接受 v3 声明式字段，导入、市场与 MCP 共用校验逻辑。
## 商店发布

素材与文案见 [`store-assets/`](store-assets/)：

- 文案（名称 / 简短说明 / 详情 / 权限说明）：[`store-assets/STORE_LISTING.md`](store-assets/STORE_LISTING.md)
- 商店宣传图需按当前扩展界面重新制作。
- 隐私政策：[`privacy.html`](privacy.html)

官网 [capx.iamwilllee.com](https://capx.iamwilllee.com/) · [隐私政策](https://capx.iamwilllee.com/privacy)

## 官网开发

官网源文件在 `apps/market/src/home.tsx` 与 `site/`，复用 Aster 组件进行静态渲染。安装 apps/market 的独立依赖后，在仓库根目录运行 `pnpm --dir apps/market home:build` 生成 `index.html` 和 `en.html`。可直接打开 HTML 预览，运行 `node apps/market/scripts/check-home.mjs` 使用本机 Chrome 检查。

在根目录执行 `pnpm --dir apps/market home:build` 后，检查 `.output/home/` 的公开文件。使用 `apps/market/node_modules/.bin/wrangler deploy --config wrangler.home.jsonc` 发布到独立的 `capx-home` Worker。

## 发布

更新 `apps/extension/package.json` 版本，运行 `pnpm release:build` 和 `bash apps/mcp/test/release.sh`。将通过检查的提交打上对应的 `vX.Y.Z` 标签并推送，GitHub Actions 会构建、测试和发布扩展 ZIP、完整安装包、脚本和校验值。官网通过 GitHub 最新正式版链接获取文件。安装脚本或官网变更需要重新构建并部署静态站点。
