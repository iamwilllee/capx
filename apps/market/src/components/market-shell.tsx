import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Logo, Main, Preferences } from '@/components/common'
import { useI18n } from '@/components/providers'

/** 配方市场所有页面共用的页头与主体容器 */
export function MarketShell({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
      <header className="flex items-center justify-between gap-4 py-6">
        <Logo />
        <nav className="flex items-center gap-4" aria-label="Primary">
          <Link to="/" className="text-sm hover:underline">
            {t('market_nav_browse')}
          </Link>
          <Link to="/submit" className="text-sm hover:underline">
            {t('market_nav_submit')}
          </Link>
          <Preferences />
        </nav>
      </header>
      <Main>{children}</Main>
    </div>
  )
}
