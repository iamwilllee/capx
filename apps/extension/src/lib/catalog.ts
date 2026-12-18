import { fetchCatalog, marketURL } from './marketFetch';
export { marketURL };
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

export async function onlineCatalog() {
  const items = readMarket(await fetchCatalog('catalog'))
    .filter(item => !['reddit-focus','github-focus'].includes(item.preset.id));
  // A cached catalog may predate the reading recipes. Keep the newer built-in X selection.
  const staleX = items.some(item => item.preset.id === 'x-reader' && !item.preset.reading);
  const current = staleX
    ? [...catalog.filter(c => c.host === 'x.com'), ...items.filter(item => item.host !== 'x.com')]
    : items;
  // Keep the bundled chat entry available until the live catalog includes it.
  for (const id of ['x-pulse', 'github-pilot','youtube-focus']) {
    const local = catalog.find(c => c.preset.id === id);
    if (local && !current.some(c => c.preset.id === id)) current.push(local);
  }
  return current.map((item) => {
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

export function openHub(section: 'market' | 'guide' | 'agent', host?: string) {
  // Only pass public catalog domains, never the user's path or a private hostname.
  const filter = host && catalog.some(item => item.host === host) ? '#site=' + encodeURIComponent(host) : '';
  const url = section === 'market'
    ? marketURL + filter
    : 'https://capx.iamwilllee.com/guide' + (section === 'agent' ? '#agent' : '');
  void chrome.tabs.create({ url });
}
