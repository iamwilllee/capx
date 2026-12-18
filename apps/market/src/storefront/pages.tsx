import { ComponentPages, componentLabel, type Shelf } from './components'
import { Guide } from './guide'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Download,
  Search,
  Plus,
  Globe2,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react'
import { Main } from '@/components/common'
import { buttonProps } from '@/components/ui/button'
import {
  ComparisonRange,
  StaticButton,
  StaticInput,
  StaticText,
} from '@/components/ui/static-controls'
import type { MarketItem } from '../../../../packages/recipe-core/src/market'
import { Preview } from './preview'

type Entry = MarketItem & { title: string; english: string; source: string; updated: string }
const repo = 'https://github.com/iamwilllee/capx'
const sites: Record<string, string> = {
  'x.com': 'X',
  'github.com': 'GitHub',
  'www.youtube.com': 'YouTube',
  'www.reddit.com': 'Reddit',
}
const site = (h: string) => sites[h] || h
const tones = [
  '#c9d8f5',
  '#e4daf8',
  '#ffdbbd',
  '#f9cedd',
  '#f9d2bd',
  '#d8e8dc',
  '#f5e3bd',
  '#d1e8ec',
  '#e6dcf9',
]
export function renderMarket(
  entries: Entry[],
  page: Entry | 'submit' | 'guide' | null,
  zh: boolean,
  shelf?: Shelf,
) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const root = zh ? '/market' : '/en/market'
  const home = zh ? '/' : '/en'
  const name = (entry: Entry) =>
    zh ? entry.preset.name.replace(/^(GitHub|Reddit|YouTube) · /, '') : entry.title
  const desc = (entry: Entry) => (zh ? entry.description : entry.english)
  const path = page ? '/' + (typeof page === 'string' ? page : page.preset.id) : ''
  const guide = zh ? '/guide' : '/en/guide'
  const componentPath = '/components' + (shelf?.current ? '/' + shelf.current.id : '')
  const route = shelf ? componentPath : page === 'guide' ? '/guide' : '/market' + path
  const title = shelf
    ? shelf.current
      ? componentLabel(shelf.current, zh).title
      : t('组件市场', 'Components')
    : page === 'guide'
      ? t('使用说明', 'User guide')
      : page
        ? page === 'submit'
          ? t('提交配方', 'Submit a recipe')
          : name(page)
        : t('配方市场', 'Recipe market')
  const save = (id: string) => (
    <StaticButton
      variant="outline"
      size="icon"
      data-save={id}
      aria-label={t('收藏配方', 'Save recipe')}
      aria-pressed="false"
    >
      <Bookmark />
    </StaticButton>
  )
  const back = (
    <a className="back" href={root}>
      <ArrowLeft size={16} />
      {t('全部配方', 'All recipes')}
    </a>
  )
  function listing() {
    return (
      <>
        <section className="lead">
          <h1 data-reveal="enter">
            {title}
            <span>.</span>
          </h1>
          <div data-slot="input-group" data-size="lg" data-variant="outline">
            <Search size={19} />
            <StaticInput
              data-slot="input-bare"
              id="search"
              type="search"
              placeholder={t('搜索网站、配方或作者', 'Search sites, recipes or authors')}
              aria-label={t('搜索配方', 'Search recipes')}
            />
          </div>
        </section>
        <div className="filters">
          {['', ...new Set(entries.map((e) => e.host))].map((h) => (
            <StaticButton
              key={h}
              size="sm"
              variant={h ? 'outline' : 'default'}
              data-filter={h}
              aria-pressed={!h}
            >
              {h ? site(h) : t('全部', 'All')}
            </StaticButton>
          ))}
          <StaticButton size="sm" data-stars="" aria-pressed="false">
            <Bookmark />
            {t('我的收藏', 'Saved')}
          </StaticButton>
          <StaticButton size="sm" data-sort="" aria-pressed="false">
            {t('最近更新', 'Latest')}
          </StaticButton>
          <small id="count" aria-live="polite">
            {entries.length} {t('款配方', 'recipes')}
          </small>
        </div>
        <div className="tiles">
          {entries.map((entry, i) => {
            const { preset: p, host } = entry
            return (
              <article key={p.id} data-host={host} data-id={p.id} data-updated={entry.updated}>
                <a href={root + '/' + p.id}>
                  <div className="picture" style={{ background: tones[i % tones.length] }}>
                    <Preview zh={zh} preset={p} />
                  </div>
                  <div className="by">
                    {site(host)}　·　{p.author || t('社区', 'Community')}
                  </div>
                  <h2>{name(entry)}</h2>
                  <p>{desc(entry)}</p>
                </a>
                {save(p.id)}
              </article>
            )
          })}
        </div>
        <section id="empty" hidden>
          <h2>{t('没有找到配方', 'No recipes found')}</h2>
          <a href={root}>{t('显示全部', 'Show all')}</a>
        </section>
      </>
    )
  }
  function detail(entry: Entry) {
    const p = entry.preset
    return (
      <>
        {back}
        <section className="detail">
          <div>
            <div
              className="compare"
              style={{ background: tones[entries.indexOf(entry) % tones.length] }}
            >
              <div className="slides">
                <Preview zh={zh} preset={p} />
                <div className="before">
                  <Preview zh={zh} preset={p} before />
                </div>
              </div>
              <div className="divider">
                <span>↔</span>
              </div>
              <ComparisonRange label={t('拖动对比改造前后', 'Compare before and after')} />
            </div>
            <div className="key">
              <b>{t('原版', 'Before')}</b>
              {t('布局示意 · 拖动对比', 'Illustration · drag to compare')}
              <b>Capx</b>
            </div>
          </div>
          <div className="info">
            <div className="by">
              {site(entry.host)}　·　{p.author || t('社区', 'Community')}　·　v{p.version}
            </div>
            <h1 data-reveal="enter">{title}</h1>
            <p>{desc(entry)}</p>
            <ul>
              {[
                entry.host,
                ...(entry.updated ? [t('更新于 ', 'Updated ') + entry.updated] : []),
                t('内容宽度 ', 'Content width ') + p.layout.feedWidth + ' px',
                ...(p.hide.length ? [t('隐藏项目 ', 'Hidden elements ') + p.hide.length] : []),
                ...(p.widgets.length ? [t('侧栏组件 ', 'Panels ') + p.widgets.length] : []),
              ].map((line) => (
                <li key={line}>
                  <Check size={16} />
                  {line}
                </li>
              ))}
            </ul>
            <div className="actions">
              <StaticButton hidden data-trial={p.version} variant="default">
                <SlidersHorizontal />
                {t('去网站试用', 'Try on site')}
              </StaticButton>
              <a
                {...buttonProps({ variant: 'outline' })}
                download={p.id + '.capx.json'}
                href={'/market/files/' + p.id + '.capx.json'}
              >
                <Download />
                {t('下载配方', 'Download')}
              </a>
              {save(p.id)}
            </div>
            <a className="setup" href={home + '#install'}>
              {t('安装 Capx 扩展', 'Install Capx')} <ArrowUpRight size={14} />
            </a>
            <p id="trial-status" role="status">
              {t(
                '下载 JSON，在目标网站打开 Capx 导入。首次使用需授权访问该站点。',
                'Import the JSON in Capx on the target site. Grant access to that site to preview.',
              )}
            </p>
            <div className="links">
              <a href={repo + '/blob/main/' + entry.source}>
                {t('查看源码', 'Source')} <ExternalLink size={14} />
              </a>
              <a href={repo + '/commits/main/' + entry.source}>{t('版本历史', 'History')}</a>
              <a href={repo + '/issues/new?title=' + encodeURIComponent('[' + p.id + '] ')}>
                {t('反馈问题', 'Feedback')}
              </a>
              <a
                href={
                  repo +
                  '/issues/new?title=' +
                  encodeURIComponent('[Report] ' + p.id + ' v' + p.version) +
                  '&body=' +
                  encodeURIComponent(
                    t(
                      '请说明违规原因。公开报告请勿附上私人数据或违规图片。',
                      'Describe the violation. Omit private data and explicit images from this public report.',
                    ),
                  )
                }
              >
                {t('举报配方', 'Report recipe')}
              </a>
            </div>
          </div>
        </section>
      </>
    )
  }
  function submit() {
    return (
      <>
        {back}
        <section className="contribute">
          <div>
            <h1 data-reveal="enter">
              {title}
              <span>.</span>
            </h1>
            <p>
              {t(
                '新配方和更新均需人工审核。禁止成人内容、色情引流、远程代码、私人名单和未经审核的动态内容源。',
                'Every submission and update requires review. No adult content, porn links, remote code, private lists or unreviewed feeds.',
              )}
            </p>
            <ol>
              <li>{t('在 Capx 的「切换配方」中导出文件。', 'Export your recipe from Capx.')}</li>
              <li>
                {t(
                  '选择文件，检查名称、作者、组件标题和站点信息。校验在本机完成。',
                  'Check the name, author, panel titles and domain locally.',
                )}
              </li>
              <li>
                {t(
                  '使用 GitHub 账号提交公开 Issue，审核通过后上架。',
                  'Submit a public GitHub issue for review.',
                )}
              </li>
            </ol>
            <a href={repo + '/tree/main/recipes'}>
              GitHub PR <ArrowUpRight size={15} />
            </a>
          </div>
          <form id="submission">
            <label>
              {t('配方文件', 'Recipe file')}
              <StaticInput type="file" required accept=".json" name="file" />
            </label>
            <label>
              {t('一句话介绍', 'Short description')}
              <StaticText
                name="description"
                required
                maxLength={180}
                rows={3}
                placeholder={t('例如：隐藏推荐栏，保留视频和章节。', 'What changes on the page?')}
              />
            </label>
            <output id="result" aria-live="polite" />
            <details hidden>
              <summary>{t('查看将公开的内容', 'Review public content')}</summary>
              <pre />
            </details>
            <label className="confirm">
              <StaticInput type="checkbox" required data-slot="confirm" />
              {t(
                '我已检查内容，确认不含私人信息，可以公开分享。',
                'I checked the recipe for private data and agree to share it publicly.',
              )}
            </label>
            <StaticButton type="submit" variant="default">
              {t('前往 GitHub 投稿', 'Continue to GitHub')}
              <ArrowUpRight />
            </StaticButton>
          </form>
        </section>
      </>
    )
  }
  return (
    '<!doctype html>' +
    renderToStaticMarkup(
      <html lang={zh ? 'zh-CN' : 'en'} data-fp-theme="catalog">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{title + ' · Capx'}</title>
          <meta
            name="description"
            content={
              shelf
                ? shelf.current
                  ? componentLabel(shelf.current, zh).summary
                  : t(
                      '浏览并试用跨站灵感库组件。',
                      'Explore components for your cross-site library.',
                    )
                : page === 'guide'
                  ? t(
                      '安装 Capx、试用配方、恢复原站与连接本机 Agent。',
                      'Install Capx, try recipes, restore a site and connect your local agent.',
                    )
                  : page && typeof page !== 'string'
                    ? desc(page)
                    : t(
                        '发现适合常用网站的 Capx 配方。',
                        'Discover Capx recipes for your favorite sites.',
                      )
            }
          />
          <link rel="canonical" href={'https://capx.iamwilllee.com' + (zh ? '' : '/en') + route} />
          <link rel="icon" href="/site/favicon.png" />
          <link rel="stylesheet" href="/site/market.css" />
          <script type="module" src="/site/market.js" />
        </head>
        <body className="store">
          <a href="#main-content" className="sr-only focus:not-sr-only">
            {t('跳到正文', 'Skip to content')}
          </a>
          <header>
            <a href={home} className="brand">
              <img width="34" height="34" src="/site/capx.svg" alt="" />
              Capx
            </a>
            <a href={home + '#install'} className="install">
              {t('安装插件', 'Install')}
            </a>
            <nav className="market-nav">
              <a href={root} aria-current={!shelf && page !== 'guide' ? 'page' : undefined}>
                {t('配方市场', 'Recipes')}
              </a>
              <a
                href={zh ? '/components' : '/en/components'}
                aria-current={shelf ? 'page' : undefined}
              >
                {t('组件市场', 'Components')}
              </a>
              <a href={guide} aria-current={page === 'guide' ? 'page' : undefined}>
                {t('使用说明', 'Guide')}
              </a>
            </nav>
            <a data-language="" href={(zh ? '/en' : '') + route}>
              <Globe2 size={16} />
              {zh ? 'EN' : '中文'}
            </a>
            <a {...buttonProps({ size: 'default' })} href={root + '/submit'}>
              <Plus />
              {t('提交配方', 'Submit')}
            </a>
          </header>
          <Main>
            {shelf ? (
              <ComponentPages shelf={shelf} zh={zh} />
            ) : page === 'guide' ? (
              <Guide zh={zh} market={root} />
            ) : page ? (
              page === 'submit' ? (
                submit()
              ) : (
                detail(page)
              )
            ) : (
              listing()
            )}
          </Main>
          <footer>
            <a href={home}>Capx</a>
            <a href="/privacy">{t('隐私政策', 'Privacy')}</a>
            <a href={repo}>
              GitHub <ArrowUpRight size={14} />
            </a>
          </footer>
        </body>
      </html>,
    )
  )
}
