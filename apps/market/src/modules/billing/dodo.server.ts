import { env } from 'cloudflare:workers'
import { z } from 'zod'
import { features } from '@/config/features'
import { localizePath, type Locale } from '@/i18n/core'
import { database } from '@/server/database.server'
import { boundedText, HttpError } from '@/server/http.server'
import type { BillingLock } from './deletion.server'
import type { BillingDeletionStatus } from '@/modules/auth/lifecycle'

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)
const apiOrigin = 'https://test.dodopayments.com'
const checkoutOrigin = 'https://test.checkout.dodopayments.com'
const checkoutLifetime = 24 * 3600_000
const formatKey = /^dodo_test_[A-Za-z0-9_.-]+$/
const checkoutSchema = z.object({ session_id: id, checkout_url: z.string() })
const sessionSchema = z.object({
  id,
  created_at: z.iso.datetime({ offset: true }),
  payment_id: id.nullish(),
  payment_status: z.string().nullish(),
})
const paymentSchema = z.object({
  payment_id: id,
  checkout_session_id: id.nullish(),
  status: z.string(),
  total_amount: z.number().int(),
  subscription_id: id.nullish(),
  subscription_ids: z.array(id).optional(),
  metadata: z.record(z.string(), z.string()),
  product_cart: z.array(z.object({ product_id: id, quantity: z.number().int() })).nullish(),
  refund_status: z.enum(['full', 'partial']).nullish(),
  refunds: z.array(z.object({ refund_id: id, status: z.string() })),
  disputes: z.array(z.object({ dispute_id: id, dispute_status: z.string() })),
})
const eventSchema = z.object({ type: z.string().max(100), data: z.unknown() })
const paymentEvent = z.object({
  payment_id: id,
  refund_id: id.optional(),
  dispute_id: id.optional(),
  metadata: z.object({ aster_purchase: id.optional() }).optional(),
})

type Purchase = {
  id: string
  user_id: string | null
  product_id: string
  session_id: string | null
  checkout_url: string | null
  status: string
  revision: number
}
const purchaseFields = 'id,user_id,product_id,session_id,checkout_url,status,revision'

export function dodoStatus() {
  const enabled = features.billing && env.BILLING_DODO_ENABLED === 'true'
  const configured = Boolean(
    env.DODO_API_KEY &&
    formatKey.test(env.DODO_API_KEY) &&
    env.DODO_WEBHOOK_SECRET?.startsWith('whsec_') &&
    env.DODO_PRODUCT_ID?.startsWith('pdt_') &&
    id.safeParse(env.DODO_PRODUCT_ID).success,
  )
  return { enabled, configured, ready: enabled && configured }
}

async function request<T extends z.ZodType>(path: string, schema: T, data?: unknown) {
  if (!env.DODO_API_KEY || !formatKey.test(env.DODO_API_KEY))
    throw new HttpError(503, 'error_payment_unavailable')
  const response = await fetch(apiOrigin + path, {
    method: data === undefined ? 'GET' : 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
    headers: {
      authorization: 'Bearer ' + env.DODO_API_KEY,
      ...(data === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  }).catch(() => {
    throw new HttpError(503, 'error_payment_unavailable')
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new HttpError(503, 'error_payment_unavailable')
  }
  try {
    return schema.parse(
      JSON.parse(
        await boundedText(
          new Request(apiOrigin, {
            method: 'POST',
            body: response.body,
            duplex: 'half',
          } as RequestInit),
          1_000_000,
        ),
      ),
    )
  } catch {
    throw new HttpError(503, 'error_payment_response')
  }
}

function checkoutUrl(value: string) {
  const url = URL.parse(value)
  if (!url || url.origin !== checkoutOrigin || url.username || url.password)
    throw new HttpError(503, 'error_payment_response')
  return url.toString()
}

const ownerAvailable =
  "NOT EXISTS (SELECT 1 FROM billing_account_state WHERE user_id=? AND (closed_at IS NOT NULL OR lock_until>unixepoch('subsec')*1000))"

function retrieveSession(sessionId: string) {
  return request('/checkouts/' + encodeURIComponent(sessionId), sessionSchema)
}

export async function dodoCheckout(
  user: { id: string; email: string; name: string },
  locale: Locale,
) {
  if (!dodoStatus().ready) throw new HttpError(503, 'error_checkout_disabled')
  const db = database()
  const open = await db
    .prepare(
      `SELECT ${purchaseFields} FROM billing_dodo_purchase WHERE user_id=? AND status IN ('pending','processing') ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(user.id)
    .first<Purchase>()
  if (open) {
    if (!open.session_id || !open.checkout_url)
      throw new HttpError(409, 'error_payment_switch_pending')
    const session = await retrieveSession(open.session_id)
    if (session.id !== open.session_id) throw new HttpError(503, 'error_payment_response')
    if (session.payment_status === 'succeeded')
      throw new HttpError(409, 'error_payment_switch_pending')
    if (Date.parse(session.created_at) + checkoutLifetime > Date.now())
      return { url: checkoutUrl(open.checkout_url) }
    if (session.payment_status && !['failed', 'cancelled'].includes(session.payment_status))
      throw new HttpError(409, 'error_payment_switch_pending')
    await db
      .prepare(
        `UPDATE billing_dodo_purchase SET status='expired',checkout_url=NULL,revision=revision+1 WHERE id=? AND user_id=? AND revision=? AND ${ownerAvailable}`,
      )
      .bind(open.id, user.id, open.revision, user.id)
      .run()
  }

  const purchaseId = crypto.randomUUID()
  const product = env.DODO_PRODUCT_ID!
  const result = await db
    .prepare(
      `INSERT INTO billing_dodo_purchase (id,user_id,owner_ref,product_id,status,created_at)
       SELECT ?,id,id,?,'pending',? FROM user WHERE id=? AND ${ownerAvailable}
       AND NOT EXISTS (SELECT 1 FROM billing_dodo_purchase WHERE user_id=user.id AND status IN ('pending','processing','complete','disputed'))
       AND NOT EXISTS (SELECT 1 FROM subscription WHERE user_id=user.id AND status NOT IN ('canceled','incomplete_expired'))
       AND NOT EXISTS (SELECT 1 FROM checkout WHERE user_id=user.id AND status NOT IN ('complete','expired'))`,
    )
    .bind(purchaseId, product, Date.now(), user.id, user.id)
    .run()
  if (!result.meta.changes) throw new HttpError(409, 'error_payment_switch_pending')

  const returnUrl = env.APP_ORIGIN + localizePath('/app/billing', locale)
  const session = await request('/checkouts', checkoutSchema, {
    product_cart: [{ product_id: product, quantity: 1 }],
    customer: { email: user.email, name: user.name },
    metadata: { aster_purchase: purchaseId },
    return_url: returnUrl + '?checkout=dodo:' + purchaseId,
    cancel_url: returnUrl + '?canceled=1',
  })
  const url = checkoutUrl(session.checkout_url)
  const saved = await db
    .prepare(
      `UPDATE billing_dodo_purchase SET session_id=?,checkout_url=?,revision=revision+1
       WHERE id=? AND user_id=? AND status='pending' AND session_id IS NULL`,
    )
    .bind(session.session_id, url, purchaseId, user.id)
    .run()
  if (!saved.meta.changes) throw new HttpError(409, 'error_billing_deletion_busy')
  return { url }
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  } catch {
    return undefined
  }
}

async function verifyWebhook(req: Request, raw: string) {
  const eventId = req.headers.get('webhook-id') ?? ''
  const timestamp = req.headers.get('webhook-timestamp') ?? ''
  const secret = env.DODO_WEBHOOK_SECRET
  const keyBytes = secret?.startsWith('whsec_') ? decodeBase64(secret.slice(6)) : undefined
  if (
    !keyBytes?.length ||
    !id.safeParse(eventId).success ||
    !/^\d{1,12}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    throw new HttpError(400, 'error_payment_signature')
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const signed = new TextEncoder().encode(`${eventId}.${timestamp}.${raw}`)
  for (const candidate of (req.headers.get('webhook-signature') ?? '').split(' ').slice(0, 8)) {
    const signature = candidate.startsWith('v1,') ? decodeBase64(candidate.slice(3)) : undefined
    if (signature?.length === 32 && (await crypto.subtle.verify('HMAC', key, signature, signed)))
      return 'dodo:' + eventId
  }
  throw new HttpError(400, 'error_payment_signature')
}

function validatePayment(payment: z.infer<typeof paymentSchema>, order: Purchase) {
  if (
    payment.metadata.aster_purchase !== order.id ||
    payment.checkout_session_id !== order.session_id ||
    payment.subscription_id ||
    payment.subscription_ids?.length ||
    payment.product_cart?.length !== 1 ||
    payment.product_cart[0]?.product_id !== order.product_id ||
    payment.product_cart[0]?.quantity !== 1
  )
    throw new HttpError(422, 'error_payment_association')
}

function paymentState(payment: z.infer<typeof paymentSchema>) {
  if (payment.refund_status === 'full') return 'refunded'
  if (
    payment.disputes.some(
      ({ dispute_status }) => !['dispute_won', 'dispute_cancelled'].includes(dispute_status),
    )
  )
    return 'disputed'
  if (payment.status === 'succeeded' && payment.total_amount > 0) return 'complete'
  return 'processing'
}

const retrievePayment = (paymentId: string) =>
  request('/payments/' + encodeURIComponent(paymentId), paymentSchema)

export async function dodoWebhook(req: Request) {
  const raw = await boundedText(req, 262144)
  const eventId = await verifyWebhook(req, raw)
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'error_payment_signature')
  }
  const event = eventSchema.safeParse(payload)
  if (!event.success) throw new HttpError(400, 'error_payment_signature')
  const { type, data } = event.data
  if (type !== 'payment.succeeded' && type !== 'refund.succeeded' && !type.startsWith('dispute.'))
    return { received: true }

  const identity = paymentEvent.safeParse(data)
  if (!identity.success) throw new HttpError(400, 'error_payment_signature')
  const {
    payment_id: paymentId,
    refund_id: refundId,
    dispute_id: disputeId,
    metadata,
  } = identity.data
  const db = database()
  const seen = () => db.prepare('SELECT id FROM billing_event WHERE id=?').bind(eventId).first()
  if (await seen()) return { received: true }
  const existing = await db
    .prepare('SELECT id FROM billing_dodo_purchase WHERE payment_id=?')
    .bind(paymentId)
    .first<{ id: string }>()
  const purchaseId = id.safeParse(
    existing?.id ??
      metadata?.aster_purchase ??
      (await retrievePayment(paymentId)).metadata.aster_purchase,
  )
  if (!purchaseId.success) return { received: true }
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await seen()) return { received: true }
    const order = await db
      .prepare(`SELECT ${purchaseFields} FROM billing_dodo_purchase WHERE id=?`)
      .bind(purchaseId.data)
      .first<Purchase>()
    if (!order) return { received: true }
    if (!order.session_id) throw new HttpError(503, 'error_subscription_syncing')
    const payment = await retrievePayment(paymentId)
    if (payment.payment_id !== paymentId) throw new HttpError(422, 'error_payment_association')
    validatePayment(payment, order)
    if (
      (type === 'refund.succeeded' &&
        (!refundId ||
          !payment.refunds.some(
            (item) => item.refund_id === refundId && item.status === 'succeeded',
          ))) ||
      (type.startsWith('dispute.') &&
        (!disputeId || !payment.disputes.some((item) => item.dispute_id === disputeId)))
    )
      throw new HttpError(503, 'error_subscription_syncing')
    const next = paymentState(payment)
    if (next === 'processing') throw new HttpError(503, 'error_subscription_syncing')
    const [recorded] = await db.batch([
      db
        .prepare(
          `INSERT INTO billing_event (id,type,processed_at)
         SELECT ?,?,? FROM billing_dodo_purchase WHERE id=? AND revision=? AND (payment_id IS NULL OR payment_id=?)
         AND (user_id IS NULL OR NOT EXISTS (SELECT 1 FROM billing_account_state WHERE user_id=billing_dodo_purchase.user_id AND (closed_at IS NOT NULL OR lock_until>unixepoch('subsec')*1000)))
         AND (status!='refunded' OR ?='refunded') ON CONFLICT(id) DO NOTHING`,
        )
        .bind(eventId, 'dodo:' + type, Date.now(), order.id, order.revision, paymentId, next),
      db
        .prepare(
          `UPDATE billing_dodo_purchase SET payment_id=?,status=?,checkout_url=NULL,revision=revision+1
         WHERE id=? AND revision=? AND changes()>0`,
        )
        .bind(paymentId, next, order.id, order.revision),
    ])
    if (recorded?.meta.changes) return { received: true }
  }
  throw new HttpError(503, 'error_subscription_syncing')
}

export async function reviewDodoBilling(lock: BillingLock): Promise<BillingDeletionStatus> {
  const state = (value: BillingDeletionStatus['state']): BillingDeletionStatus => ({
    state: value,
    canCloseCheckouts: false,
  })
  const { results } = await database()
    .prepare(`SELECT ${purchaseFields} FROM billing_dodo_purchase WHERE user_id=? LIMIT 6`)
    .bind(lock.userId)
    .all<Purchase>()
  if (!results.length) return state('none')
  if (results.length > 5) return state('unknown')
  const deadline = Math.min(lock.until, Date.now() + 25_000)
  try {
    for (const order of results) {
      if (!order.session_id || Date.now() >= deadline) return state('unknown')
      const session = await retrieveSession(order.session_id)
      if (session.id !== order.session_id) return state('unknown')
      if (!session.payment_id || ['failed', 'cancelled'].includes(session.payment_status ?? '')) {
        if (Date.parse(session.created_at) + checkoutLifetime > Date.now()) return state('checkout')
        continue
      }
      if (Date.now() >= deadline || session.payment_status !== 'succeeded') return state('invoice')
      const payment = await retrievePayment(session.payment_id)
      if (payment.payment_id !== session.payment_id) return state('unknown')
      validatePayment(payment, order)
      if (
        payment.status !== 'succeeded' ||
        payment.refunds.some(({ status }) => !['succeeded', 'failed'].includes(status)) ||
        payment.disputes.some(
          ({ dispute_status }) =>
            ![
              'dispute_won',
              'dispute_lost',
              'dispute_cancelled',
              'dispute_accepted',
              'dispute_expired',
            ].includes(dispute_status),
        )
      )
        return state('invoice')
      if (!['complete', 'refunded', 'disputed'].includes(order.status)) return state('unknown')
    }
    return state(Date.now() >= deadline ? 'unknown' : 'ready')
  } catch {
    return state('unknown')
  }
}
