import { readFileSync, writeFileSync } from 'node:fs';
import { derive } from '../skills/capx/scripts/derive.mjs';

const asset = name => new URL('../skills/capx/assets/' + name + '.capx.json', import.meta.url);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const quiet = read(asset('x-reader'));
for (const name of ['x-gallery', 'x-pulse']) {
  const preset = derive(quiet, read(new URL('./' + name + '.derive.json', import.meta.url)));
  const output = JSON.stringify(preset, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(asset(name), 'utf8') !== output)
      throw Error(preset.name + ' 未同步，请运行 pnpm recipes:build');
  } else {
    writeFileSync(asset(name), output);
  }
}
