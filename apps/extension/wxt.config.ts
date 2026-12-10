import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Capx — 截图 & 把网页改成你想要的样子',
    description: '截图：先消除再圈选，导出后无痕复原。本站改造：按站授权后删掉、换肤、往页面加东西；可选用自己的 API Key 说一句话让 AI 增删改。安装时不请求网站权限。',
    version: '3.3.0',
    permissions: ['activeTab', 'scripting', 'storage', 'downloads', 'clipboardWrite'],
    // 隐藏元素功能：按站授权后才会注入，不在安装时索要全部网站权限
    optional_host_permissions: ['<all_urls>'],
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+X' },
        description: '打开 Capx',
      },
    },
  },
});
