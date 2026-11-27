import { useCallback, useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { PageHeading, ErrorNotice } from '@/components/common'
import { MarketShell } from '@/components/market-shell'
import { useI18n } from '@/components/providers'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'

export const Route = createFileRoute('/admin')({
  // 管理页不收录；接口本身由 Bearer 令牌保护，页面只是它的界面
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
  headers: () => ({ 'Cache-Control': 'no-store, max-age=0' }),
  component: Admin,
})

interface Submission {
  id: string
  recipeId: string
  name: string
  note: string
  risk: string | null
  isUpdate: boolean
  recipe: { hosts: string[]; description?: string; item: string } | null
}
interface Listed {
  id: string
  name: string
  status: string
  hosts: string[]
  installs: number
}

const TOKEN_KEY = 'capx-market-admin'

function Admin() {
  const { t } = useI18n()
  const [token, setToken] = useState('')
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState<Submission[]>([])
  const [listed, setListed] = useState<Listed[]>([])
  const [error, setError] = useState('')
  const [acks, setAcks] = useState<Record<string, boolean>>({})
  const [reasons, setReasons] = useState<Record<string, string>>({})

  const call = useCallback(async (path: string, tk: string, method = 'GET', data?: unknown) => {
    const response = await fetch(path, {
      method,
      headers: {
        authorization: 'Bearer ' + tk,
        ...(data === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    })
    const body = await response.json<Record<string, unknown>>()
    if (!response.ok)
      throw new Error(typeof body.error === 'string' ? body.error : String(response.status))
    return body
  }, [])

  const load = useCallback(
    async (tk: string) => {
      try {
        const [s, r] = await Promise.all([
          call('/api/market-admin/submissions?status=pending', tk),
          call('/api/market-admin/recipes', tk),
        ])
        setPending(s.submissions as Submission[])
        setListed(r.recipes as Listed[])
        setError('')
        sessionStorage.setItem(TOKEN_KEY, tk)
        setToken(tk)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        setToken('')
        sessionStorage.removeItem(TOKEN_KEY)
      }
    },
    [call],
  )

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY)
    // 异步触发，避免在 effect 里同步 setState
    if (saved) void Promise.resolve().then(() => load(saved))
  }, [load])

  const act = async (path: string, data: unknown) => {
    try {
      await call(path, token, 'POST', data)
      await load(token)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  if (!token) {
    return (
      <MarketShell>
        <form
          className="mx-auto max-w-sm space-y-4 py-10"
          onSubmit={(e) => {
            e.preventDefault()
            void load(draft)
            setDraft('')
          }}
        >
          <h1 className="text-2xl font-semibold">{t('market_admin_title')}</h1>
          <Input
            type="password"
            autoComplete="off"
            aria-label={t('market_admin_token')}
            placeholder={t('market_admin_token')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            required
          />
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <Button type="submit">{t('market_admin_signin')}</Button>
        </form>
      </MarketShell>
    )
  }

  return (
    <MarketShell>
      <PageHeading
        eyebrow="ADMIN"
        title={t('market_admin_title')}
        description={t('market_review_notice')}
        action={
          <Button
            variant="outline"
            onClick={() => {
              sessionStorage.removeItem(TOKEN_KEY)
              setToken('')
            }}
          >
            {t('market_admin_signout')}
          </Button>
        }
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}

      <h2 className="mt-6 mb-3 text-lg font-semibold">
        {t('market_admin_pending')} ({pending.length})
      </h2>
      {pending.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('market_admin_empty')}</p>
      )}
      <ul className="space-y-4">
        {pending.map((s) => (
          <li key={s.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <strong>{s.name}</strong>
              <code className="text-xs text-muted-foreground">{s.recipeId}</code>
              {s.isUpdate && <Badge variant="secondary">{t('market_admin_update')}</Badge>}
              {s.risk && <Badge variant="destructive">{t('market_admin_risk')}</Badge>}
            </div>
            {s.recipe && (
              <p className="mt-2 text-xs text-muted-foreground">
                {s.recipe.hosts.join(', ')} · <code>{s.recipe.item}</code>
              </p>
            )}
            {s.note && <p className="mt-2 text-sm">{s.note}</p>}
            {s.risk && <p className="mt-2 text-sm text-destructive">{s.risk}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {s.risk && (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={!!acks[s.id]}
                    onCheckedChange={(v) => setAcks((a) => ({ ...a, [s.id]: v === true }))}
                  />
                  {t('market_admin_ack')}
                </label>
              )}
              <Button
                size="sm"
                disabled={!!s.risk && !acks[s.id]}
                onClick={() =>
                  void act(`/api/market-admin/submissions/${s.id}/approve`, {
                    acknowledgeRisk: !!acks[s.id],
                  })
                }
              >
                {t('market_admin_approve')}
              </Button>
              <Input
                className="max-w-56"
                placeholder={t('market_admin_reason')}
                aria-label={t('market_admin_reason')}
                maxLength={300}
                value={reasons[s.id] ?? ''}
                onChange={(e) => setReasons((r) => ({ ...r, [s.id]: e.target.value }))}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void act(`/api/market-admin/submissions/${s.id}/reject`, {
                    reason: reasons[s.id] ?? '',
                  })
                }
              >
                {t('market_admin_reject')}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 mb-3 text-lg font-semibold">
        {t('market_admin_published')} ({listed.length})
      </h2>
      <ul className="divide-y rounded-xl border bg-card">
        {listed.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
            <strong>{r.name}</strong>
            <span className="text-xs text-muted-foreground">{r.hosts.join(', ')}</span>
            {r.status !== 'published' && (
              <Badge variant="secondary">{t('market_admin_unlisted')}</Badge>
            )}
            <span className="ml-auto text-xs text-muted-foreground">
              {t('market_installs', { count: r.installs })}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void act(`/api/market-admin/recipes/${r.id}/status`, {
                  status: r.status === 'published' ? 'unpublished' : 'published',
                })
              }
            >
              {r.status === 'published' ? t('market_admin_unpublish') : t('market_admin_republish')}
            </Button>
          </li>
        ))}
      </ul>
    </MarketShell>
  )
}
