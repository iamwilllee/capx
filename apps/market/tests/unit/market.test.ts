import { beforeAll, beforeEach, afterAll, afterEach, it, expect, vi } from 'vitest'
import { env } from 'cloudflare:workers'
import { testDatabase } from '../helpers/database'
import { handleApi } from '../../src/server/api.server'
import type { Recipe } from '@capx/recipe-core'
import { assessRisk } from '../../src/modules/market/policy'
import { safeEqual } from '../../src/modules/market/market.server'

const origin = 'http://127.0.0.1:3100'
const TOKEN = 'test-admin-token-0123456789'
let runtime: Awaited<ReturnType<typeof testDatabase>>

interface Entry {
  id: string
  name: string
  installs: number
  recipe: Record<string, unknown>
}
interface Sub {
  id: string
  recipe: Record<string, unknown>
}
const read = async <T>(r: Promise<Response>) => (await r).json<T>()
const listIds = async (path = '/api/recipes') =>
  (await read<{ recipes: Entry[] }>(api(path))).recipes.map((r) => r.id)

const recipe = (extra: Record<string, unknown> = {}) => ({
  schema: 1,
  id: 'demo',
  name: 'Demo',
  description: 'A demo recipe',
  author: 'tester',
  version: '1',
  hosts: ['example.com'],
  item: '.feed > li',
  ...extra,
})

function req(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}) {
  return new Request(origin + path, {
    method,
    headers: {
      origin,
      'cf-connecting-ip': '203.0.113.7',
      ...(data === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  })
}
const api = (path: string, method = 'GET', data?: unknown, headers?: Record<string, string>) =>
  handleApi(req(path, method, data, headers))
const admin = (path: string, method = 'GET', data?: unknown) =>
  api(path, method, data, { authorization: 'Bearer ' + TOKEN })
const submit = (r: unknown = recipe(), extra: Record<string, unknown> = {}) =>
  api('/api/submissions', 'POST', { recipe: r, note: 'n', captcha: 'ok', ...extra })

async function submitOk(r: unknown = recipe()) {
  const res = await submit(r)
  expect(res.status, await res.clone().text()).toBe(201)
  return (await res.json<{ id: string }>()).id
}
async function publish(r: unknown = recipe()) {
  const id = await submitOk(r)
  const res = await admin(`/api/market-admin/submissions/${id}/approve`, 'POST', {
    acknowledgeRisk: true,
  })
  expect(res.status, await res.clone().text()).toBe(200)
  return id
}

beforeAll(async () => {
  runtime = await testDatabase()
})
afterAll(async () => runtime.dispose())
afterEach(() => vi.restoreAllMocks())
beforeEach(async () => {
  Object.assign(env, {
    DB: runtime.db,
    ENVIRONMENT: 'local',
    APP_ORIGIN: origin,
    ADMIN_TOKEN: TOKEN,
    TURNSTILE_SECRET: undefined,
    TURNSTILE_SITE_KEY: undefined,
  })
  await runtime.db.batch(
    ['market_recipe', 'market_submission', 'api_rate_limit'].map((t) =>
      runtime.db.prepare(`DELETE FROM ${t}`),
    ),
  )
})

it('列表默认为空，提交后在审核通过前不可见', async () => {
  expect(await listIds()).toEqual([])
  await submitOk()
  expect(await listIds()).toEqual([])
  expect((await api('/api/recipes/demo')).status).toBe(404)
})

it('审核通过后上架，可搜索、可取正文，且公开接口带 CORS', async () => {
  await publish()
  const list = await api('/api/recipes?q=EXAMPLE')
  expect(list.headers.get('access-control-allow-origin')).toBe('*')
  expect((await list.json<{ recipes: Entry[] }>()).recipes.map((r) => r.id)).toEqual(['demo'])
  expect(await listIds('/api/recipes?q=nomatch')).toEqual([])
  const one = await read<Entry & { hosts: string[] }>(api('/api/recipes/demo'))
  expect(one.recipe.item).toBe('.feed > li')
  expect(one.recipe.hosts).toEqual(['example.com'])
})

it('提交会校验并洗掉未知字段，非法配方被拒绝', async () => {
  const bad = [
    recipe({ hosts: ['*'] }),
    recipe({ id: 'Bad Id' }),
    recipe({ item: 'a{color:red}' }),
    recipe({ profile: { path: '^(a+)+$' } }),
    recipe({ id: 'x' }), // 内置配方 id
    recipe({ id: 'my-x-com' }), // 本机配方前缀
    { schema: 1 },
  ]
  for (const r of bad) {
    await runtime.db.prepare('DELETE FROM api_rate_limit').run() // 每次都清零，单独验证校验而非限流
    expect((await submit(r)).status, JSON.stringify(r)).toBe(400)
  }
  await runtime.db.prepare('DELETE FROM api_rate_limit').run()
  const id = await submitOk(recipe({ script: 'alert(1)', html: '<img onerror=x>' }))
  const rows = await read<{ submissions: Sub[] }>(admin('/api/market-admin/submissions'))
  const sub = rows.submissions.find((s) => s.id === id)!
  expect(Object.keys(sub.recipe).sort()).toEqual(
    ['author', 'description', 'hosts', 'id', 'item', 'name', 'schema', 'version'].sort(),
  )
})

it('提交需要同源，且受限流与待审上限约束', async () => {
  const cross = await handleApi(
    req(
      '/api/submissions',
      'POST',
      { recipe: recipe(), captcha: 'ok' },
      { origin: 'https://evil.example' },
    ),
  )
  expect(cross.status).toBe(403)
  for (let i = 0; i < 3; i++) await submitOk(recipe({ id: 'r' + i }))
  expect((await submit(recipe({ id: 'r9' }))).status).toBe(429)
})

it('非本地环境缺少 Turnstile 密钥时失败关闭；配置后按校验结果放行', async () => {
  Object.assign(env, { ENVIRONMENT: 'production' })
  expect((await submit()).status).toBe(503)
  Object.assign(env, { TURNSTILE_SECRET: 's' })
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ success: false }))
    .mockResolvedValueOnce(Response.json({ success: true }))
  expect((await submit()).status).toBe(400)
  expect((await submit()).status).toBe(201)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  const form = fetchMock.mock.calls[0]![1]!.body as URLSearchParams
  expect(form.get('secret')).toBe('s')
  expect(form.get('response')).toBe('ok')
})

it('管理接口：无令牌 / 错误令牌 401；未配置令牌时 404', async () => {
  expect((await api('/api/market-admin/submissions')).status).toBe(401)
  expect(
    (
      await api('/api/market-admin/submissions', 'GET', undefined, {
        authorization: 'Bearer wrong',
      })
    ).status,
  ).toBe(401)
  Object.assign(env, { ADMIN_TOKEN: undefined })
  expect((await admin('/api/market-admin/submissions')).status).toBe(404)
  Object.assign(env, { ADMIN_TOKEN: 'short' })
  expect((await admin('/api/market-admin/submissions')).status).toBe(404)
})

it('风险提交必须显式确认才能通过；重复审核返回 409', async () => {
  const id = await submitOk(recipe({ id: 'bank-tweak', hosts: ['mybank.com'] }))
  const first = await admin(`/api/market-admin/submissions/${id}/approve`, 'POST', {})
  expect(first.status).toBe(409)
  expect((await first.json<{ error: string }>()).error).toMatch(/flagged|risk/i)
  expect(
    (await admin(`/api/market-admin/submissions/${id}/approve`, 'POST', { acknowledgeRisk: true }))
      .status,
  ).toBe(200)
  expect(
    (await admin(`/api/market-admin/submissions/${id}/approve`, 'POST', { acknowledgeRisk: true }))
      .status,
  ).toBe(409)
})

it('拒绝后不会上架；同 id 再提交并通过会更新已上架配方', async () => {
  const id = await submitOk()
  expect(
    (await admin(`/api/market-admin/submissions/${id}/reject`, 'POST', { reason: 'unclear' }))
      .status,
  ).toBe(200)
  expect((await api('/api/recipes/demo')).status).toBe(404)
  await publish(recipe({ name: 'Demo v1' }))
  await publish(recipe({ name: 'Demo v2', version: '2' }))
  expect((await read<Entry>(api('/api/recipes/demo'))).name).toBe('Demo v2')
  expect(await listIds()).toHaveLength(1)
})

it('下架后公开接口不可见，可重新上架', async () => {
  await publish()
  expect(
    (await admin('/api/market-admin/recipes/demo/status', 'POST', { status: 'unpublished' }))
      .status,
  ).toBe(200)
  expect((await api('/api/recipes/demo')).status).toBe(404)
  expect(await listIds()).toEqual([])
  expect(
    (await admin('/api/market-admin/recipes/demo/status', 'POST', { status: 'published' })).status,
  ).toBe(200)
  expect((await api('/api/recipes/demo')).status).toBe(200)
})

it('安装计数：只对已上架配方累加，不要求同源，有限流', async () => {
  await publish()
  const ext = { origin: 'chrome-extension://abc' }
  for (let i = 0; i < 2; i++)
    expect((await api('/api/recipes/demo/install', 'POST', undefined, ext)).status).toBe(200)
  expect((await read<Entry>(api('/api/recipes/demo'))).installs).toBe(2)
  expect((await api('/api/recipes/nope/install', 'POST', undefined, ext)).status).toBe(404)
  expect((await api('/api/recipes/Bad_Id/install', 'POST', undefined, ext)).status).toBe(404)
  for (let i = 0; i < 40; i++) await api('/api/recipes/demo/install', 'POST', undefined, ext)
  expect((await api('/api/recipes/demo/install', 'POST', undefined, ext)).status).toBe(429)
})

it('不保存提交者 IP', async () => {
  await submitOk()
  const rows = await runtime.db.prepare('SELECT * FROM market_submission').all()
  expect(JSON.stringify(rows.results)).not.toContain('203.0.113.7')
})

it('配置接口返回站点键；assessRisk / safeEqual', async () => {
  Object.assign(env, { TURNSTILE_SITE_KEY: 'site-key' })
  expect(
    (await read<{ turnstileSiteKey: string }>(api('/api/market/config'))).turnstileSiteKey,
  ).toBe('site-key')
  const base = recipe() as unknown as Recipe
  expect(assessRisk(base)).toBeNull()
  expect(assessRisk({ ...base, hosts: ['login.example.com'] })).toMatch(/sensitive/)
  expect(assessRisk({ ...base, item: 'div' })).toMatch(/broad/)
  expect(
    assessRisk({ ...base, hide: [{ id: 'h1', selector: 'body', scope: 'light', label: 'body' }] }),
  ).toMatch(/broad/)
  expect(await safeEqual('abc', 'abc')).toBe(true)
  expect(await safeEqual('abc', 'abd')).toBe(false)
  expect(await safeEqual('abc', 'abcd')).toBe(false)
})
