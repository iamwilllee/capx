# Capx 3.12.0 · Chrome 商店草稿

扩展名及摘要以发布包 manifest.json 为准。类别为工具，语言为简体中文。使用 3.12.0 发布包，保存草稿后由发布人提交审核。

## 商品说明

让常用网站变成你喜欢的样子。Capx 把网页布局、配色和隐藏规则保存为可切换的「配方」。你可以先在当前网页预览，和原样对比，满意后再启用。

本次更新改变了 Capx 的主要用途。旧版的消除后截图、标注和导出功能已移除。新版专注于网页个性化，手动隐藏的内容可以在下次访问时继续隐藏。

从一个常用网站开始
• 在普通 HTTPS 页面点击 Capx，或按 Alt+Shift+X 打开扩展。选择「启用本站」，只授权你想调整的网站。
• 在「本站推荐配方」里选择配方，点击「预览效果」。用「查看原样」对比，满意后点击「安装并启用」。
• 在「切换配方」里管理多个方案、恢复旧版或停用。也可以手动点选想隐藏的页面元素，再从扩展中恢复。

可以试试这些配方
• X Quiet：收起干扰项，隐藏转帖，标记阅读位置。
• X Muse：从 X 的「为你推荐」开始，左侧收藏帖子和博主，右侧随机回顾本机收藏、最近速览和当前信息流图片。点击卡片可查看摘要或打开原帖。
• X Pulse：在时间线旁打开任务与对话，连接本机 Codex 后查看近期任务和回复。
• GitHub Pilot：给长文档添加目录，调整行距和代码块样式。可关联本机项目，选择 README、Issue 或 PR 等页面内容交给 Agent。
• YouTube：收起评论和侧栏。可选择当前播放时间、简介和已展开的字幕，交给 Agent 整理学习笔记。

跨网站使用灵感库
保存网页链接，补充想法和标签。在组件市场试用「每日灵感回顾」和「最近的想法」，查看示例和版本记录，再到插件里确认安装。也可以导入本地 JSON。已安装的组件可以离线展示本机记录，支持停用、更新和回退。
组件市场 https://capx.iamwilllee.com/components
配方市场 https://capx.iamwilllee.com/market

按自己的习惯改造
配方可导入、导出，也可以基于现有配方另做一版。使用现成配方无需注册 Capx 账号，也无需安装 AI 工具。部分网站需要登录，效果会受页面结构、窗口宽度和网站更新影响。扩展不能改变网站会员权限。

可选的 Agent 连接
在 macOS 上单独配置本机连接工具和 Codex CLI 或 Claude Code 后，可让自己的 Agent 根据页面布局生成配方。连接由你发起，保存需在扩展中确认。若 Agent 请求查看页面缩略图，你可以先在本机检查，只有确认共享后才会交给已连接的客户端。接收方可能将内容发送给模型服务，请避开敏感页面。

配方、手动隐藏规则和个人清单保存在本机。启用 X Pulse 或灵感收藏画廊后，灵感库默认在本机收录你点击书签的帖子摘要、账号和图片链接，可关闭。喜欢默认不收录。可手动导入已加载的内容、保存网页链接和笔记。多个账号共用本机资料。在灵感库移除记录不会更改 X。可选的 GitHub 私有仓库备份会将配方、设置和灵感库等记录以可读 JSON 写入你选择的仓库，需要本机服务和 GitHub CLI。交给 Pulse 的内容须确认后才发送给本机 Agent。浏览或试用配方和组件时会请求公开目录。导出配方不包含常看名单或个人清单。网页组件展示的内容可被该页脚本读取。

使用说明 https://capx.iamwilllee.com/guide

## 审核测试说明

Capx 3.12.0 customizes websites. No Capx account or native app required. Visit https://github.com/iamwilllee/capx and click Capx > 启用本站. Grant site access. Choose 本站推荐配方 > GitHub Pilot > 预览效果. Compare via 查看原样, then 安装并启用. Reload and use 切换配方 > 停用 to restore. At https://capx.iamwilllee.com/components/notebook click 添加到 Capx, review and confirm in the extension. Alternatively import the downloaded JSON in 灵感库 > 组件市场. X requires an X account for personal content. Optional Agent and backup setup: https://capx.iamwilllee.com/guide

## 单一用途

让用户按站点自定义网页的布局、可见内容和侧栏组件，并在扩展中预览、保存、切换和恢复这些配置。

## 发布前检查

- 核对发布包、官网目录与隐私政策，检查商店素材和权限说明。
- [隐私政策](https://capx.iamwilllee.com/privacy) · [支持](https://github.com/iamwilllee/capx/issues)

## 权限用途

| 权限 | 对应功能 |
|---|---|
| activeTab | 识别当前网站并匹配配方。用户主动查看时生成本机缩略图，逐张确认后共享。 |
| scripting | 在获授权站点注入随包脚本及样式，实现预览、应用和恢复。 |
| storage | 本机保存配方、历史、手动规则、阅读标记、收藏和导入的名单。会话存储暂存试用目标和待引用的灵感编号。 |
| nativeMessaging | 可选。在用户连接后与本机 Agent 交换布局和配方，查看任务或发送用户确认的内容。也用于用户主动启用的 GitHub 私有仓库备份和恢复。 |
| 可选主机访问 | 每次请求用户启用的站点，市场详情页使用随包脚本响应配方试用和组件安装预览。远程目录仅提供声明式数据。 |
| sidePanel | 在当前网页旁显示工作台，预览和调整本站配方、管理组件并确认 Agent 操作。 |
| alarms | 仅在用户开启自动备份时，合并短时间内的设置变化，延迟约两分钟执行私有仓库备份。 |
