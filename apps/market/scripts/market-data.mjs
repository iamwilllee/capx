import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { readMarket } from '../../../packages/recipe-core/src/market.ts'

function json(path) {
  const file = readFileSync(new URL('../../../' + path, import.meta.url))
  if (file.length > 100000) throw Error(path + ' exceeds 100 KB')
  return JSON.parse(file.toString('utf8'))
}

export function entries() {
  const rows = json('recipes/official.json').map(([file, description, title, english, color]) => {
    const source = 'skills/capx/assets/' + file + '.capx.json'
    return { preset: json(source), source, description, title, english, color }
  })
  for (const folder of readdirSync(new URL('../../../recipes/community/', import.meta.url))) {
    if (folder === '.gitkeep') continue
    if (!/^[a-z][a-z0-9-]{1,47}$/.test(folder)) throw Error('Invalid directory ' + folder)
    const dir = 'recipes/community/' + folder
    const source = dir + '/recipe.capx.json'
    const preset = json(source)
    if (preset.id !== folder) throw Error('Directory must match preset.id')
    const { description, english, title } = json(dir + '/meta.json')
    if (
      [title, english].some(
        (v) => v !== undefined && (typeof v !== 'string' || !v.trim() || v.length > 180),
      )
    )
      throw Error('Invalid translation')
    rows.push({
      source,
      preset,
      description,
      title: title || preset.name,
      english: english || description,
      color: '#914c73',
    })
  }
  const catalog = readMarket(rows)
  if (Buffer.byteLength(JSON.stringify(catalog)) > 2000000)
    throw Error('Catalog exceeds extension limit')
  return rows.map((entry, i) => {
    const updated = execFileSync('git', ['log', '-1', '--format=%cs', '--', entry.source], {
      cwd: new URL('../../../', import.meta.url),
      encoding: 'utf8',
    }).trim()
    return { ...entry, ...catalog[i], updated }
  })
}
