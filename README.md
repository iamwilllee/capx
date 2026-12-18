# Capx — 让常用网站变成你喜欢的样子

Chrome MV3 扩展。按站启用，精简干扰、调整布局、换肤，给 X 添加侧栏组件。

## 快速安装

只用配方市场时，[下载扩展 ZIP](https://github.com/iamwilllee/capx/releases/latest/download/capx-chrome.zip)，解压到固定目录。在 `chrome://extensions` 启用开发者模式，点击「加载已解压的扩展程序」并选择解压目录。

要让 Agent 直接预览，首次安装可在 macOS 上运行以下命令。需要 Google Chrome、Node.js 22.18+，以及 Codex CLI 或 Claude Code。无需 npm 账号、源码或 pnpm。

```sh
curl -fsSL https://capx.iamwilllee.com/install.sh | bash
```

[查看脚本](site/install.sh) · [下载包与 SHA-256](https://github.com/iamwilllee/capx/releases/latest) · [配置、更新和卸载](apps/mcp/README.md)

按终端提示在 Chrome 加载扩展。已经装过 ZIP 版时，请在扩展「设置」中点击「复制本机安装命令」。装好后可用 `capx doctor` 检查连接、`capx update` 更新、`capx uninstall` 卸载本机工具。

## 个人备份与恢复（开发版）

在 macOS 上安装新版 Capx 本机服务和 GitHub CLI，运行 `gh auth login`。在「设置 → 备份与恢复」填入已有私有仓库的 `owner/repo` 或 GitHub 仓库网址，连接时只核对权限。需要有写入权限且默认分支允许提交。点击「立即备份」会将当前完整快照写入默认分支的 `backups/capx-v1.json`（保留给 Capx 使用，最大 10 MiB）。无需将 GitHub 令牌交给插件。备份与 Agent 通过不同的本机服务通信。

包含已安装的 v3 配方与启用状态、站点设置、手动隐藏规则、常看列表、清单、博主名单及其内嵌图片、收藏、画廊黑名单和阅读标记。不读取浏览器密码、Cookie 或 Agent 对话，不备份草稿、本机撤销记录和站点授权。旧版独立的名单和配方 JSON 要先导入插件。只会备份实际存入名单的图片。

自动备份默认关闭。开启后，本机数据停止变更 2 分钟后上传快照。它不合并多台设备的内容。选择「历史与恢复」预览最近 30 个版本，确认后整份替换上述本机数据并清除配方撤销历史，刷新网页生效。请先备份需要保留的内容。仓库成员可以读取历史快照，断开不会删除 GitHub 记录。请使用仅本人可访问的私有仓库，避免在链接、清单或配方中放入敏感凭证。

## 仓库结构（monorepo）

| 路径 | 内容 |
|---|---|
| `apps/extension` | Chrome 扩展（WXT + React）。`pnpm ext:dev` / `pnpm ext:build` / `pnpm ext:zip` |
| `apps/market` | 基于 Aster 的静态官网与配方市场，独立锁文件。 |
| `packages/recipe-core` | 配方类型、校验与内置配方，扩展与市场共用。`pnpm --filter @capx/recipe-core test` |
| `docs/`、`store-assets/`、`index.html`、`privacy.html` | 文档、商店素材、官网与隐私政策（Cloudflare Workers 静态资源） |

首次在仓库根目录执行 `pnpm --dir apps/market install --frozen-lockfile`，然后用 `pnpm market:dev` 预览 [配方市场](http://127.0.0.1:8793/market)。配方通过 [GitHub 投稿与审核](recipes/README.md)，无需站内账号或数据库。

## 从源码构建扩展

扩展使用 **WXT** 构建。安装、开发和打包时，`apps/extension/prepare-ui.mjs` 将共享的 Aster 组件复制到临时目录 `.aster/`。插件使用的 Catalog 主题、Flatpack 0.2.1 样式和对应的 Select 组件固定在 `apps/extension/src/styles/aster/`，与官网样式独立。修改共享组件后重新启动开发服务或重新构建。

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

当前只接受 v3 配方。升级后，在 X 的「设置 → 找回旧配方」中可查看本机旧库、草稿和历史中仍兼容的 v3 配方，预览后确认启用或导出备份。旧库保持只读，不自动覆盖现有设置。没有可恢复项时入口隐藏。

## 插件内置页面

点击扩展图标或按 Alt+Shift+X 打开工作台，顶部可以切换「本站」「配方」「Agent」「设置」。右上角可以弹出独立窗口，放到另一块屏幕上，操作仍跟随原浏览器窗口的当前标签页。切换窗口前请先保存编辑并处理临时预览。旧版 Chrome 如果没有自动收起侧栏，可手动关闭。

在 X 首页，启用了隐藏趋势和推荐的配方且右栏无需承载网页组件时，停靠工作台会临时收起 X 原生右栏（含搜索）。关闭侧栏即可恢复。双画廊保持原布局。

从「本站」底部打开[官网配方市场](https://capx.iamwilllee.com/market)，按站筛选、搜索、收藏或下载。插件「本站推荐配方」检查更新，离线时使用内置配方。「使用说明」直接打开官网指南。[官网使用说明](https://capx.iamwilllee.com/guide) · [市场与投稿说明](recipes/README.md)。

点「去网站试用」后，在目标标签页打开 Capx。首次使用先授权本站，10 分钟内打开即可进入所选配方详情。点击「预览效果」，满意后才安装。试用选择仅暂存在浏览器会话中，绑定标签和域名。

## 使用自己的 Agent 改造网页

在目标 HTTPS 网站点击「启用本站」。GitHub 和 YouTube 有各自的样例，其他普通域名可试用「舒适阅读」。试用会展示预设详情，点「预览效果」查看当前页，确认安装后在同一域名上持续生效。子域、配方库和最近十次操作按完整域名隔离。刷新、关闭或切换到另一个域名后，需要在目标页面重新连接 MCP。

- [GitHub Pilot](skills/capx/assets/github-pilot.capx.json) 保留 GitHub 主栏宽度，加入目录、文档排版和 Codex 会话。
- [YouTube 学习工作台](skills/capx/assets/youtube-focus.capx.json) 隐藏相关推荐与评论，提供时间戳引用和学习笔记。
- 通用 v3 采用 base web，支持导航、主栏、文章、正文、侧栏、评论、页脚和代码块的受限样式。使用标准语义元素和站点规则匹配，预览会提示未找到的区域。第三方组件、嵌套框架和 Shadow DOM 可能无法匹配。

## 从源码连接 Agent

只使用市场配方时可跳过。要直接预览，在 macOS 上安装 Google Chrome、Node.js 22.18+、pnpm 和至少一种 Agent CLI。克隆仓库并完成上面的 `pnpm install` 后，在根目录执行

```sh
pnpm capx setup
```

命令会构建扩展，为检测到的 Codex CLI 和 Claude Code 安装 Skill、注册本机 MCP 并检查握手。只配置一个客户端可加 `--agent codex` 或 `--agent claude`。如果已有其他路径的扩展，请在扩展「设置」中点击「复制本机安装命令」。

在 Chrome 加载或重新加载扩展，打开目标网站，启用本站，在「设置」中点击「连接我的 Agent」。打开新会话，运行 `pnpm capx doctor` 可检查连接。[本机配置、冲突处理和离线安装包](apps/mcp/README.md)。

## 用 Agent 改配方

在目标网站启用 Capx，打开「Agent」→「连接页面以预览」。可以点选元素，在 X 上还可以引用可见帖子。输入改造要求，核对后确认发送。首次发送会启动本站专用的 Codex 会话，可能消耗模型额度。扩展在本机按域名保存 Codex 会话 ID，重启浏览器后重新连接页面即可续聊。「新开会话」清除本站关联，保留 Codex 中的历史。预览可以撤销，保存前可选「另存为」。在「本站修改记录」里可以撤销、重做或恢复当前配方的旧版。

页面连接对本机 MCP 客户端开放。断开连接不会撤回已发送的消息。

## 用 X Pulse 给 Codex 追加消息

在 X 首页启用 X Pulse，打开「任务与对话」→「连接 Codex」。搜索最近的任务，查看回复，输入消息并核对目标会话后发送。

需要支持 `codex queue` 的 Codex CLI。「已排队」只表示本机已接收消息。空闲任务可能需要回到 Codex 打开。处理消息可能消耗模型额度并使用该任务的工具权限。[连接细节与限制](apps/mcp/README.md#pulse)。

## 用自己的 Agent 创建 X 预设

每个域名自动保留最近一次成功的 MCP 预览作为本机草稿。刷新或撤销后，在插件首页点「继续预览 → 预览效果」或删除草稿。确认启用相同内容时自动清除草稿。市场试用和文件预览不占用草稿。

从 3.10.0 开始，同一配方 ID 的内容变化会单独保留最近 10 个不同的旧版。打开「设置 → 版本历史 → 预览旧版」，预览后点「替换并启用」。切换和停用不占版本名额。移除配方且超出撤销范围后会清理对应历史。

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

两种方式任选一种。全局安装会更新同名 Skill。曾手动复制到 `~/.codex/skills/capx` 的用户请先备份并移出该副本，避免与 `~/.agents/skills/capx` 重复。打开新的 Codex 对话即可使用配方说明、官方配方和校验脚本。Chrome 扩展和本机 MCP 各自独立安装。

其他 Agent 可直接阅读同一文件。示例请求：

> 用 $capx 为 x.com 生成非会员预设。隐藏 Premium、订阅卡和推广，信息流 760px，左边放快捷链接，右边放常看博主。校验后交付 .capx.json。

1. 可先试用 [X Quiet](skills/capx/assets/x-reader.capx.json)，或使用 Agent 生成的配方。在 x.com 启用本站，点「配方 → ＋」，从文件导入或粘贴 JSON。
2. 点「预览效果」，可点「查看原样」对比。关闭工作台或取消会撤销预览。预览期间 X 页面可看到所选组件的内容。
3. 点「安装并启用」。同一 ID 替换旧版，不同 ID 可并存。「设置 → 回滚上次操作」可逐次恢复最近十次配方库改动。停用即可恢复手动配置。组件内容仍在本机管理，导出只包含布局、颜色、隐藏选项、组件位置和文件元数据。
4. X 使用 v3 的 base x，通用站点使用 v3 的 base web，支持文件分享。市场与插件推荐共用 v3 配方。v3 不支持外部脚本、CSS、任意网址和个人数据字段。改造效果会随 X 页面结构及可用空间而变。

Node 22.18+ 可在仓库根目录执行 `node skills/capx/scripts/validate.mjs skills/capx/assets/*.capx.json`。更新 `packages/recipe-core/src/preset.ts` 时同步复制到 `skills/capx/scripts/preset.mts`，单测会检查二者一致。

### 用自己的 Agent 设计页面

在 X 首页打开「本站推荐配方」。[X Quiet](skills/capx/assets/x-reader.capx.json) 收起推广、趋势、关注推荐、会员和创作入口，正文 17px、行高 165%。启用后首次进入首页时尝试选择「正在关注」，之后可自由切换。只预览不会自动切换标签。首页可隐藏转帖、标记最上方的可见帖子、回到标记或清除标记。若帖子已移出列表，则用帖子 ID 打开原帖。[X Muse](skills/capx/assets/x-gallery.capx.json) 继承阅读设置，将默认信息流改为「为你推荐」，再添加双画廊。两款配方共用本机的阅读标记与转帖偏好。

想自己改一版，在「配方 → ⋯ → 基于当前配方改造」中设置名称、宽度和字号，可添加、移除、排序和配置组件。在 X 上可分别向左侧、X 侧栏和右侧添加组件。点「左博主画廊 · 右 Pulse」会替换两侧布局，保留 X 侧栏组件。打开「实时预览」查看位置，启用后在网页上手动连接 Codex。主内容前后还可以放目录、阅读进度或时钟。点「生成新配方 → 预览效果 → 安装并启用」，新配方使用独立 ID，不覆盖父配方。作者脚本与构建方式见[配方派生](recipes/README.md#派生配方)。

也可以连接 MCP，点「选择页面元素」，选择一段帖子正文后点「交给 Agent」，再对 Agent 说「基于当前配方，把刚才选中的区域改成 18px 衬线字体、165% 行高，预览给我看」。精确点选返回该元素的结构路径，Agent 也可按明确要求修改同类区域。按 Esc 取消。用 inspect_page 检查渲染结果，只有在需要视觉检查且用户同意时，才请求分享页面缩略图。

v3 的 styles 支持七类固定区域，字段与范围见 [Skill](skills/capx/SKILL.md)。历史在本机保留最近十次配方库操作，回滚不会恢复个人名单。

### 点选、排版与跨站组件（3.7.0）

在「设置」中点击「连接我的 Agent」，返回「本站」点「选择页面元素」，选中目标后点「交给 Agent」。inspect_page 返回 element.target（单个结构位置）与 selected（所属区域）。路径以 body 为起点，不包含标签文字、页面网址、ID 或 class。它按同级位置匹配，页面改版或排序变化后可能匹配不同内容。预设仍按完整域名启用。输入区域、跨框架内容和 Shadow DOM 内部暂不支持精确点选。

v3 的 elements 可在指定位置设置样式和布局，或在前后插入页面目录、阅读进度、本地时钟。目录只读取目标中的 h1–h4，点击标题跳转。参考 [GitHub Pilot](skills/capx/assets/github-pilot.capx.json)，完整字段见 [Skill](skills/capx/SKILL.md)。应用后可在配方库回滚。原始 CSS、JavaScript 和任意 HTML 不属于该协议。

### 通用列表和画廊（3.5.0）

让 Agent 基于 X Quiet 生成一份带阅读清单的配方，具体写法见 [Skill 说明](skills/capx/SKILL.md#x-配方)。在 X 打开「配方 → ＋ → 从文件导入」，选择生成的配方，展开「本机内容」，导入单独的清单文件并预览。清单是 JSON 数组，例如 `[{"title":"MDN","url":"https://developer.mozilla.org/"}]`。替换前请保留原文件，配方回滚不会恢复清单。

Agent 可通过 list_widgets 查看支持的数据源，调整每页数量、排序、标题、位置和搜索开关。本机的清单、话题、链接、常看博主只在渲染时使用，不随预设导出。X 网页脚本能读取显示的内容。图片来自 X 已显示的帖子。

### 拼装网页 Agent

在「配方 → ⋯ → 基于当前配方改造」勾选 Pulse。X 在右侧添加。可以分别开启页面引用、项目关联和快捷指令（分析、总结、翻译、学习笔记）。快捷指令生成可编辑草稿，关闭引用时只填写指令。关联以完整域名为单位，GitHub 按仓库隔离。未关联时可选择已有会话，关联后还可新开只读分析会话。切换页面前请保存需要保留的内容。

普通 HTTPS 网页从右下角打开 Pulse，优先引用选中文字，否则提取文章或主内容片段。GitHub 在仓库页打开，X 在首页打开。YouTube 在播放页打开「学习工作台」，选择已有任务，展开视频文字记录后点「学习笔记」。引用包含播放时间和已显示的字幕片段，没有字幕时使用标题与简介。不会转写音视频。发送前检查链接、敏感信息和目标会话，已有任务沿用原权限。

### X Pulse 本机任务与对话

在 X 首页选择「本站推荐配方 → X Pulse → 安装并启用」，点击时间线上的「任务与对话」，再点「连接 Codex」。宽屏时任务面板在网页右侧直接展开。需要 3.12+ 扩展及配套本机服务。启用配方不会自动连接。侧栏可筛选需处理和进行中的任务，点开查看最近两轮问答节选，核对目标后发消息。无法确认实时状态的任务显示「最近活动」。切换配方不删除本机会话。

### GitHub Pilot

在 github.com 启用本站，安装「本站推荐配方 → GitHub Pilot」。打开仓库，点右下角「GitHub Pilot → 连接 Codex」，从最近 30 个任务涉及的本机项目中选择一个并确认关联。同名目录只作建议，关联按仓库所有者与仓库名保存在本机，可解除。需要配套的本机服务。

在仓库、Issue、PR 或 Actions 运行页，新建只读分析会话或打开已有会话引用当前页。优先使用选中文本，否则尝试读取已渲染的 README、正文或日志末尾，最多 2400 字符。链接不带查询参数和片段。粘贴缺少的上下文，核对项目、引用和敏感信息后确认发送。发送可能消耗模型额度，已有会话沿用原权限。页面切换会关闭面板，未发送草稿不保留。

### 灵感库与 X Muse

在扩展「本站」打开「灵感库」，可以搜索、加标签、记想法，或手动保存网页。打开「收藏当前页」后核对标题和链接，默认省略查询参数和片段，必要时自行补齐。所有站点和同一浏览器配置里的 X 账号共用这份本机数据。灵感不会随配方导出，已配置的私有仓库备份包含链接、摘要、笔记和标签。

在 X 启用 Pulse 或灵感收藏画廊后，原生右栏显示灵感库，空间不足时用「灵感库」浮动按钮。点击 X 书签后，Capx 会在页面显示已收藏时保存原帖链接、最多 280 字摘要及首张图片链接。收录设置中可关闭书签收录，或开启默认关闭的喜欢收录。取消最后一个标记会移除自动收录的记录，有笔记、标签或原有手动收藏的记录会保留。移除本机记录不会更改 X。打开 X 书签或自己的喜欢页面，点「导入已加载的书签」或「导入已加载的喜欢」，继续滚动可收录更多，离开页面自动停止。只识别当前浏览器可见的操作和已加载的帖子，其他设备上的操作不会自动同步。

X Pulse 下可多选灵感并点「交给 Pulse」，连接 Codex 后选会话，点「插入草稿」并核对内容。只有确认发送后才会加入本机任务。X Muse 两侧画廊可速览帖子和收藏博主，右边随机展示收藏、最近速览和当前图片。原网页可以读取画廊显示的内容。

私人名单使用 creators 组件。激活后在「配方 → 管理本机内容」导入本机 JSON 数组，例如 `[{"screen_name":"example","name":"Example","followers_count":42}]`。最多 5000 条、4 MB。可选 avatar 和 cover 仅接受内嵌 JPEG、PNG 或 WebP 数据地址。不会读取外部图库。名单、黑名单和收藏不写入配方。私人名单配方不可投稿。

在同一入口导入 `{"type":"capx-gallery-images","images":[{"screen_name":"example","cover":"data:image/webp;base64,..."}]}` 可按账号补齐缺失的头像和封面。仅匹配已有名单，不覆盖已有图片。确认后刷新 X 生效。

## 使用

在目标页启用本站。首页展示当前配方的布局示意图。点击「查看原站」临时对比，点「返回我的设计」或关闭工作台即可恢复。

- 「配方」里点击名称切换，点 ⋯ 改造、停用或导出，点 ＋ 导入。X 的博主名单和黑名单在「配方 → 管理本机内容」。在「本站 → 本机改造」管理隐藏规则。
- 「本站推荐配方」提供站点样例和社区配方。会员与非会员配方由你选择，不读取账号会员状态。
- 「连接我的 Agent」用于授权当前标签页的本机连接。首次授权后若提示接口不可用，点「重新加载 Capx」，刷新网页再连接。
- 「设置」里可回滚配方、恢复历史版本或停用本站。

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
- 「本站 → 本机改造」里的隐藏规则每条都显示实测状态：当前页匹配几个、还有几个没隐藏、是否靠文本匹配兜底
- 如果显示「匹配 0 个 · 选择器已失效」，删掉旧规则重新拾取即可
- 点「重新应用」可让当前页面立刻重新跑一遍规则

### 规则管理

- **本站规则**：查看选择器、匹配数、作用域（普通 DOM / Shadow DOM）；每条可临时禁用（不删规则）、删除；一键清空本站
- **所有站点**：展开查看全部站点的规则，可跨站删除
- 规则只存本机 `chrome.storage.local`，不上传

### 权限说明

- 安装时扩展会在 `capx.iamwilllee.com` 的中英文市场详情页运行试用脚本。
- 用 `optional_host_permissions` + 按站授权：只有你点「启用本站」并同意后，该站点的页面加载才会注入隐藏脚本
- 想停用：在工作台「设置」中点「停用本站」，或到 `chrome://extensions` 的站点访问设置里撤销

## 测试

根目录运行 `pnpm typecheck`、`pnpm test` 和 `pnpm ext:build`。安装市场依赖和 Chrome 后，可运行 `node apps/extension/test/browser/x-profile.test.mjs` 验证 X 预设和留白布局，运行 `node apps/extension/test/browser/ideas.mjs` 验证收藏与导入，运行 `node apps/mcp/test/chrome.mjs` 检查元素选择、预览和授权保存。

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
