# Capx MCP

浏览和安装市场配方只需要 Chrome 扩展。只需 Codex 生成配方文件时，可在项目根目录运行 `pnpm skill:install`。以下步骤用于直接在网页上预览。

## Pulse

3.12 起，setup 会为同一扩展 ID 注册独立的 `com.capx.pulse` 本机服务。安装时请确保能在终端运行 `codex queue --help`。在 X 首页的扩展内嵌面板单独连接，30 分钟后断开，无需启用配方预览。

插件「Agent」在首次确认发送后调用 thread/start 和 turn/start 改配方。按域名使用独立工作目录，扩展本地存储按域名保存会话 ID，不随备份同步。重新连接后，首次发送时核对工作目录并恢复会话。需事先配置 Capx MCP。

X Pulse 从 Codex App Server 读取当前账号最近 30 个未归档任务，按轮显示最近两轮的问题和最新回复节选，分别最多 1200 和 1800 个字符。前台每 12 秒刷新，核对发送时暂停。独立进程有时无法确认桌面任务的实时状态，此时显示「最近活动」。消息经 `codex queue` 加入原会话，不自动唤醒任务或代为批准操作。消息可能暂时出现在本机进程参数中，请勿输入密钥。

## 官网安装

在 macOS 上准备 Google Chrome、Node.js 22.18+ 和 Codex CLI 或 Claude Code。首次安装可先[查看脚本](../../site/install.sh)，再运行

```sh
curl -fsSL https://capx.iamwilllee.com/install.sh | bash
```

安装脚本从 GitHub Releases 下载完整包，对照同一发布渠道的 SHA-256 清单验证完整性。CLI 安装到 `~/.local/bin/capx`，不会自动修改终端配置。如果该目录未加入 PATH，可用 `~/.local/bin/capx doctor`。终端切换到新会话后按提示加载扩展。已经从 ZIP 安装时，请在插件「设置」中点击「复制本机安装命令」。

只配置 Codex 时可将尾部的 `| bash` 改成 `| bash -s -- --agent codex`。已有同名自定义 Skill 时，若决定备份并更新，请追加 `--replace-skill` 到参数列表。

- `capx doctor` 检查配置和当前连接。
- `capx update` 重新获取最新正式版，沿用客户端和已指定的扩展 ID。安装脚本管理的扩展需在 Chrome 重新加载。自行解压的 ZIP 版请另行更新原目录。
- `capx uninstall` 移除 CLI、此次安装的 MCP 注册和未修改的受管 Skill 与服务文件。保留 Skill 备份、手动修改的内容及 Chrome 扩展目录。请按需在 Chrome 中移除扩展，事先导出要保留的配方。

## 从源码配置

支持 macOS、Google Chrome 和 Node.js 22.18+。至少安装 Codex CLI 或 Claude Code 其中之一，并让终端能运行对应的 `codex` 或 `claude` 命令。首次使用源码先在仓库根目录运行 `pnpm install --frozen-lockfile`，再执行

```sh
pnpm capx setup
```

自动构建扩展，按路径推算开发版 ID，为检测到的两个客户端分别安装用户级 Skill、注册本机 MCP，并通过标准输入输出检查握手。可加 `--agent codex` 或 `--agent claude` 只配置一个。若已加载其他目录的 Capx，从 Chrome 扩展管理页复制 ID，运行 `pnpm capx setup --id 实际扩展ID`，此时保留已加载的扩展。

在 `chrome://extensions` 打开开发者模式，加载命令输出的目录，已加载则刷新扩展。刷新目标 HTTPS 页面，启用本站，在「设置」中点击「连接我的 Agent」并同意可选本机通信权限。首次授权后若提示接口不可用，请重新加载扩展、刷新页面再连接。打开新的 Agent 会话即可使用。

```sh
pnpm capx doctor
```

检查 Skill 内容、MCP 注册、本机文件和 MCP 握手。已有浏览器连接时查询当前域名，连接正被使用时不抢占。未连接网页不影响离线生成配方。若只配置了一个客户端，请为 doctor 加上对应的 `--agent` 参数。

## 重装和冲突

- 用户级 Skill 位置为 `~/.codex/skills/capx`、`~/.claude/skills/capx`，支持自定义 CODEX_HOME 与 CLAUDE_CONFIG_DIR。Codex 已有 `~/.agents/skills/capx` 时复用该目录。发现重复副本或不明链接时先检查路径。
- 已有不同内容的 Skill 会停止安装。需要替换时使用 `--replace-skill`，原目录会备份到 `~/Library/Application Support/Capx/`。已由 setup 管理并且未手动修改的版本可直接更新。
- 源码版会复用已指向当前仓库 `apps/mcp/server.mjs` 且使用同一 Node 的注册。其他同名 MCP 不会被覆盖。确认是旧版 Capx 后，用 `codex mcp remove capx` 或 `claude mcp remove --scope user capx` 移除对应旧注册，再运行 setup。
- 本机服务和打包版扩展位于 `~/Library/Application Support/Capx/`，Chrome 清单位于 `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.capx.bridge.json`。清单只允许一个扩展 ID。更换 ID 后用带 ID 的命令重新绑定。服务由 Chrome 按需启动。

## 独立安装包

开发者用 `pnpm capx:pack` 构建包含扩展、Skill 和本机服务的 npm 压缩包。拿到压缩包的用户无需源码或 pnpm。在文件所在目录运行以下命令，版本号以实际文件为准。

```sh
npx --offline --yes --package=./capx.tgz capx setup
npx --offline --yes --package=./capx.tgz capx doctor
```

本地压缩包和源码两种方式任选一种。安装后的服务不依赖 npx 缓存。若复用了指向仓库的注册，请保留仓库和依赖。

## 连接与数据

Chrome 通过 Native Messaging 启动本机进程。该进程在用户专属目录（0700）创建 Unix 套接字，允许一个本机客户端连接。同一操作系统用户下的其他进程也可能连接，限可信本机环境使用。无需网络监听。每次绑定一个已授权的 HTTPS 标签及其精确域名，刷新、关闭、手动断开或 30 分钟后结束。客户端退出时丢弃预览和待确认请求。成功预览会更新该域名唯一的本机草稿，撤销预览保留草稿。重新连接后 get_preset 分别返回 active、preview 和 draft。已保存的设置保留。

| 工具 | 行为 |
|---|---|
| list_widgets、validate_preset | 离线查询能力、校验完整 Recipe v3 |
| get_site、inspect_layout | 返回连接状态、视口与各栏几何信息，不返回帖子正文 |
| inspect_page | 返回支持的区域尺寸、计算样式、水平溢出标记及用户在已连接弹窗点选的区域类型。不返回网页正文 |
| capture_preview | 发起缩略图请求。用户在弹窗中查看并确认后，再调一次获取 JPEG。仅可读一次，60 秒过期，断开或更换预览时清除 |
| get_preset、export_preset | 读取当前及预览配置，或返回用于导出的 JSON。不读取个人名单、链接、笔记和密钥 |
| preview_preset、undo_preview | 在绑定页面替换或撤销临时效果。与文件预览互斥 |
| save_preset | 请求用户在扩展内确认。预设变化时旧确认失效，同 ID 替换可回滚 |

校验、预览传入 `{ "preset": ... }`，其余工具无需参数。示例见仓库 `skills/capx/assets`。不执行 Agent 传入的脚本、CSS 或通用浏览器操作。

get_site 提供当前 host 和 base。list_widgets 的 web 字段列出通用区域和可隐藏项，通用配方只接受当前完整域名和空 widgets。preview_preset 返回 missing 列表，表示当前未匹配的区域。

list_widgets 的 panels 字段列出通用列表和画廊可绑定的数据源。预设只声明数据源名称。collection 从用户在弹窗中确认导入的本机 JSON 数组取值，creators 仅读取本机导入的名单，inspiration 和 rediscover 使用本机收藏及当前页面帖子。MCP 不提供清单的增删查接口。页面缩略图可能包含已渲染的清单内容。

inspect_page 在用户点选后返回 element.target 和尺寸、计算样式，selected 保留原有的语义区域名。element.target 是相对 body 的同级结构路径，不是 CSS 选择器。不要根据页面文字自行构造路径。将该值交给 v3 elements 的 target，搭配 style 或 insert，然后预览完整配方。list_widgets 的 elements 字段提供可插入组件及位置。组件可在 X 与其他受支持网站使用。

## 验证和移除

安装两个客户端后执行 `pnpm capx:pack` 和 `node apps/mcp/test/setup.mjs` 可在临时用户目录验证离线安装、重复安装、备份和配置冲突。通过 `CAPX_TEST_CLI="$PWD/.output/capx-cli/cli.mjs" node apps/mcp/test/chrome.mjs` 检查打包版安装和已连接的浏览器。

`node --test apps/mcp/test/*.test.mjs` 运行协议测试。安装市场依赖和 Playwright Chromium 后，运行 `node apps/mcp/test/chrome.mjs`。此测试在隔离 Chrome 里加载预授权的测试副本，在本机模拟 X、GitHub、YouTube、Reddit 和通用页面 DOM，使用真实本机服务和 SDK 客户端。不会访问已有浏览器资料。

卸载前先断开扩展，按上文移除对应 MCP 注册。若加载了打包版扩展，请先从 Chrome 移除该扩展，提前导出要保留的配方。确认无需保留后再移除 Capx 的 Skill、Chrome 清单和本机服务文件。请保留需要的 Skill 备份。
