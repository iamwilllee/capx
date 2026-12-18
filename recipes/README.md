# Capx 配方市场

无需 Capx 账号。浏览、搜索、下载和本地收藏不要求登录。收藏只保存在官网的浏览器本地存储中。

官方配方文件统一放在 `skills/capx/assets/`，并在 `recipes/official.json` 登记。Skill、插件推荐与官网共用这些文件。自定义写法使用 [Skill 文档](../skills/capx/SKILL.md) 中的片段。

## 派生配方

X Quiet 是完整父配方，`recipes/x-gallery.derive.json` 声明 X Muse 的身份和画廊差异，`recipes/x-pulse.derive.json` 定义 X Pulse 的身份、时间线和宽度。扩展 3.12 起在 X 首页为 `x-pulse` 提供独立的任务与对话入口。配方本身没有读取本机任务或连接页面的权限。修改任一源文件后运行 `pnpm recipes:build`，同时更新受影响配方的版本号。测试会比较展开结果与发布文件。插件、市场、MCP 和 Skill 只交换完整的 v3 文件，安装后不依赖父配方，也不会自动跟随更新。

要从自己的配方派生，准备一个只含差异的 JSON 文件。例如在 Quiet 基础上放大正文，保留原行高。

```json
{"extends":"x-reader","id":"my-quiet","name":"大字阅读","version":"1.0.0","styles":{"postText":{"fontSize":20}}}
```

```sh
node skills/capx/scripts/derive.mjs skills/capx/assets/x-reader.capx.json changes.json > my-quiet.capx.json
```

`extends` 必须匹配指定的本地父文件 ID。新 ID、名称和版本必填。作者不继承，站点、类型与协议版本不可覆盖。主题、布局、各区域样式按属性覆盖，数组整体替换。投稿请使用生成的完整文件。脚本不解析远程地址或递归依赖。

## 投稿

在扩展「切换配方」里点「投稿」，或在官网 `/market/submit` 选择导出的 `.capx.json`。核对域名、作者、组件标题和介绍，再前往 GitHub 提交公开 Issue。不要包含私有域名、私人名单、链接、凭据或未经许可的内容。仅接受 v3 声明式配方。

熟悉 Git 的作者可直接提交 PR。新增两个文件，目录名与配方 ID 相同。

- `recipes/community/<id>/recipe.capx.json` 使用 Capx 导出的 v3 文件，作者填 GitHub 用户名。
- `recipes/community/<id>/meta.json` 使用 `{"description":"中文介绍","title":"English name","english":"English description"}`，英文可省略。介绍最多 180 字符。

已有配方更新请保留 ID、站点、作者并提高版本号。正式上架前由维护者复核作者、站点、展示效果和外部图片来源。社区文件与 `official.json` 引用的官方配方共享 ID 空间。

## 内容规范

首次投稿和每次更新均须人工审核。检查作者、站点、所有语言的文案、链接和实际预览。拒绝成人内容、色情引流、非法内容、私人名单、远程脚本和未经审核的动态来源。市场校验禁止 creators 组件，私人名单只能在本机导入。机器校验通过不代表已上架。

详情页的「举报配方」打开带 ID 和版本的公开 GitHub Issue。请勿附上隐私资料或违规图片。维护者复核，违规配方从目录移除并重新构建。已下载的本机副本由用户自行停用。

## 审核与发布

1. Actions 对标题为 `[Recipe] 配方ID` 的 Issue 进行只读校验。检查作者及正文后，在仓库根目录运行 `gh api repos/iamwilllee/capx/issues/编号 | node recipes/issue.mjs --write` 可生成新投稿文件。作者取自 GitHub 身份。脚本拒绝覆盖已有 ID，去掉 `--write` 仅校验。提交 PR，人工审核后合并。
2. 使用 Node 24 与项目指定的 pnpm。在根目录运行 `pnpm --dir apps/market install --frozen-lockfile` 和 `pnpm --dir apps/market home:build`。Aster 生成 `.output/home` 下的中英文目录、详情、投稿页、可下载文件和 `/market/catalog.json`。新配方只能包含数据。无需改旧 D1 数据库。
3. 使用 `apps/market/node_modules/.bin/wrangler dev --config wrangler.home.jsonc --local --port 8793 --compatibility-date 2026-11-25` 本地预览。构建扩展并安装 Playwright Chromium 后，在 apps/market 运行 `node scripts/check-storefront.mjs`。测试模拟官网及 GitHub 请求，不会公开投稿。
4. 默认只构建和预检。配置 GitHub Actions 的 `CLOUDFLARE_API_TOKEN` Secret 与 `CLOUDFLARE_ACCOUNT_ID` Variable 后，将 `CAPX_AUTO_DEPLOY` Variable 设为 `true` 可开启自动部署。配方改动合并进 main 或在 main 手动运行工作流时会发布整个官网至 capx-home。PR 和 Issue 不使用发布密钥。撤销发布可通过还原对应变更再发布。已安装配方不会自动替换。

官网提供的是布局示意，实际效果请在插件中预览。插件只在打开「本站推荐配方」、手动刷新或从官网发起试用时请求公开目录。目录不可用或校验失败时，插件显示内置配方。插件在授权站点保存前仍会重新校验配方。

## 独立组件

在扩展里打开「灵感库 → 组件市场」。可以刷新在线目录，也可以选择本地 JSON 文件。预览里的操作不可执行，确认安装后才能使用。已安装组件保存在当前浏览器的扩展本地存储里，离线可用。相同 ID 的更新须提升版本并再次确认，可以回退一版。停用或卸载会保留灵感和笔记。

- [每日灵感回顾](components/daily-inspiration.json) 从本机灵感中按当天日期打乱顺序。相同数据在同一天的顺序一致。
- [最近的想法](components/notebook.json) 只展示有笔记的条目。
- 自带链接的组件可以按下面的例子编写。文件仅包含数据，安装时不会访问所列网址。

```json
{
  "schema": 1,
  "id": "design-links",
  "version": "1.0.0",
  "title": "设计参考",
  "view": "list",
  "source": "links",
  "links": [{"title":"MDN CSS","url":"https://developer.mozilla.org/zh-CN/docs/Web/CSS"}],
  "actions": ["open", "save"]
}
```

视图可选 `list`、`gallery`。排序可选 `default`、`random`。每次展示 `limit` 条，默认 3 条，最多 12 条。来源 `links` 允许 1–50 条 HTTPS 链接，支持打开和收录。来源 `inspiration` 支持 `open`、`edit`、`ask-agent`，可用 `filter` 筛选 `bookmark`、`like` 或 `note`。在 X Pulse 中点击「选给 Pulse」只会选中条目，仍需手动交给 Pulse 并确认发送。

已启用的组件默认出现在灵感库和带灵感库的 X 配方中。v3 配方可加顶层字段 `"components": ["daily-inspiration", "notebook"]`，按顺序指定最多 6 个组件。普通 HTTPS 站点启用含该字段的配方后通过「灵感库」浮动按钮打开。缺失的组件提示用户安装。配方本身不会安装组件或授权 X 书签、喜欢收录。

### 上架

把审核过的公开 JSON 放入 `recipes/components/`，运行 `pnpm --dir apps/market home:build`，随官网部署生成的 `.output/home/market/components.json`。打开组件市场或点击「刷新目录」即可查看新版本。私用文件只需本地导入，勿放入公开目录。已包含引擎的插件可以直接加载新组合。新增视图、数据源、操作或权限仍需更新插件。组件协议拒绝脚本、HTML 模板和未识别字段。

官网构建同时生成中英文组件市场 `/components`、`/en/components`、每个组件的详情页和 `/components/files/<id>.json`。在 `recipes/component-info.json` 可选填英文标题、双语介绍和各版本说明，发布新版时保留旧版说明。缺少这些资料的组件仍能上架。官网示例与插件共用筛选和排序逻辑，示例笔记仅保留在当前页面。

在正式域名点击「添加到 Capx」后，插件按详情页路径中的 ID 和版本在官方目录中重新查找组件。只有匹配的版本才会打开安装预览。用户在插件内确认后才写入本机。本地和未安装插件的浏览器可下载 JSON，随后在灵感库导入。
