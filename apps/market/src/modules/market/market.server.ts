// 配方市场 API：公开浏览 / 安装计数 / 匿名提交（Turnstile）/ 管理员审核（Bearer 令牌）。
// 配方只含数据；入库前一律经 @capx/recipe-core 的 validateRecipe 洗过，扩展端还会再校验一遍。
import { env } from 'cloudflare:workers'
import { z } from 'zod'
import { isBuiltin, looksLikeSelector, validateRecipe, type Recipe } from '@capx/recipe-core'
import { database } from '@/server/database.server'
import { allowBucket } from '@/server/rate-limit.server'
import { HttpError, assertOrigin, body, json } from '@/server/http.server'
import { assessRisk, marketLimits, summarize } from './policy'

const ID_RE = /^[a-z0-9-]{1,40}$/
const UUID_RE = /^[0-9a-f-]{36}$/

// ---------- 小工具 ----------
async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

/** 常量时间比较：先各自哈希成定长，再逐字节异或，避免长度与前缀泄露 */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)])
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!
  return diff === 0
}

async function clientKey(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const digest = await sha256('capx-market:' + ip)
  return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')
}

function publicJson(data: unknown, status = 200) {
  const response = json(data, status)
  // 公开只读数据允许任意来源读取（扩展与网页都用）；写接口不加
  response.headers.set('Access-Control-Allow-Origin', '*')
  return response
}

function parseRecipe(text: string): Recipe | null {
  try {
    const v = validateRecipe(JSON.parse(text), { checkSelector: looksLikeSelector })
    return v.ok ? v.recipe : null
  } catch {
    return null
  }
}

// ---------- Turnstile ----------
async function verifyCaptcha(token: string, ip: string): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET
  if (!secret) {
    // 本地开发允许跳过；其他环境缺少密钥就拒绝（失败关闭）
    if (env.ENVIRONMENT === 'local') return true
    throw new HttpError(503, 'error_unavailable')
  }
  if (!token) return false
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  })
  if (!response.ok) throw new HttpError(503, 'error_unavailable')
  const data = await response.json<{ success?: boolean }>()
  return data.success === true
}

// ---------- 公开接口 ----------
interface RecipeRow {
  id: string
  name: string
  description: string
  author: string
  version: string
  hosts: string
  installs: number
  body: string
  status: string
  updated_at: number
}
type EntryRow = Pick<
  RecipeRow,
  'id' | 'name' | 'description' | 'author' | 'version' | 'hosts' | 'installs'
>
const rowToEntry = (row: EntryRow) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  author: row.author,
  version: row.version,
  hosts: JSON.parse(row.hosts) as string[],
  installs: row.installs,
})

export async function listPublished(query: string) {
  const q = query.slice(0, 80)
  const result = await database()
    .prepare(
      `SELECT id, name, description, author, version, hosts, installs FROM market_recipe
       WHERE status = 'published'
         AND (? = '' OR instr(lower(name || ' ' || description || ' ' || hosts || ' ' || author), lower(?)) > 0)
       ORDER BY installs DESC, updated_at DESC LIMIT 100`,
    )
    .bind(q, q)
    .all<EntryRow>()
  return result.results.map(rowToEntry)
}

export async function getPublished(id: string) {
  if (!ID_RE.test(id)) throw new HttpError(404, 'error_market_not_found')
  const row = await database()
    .prepare(
      `SELECT id, name, description, author, version, hosts, installs, body FROM market_recipe
       WHERE id = ? AND status = 'published'`,
    )
    .bind(id)
    .first<EntryRow & { body: string }>()
  if (!row) throw new HttpError(404, 'error_market_not_found')
  return { ...rowToEntry(row), recipe: JSON.parse(row.body) as Recipe }
}

async function recordInstall(request: Request, id: string) {
  if (!ID_RE.test(id)) throw new HttpError(404, 'error_market_not_found')
  if (
    !(await allowBucket(
      `install:${await clientKey(request)}`,
      marketLimits.installPerMinute,
      Date.now(),
    ))
  )
    throw new HttpError(429, 'error_throttled')
  const result = await database()
    .prepare(
      `UPDATE market_recipe SET installs = installs + 1 WHERE id = ? AND status = 'published'`,
    )
    .bind(id)
    .run()
  if (!result.meta.changes) throw new HttpError(404, 'error_market_not_found')
  return { ok: true }
}

// ---------- 匿名提交 ----------
const submitInput = z.object({
  recipe: z.unknown(),
  note: z.string().max(marketLimits.maxNote, 'error_parameters').default(''),
  captcha: z.string().max(2048, 'error_parameters').default(''),
})

async function submit(request: Request) {
  assertOrigin(request)
  const key = await clientKey(request)
  if (!(await allowBucket(`submit:${key}`, marketLimits.submitPerMinute, Date.now())))
    throw new HttpError(429, 'error_throttled')
  const input = await body(request, submitInput, 40_000)

  const pending = await database()
    .prepare(`SELECT COUNT(*) AS n FROM market_submission WHERE status = 'pending'`)
    .first<{ n: number }>()
  if ((pending?.n ?? 0) >= marketLimits.maxPending) throw new HttpError(429, 'error_throttled')

  if (!(await verifyCaptcha(input.captcha, request.headers.get('cf-connecting-ip') ?? '')))
    throw new HttpError(400, 'error_market_captcha')

  const checked = validateRecipe(input.recipe, { checkSelector: looksLikeSelector })
  if (!checked.ok) throw new HttpError(400, 'error_market_invalid', { reason: checked.error })
  const recipe = checked.recipe
  if (isBuiltin(recipe.id))
    throw new HttpError(400, 'error_market_invalid', { reason: 'id is reserved' })
  const text = JSON.stringify(recipe)
  if (text.length > marketLimits.maxRecipeBytes)
    throw new HttpError(400, 'error_market_invalid', { reason: 'recipe too large' })

  const id = crypto.randomUUID()
  await database()
    .prepare(
      `INSERT INTO market_submission (id, recipe_id, name, body, note, risk, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .bind(id, recipe.id, recipe.name, text, input.note, assessRisk(recipe), Date.now())
    .run()
  return { id }
}

// ---------- 管理员 ----------
async function requireAdmin(request: Request) {
  const token = env.ADMIN_TOKEN
  // 未配置令牌时管理接口等同不存在
  if (!token || token.length < 16) throw new HttpError(404, 'error_not_found')
  if (
    !(await allowBucket(
      `market-admin:${await clientKey(request)}`,
      marketLimits.adminPerMinute,
      Date.now(),
    ))
  )
    throw new HttpError(429, 'error_throttled')
  const header = request.headers.get('authorization') ?? ''
  const given = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!given || !(await safeEqual(given, token))) throw new HttpError(401, 'error_market_admin')
}

const decision = z.object({
  acknowledgeRisk: z.boolean().default(false),
  reason: z.string().max(300, 'error_parameters').default(''),
})

interface SubmissionRow {
  id: string
  recipe_id: string
  name: string
  body: string
  note: string
  risk: string | null
  status: string
  reject_reason: string | null
  created_at: number
  is_update: number
}

async function listSubmissions(status: string) {
  const s = ['pending', 'approved', 'rejected'].includes(status) ? status : 'pending'
  const result = await database()
    .prepare(
      `SELECT s.id, s.recipe_id, s.name, s.body, s.note, s.risk, s.status, s.reject_reason, s.created_at,
              EXISTS(SELECT 1 FROM market_recipe r WHERE r.id = s.recipe_id) AS is_update
       FROM market_submission s WHERE s.status = ? ORDER BY s.created_at DESC LIMIT 100`,
    )
    .bind(s)
    .all<SubmissionRow>()
  return result.results.map((row) => ({
    id: row.id,
    recipeId: row.recipe_id,
    name: row.name,
    note: row.note,
    risk: row.risk,
    status: row.status,
    rejectReason: row.reject_reason,
    createdAt: row.created_at,
    isUpdate: Boolean(row.is_update),
    recipe: parseRecipe(row.body),
  }))
}

async function approve(request: Request, id: string) {
  const input = await body(request, decision)
  const row = await database()
    .prepare(`SELECT body, risk FROM market_submission WHERE id = ? AND status = 'pending'`)
    .bind(id)
    .first<{ body: string; risk: string | null }>()
  if (!row) throw new HttpError(409, 'error_market_state')
  if (row.risk && !input.acknowledgeRisk) throw new HttpError(409, 'error_market_risk_confirm')
  // 上架前再洗一遍，不信任库里的内容
  const recipe = parseRecipe(row.body)
  if (!recipe)
    throw new HttpError(400, 'error_market_invalid', { reason: 'stored recipe is invalid' })
  const s = summarize(recipe)
  const now = Date.now()
  const db = database()
  // 同一事务：先按「仍为待审」上架，再把提交标记为通过；并发重复审核只会成功一次
  const [published] = await db.batch([
    db
      .prepare(
        `INSERT INTO market_recipe (id, name, description, author, version, hosts, body, status, installs, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, 'published', 0, ?, ? WHERE EXISTS (SELECT 1 FROM market_submission WHERE id = ? AND status = 'pending')
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, author = excluded.author,
           version = excluded.version, hosts = excluded.hosts, body = excluded.body, status = 'published', updated_at = excluded.updated_at`,
      )
      .bind(
        s.id,
        s.name,
        s.description,
        s.author,
        s.version,
        JSON.stringify(s.hosts),
        JSON.stringify(recipe),
        now,
        now,
        id,
      ),
    db
      .prepare(
        `UPDATE market_submission SET status = 'approved', reviewed_at = ? WHERE id = ? AND status = 'pending'`,
      )
      .bind(now, id),
  ])
  if (!published?.meta.changes) throw new HttpError(409, 'error_market_state')
  return { ok: true, recipeId: s.id }
}

async function reject(request: Request, id: string) {
  const input = await body(request, decision)
  const result = await database()
    .prepare(
      `UPDATE market_submission SET status = 'rejected', reject_reason = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`,
    )
    .bind(input.reason, Date.now(), id)
    .run()
  if (!result.meta.changes) throw new HttpError(409, 'error_market_state')
  return { ok: true }
}

const statusInput = z.object({ status: z.enum(['published', 'unpublished'], 'error_parameters') })

async function setRecipeStatus(request: Request, id: string) {
  if (!ID_RE.test(id)) throw new HttpError(404, 'error_market_not_found')
  const input = await body(request, statusInput)
  const result = await database()
    .prepare(`UPDATE market_recipe SET status = ?, updated_at = ? WHERE id = ?`)
    .bind(input.status, Date.now(), id)
    .run()
  if (!result.meta.changes) throw new HttpError(404, 'error_market_not_found')
  return { ok: true }
}

async function listAllRecipes() {
  const result = await database()
    .prepare(
      `SELECT id, name, description, author, version, hosts, installs, status, updated_at FROM market_recipe ORDER BY updated_at DESC LIMIT 200`,
    )
    .all<EntryRow & Pick<RecipeRow, 'status' | 'updated_at'>>()
  return result.results.map((row) => ({
    ...rowToEntry(row),
    status: row.status,
    updatedAt: row.updated_at,
  }))
}

// ---------- 路由 ----------
export function isMarketPath(path: string) {
  return (
    path === '/api/market/config' ||
    path === '/api/recipes' ||
    path.startsWith('/api/recipes/') ||
    path === '/api/submissions' ||
    path.startsWith('/api/market-admin/')
  )
}

export async function handleMarket(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method

  if (path === '/api/market/config' && method === 'GET')
    return publicJson({ turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? null })

  if (path === '/api/recipes' && method === 'GET')
    return publicJson({ recipes: await listPublished(url.searchParams.get('q') ?? '') })

  const recipeMatch = path.match(/^\/api\/recipes\/([^/]+)(\/install)?$/)
  if (recipeMatch) {
    const id = recipeMatch[1]!
    if (!recipeMatch[2] && method === 'GET') return publicJson(await getPublished(id))
    // 安装计数由扩展发起（Origin 是 chrome-extension://），所以不做同源检查；只计数，有限流
    if (recipeMatch[2] && method === 'POST') return json(await recordInstall(request, id))
  }

  if (path === '/api/submissions' && method === 'POST') return json(await submit(request), 201)

  if (path.startsWith('/api/market-admin/')) {
    await requireAdmin(request)
    if (path === '/api/market-admin/submissions' && method === 'GET')
      return json({
        submissions: await listSubmissions(url.searchParams.get('status') ?? 'pending'),
      })
    if (path === '/api/market-admin/recipes' && method === 'GET')
      return json({ recipes: await listAllRecipes() })
    const sub = path.match(/^\/api\/market-admin\/submissions\/([^/]+)\/(approve|reject)$/)
    if (sub && method === 'POST') {
      if (!UUID_RE.test(sub[1]!)) throw new HttpError(404, 'error_market_not_found')
      return json(
        sub[2] === 'approve' ? await approve(request, sub[1]!) : await reject(request, sub[1]!),
      )
    }
    const rec = path.match(/^\/api\/market-admin\/recipes\/([^/]+)\/status$/)
    if (rec && method === 'POST') return json(await setRecipeStatus(request, rec[1]!))
  }

  throw new HttpError(404, 'error_api_missing')
}
