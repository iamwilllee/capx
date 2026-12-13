# Capx MCP

本地开发版本支持 macOS、Google Chrome 和 Node 22.18+。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm ext:build
node apps/mcp/install.mjs
codex mcp add capx -- "$(command -v node)" "$PWD/apps/mcp/server.mjs"
```

在 chrome://extensions 加载或重新加载 `apps/extension/.output/chrome-mv3`，刷新目标 HTTPS 页面，打开 Capx，启用本站，点击「连接我的 Agent」并同意可选本机通信权限。首次授权后若提示本机通信接口不可用，请点击「重新加载 Capx」，刷新目标页再连接。新版 Codex 会话中可用 `$capx` 生成并预览。其他 stdio 客户端使用 Node 的绝对路径启动 `apps/mcp/server.mjs`。只使用文件导入时无需安装 MCP。

安装器按已构建扩展的绝对路径推算开发版 ID。若与 Chrome 中实际 ID 不同，运行 `node apps/mcp/install.mjs 实际扩展ID` 重新注册。项目移动或更新本机服务后需重新安装。安装器只注册指定 ID，文件位于用户的 `~/Library/Application Support/Capx/` 和 `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.capx.bridge.json`。本机服务由 Chrome 按需启动，未安装常驻进程。

## 连接与数据

Chrome 通过 Native Messaging 启动本机进程。该进程在用户专属目录（0700）创建 Unix 套接字，允许一个本机客户端连接。同一操作系统用户下的其他进程也可能连接，限可信本机环境使用。无需网络监听。每次绑定一个已授权的 HTTPS 标签及其精确域名，刷新、关闭、手动断开或 30 分钟后结束。客户端退出时丢弃预览和待确认请求。成功预览会更新该域名唯一的本机草稿，撤销预览保留草稿。重新连接后 get_preset 分别返回 active、preview 和 draft。已保存的设置保留。

| 工具 | 行为 |
|---|---|
| list_widgets、validate_preset | 离线查询能力、校验完整 Recipe v2/v3 |
| get_site、inspect_layout | 返回连接状态、视口与各栏几何信息，不返回帖子正文 |
| inspect_page | 返回支持的区域尺寸、计算样式、水平溢出标记及用户在已连接弹窗点选的区域类型。不返回网页正文 |
| capture_preview | 发起缩略图请求。用户在弹窗中查看并确认后，再调一次获取 JPEG。仅可读一次，60 秒过期，断开或更换预览时清除 |
| get_preset、export_preset | 读取当前及预览配置，或返回用于导出的 JSON。不读取个人名单、链接、笔记和密钥 |
| preview_preset、undo_preview | 在绑定页面替换或撤销临时效果。与文件预览互斥 |
| save_preset | 请求用户在扩展内确认。预设变化时旧确认失效，同 ID 替换可回滚 |

校验、预览传入 `{ "preset": ... }`，其余工具无需参数。示例见仓库 `skills/capx/assets`。不执行 Agent 传入的脚本、CSS 或通用浏览器操作。

get_site 提供当前 host 和 base。list_widgets 的 web 字段列出通用区域和可隐藏项，通用配方只接受当前完整域名和空 widgets。preview_preset 返回 missing 列表，表示当前未匹配的区域。

list_widgets 的 panels 字段列出通用列表和画廊可绑定的数据源。预设只声明数据源名称。collection 从用户在弹窗中确认导入的本机 JSON 数组取值，creators 使用固定公开 CDN。MCP 不提供清单的增删查接口。页面缩略图可能包含已渲染的清单内容。

inspect_page 在用户点选后返回 element.target 和尺寸、计算样式，selected 保留原有的语义区域名。element.target 是相对 body 的同级结构路径，不是 CSS 选择器。不要根据页面文字自行构造路径。将该值交给 v3 elements 的 target，搭配 style 或 insert，然后预览完整配方。list_widgets 的 elements 字段提供可插入组件及位置。组件可在 X 与其他受支持网站使用。

## 验证和移除

`node --test apps/mcp/test/*.test.mjs` 运行协议测试。安装市场依赖和 Playwright Chromium 后，运行 `node apps/mcp/test/chrome.mjs`。此测试在隔离 Chrome 里加载预授权的测试副本，在本机模拟 X、GitHub、YouTube、Reddit 和通用页面 DOM，使用真实本机服务和 SDK 客户端。不会访问已有浏览器资料。

卸载时先断开扩展，再执行 `codex mcp remove capx`。移除上述本机清单和 Capx 目录内的 capx-native、native.mjs、transport.mjs，撤销扩展的本机通信权限。保留配方库不受影响。
