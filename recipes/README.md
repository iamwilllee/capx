# Capx 配方市场

这里是 Capx「配方」页签读取的静态配方库，通过 GitHub Pages 发布在
`https://iamwilllee.github.io/capx/recipes/`。

- `index.json`：市场列表（id、名称、说明、作者、版本、域名、文件名）。
- `<id>.json`：配方正文。**只含选择器和文字，不含代码**，格式见 `src/lib/recipe.ts` 的 `Recipe`。

## 提交配方

1. 新建 `recipes/<id>.json`（id 只能是小写字母、数字、连字符）。
2. 在 `index.json` 里加一条，`hosts` 必须与配方正文完全一致（扩展会校验，不一致则拒绝安装）。
3. 本地检查：把配方 JSON 粘贴到弹窗「配方」→「我的配方」→ 导入框，应能通过校验。
4. 发 PR，说明在哪个页面验证过、站点改版后选择器是否稳定。

审核原则：只接受能读写 DOM 可见内容的选择器；不接受任何要求联网、读取表单或登录信息的配方。
