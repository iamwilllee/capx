import { createFileRoute } from '@tanstack/react-router'
import { Logo, Main, Preferences } from '@/components/common'
import { useI18n } from '@/components/providers'
import { buttonProps } from '@/components/ui/button'
import { site } from '@/config/site'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  const { locale, t } = useI18n()
  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <Logo />
        <Preferences />
      </header>
      <Main className="space-y-6 py-16">
        <h1 className="text-4xl font-semibold">{site.name}</h1>
        <p>{site.description[locale]}</p>
        <a
          href={`https://capx.iamwilllee.com${locale === 'en' ? '/en' : ''}/market`}
          {...buttonProps({ size: 'lg' })}
        >
          {t('market_title')}
        </a>
      </Main>
    </div>
  )
}
