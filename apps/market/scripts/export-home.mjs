import { createServer } from 'vite'
import { resolve } from 'node:path'
import { writeFile, copyFile, mkdir, rm } from 'node:fs/promises'
import { format } from 'prettier'
import brand from '../src/config/brand.json' with { type: 'json' }

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': resolve('src') } },
  esbuild: { jsx: 'automatic' },
})
try {
  const { renderHome } = await server.ssrLoadModule('/src/home.tsx')
  for (const lang of ['zh', 'en']) {
    const html = await format(renderHome(lang), { parser: 'html', printWidth: 110 })
    await writeFile(lang === 'zh' ? '../../index.html' : '../../en.html', html)
  }
  await copyFile('public' + brand.favicon.href, '../../site/favicon.png')
} finally {
  await server.close()
}

// Only these public assets belong on the static Worker.
const output = resolve('../../.output/home')
await rm(output, { recursive: true, force: true })
await mkdir(output + '/site', { recursive: true })
for (const file of [
  'index.html',
  'en.html',
  'privacy.html',
  'site/home.css',
  'site/capx.svg',
  'site/favicon.png',
  'site/lake.svg',
]) {
  await copyFile('../../' + file, output + '/' + file)
}
