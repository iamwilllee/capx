import { validIdea, ideaPrefix as bookmark } from './ideas';
import { parseForHost, type Library } from './presets';
import { validHost, localRecipeId, RECIPES_KEY } from './recipe';
import { galleryKey, normalizeGallery } from './gallery';
import { blockPrefix } from './galleryBlocks';
import { webLink } from './xProfile';

const library = 'capxPresetsV3:';
const mark = 'capx:x:reading-mark';
const toggles = ['capxCreatorPanelsCollapsed', 'capxCreatorAutoPage', 'capx:x:hide-reposts'];
export const configKey = 'capx:backup-config';
export type Config = { repo: string; auto: boolean; last?: number; error?: string };
export type Version = { sha: string; at: string };
type Data = Record<string, any>;
export function inBackup(k: string) {
  return (
    k === RECIPES_KEY ||
    k === galleryKey ||
    toggles.includes(k) ||
    k === mark ||
    (k.startsWith(library) && validHost(k.slice(library.length))) ||
    /^capx:muse:(blocked:\w{1,15}|item:(web-[a-f0-9]{64}|author-\w{1,15}|\d{1,22}))$/.test(k)
  );
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('备份包含无效或不支持的数据');
}
function fields(o: Data, names: string) {
  check(
    o &&
      typeof o === 'object' &&
      !Array.isArray(o) &&
      Object.keys(o).every((k) => names.split(' ').includes(k)),
  );
}
function checkSettings(value: Data) {
  fields(value, 'installed state');
  check(Array.isArray(value.installed) && value.state && typeof value.state === 'object');
  for (const item of value.installed) {
    fields(item, 'schema id hosts name hide');
    check(
      item.schema === 1 &&
        item.hosts?.length === 1 &&
        validHost(item.hosts[0]) &&
        item.id === localRecipeId(item.hosts[0]) &&
        typeof item.name === 'string' &&
        Array.isArray(item.hide),
    );
    for (const rule of item.hide) {
      fields(rule, 'id selector scope label tag anchor enabled createdAt matches');
      check(
        typeof rule.selector === 'string' &&
          ['light', 'shadow'].includes(rule.scope) &&
          typeof rule.id === 'string' &&
          typeof rule.label === 'string',
      );
    }
  }
  for (const [id, s] of Object.entries(value.state as Record<string, Data>)) {
    check(/^[\w.-]+$/.test(id) && !Object.hasOwn(Object.prototype, id));
    fields(s, 'enabled hideAds widget focus follows widgetPosition shortcuts topics collection');
    for (const k of ['enabled', 'hideAds', 'widget', 'focus'])
      check(s[k] === undefined || typeof s[k] === 'boolean');
    for (const k of ['follows', 'shortcuts', 'topics', 'collection'])
      check(s[k] === undefined || Array.isArray(s[k]));
    for (const f of s.follows ?? []) {
      fields(f, 'key name avatar addedAt');
      check(typeof f.key === 'string' && (!f.avatar || webLink(f.avatar)));
    }
    for (const link of [...(s.shortcuts ?? []), ...(s.collection ?? [])]) {
      fields(link, 'title url description');
      check(typeof link.title === 'string' && typeof link.url === 'string' && webLink(link.url));
    }
    check((s.topics ?? []).every((t: unknown) => typeof t === 'string'));
  }
}
export function snapshot(source: Data) {
  const data: Data = {};
  for (const [key, v] of Object.entries(source)) {
    if (!inBackup(key)) continue;
    if (key.startsWith(library)) {
      const host = key.slice(library.length);
      const items = (v as Library).items.map((item) => parseForHost(item, host));
      check(v.active === null || items.some((item) => item.id === v.active));
      data[key] = { items, active: v.active };
    } else if (key === galleryKey) {
      const rows = normalizeGallery(
        v.rows.map((r: Data) => ({
          ...r,
          screen_name: r.handle,
          followers_count: r.followers,
          description: r.bio,
        })),
      );
      check(rows.length === v.rows.length);
      data[key] = { rows };
    } else {
      if (key === RECIPES_KEY) checkSettings(v);
      else if (key.startsWith(bookmark)) {
        fields(v, 'id name handle subtitle url cover at manual bookmark like note tags');
        check(key === bookmark + v.id && validIdea(v));
      } else if (key === mark) check(typeof v === 'string' && /^\d{1,22}$/.test(v));
      else check(typeof v === 'boolean');
      data[key] = v;
    }
  }
  return data;
}
export function decode(text: string) {
  const { version, data } = JSON.parse(text);
  check(version === 1 && data && Object.keys(data).length && Object.keys(data).every(inBackup));
  return snapshot(data);
}
export function summary(data: Data) {
  const keys = Object.keys(data);
  const count = keys.filter((k) => k.startsWith(library)).reduce((n, k) => n + data[k].items.length, 0);
  return (
    count +
    ' 个配方 · ' +
    (data[galleryKey]?.rows.length ?? 0) +
    ' 位博主 · ' +
    keys.filter((k) => k.startsWith(bookmark)).length +
    ' 条收藏 · ' +
    keys.filter((k) => k.startsWith(blockPrefix)).length +
    ' 个屏蔽'
  );
}
export async function localData() {
  const store = chrome.storage.local;
  const keys = store.getKeys ? await store.getKeys() : Object.keys(await store.get(null));
  return store.get(keys.filter(inBackup));
}
export async function config(): Promise<Config | undefined> {
  return (await chrome.storage.local.get(configKey))[configKey] as Config | undefined;
}
export function request(
  repo: string,
  action: 'check' | 'history' | 'read' | 'write',
  sha?: string,
  text = '',
): Promise<{ repo: string; items: Version[]; text: string }> {
  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connectNative('com.capx.backup');
    const chunks: string[] = [];
    const timer = setTimeout(() => {
      port.disconnect();
      reject(Error('连接超时，请重试'));
    }, 120000);
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      clearTimeout(timer);
      reject(Error('无法连接，请更新 Capx 本机服务并检查 gh 登录'));
    });
    port.onMessage.addListener((msg) => {
      if (typeof msg.chunk === 'string') {
        chunks.push(msg.chunk);
        return;
      }
      clearTimeout(timer);
      port.disconnect();
      if (msg.error) reject(Error(msg.error));
      else resolve({ ...msg, text: chunks.join('') });
    });
    for (let i = 0; i < text.length; i += 8000) port.postMessage({ chunk: text.slice(i, i + 8000) });
    port.postMessage({ repo, action, sha });
  });
}
const alarm = 'capx-backup';
export async function backup(automatic = false) {
  return navigator.locks.request(configKey, async () => {
    const c = await config();
    if (!c || (automatic && !c.auto)) return;
    const data = snapshot(await localData());
    if (!Object.keys(data).length) throw Error('没有可备份的内容');
    await request(c.repo, 'write', undefined, JSON.stringify({ version: 1, data }));
    const latest = await config();
    if (latest?.repo === c.repo)
      await chrome.storage.local.set({ [configKey]: { ...latest, last: Date.now(), error: '' } });
    return summary(data);
  });
}
export async function restore(data: Data, previous: Data) {
  await navigator.locks.request(configKey, async () => {
    if (JSON.stringify(await localData()) !== JSON.stringify(previous))
      throw Error('本机数据有变化，请重新预览');
    const store = chrome.storage.local;
    await store.set(data);
    try {
      await store.remove(Object.keys(previous).filter((k) => !(k in data)));
    } catch (err) {
      await store.remove(Object.keys(data).filter((k) => !(k in previous)));
      await store.set(previous);
      throw err;
    }
  });
}
export function setupBackups() {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.keys(changes).some(inBackup))
      void config().then((c) => {
        if (c?.auto) return chrome.alarms.create(alarm, { delayInMinutes: 2 });
      });
  });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name !== alarm) return;
    void backup(true).catch(async () => {
      const c = await config();
      if (c?.auto)
        await chrome.storage.local.set({
          [configKey]: { ...c, error: '自动备份失败，请检查连接并手动重试' },
        });
    });
  });
}
