import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Capx — 网站个性化改造',
    description: '用自己的 Agent 为常用网站设计配方，预览、切换和恢复页面样式。支持按站授权和手动隐藏元素。',
    permissions: ['activeTab', 'scripting', 'storage'],
    optional_permissions: ['nativeMessaging'],
    optional_host_permissions: ['<all_urls>'],
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+X' },
        description: '打开 Capx',
      },
    },
  },
});
