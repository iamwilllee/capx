# Capx 配方市场

无需 Capx 账号。浏览、搜索、下载和本地收藏不要求登录。收藏只保存在官网的浏览器本地存储中。

官方配方文件统一放在 `skills/capx/assets/`，并在 `recipes/official.json` 登记。Skill、插件推荐与官网共用这些文件。自定义写法使用 [Skill 文档](../skills/capx/SKILL.md) 中的片段。

## 派生配方

X Quiet 是完整父配方，`recipes/x-gallery.derive.json` 只声明 X Muse 的身份和画廊差异。修改任一源文件后运行 `pnpm recipes:build`，同时更新受影响配方的版本号。测试会比较展开结果与发布文件。插件、市场、MCP 和 Skill 只交换完整的 v3 文件，安装后不依赖父配方，也不会自动跟随更新。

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

## 审核与发布

1. Actions 对标题为 `[Recipe] 配方ID` 的 Issue 进行只读校验。检查作者及正文后，在仓库根目录运行 `gh api repos/iamwilllee/capx/issues/编号 | node recipes/issue.mjs --write` 可生成新投稿文件。作者取自 GitHub 身份。脚本拒绝覆盖已有 ID，去掉 `--write` 仅校验。提交 PR，人工审核后合并。
2. 使用 Node 24 与项目指定的 pnpm。在根目录运行 `pnpm --dir apps/market install --frozen-lockfile` 和 `pnpm --dir apps/market home:build`。Aster 生成 `.output/home` 下的中英文目录、详情、投稿页、可下载文件和 `/market/catalog.json`。新配方只能包含数据。无需改旧 D1 数据库。
3. 使用 `apps/market/node_modules/.bin/wrangler dev --config wrangler.home.jsonc --local --port 8793 --compatibility-date 2026-11-25` 本地预览。构建扩展并安装 Playwright Chromium 后，在 apps/market 运行 `node scripts/check-storefront.mjs`。测试模拟官网及 GitHub 请求，不会公开投稿。
4. 默认只构建和预检。配置 GitHub Actions 的 `CLOUDFLARE_API_TOKEN` Secret 与 `CLOUDFLARE_ACCOUNT_ID` Variable 后，将 `CAPX_AUTO_DEPLOY` Variable 设为 `true` 可开启自动部署。配方改动合并进 main 或在 main 手动运行工作流时会发布整个官网至 capx-home。PR 和 Issue 不使用发布密钥。撤销发布可通过还原对应变更再发布。已安装配方不会自动替换。

官网提供的是布局示意，实际效果请在插件中预览。插件只在打开「本站推荐配方」、手动刷新或从官网发起试用时请求公开目录。目录不可用或校验失败时，插件显示内置配方。插件在授权站点保存前仍会重新校验配方。
