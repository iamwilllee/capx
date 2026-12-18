import tailwindcss from '@tailwindcss/vite'
import { entries } from './market-data.mjs'
import { build, createServer } from 'vite'
import { resolve } from 'node:path'
import { parseComponentCatalog } from '../../../packages/recipe-core/src/component.ts'
import { readFile, readdir, writeFile, copyFile, mkdir, rm } from 'node:fs/promises'
import { format } from 'prettier'
import brand from '../src/config/brand.json' with { type: 'json' }

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': resolve('src') } },
  esbuild: { jsx: 'automatic' },
})
const output = resolve('../../.output/home')
const items = entries()
const directory = resolve('../../recipes/components')
const files = (await readdir(directory)).filter((name) => name.endsWith('.json')).sort()
const components = parseComponentCatalog(
  await Promise.all(
    files.map(async (file) => JSON.parse(await readFile(resolve(directory, file), 'utf8'))),
  ),
)
const catalog = JSON.stringify(components)
if (Buffer.byteLength(catalog) > 500000) throw Error('Component catalog exceeds 500 KB')
try {
  const { renderHome } = await server.ssrLoadModule('/src/home.tsx')
  for (const lang of ['zh', 'en']) {
    const html = await format(renderHome(lang), { parser: 'html', printWidth: 110 })
    await writeFile(lang === 'zh' ? '../../index.html' : '../../en.html', html)
  }
  await copyFile('public' + brand.favicon.href, '../../site/favicon.png')
  const { renderMarket } = await server.ssrLoadModule('/src/storefront/pages.tsx')
  await rm(output, { recursive: true, force: true })
  for (const zh of [true, false]) {
    const base = output + (zh ? '/market' : '/en/market')
    const shelf = output + (zh ? '/components' : '/en/components')
    await mkdir(shelf, { recursive: true })
    await writeFile(shelf + '.html', renderMarket(items, null, zh, { specs: components }))
    for (const current of components)
      await writeFile(
        shelf + '/' + current.id + '.html',
        renderMarket(items, null, zh, { specs: components, current }),
      )
    await mkdir(base, { recursive: true })
    await writeFile(
      output + (zh ? '/guide.html' : '/en/guide.html'),
      renderMarket(items, 'guide', zh),
    )
    await writeFile(base + '.html', renderMarket(items, null, zh))
    await writeFile(base + '/submit.html', renderMarket(items, 'submit', zh))
    for (const item of items)
      await writeFile(base + '/' + item.preset.id + '.html', renderMarket(items, item, zh))
  }
} finally {
  await server.close()
}

// Only these public assets belong on the static Worker.
await mkdir(output + '/market/files', { recursive: true })
for (const { preset } of items)
  await writeFile(
    output + '/market/files/' + preset.id + '.capx.json',
    JSON.stringify(preset, null, 2) + '\n',
  )
await writeFile(
  output + '/market/catalog.json',
  JSON.stringify(items.map(({ preset, color, description }) => ({ preset, color, description }))),
)
await mkdir(output + '/components/files', { recursive: true })
for (const spec of components)
  await writeFile(
    output + '/components/files/' + spec.id + '.json',
    JSON.stringify(spec, null, 2) + '\n',
  )
await writeFile(output + '/market/components.json', catalog)
await writeFile(
  output + '/_headers',
  '/install.sh\n  Content-Type: text/plain; charset=utf-8\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n/market/components.json\n  Access-Control-Allow-Origin: *\n  Cache-Control: no-cache\n/market/catalog.json\n  Access-Control-Allow-Origin: *\n  Cache-Control: no-cache\n',
)
await build({
  publicDir: false,
  configFile: false,
  plugins: [tailwindcss()],
  build: {
    outDir: output + '/site',
    emptyOutDir: false,
    lib: {
      entry: resolve('src/storefront/client.ts'),
      formats: ['es'],
      fileName: () => 'market.js',
      cssFileName: 'market',
    },
  },
})
await mkdir(output + '/site', { recursive: true })
for (const file of [
  'index.html',
  'en.html',
  'privacy.html',
  'site/home.css',
  'site/capx.svg',
  'site/favicon.png',
  'site/motion.svg',
  'site/film.js',
  'site/capx-zh.mp4',
  'site/capx-en.mp4',
  'site/capx-zh.jpg',
  'site/capx-en.jpg',
]) {
  await copyFile('../../' + file, output + '/' + file)
}

await copyFile('../../site/install.sh', output + '/install.sh')
