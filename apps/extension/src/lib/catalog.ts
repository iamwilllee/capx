import official from '../../../../recipes/official.json';
import { marketItem, newer, readMarket, type MarketItem } from './recipe';

const files = import.meta.glob('../../../../skills/capx/assets/*.capx.json', {
  eager: true,
  import: 'default',
});
export const catalog = official.map(([file, description, , , color]) =>
  marketItem(files['../../../../skills/capx/assets/' + file + '.capx.json'], description, color),
);
export const pendingKey = (tabId: number) => 'capx:trial:' + tabId;
export const marketURL = 'https://capx.iamwilllee.com/market';

export async function onlineCatalog() {
  const response = await fetch(marketURL + '/catalog.json', {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-cache',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok || !response.body) throw Error('市场不可用');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let json = '',
    bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 2000000) {
      await reader.cancel();
      throw Error('目录过大');
    }
    json += decoder.decode(value, { stream: true });
  }
  const items = readMarket(JSON.parse(json + decoder.decode()));
  return items.map((item) => {
    const local = catalog.find((c) => c.preset.id === item.preset.id);
    if (local && local.host !== item.host) throw Error('站点不匹配');
    return local && newer(local.preset.version, item.preset.version) ? local : item;
  });
}

export async function launch({ host, preset }: MarketItem) {
  const origin = 'https://' + host;
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const candidates = tabs.filter((t) => t.url?.startsWith(origin + '/'));
  const existing = candidates.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  const tab =
    existing ??
    (await chrome.tabs.create({ active: false, url: origin + (host === 'x.com' ? '/home' : '/') }));
  if (!tab.id) throw Error('无法打开站点');
  await chrome.storage.session.set({ [pendingKey(tab.id)]: { preset, until: Date.now() + 600000 } });
  await chrome.tabs.update(tab.id, { active: true });
}

export function openHub(section: 'market' | 'guide', host?: string) {
  const url = new URL(chrome.runtime.getURL('hub.html'));
  if (host) url.searchParams.set('site', host);
  url.hash = section;
  void chrome.tabs.create({ url: url.href });
}
