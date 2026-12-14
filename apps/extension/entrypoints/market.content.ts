import { defineContentScript } from 'wxt/utils/define-content-script';

export default defineContentScript({
  matches: ['https://capx.iamwilllee.com/market/*', 'https://capx.iamwilllee.com/en/market/*'],
  main() {
    const button = document.querySelector<HTMLButtonElement>('[data-trial]');
    const status = document.querySelector<HTMLElement>('#trial-status');
    if (!button || !status || window !== top) return;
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
