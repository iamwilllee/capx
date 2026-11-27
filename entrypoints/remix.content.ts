// 站点改造 content script（目前只有 X）
// registration: 'runtime'：不写入 manifest.content_scripts。
// 只有用户对 x.com / twitter.com 授权后，才由 background 动态注册或 popup 按需注入。

import { defineContentScript } from 'wxt/utils/define-content-script';
import '../src/content/remix-x.js';
import '../src/content/remix-x.css';

export default defineContentScript({
  registration: 'runtime',
  main() {
    // remix-x.js 自带启动逻辑；这里只作为构建入口。
  },
});
