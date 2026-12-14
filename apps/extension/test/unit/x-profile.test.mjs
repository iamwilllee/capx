import assert from 'node:assert/strict';
import test from 'node:test';
const { webLink } = await import(process.env.BUNDLE);

test('侧栏快捷链接仅允许无凭据的网页地址', () => {
  for (const value of ['javascript:void(0)','file:///a','invalid','https://name:pass@example.com']) {
    assert.equal(webLink(value),null);
  }
  assert.equal(webLink('https://example.com'),'https://example.com/');
});
