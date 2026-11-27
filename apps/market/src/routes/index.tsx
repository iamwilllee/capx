import { createFileRoute, Link } from '@tanstack/react-router'
import { Download, PackageSearch } from 'lucide-react'
import { PageHeading } from '@/components/common'
import { MarketShell } from '@/components/market-shell'
import { useI18n } from '@/components/providers'
import { EmptyState } from '@/components/patterns/page-patterns'
import { Badge } from '@/components/ui/badge'
import { Button, buttonProps } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { getMarketList } from '@/modules/market/functions'

export const Route = createFileRoute('/')({
  validateSearch: (s: Record<string, unknown>): { q?: string } => ({
    q: typeof s.q === 'string' ? s.q.slice(0, 80) : '',
  }),
  loaderDeps: ({ search }) => ({ q: search.q ?? '' }),
  loader: ({ deps }) => getMarketList({ data: { q: deps.q } }),
  component: Market,
})

function Market() {
  const { t } = useI18n()
  const recipes = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <MarketShell>
      <PageHeading
        eyebrow={t('market_eyebrow')}
        title={t('market_title')}
        description={t('market_intro')}
        action={
          <Link to="/submit" {...buttonProps({ variant: 'outline' })}>
            {t('market_nav_submit')}
          </Link>
        }
      />
      <form
        className="mb-8 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const value = new FormData(e.currentTarget).get('q')
          void navigate({ search: { q: typeof value === 'string' ? value : '' } })
        }}
      >
        <Input
          name="q"
          key={search.q}
          defaultValue={search.q}
          aria-label={t('market_search')}
          placeholder={t('market_search')}
          maxLength={80}
        />
        <Button type="submit">{t('market_search_submit')}</Button>
      </form>
      {recipes.length ? (
        <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {recipes.map((r) => (
            <li key={r.id}>
              <Link to="/recipes/$id" params={{ id: r.id }} className="block h-full">
                <Card className="h-full transition-colors hover:border-primary/60">
                  <CardHeader>
                    <CardTitle>{r.name}</CardTitle>
                    <CardDescription>{r.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    {r.hosts.map((h) => (
                      <Badge key={h} variant="outline">
                        {h}
                      </Badge>
                    ))}
                    <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                      <Download size={12} aria-hidden />{' '}
                      {t('market_installs', { count: r.installs })}
                    </span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<PackageSearch />}
          title={t('market_empty_title')}
          description={t('market_empty_desc')}
        />
      )}
    </MarketShell>
  )
}
