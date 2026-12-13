import assert from 'node:assert/strict';
import test from 'node:test';
const { hiddenOnX, webLink } = await import(process.env.BUNDLE);

test('标准模式兼容旧设置，两套 X 预设分别记忆', () => {
  assert.deepEqual(hiddenOnX({hideAds:false}), []);
  assert.deepEqual(hiddenOnX({hideAds:true}), ['subscribe']);
  assert.deepEqual(hiddenOnX({xProfile:'free'}), ['premium','creator','subscribe']);
  const state = { xHidden:{free:[]}, xProfile:'premium' };
  assert.deepEqual(hiddenOnX(state), ['subscribe']);
  assert.deepEqual(hiddenOnX({...state,xProfile:'free'}), []);
});

test('侧栏快捷链接仅允许无凭据的网页地址', () => {
  for (const value of ['javascript:void(0)','file:///a','invalid','https://name:pass@example.com']) {
    assert.equal(webLink(value),null);
  }
  assert.equal(webLink('https://example.com'),'https://example.com/');
});
