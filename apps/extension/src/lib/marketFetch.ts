export const marketURL = 'https://capx.iamwilllee.com/market';

export async function fetchCatalog(file: 'catalog' | 'components') {
  const response = await fetch(marketURL + '/' + file + '.json', {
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
    if (bytes > (file === 'components' ? 500000 : 2000000)) {
      await reader.cancel();
      throw Error('目录过大');
    }
    json += decoder.decode(value, { stream: true });
  }
  return JSON.parse(json + decoder.decode()) as unknown;
}
