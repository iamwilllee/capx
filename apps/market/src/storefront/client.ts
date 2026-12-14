import './market.css'
import { marketItem } from '../../../../packages/recipe-core/src/market'
const zh = document.documentElement.lang === 'zh-CN'
const t = (cn: string, en: string) => (zh ? cn : en)
const cards = Array.from(document.querySelectorAll<HTMLElement>('article[data-id]'))
const search = document.querySelector<HTMLInputElement>('#search')
const stars = document.querySelector<HTMLButtonElement>('[data-stars]')
const saved = (id: string) => localStorage.getItem('capx:star:' + id) === '1'
const filters = document.querySelectorAll<HTMLButtonElement>('[data-filter]')
function refresh() {
  document
    .querySelectorAll<HTMLButtonElement>('[data-save]')
    .forEach((b) => b.setAttribute('aria-pressed', String(saved(b.dataset.save!))))
  if (!search) return
  const host = document.querySelector<HTMLElement>('[data-filter][aria-pressed=true]')?.dataset
    .filter
  const q = search.value.trim().toLowerCase()
  let count = 0
  for (const card of cards) {
    card.hidden =
      !!(host && card.dataset.host !== host) ||
      (stars?.ariaPressed === 'true' && !saved(card.dataset.id!)) ||
      ![card.textContent, card.dataset.host, card.dataset.id].join(' ').toLowerCase().includes(q)
    if (!card.hidden) count++
  }
  document.querySelector('#count')!.textContent = count + t(' 款配方', ' recipes')
  document.querySelector<HTMLElement>('#empty')!.hidden = count > 0
}
search?.addEventListener('input', refresh)
function selectSite() {
  const requested = new URLSearchParams(location.hash.slice(1)).get('site')
  const host = Array.from(filters).find((b) => b.dataset.filter === requested)?.dataset.filter || ''
  for (const b of filters) {
    const active = b.dataset.filter === host
    b.ariaPressed = String(active)
    b.dataset.variant = active ? 'default' : 'outline'
  }
  const language = document.querySelector<HTMLAnchorElement>('[data-language]')
  if (language) language.hash = host ? 'site=' + encodeURIComponent(host) : ''
  refresh()
}
if (search) {
  for (const btn of filters)
    btn.onclick = () => {
      const host = btn.dataset.filter
      history.replaceState(
        null,
        '',
        location.pathname + location.search + (host ? '#site=' + encodeURIComponent(host) : ''),
      )
      selectSite()
    }
  selectSite()
  window.addEventListener('hashchange', selectSite)
}
const copy = document.querySelector<HTMLButtonElement>('[data-copy-command]')
if (copy)
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(document.querySelector('#agent-command')!.textContent)
      copy.textContent = t('已复制', 'Copied')
    } catch {
      copy.textContent = t('请手动复制', 'Copy manually')
    }
  }
if (stars)
  stars.onclick = () => {
    stars.ariaPressed = String(stars.ariaPressed !== 'true')
    refresh()
  }
document.querySelectorAll<HTMLButtonElement>('[data-save]').forEach(
  (b) =>
    (b.onclick = () => {
      const id = b.dataset.save!
      if (saved(id)) localStorage.removeItem('capx:star:' + id)
      else localStorage.setItem('capx:star:' + id, '1')
      refresh()
    }),
)
window.addEventListener('pageshow', refresh)
window.addEventListener('storage', refresh)
const sort = document.querySelector<HTMLButtonElement>('[data-sort]')
if (sort)
  sort.onclick = () => {
    sort.ariaPressed = String(sort.ariaPressed !== 'true')
    const ordered =
      sort.ariaPressed === 'true'
        ? [...cards].sort((a, b) =>
            (b.dataset.updated || '').localeCompare(a.dataset.updated || ''),
          )
        : cards
    document.querySelector<HTMLDivElement>('.tiles')!.replaceChildren(...ordered)
  }
const range = document.querySelector<HTMLInputElement>('[type=range]')
if (range)
  range.oninput = () => range.parentElement!.style.setProperty('--split', range.value + '%')

const form = document.querySelector<HTMLFormElement>('#submission')
if (form) {
  const file = form.querySelector<HTMLInputElement>('[type=file]')!
  const result = form.querySelector('output')!
  const review = form.querySelector('details')!
  let id = ''
  let json = ''
  file.onchange = async () => {
    json = ''
    review.hidden = true
    form.querySelector<HTMLInputElement>('[type=checkbox]')!.checked = false
    const selected = file.files?.[0]
    if (!selected) return
    try {
      if (selected.size > 100000)
        throw Error(t('文件不能超过 100 KB', 'Maximum file size is 100 KB'))
      const raw: unknown = JSON.parse(await selected.text())
      if (file.files?.[0] !== selected) return
      const { preset, host } = marketItem(raw, 'preview', '#25242b')
      id = preset.id
      json = JSON.stringify(preset, null, 2)
      result.textContent = [preset.name, host, 'v' + preset.version].join(' · ')
      review.hidden = false
      review.querySelector('pre')!.textContent = json
    } catch (error) {
      result.textContent = String(error)
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (!json) {
      result.textContent = t('请选择有效的配方文件。', 'Choose a valid recipe.')
      return
    }
    const description = form.querySelector('textarea')!.value.trim()
    if (!description) return
    const body = description + '\n\n```json\n' + json + '\n```'
    const url = new URL('https://github.com/iamwilllee/capx/issues/new')
    url.searchParams.set('title', '[Recipe] ' + id)
    url.searchParams.set('body', body)
    if (url.href.length > 6000) {
      url.searchParams.delete('body')
      try {
        await navigator.clipboard.writeText(body)
      } catch {
        review.open = true
        result.textContent = t(
          '请手动复制下方内容并通过 PR 提交。',
          'Copy the content below and submit a PR.',
        )
        return
      }
      if (
        !confirm(
          t(
            '配方较长，内容已复制。请粘贴到 GitHub Issue 正文。',
            'Copied. Paste into the GitHub issue body.',
          ),
        )
      )
        return
    }
    location.assign(url.href)
  }
}
