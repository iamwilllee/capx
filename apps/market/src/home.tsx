import { StaticButton, StaticReset, StaticSwitch } from '@/components/ui/static-controls'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ArrowDown,
  ArrowUpRight,
  Puzzle,
  Globe2,
  RotateCcw,
  SlidersHorizontal,
  PanelRight,
  Palette,
  Maximize2,
  Terminal,
  MessagesSquare,
  Play,
  Columns2,
} from 'lucide-react'
import { RevealGroup } from '@/components/ui/reveal'
import { Main } from '@/components/common'
import { buttonProps } from '@/components/ui/button'
import { socialMeta } from '@/lib/social-meta'
import type { Locale } from '@/i18n/core'

const origin = 'https://capx.iamwilllee.com'
const repo = 'https://github.com/iamwilllee/capx'
export function renderHome(locale: Locale) {
  const zh = locale === 'zh'
  const t = (cn: string, en: string) => (zh ? cn : en)
  const title = t('让常用网站变成你喜欢的样子', 'Make the web yours')
  const description = t(
    '用 Capx 浏览器扩展隐藏干扰、调整布局、切换配色。每个网站，都可以有自己的设置。',
    'Hide distractions, reshape layouts and change colors in Chrome. Keep a different setup for every site.',
  )
  const logo = (
    <a className="brand" href="#top">
      <img width="34" height="34" src="site/capx.svg" alt="" />
      Capx
    </a>
  )
  return (
    '<!doctype html>' +
    renderToStaticMarkup(
      <html lang={zh ? 'zh-CN' : 'en'}>
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{'Capx — ' + title}</title>
          <meta name="description" content={description} />
          <link rel="canonical" href={origin + (zh ? '/' : '/en')} />
          <link rel="alternate" hrefLang="zh-CN" href={origin + '/'} />
          <link rel="alternate" hrefLang="en" href={origin + '/en'} />
          {socialMeta({
            origin,
            path: zh ? '/' : '/en',
            locale,
            siteName: 'Capx',
            title: 'Capx — ' + title,
            description,
            image: null,
          }).map((m) => (
            <meta key={m.property || m.name} {...m} />
          ))}
          <link rel="icon" href="site/favicon.png" />
          <link rel="stylesheet" href="site/home.css" />
        </head>
        <body id="top">
          <a className="skip" href="#main-content">
            {t('跳到正文', 'Skip to content')}
          </a>
          <header>
            {logo}
            <a className="market-link" href={zh ? '/market' : '/en/market'}>
              {t('配方市场', 'Recipes')}
            </a>
            <a href={zh ? '/components' : '/en/components'}>{t('组件市场', 'Components')}</a>
            <a href={zh ? '/guide' : '/en/guide'}>{t('使用说明', 'Guide')}</a>
            <nav>
              <a href="#examples">{t('使用场景', 'Examples')}</a>
              <a href="#agent">MCP</a>
              <a href="#install">{t('安装指南', 'Installation')}</a>
            </nav>
            <a href={zh ? 'en.html' : 'index.html'}>
              <Globe2 size={16} />
              {zh ? 'EN' : '中文'}
            </a>
            <a className="github" href={repo}>
              GitHub <ArrowUpRight size={16} />
            </a>
          </header>
          <Main>
            <section className="hero">
              <RevealGroup className="intro">
                <h1 data-reveal="enter">
                  {t('让常用网站', 'Make the')}
                  <br />
                  {zh ? '变成' : ''}
                  <em>{t('你喜欢', 'web yours')}</em>
                  {zh ? (
                    <>
                      <br />
                      的样子。
                    </>
                  ) : (
                    '.'
                  )}
                </h1>
                <p data-reveal="enter" data-reveal-step="1">
                  {description}
                </p>
                <div className="hero-actions" data-reveal="enter" data-reveal-step="2">
                  <a className="cta" {...buttonProps({ size: 'lg' })} href="#install">
                    <Puzzle size={21} />
                    {t('安装到 Chrome', 'Install in Chrome')} <ArrowDown size={17} />
                  </a>
                  <a className="watch" href={`site/capx-${locale}.mp4`} aria-haspopup="dialog">
                    <Play size={17} fill="currentColor" />
                    {t('看演示 · 20 秒', 'Watch demo · 20s')}
                  </a>
                </div>
              </RevealGroup>
              <form
                data-reveal="enter"
                data-reveal-step="3"
                aria-label={t('交互演示', 'Interactive demo')}
              >
                <div className="window">
                  <div className="bar">
                    <i />
                    <i />
                    <i />
                    <span>youtube.com</span>
                    <img width="21" height="21" src="site/capx.svg" alt="Capx" />
                  </div>
                  <div className="page">
                    <article>
                      <strong className="yt">
                        <Play size={15} fill="white" />
                        YouTube
                      </strong>
                      <a
                        className="lesson"
                        href={`site/capx-${locale}.mp4`}
                        aria-haspopup="dialog"
                        aria-label={t('播放 Capx 演示', 'Play Capx demo')}
                      >
                        <img alt="" src="site/motion.svg" />
                      </a>
                      <h3>{t('动效入门：缓动曲线', 'Motion design basics')}</h3>
                      <small>{t('设计课堂　·　12 分钟', 'Design Lab · 12 min')}</small>
                      <div className="lines" />
                    </article>
                    <aside>
                      <b>{t('相关推荐', 'Related')}</b>
                      {['#efbbce', '#b7c9bd', '#eac393'].map((color) => (
                        <div key={color}>
                          <i style={{ background: color }} />
                          <div className="lines" />
                        </div>
                      ))}
                    </aside>
                  </div>
                </div>
                <div className="panel">
                  <div>
                    <SlidersHorizontal size={17} />
                    Capx
                    <StaticReset label={t('重置演示', 'Reset demo')}>
                      <RotateCcw size={15} />
                    </StaticReset>
                  </div>
                  {(
                    [
                      [PanelRight, t('隐藏推荐', 'Hide suggestions')],
                      [Maximize2, t('加宽播放器', 'Wider player')],
                      [Palette, t('深色模式', 'Dark mode')],
                    ] as const
                  ).map(([Icon, label], i) => (
                    <label key={i}>
                      <Icon size={16} />
                      {label}
                      <StaticSwitch name={['hide', 'wide', 'dark'][i]!} />
                    </label>
                  ))}
                </div>
              </form>
            </section>
            <section id="examples" data-reveal="enter">
              <h2>{t('每个网站，各有各的用法。', 'A setup for every site.')}</h2>
              <div className="examples">
                {(
                  [
                    [
                      Columns2,
                      'X',
                      t(
                        '隐藏转帖，标记读到的位置。也可以在两侧画廊里收藏和回顾灵感。',
                        'Hide reposts, mark your place in the feed, or save and revisit inspiration in side galleries.',
                      ),
                    ],
                    [
                      MessagesSquare,
                      'GitHub',
                      t(
                        '读文档时用目录跳转，关联本机项目，让 Codex 分析 Issue 和构建日志。',
                        'Navigate docs with an outline and ask Codex to investigate issues and build logs in a linked project.',
                      ),
                    ],
                    [
                      Play,
                      'YouTube',
                      t(
                        '收起推荐和评论，引用播放位置和已展开的字幕，整理学习笔记。',
                        'Hide distractions and turn timestamps and visible transcript excerpts into study notes.',
                      ),
                    ],
                  ] as const
                ).map(([Icon, name, copy]) => (
                  <div key={name}>
                    <Icon />
                    <h3>{name}</h3>
                    <p>{copy}</p>
                  </div>
                ))}
              </div>
            </section>
            <section id="agent" data-reveal="enter">
              <div>
                <h2>{t('说出你想要的布局。', 'Describe your ideal layout.')}</h2>
                <p>
                  {t(
                    '通过本机 MCP 连接 Codex 或 Claude Code。让它生成配方，在网页上预览，满意后再保存。',
                    'Connect Codex or Claude Code through local MCP. Ask for a recipe, preview it on the page and decide whether to save it.',
                  )}
                </p>
                <a href={repo + '/tree/HEAD/apps/mcp'}>
                  {t('查看 MCP 配置指南', 'Read the MCP guide')} <ArrowUpRight size={17} />
                </a>
              </div>
              <blockquote>
                <Terminal />{' '}
                {t(
                  '帮我把 X 的信息流调到 760px，左边放快捷链接，右边放常看的博主。',
                  'Set my X feed to 760px. Put shortcuts on the left and my favorite accounts on the right.',
                )}
              </blockquote>
            </section>
            <section id="install" data-reveal="enter">
              <h2>{t('在 Chrome 中安装', 'Install in Chrome')}</h2>
              <p>
                {t(
                  '使用市场配方无需账号或 Agent。',
                  'Market recipes work without an account or an agent.',
                )}
              </p>
              <ol>
                <li>
                  <a href={repo + '/releases/latest/download/capx-chrome.zip'}>
                    {t('下载 Chrome 扩展 ZIP', 'Download the Chrome extension ZIP')}{' '}
                    <ArrowUpRight size={16} />
                  </a>
                  {t('，解压到固定目录。', ' and unzip it into a permanent folder.')}
                </li>
                <li>
                  {t('打开', 'Open')} <code>chrome://extensions</code>
                  {t('，启用「开发者模式」。', ' and enable Developer mode.')}
                </li>
                <li>
                  {t(
                    '点「加载已解压的扩展程序」，选择解压后的目录。',
                    'Click Load unpacked and select the extracted folder.',
                  )}
                </li>
              </ol>
              <h3>{t('用 Agent 创建配方', 'Create recipes with an agent')}</h3>
              <p>
                {t(
                  'macOS · Google Chrome · Node.js 22.18+ · Codex CLI 或 Claude Code。首次安装可直接运行下方命令，包含扩展、Skill 和 MCP。已有扩展请在插件「设置」中点击「复制本机安装命令」。',
                  'Requires macOS, Google Chrome, Node.js 22.18+ and Codex CLI or Claude Code. This installs the extension files, skill and MCP. Already have the extension? In Capx, go to 设置 → 复制本机安装命令.',
                )}
              </p>
              <pre tabIndex={0} aria-label={t('安装命令', 'Install command')}>
                curl -fsSL https://capx.iamwilllee.com/install.sh | bash
              </pre>
              <p>
                {t(
                  '在 Chrome 加载终端提示的目录，在目标网站启用 Capx，打开「Agent」改造网页。',
                  'Load the printed folder in Chrome, enable Capx on the target site and open the Agent tab.',
                )}
              </p>
              <a href="/install.sh">{t('查看安装脚本', 'Review script')}</a>
              {' · '}
              <a href={repo + '/releases/latest'}>{t('版本与校验值', 'Release and checksums')}</a>
            </section>
          </Main>
          <footer>
            {logo}
            <a href="privacy.html">{t('隐私政策', 'Privacy (中文)')}</a>
            <a href={repo}>GitHub</a>
          </footer>
          <dialog className="film" aria-label={t('Capx 动画演示', 'Capx animated demo')}>
            <div>
              {t('Capx 动画演示', 'Capx animated demo')}
              <StaticButton aria-label={t('关闭', 'Close')}>×</StaticButton>
            </div>
            <video
              controls
              playsInline
              preload="none"
              width="1600"
              height="900"
              aria-label={t(
                '在 X 隐藏转帖、标记阅读位置，在 YouTube 收起推荐和评论',
                'Hide reposts and mark your place on X, then hide recommendations and comments on YouTube',
              )}
              data-poster={`site/capx-${locale}.jpg`}
            />
          </dialog>
          <script src="site/film.js" defer />
        </body>
      </html>,
    )
  )
}
