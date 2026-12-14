# Capx

在仓库根目录运行 `pnpm market:dev` 构建并预览官网与市场。Aster 框架开发服务器仅用于组件与框架检查。原 D1 市场接口、投稿后台和令牌认证已移除，历史迁移保留。

## 流程状态

模块选择、任务状态和验收证据记录在 `starter.project.json`，不存放密钥。使用 `pnpm project:status` 查看下一步，`pnpm project:doctor` 检查本地环境。

## Capx 官网与品牌（2026-12-13）

用户选定 D 版，墨黑 #25242B、暖白 #FFFCF7、樱花粉 #FFB5D4。官网采用独立的浅色展示布局，保留中文首页，独立发布至 Cloudflare Workers 静态站点 capx.iamwilllee.com。通过 Aster 的 Main、按钮属性与社交元数据生成静态 HTML。演示使用本地示例文章和原生开关，无需登录、数据库、脚本或远程服务。

在本目录运行 `pnpm home:build`，然后运行 `node scripts/check-home.mjs`（本机 Chrome）。验收范围为中英文首页、布局与配色预览、重置、安装说明和隐私入口，不包含旧市场交易或线上发布。

## 配方市场（2026-12-13）

按用户指定使用 Aster，沿用官网配色。选用 Catalog 的图像目录、轻边框、胶囊控件。用户从官网 /market 进入，可按站点检索或收藏，详情页拖动对照布局示意、下载 JSON 或在目标站试用。投稿页在本地校验后由作者选择是否到 GitHub 公开提交。X 精选仅保留 X Quiet 和基于它构建的 X Muse。静态市场不接入账号或统计。官网 /guide 与 /en/guide 提供双语使用说明。扩展仅显示本站推荐，在线刷新和试用都要验证数据，失败时使用内置配方。完整市场和收藏统一在官网。

本机预览使用 8793 端口，见仓库根目录 `recipes/README.md`。2026-12-13 通过 `node scripts/check-storefront.mjs` 验证 1280、390、320 宽度与双语页面。浏览器使用本地构建的插件，官网请求指向本地环境，GitHub 请求被测试拦截。线上投稿、合并及自动部署未验证。

## 官网安装入口

静态站点发布根路径 /install.sh。首页提供 GitHub Releases 最新扩展 ZIP 与可审阅的 macOS 安装脚本。构建与回归检查见仓库根目录 README。
