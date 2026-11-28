// 把单测要用的 TS 模块打成一个 ESM 文件（不依赖 WXT 运行时）。
// vite 是 WXT 自带的依赖，从 WXT 的位置解析，不额外安装。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { realpathSync } from 'node:fs';
const wxtDir = realpathSync(fileURLToPath(new URL('../../node_modules/wxt', import.meta.url)));
const fromWxt = createRequire(wxtDir + '/package.json');
const { build } = await import(pathToFileURL(fromWxt.resolve('vite')).href);
const out = fileURLToPath(new URL('../../.output/unit', import.meta.url));
await build({
  logLevel: 'error',
  configFile: false,
  build: {
    lib: { entry: fileURLToPath(new URL('./entry.ts', import.meta.url)), formats: ['es'], fileName: 'bundle' },
    outDir: out, emptyOutDir: true, minify: false,
  },
});
console.log(out + '/bundle.js');
