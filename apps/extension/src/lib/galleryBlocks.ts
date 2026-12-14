// Separate keys keep simultaneous changes in different tabs independent.
export const blockPrefix = 'capx:muse:blocked:';

export async function blockedCreators() {
  const local = chrome.storage.local;
  const keys = local.getKeys ? await local.getKeys() : Object.keys(await local.get(null));
  return keys.filter(key => key.startsWith(blockPrefix)).map(key => key.slice(blockPrefix.length));
}
