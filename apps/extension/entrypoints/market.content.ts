import { defineContentScript } from 'wxt/utils/define-content-script';

export default defineContentScript({
  matches: [
    'https://capx.iamwilllee.com/components/*',
    'https://capx.iamwilllee.com/en/components/*',
    'https://capx.iamwilllee.com/market/*',
    'https://capx.iamwilllee.com/en/market/*',
  ],
  main() {
    if (window !== top) return;
    const install = document.querySelector<HTMLButtonElement>('[data-component-install]');
    const notice = document.querySelector<HTMLElement>('#component-status');
    if (install && notice) {
      const en = document.documentElement.lang === 'en';
      install.hidden = false;
      notice.textContent = en ? 'Review and confirm in Capx.' : '在插件中预览并确认安装。';
      install.onclick = async (event) => {
        if (!event.isTrusted || install.disabled) return;
        install.disabled = true;
        const ok = await chrome.runtime
          .sendMessage({ type: 'capx:component-preview', version: install.dataset.componentInstall })
          .catch(() => false);
        if (!ok)
          notice.textContent = en
            ? 'Download the JSON and import in Capx.'
            : '请下载 JSON 并在灵感库的组件市场导入。';
        install.disabled = false;
      };
      return;
    }
    const button = document.querySelector<HTMLButtonElement>('[data-trial]');
    const status = document.querySelector<HTMLElement>('#trial-status');
    if (!button || !status) return;
    button.hidden = false;
    status.textContent =
      document.documentElement.lang === 'en'
        ? 'Open Capx on the target site within 10 minutes. Preview before saving.'
        : '试用后请在 10 分钟内打开目标页的 Capx，预览满意再保存。';
    button.addEventListener('click', async (event) => {
      if (!event.isTrusted || button.disabled) return;
      button.disabled = true;
      const ok = await chrome.runtime
        .sendMessage({ type: 'capx:trial', version: button.dataset.trial })
        .catch(() => false);
      status.textContent =
        document.documentElement.lang === 'en'
          ? ok
            ? 'Open Capx on the target site to preview.'
            : 'Refresh the page or download the JSON file.'
          : ok
            ? '请在目标网站打开 Capx 预览。'
            : '请刷新页面重试，或下载 JSON 后导入。';
      button.disabled = false;
    });
  },
});
