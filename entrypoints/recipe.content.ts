// 站点配方引擎 content script
// registration: 'runtime'：不写入 manifest.content_scripts。
// 只有用户对某站点授权后，才由 background 动态注册或 popup 按需注入；
// 引擎启动后若当前站点没有启用的配方，会立即空闲，不监听任何 DOM。

import { defineContentScript } from 'wxt/utils/define-content-script';
import '../src/content/recipe-engine.js';
import '../src/content/recipe-engine.css';

export default defineContentScript({
  registration: 'runtime',
  main() {
    // recipe-engine.js 自带启动逻辑；这里只作为构建入口。
  },
});
