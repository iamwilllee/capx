import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:workers'
import { testDatabase } from '../helpers/database'
import { dodoCheckout, dodoWebhook, reviewDodoBilling } from '../../src/modules/billing/dodo.server'
import { getBilling } from '../../src/modules/billing/billing.server'
import { acquireBillingLock, releaseBillingLock } from '../../src/modules/billing/deletion.server'

vi.mock('@/config/features', async () => ({
  features: (await import('../../src/config/feature-policy.mjs')).featurePreset('billing-test'),
}))

const secretBytes = 'sandbox-dodo-test-webhook-hmac-key'
const account = { id: 'a', email: 'a@example.test', name: 'Buyer A' }
const productId = 'pdt_test'
const sessionId = 'cks_test'
const paymentId = 'pay_test'
const host = 'https://test.dodopayments.com'
const checkoutLink = 'https://test.checkout.dodopayments.com/session/cks_test'
let runtime: Awaited<ReturnType<typeof testDatabase>>
let purchaseRef: string
let configuredProduct: string
let checkoutSession: string
let refundStatus: 'partial' | 'full' | null
let providerReads: number

beforeAll(async () => {
  runtime = await testDatabase()
})
afterAll(async () => runtime?.dispose())
afterEach(() => vi.unstubAllGlobals())
beforeEach(async () => {
  purchaseRef = ''
  configuredProduct = productId
  checkoutSession = sessionId
  refundStatus = null
  providerReads = 0
  Object.assign(env, {
    DB: runtime.db,
    APP_ORIGIN: 'http://localhost:3186',
    BILLING_DODO_ENABLED: 'true',
    DODO_API_KEY: 'dodo_test_fixture.token',
    DODO_WEBHOOK_SECRET: 'whsec_' + btoa(secretBytes),
    DODO_PRODUCT_ID: productId,
  })
  await runtime.db.batch([
    ...['billing_dodo_purchase', 'billing_event', 'billing_account_state', 'user'].map((table) =>
      runtime.db.prepare(`DELETE FROM ${table}`),
    ),
    ...['a', 'b'].map((id) =>
      runtime.db
        .prepare(
          'INSERT INTO user (id,name,email,email_verified,created_at,updated_at) VALUES (?,?,?,1,1,1)',
        )
        .bind(id, id, `${id}@example.test`),
    ),
  ])
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input)
    expect(url.origin).toBe(host)
    expect(init?.redirect).toBe('manual')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer dodo_test_fixture.token')
    providerReads++
    if (url.pathname === '/checkouts' && init?.method === 'POST') {
      if (typeof init.body !== 'string') throw new Error('Expected JSON checkout request')
      const data = JSON.parse(init.body) as {
        product_cart: { product_id: string; quantity: number }[]
        customer: { email: string; name: string }
        metadata: { aster_purchase: string }
        return_url: string
      }
      expect(data.product_cart).toEqual([{ product_id: productId, quantity: 1 }])
      expect(data.customer).toEqual({ email: account.email, name: account.name })
      purchaseRef = data.metadata.aster_purchase
      expect(data.return_url).toContain('?checkout=dodo:' + purchaseRef)
      return Promise.resolve(Response.json({ session_id: sessionId, checkout_url: checkoutLink }))
    }
    if (url.pathname === '/checkouts/' + sessionId)
      return Promise.resolve(
        Response.json({
          id: sessionId,
          payment_id: paymentId,
          payment_status: 'succeeded',
          created_at: new Date().toISOString(),
        }),
      )
    if (url.pathname === '/payments/' + paymentId)
      return Promise.resolve(
        Response.json({
          payment_id: paymentId,
          checkout_session_id: checkoutSession,
          status: 'succeeded',
          total_amount: 1000,
          metadata: { aster_purchase: purchaseRef },
          product_cart: [{ product_id: configuredProduct, quantity: 1 }],
          refund_status: refundStatus,
          refunds: refundStatus ? [{ refund_id: 'ref_test', status: 'succeeded' }] : [],
          disputes: [],
        }),
      )
    return Promise.reject(new Error('unexpected Dodo request'))
  })
})

async function event(eventId: string, type = 'payment.succeeded', signedAt = Date.now()) {
  const timestamp = String(Math.floor(signedAt / 1000))
  const raw = JSON.stringify({
    type,
    data: {
      payment_id: paymentId,
      metadata: { aster_purchase: purchaseRef },
      refund_id: 'ref_test',
    },
  })
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${eventId}.${timestamp}.${raw}`),
  )
  return new Request('http://localhost:3186/api/billing/webhook/dodo', {
    method: 'POST',
    headers: {
      'webhook-id': eventId,
      'webhook-timestamp': timestamp,
      'webhook-signature': 'v1,' + btoa(String.fromCharCode(...new Uint8Array(signature))),
    },
    body: raw,
  })
}

it('grants permanent Pro from a signed one-time purchase and deduplicates concurrent deliveries', async () => {
  expect(await dodoCheckout(account, 'en')).toEqual({ url: checkoutLink })
  expect((await getBilling('a')).plan).toBe('free')
  await Promise.all([dodoWebhook(await event('evt_paid')), dodoWebhook(await event('evt_paid'))])
  expect(await getBilling('a')).toMatchObject({
    lifetime: true,
    plan: 'pro',
    projectLimit: 50,
    subscription: null,
  })
  expect(await getBilling('b')).toMatchObject({ lifetime: false, plan: 'free' })
  expect(
    await runtime.db.prepare('SELECT revision,status FROM billing_dodo_purchase').first(),
  ).toEqual({ revision: 2, status: 'complete' })
  expect(await runtime.db.prepare('SELECT id FROM billing_event').first()).toEqual({
    id: 'dodo:evt_paid',
  })
})

it('keeps access on partial refunds and revokes it on a confirmed full refund', async () => {
  await dodoCheckout(account, 'en')
  await dodoWebhook(await event('evt_paid'))
  refundStatus = 'partial'
  await dodoWebhook(await event('evt_partial', 'refund.succeeded'))
  expect((await getBilling('a')).lifetime).toBe(true)
  refundStatus = 'full'
  await dodoWebhook(await event('evt_full', 'refund.succeeded'))
  expect(await getBilling('a')).toMatchObject({ lifetime: false, plan: 'free', projectLimit: 3 })
  const lock = await acquireBillingLock('a')
  try {
    expect(await reviewDodoBilling(lock)).toMatchObject({ state: 'ready' })
  } finally {
    await releaseBillingLock(lock)
  }
})

it('rejects stale signatures and verified payments for a different session or product', async () => {
  await dodoCheckout(account, 'en')
  const before = providerReads
  await expect(
    dodoWebhook(await event('evt_old', 'payment.succeeded', Date.now() - 3600_000)),
  ).rejects.toMatchObject({ status: 400 })
  expect(providerReads).toBe(before)
  checkoutSession = 'cks_different'
  await expect(dodoWebhook(await event('evt_bad_session'))).rejects.toMatchObject({ status: 422 })
  checkoutSession = sessionId
  configuredProduct = 'pdt_different'
  await expect(dodoWebhook(await event('evt_bad_product'))).rejects.toMatchObject({ status: 422 })
  expect((await getBilling('a')).plan).toBe('free')
})

it('requires an explicitly enabled sandbox key before reserving a purchase', async () => {
  Object.assign(env, { DODO_API_KEY: 'dodo_live_fixture.token' })
  await expect(dodoCheckout(account, 'en')).rejects.toMatchObject({ status: 503 })
  expect(providerReads).toBe(0)
  expect(await runtime.db.prepare('SELECT id FROM billing_dodo_purchase').first()).toBeNull()
})

it('reconciles a late refund after the account has been removed', async () => {
  await dodoCheckout(account, 'en')
  await dodoWebhook(await event('evt_paid'))
  await runtime.db.prepare("DELETE FROM user WHERE id='a'").run()
  refundStatus = 'full'
  await dodoWebhook(await event('evt_late_refund', 'refund.succeeded'))
  expect(
    await runtime.db.prepare('SELECT user_id,owner_ref,status FROM billing_dodo_purchase').first(),
  ).toEqual({ user_id: null, owner_ref: 'a', status: 'refunded' })
})
