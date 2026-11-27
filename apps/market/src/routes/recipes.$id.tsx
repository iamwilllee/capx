import { useState } from 'react'
import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { Check, Copy } from 'lucide-react'
import { MarketShell } from '@/components/market-shell'
import { useI18n } from '@/components/providers'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getMarketDetail } from '@/modules/market/functions'

export const Route = createFileRoute('/recipes/$id')({
  loader: async ({ params }) => {
    const detail = await getMarketDetail({ data: { id: params.id } })
    if (!detail) throw notFound()
    return detail
  },
  head: ({ loaderData }) =>
    loaderData
      ? {
          meta: [
            { title: loaderData.name },
            { name: 'description', content: loaderData.description },
          ],
        }
      : { meta: [] },
  component: Detail,
})

function Detail() {
  const { t } = useI18n()
  const r = Route.useLoaderData()
  const [copied, setCopied] = useState(false)
  const text = JSON.stringify(r.recipe, null, 2)
  return (
    <MarketShell>
      <article className="mx-auto max-w-3xl py-4">
        <Link to="/" className="text-sm text-muted-foreground hover:underline">
          ← {t('market_back')}
        </Link>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight">{r.name}</h1>
        <p className="mt-2 text-muted-foreground">{r.description}</p>
        <p className="mt-3 text-xs text-muted-foreground">
          {[
            r.author && t('market_by', { author: r.author }),
            r.version && `v${r.version}`,
            t('market_installs', { count: r.installs }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>

        <h2 className="mt-8 mb-2 text-sm font-semibold">{t('market_sites')}</h2>
        <div className="flex flex-wrap gap-2">
          {r.hosts.map((h) => (
            <Badge key={h} variant="outline">
              {h}
            </Badge>
          ))}
        </div>

        <section className="mt-8 rounded-xl border bg-card p-5">
          <h2 className="text-sm font-semibold">{t('market_how_title')}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{t('market_how_body')}</p>
        </section>

        <div className="mt-8 mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">{t('market_json_title')}</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1800)
              })
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}{' '}
            {copied ? t('market_copied') : t('market_copy_json')}
          </Button>
        </div>
        <pre className="max-h-96 overflow-auto rounded-xl border bg-muted p-4 text-xs leading-5">
          <code>{text}</code>
        </pre>
      </article>
    </MarketShell>
  )
}
