import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  // Keep popup.html as a standalone test host without intercepting toolbar clicks.
  hooks: {
    // Documentation is served by the website. Exclude the old offline page from the extension.
    'entrypoints:found': (_, entries) => {
      const hub = entries.findIndex((entry) => entry.name === 'hub');
      if (hub >= 0) entries.splice(hub, 1);
    },
    'build:manifestGenerated': (_, manifest) => {
      if (manifest.action) delete manifest.action.default_popup;
    },
  },
  // Use the same Aster UI source and internal aliases as the storefront.
  alias: { '@/components': './.aster/components', '@/lib/use-hydrated': './.aster/lib/use-hydrated' },
  vite: () => ({ plugins: [tailwindcss()] }),
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Capx — 网站个性化改造',
    description: '用自己的 Agent 为常用网站设计配方，预览、切换和恢复页面样式。支持按站授权和手动隐藏元素。',
    permissions: ['activeTab', 'scripting', 'storage', 'alarms'],
    web_accessible_resources: [{resources:['pulse.html','ideas.html'],matches:['https://*/*']}],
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
