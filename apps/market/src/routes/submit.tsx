import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { PageHeading, ErrorNotice } from '@/components/common'
import { MarketShell } from '@/components/market-shell'
import { useI18n } from '@/components/providers'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'

export const Route = createFileRoute('/submit')({ component: Submit })

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string
      reset: (id?: string) => void
    }
  }
}

/** 扩展的「提交」按钮把配方放在 #recipe=<base64(utf8 json)>；片段不会发给服务器，只在本页读取 */
function readFragment(): string {
  try {
    const m = location.hash.match(/^#recipe=([A-Za-z0-9+/=_-]+)$/)
    if (!m) return ''
    const binary = atob(m[1]!.replace(/-/g, '+').replace(/_/g, '/'))
    const text = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return ''
  }
}

function Submit() {
  const { t } = useI18n()
  const [json, setJson] = useState('')
  const [note, setNote] = useState('')
  const [siteKey, setSiteKey] = useState<string | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const widget = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | undefined>(undefined)

  useEffect(() => {
    // 片段只在浏览器里才有；放进微任务，避免在 effect 里同步 setState
    void Promise.resolve().then(() => setJson(readFragment()))
    void api<{ turnstileSiteKey: string | null }>('/api/market/config')
      .then((c) => setSiteKey(c.turnstileSiteKey))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!siteKey || !widget.current) return
    const mount = () => {
      if (!window.turnstile || !widget.current || widgetId.current) return
      widgetId.current = window.turnstile.render(widget.current, {
        sitekey: siteKey,
        callback: (value: string) => setToken(value),
        'expired-callback': () => setToken(''),
      })
    }
    if (window.turnstile) return mount()
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.onload = mount
    document.head.appendChild(script)
  }, [siteKey])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    let recipe: unknown
    try {
      recipe = JSON.parse(json)
    } catch {
      setError(t('market_submit_bad_json'))
      return
    }
    if (siteKey && !token) {
      setError(t('market_verify_needed'))
      return
    }
    setBusy(true)
    try {
      await api('/api/submissions', { method: 'POST', data: { recipe, note, captcha: token } })
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      if (widgetId.current) window.turnstile?.reset(widgetId.current)
      setToken('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <MarketShell>
      <div className="mx-auto max-w-3xl">
        <PageHeading
          eyebrow={t('market_eyebrow')}
          title={t('market_submit_title')}
          description={t('market_submit_intro')}
        />
        {done ? (
          <Alert variant="success" title={t('market_submit_done')}>
            {t('market_submit_done_desc')}
          </Alert>
        ) : (
          <form className="space-y-5" onSubmit={onSubmit}>
            <div className="space-y-2">
              <Label htmlFor="recipe-json">{t('market_submit_json')}</Label>
              <Textarea
                id="recipe-json"
                value={json}
                onChange={(e) => setJson(e.target.value)}
                rows={14}
                spellCheck={false}
                className="font-mono"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recipe-note">{t('market_submit_note')}</Label>
              <Input
                id="recipe-note"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">{t('market_review_notice')}</p>
            {siteKey && <div ref={widget} />}
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <Button type="submit" disabled={busy || !json.trim()}>
              {t('market_submit_button')}
            </Button>
          </form>
        )}
      </div>
    </MarketShell>
  )
}
