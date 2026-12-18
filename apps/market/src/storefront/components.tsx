import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Download,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react'
import { buttonProps } from '@/components/ui/button'
import { StaticButton, StaticInput, StaticText } from '@/components/ui/static-controls'
import { componentRows, type ComponentSpec } from '../../../../packages/recipe-core/src/component'
import { newer } from '../../../../packages/recipe-core/src/market'
import metadata from '../../../../recipes/component-info.json'

type Info = { title: string; summary: string[]; history: Record<string, string[]> }
const descriptions: Record<string, Info> = metadata
export type Shelf = { specs: ComponentSpec[]; current?: ComponentSpec }
export function componentLabel(spec: ComponentSpec, zh: boolean) {
  const info = descriptions[spec.id]
  return {
    title: zh ? spec.title : info?.title || spec.title,
    summary:
      info?.summary[zh ? 0 : 1] ||
      (zh
        ? '在灵感库中展示 ' + spec.limit + ' 条内容。'
        : 'Show up to ' + spec.limit + ' items in your library.'),
  }
}
function group(spec: ComponentSpec) {
  return spec.source === 'links' ? 'links' : spec.filter || 'inspiration'
}
export function ComponentPages({ shelf, zh }: { shelf: Shelf; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const root = zh ? '/components' : '/en/components'
  const { current, specs } = shelf
  const groups = {
    links: t('快捷链接', 'Links'),
    note: t('笔记', 'Notes'),
    bookmark: t('书签', 'Bookmarks'),
    like: t('喜欢', 'Likes'),
    inspiration: t('灵感回顾', 'Rediscovery'),
  }
  const actions = {
    open: [ArrowUpRight, t('打开', 'Open')],
    edit: [NotebookPen, t('写想法', 'Edit note')],
    save: [Bookmark, t('收录', 'Save')],
    'ask-agent': [Sparkles, t('选给 Pulse', 'Select for Pulse')],
  } as const
  const samples = [
    {
      id: 'a',
      url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout',
      name: t('CSS 网格布局指南', 'CSS grid layout'),
      note: t('用网格对齐卡片，窄屏自动换行。', 'Let the cards wrap on narrow screens.'),
      bookmark: true,
    },
    {
      id: 'b',
      url: 'https://github.com/primer/react',
      name: t('Primer · GitHub 的设计系统', 'Primer · GitHub design system'),
      note: t('参考按钮的悬停和焦点状态。', 'Check button hover and focus states.'),
      like: true,
    },
    {
      id: 'c',
      url: 'https://www.w3.org/WAI/',
      name: t('网页无障碍设计', 'Web accessibility'),
      note: '',
      bookmark: true,
    },
  ]
  function preview(spec: ComponentSpec, interactive = false) {
    const rows = componentRows(spec, samples, ({ title, url }, i) => ({
      id: String(i),
      url,
      name: title,
      note: '',
    }))
    const gallery = spec.view === 'gallery'
    return (
      <div className={'component-stage ' + (gallery ? 'gallery' : 'list')}>
        <div className="component-sheet mock">
          <strong>{componentLabel(spec, zh).title}</strong>
          <div className="component-rows">
            {rows.map((item) => (
              <div className="component-row" key={item.id}>
                <small>{new URL(item.url).hostname}</small>
                <b>{item.name}</b>
                <p data-note="">{item.note}</p>
                {interactive && (
                  <>
                    <div className="actions">
                      {spec.actions.map((action) => {
                        const [Icon, text] = actions[action]
                        if (action === 'open')
                          return (
                            <a
                              {...buttonProps({ variant: 'outline', size: 'sm' })}
                              key={action}
                              target="_blank"
                              rel="noreferrer"
                              href={item.url}
                            >
                              <Icon />
                              {text}
                            </a>
                          )
                        return (
                          <StaticButton
                            key={action}
                            size="sm"
                            data-demo={action}
                            aria-pressed="false"
                          >
                            <Icon />
                            {text}
                          </StaticButton>
                        )
                      })}
                    </div>
                    {spec.actions.includes('edit') && (
                      <form className="sample-note" hidden>
                        <StaticText
                          aria-label={t('示例笔记', 'Sample note')}
                          defaultValue={item.note}
                          maxLength={1500}
                        />
                        <StaticButton type="submit" size="sm" variant="default">
                          {t('保存示例', 'Apply note')}
                        </StaticButton>
                      </form>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }
  function save(id: string) {
    return (
      <StaticButton
        variant="outline"
        size="icon"
        data-save={'component:' + id}
        aria-label={t('收藏组件', 'Save component')}
        aria-pressed="false"
      >
        <Bookmark />
      </StaticButton>
    )
  }
  if (!current)
    return (
      <>
        <section className="lead">
          <h1 data-reveal="enter">
            {t('组件市场', 'Components')}
            <span>.</span>
          </h1>
          <div data-slot="input-group" data-size="lg" data-variant="outline">
            <Search size={19} />
            <StaticInput
              data-slot="input-bare"
              id="search"
              type="search"
              placeholder={t('搜索组件或功能', 'Search components')}
              aria-label={t('搜索组件', 'Search components')}
            />
          </div>
        </section>
        <div className="filters">
          <StaticButton size="sm" variant="default" data-filter="" aria-pressed="true">
            {t('全部', 'All')}
          </StaticButton>
          {[...new Set(specs.map(group))].map((g) => (
            <StaticButton size="sm" key={g} data-filter={g} aria-pressed="false">
              {groups[g]}
            </StaticButton>
          ))}
          <StaticButton size="sm" data-stars="" aria-pressed="false">
            <Bookmark />
            {t('我的收藏', 'Saved')}
          </StaticButton>
          <small id="count" data-components="" aria-live="polite">
            {specs.length} {t('款组件', 'components')}
          </small>
        </div>
        <div className="tiles components">
          {specs.map((spec) => {
            const { title, summary } = componentLabel(spec, zh)
            return (
              <article key={spec.id} data-id={'component:' + spec.id} data-host={group(spec)}>
                <a href={root + '/' + spec.id}>
                  <div className="picture">{preview(spec)}</div>
                  <div className="by">
                    {groups[group(spec)]}　·　v{spec.version}
                  </div>
                  <h2>{title}</h2>
                  <p>{summary}</p>
                </a>
                {save(spec.id)}
              </article>
            )
          })}
        </div>
        <section id="empty" hidden>
          <h2>{t('没有找到组件', 'No components found')}</h2>
          <a href={root}>{t('显示全部', 'Show all')}</a>
        </section>
      </>
    )
  const { title, summary } = componentLabel(current, zh)
  const history = descriptions[current.id]?.history || {}
  const versions = [
    current.version,
    ...Object.keys(history)
      .filter((v) => newer(current.version, v))
      .sort((a, b) => (newer(a, b) ? -1 : 1)),
  ]
  return (
    <>
      <a className="back" href={root}>
        <ArrowLeft size={16} />
        {t('全部组件', 'All components')}
      </a>
      <section className="detail">
        <div>
          {preview(current, true)}
          <p role="status" id="sample-status">
            {t(
              '示例预览 · 操作只在本页生效，刷新后重置。',
              'Sample data · Changes reset on reload.',
            )}
          </p>
        </div>
        <div className="info">
          <div className="by">
            {groups[group(current)]}　·　Capx　·　v{current.version}
          </div>
          <h1 data-reveal="enter">{title}</h1>
          <p>{summary}</p>
          <ul>
            <li>
              <Check size={16} />
              {t(
                '适用范围 · 灵感库、X 和引用此组件的 HTTPS 网站配方',
                'Works in the library, X and HTTPS recipes that reference it',
              )}
            </li>
            <li>
              <Check size={16} />
              {current.source === 'links'
                ? t('组件自带链接', 'Built-in links')
                : t('数据来自本机灵感库', 'Uses your local library')}
            </li>
            {current.actions.includes('ask-agent') && (
              <li>
                <Check size={16} />
                {t('选给 Pulse 需要在 X Pulse 中确认', 'Confirm selections in X Pulse')}
              </li>
            )}
          </ul>
          <div className="actions">
            <StaticButton hidden data-component-install={current.version} variant="default">
              <Plus />
              {t('添加到 Capx', 'Add to Capx')}
            </StaticButton>
            <a
              {...buttonProps({ variant: 'outline' })}
              href={'/components/files/' + current.id + '.json'}
              download={current.id + '.json'}
            >
              <Download />
              {t('下载组件', 'Download')}
            </a>
            {save(current.id)}
          </div>
          <p id="component-status" role="status">
            {t(
              '下载后，在插件「灵感库 → 组件市场」导入 JSON。',
              'Import the file in Capx under Library → Components.',
            )}
          </p>
          <a className="setup" href={(zh ? '/' : '/en') + '#install'}>
            {t('安装 Capx 扩展', 'Install Capx')}
            <ArrowUpRight size={14} />
          </a>
          <div className="versions">
            <h2>{t('版本记录', 'Version history')}</h2>
            {versions.map((v) => (
              <p key={v}>
                <b>v{v}</b>　{history[v]?.[zh ? 0 : 1] || summary}
              </p>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
