import { readFileSync, writeFileSync } from 'node:fs';
import { derive } from '../skills/capx/scripts/derive.mjs';

const asset = name => new URL('../skills/capx/assets/' + name + '.capx.json', import.meta.url);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const quiet = read(asset('x-reader'));
const muse = derive(quiet, read(new URL('./x-gallery.derive.json', import.meta.url)));
const output = JSON.stringify(muse, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(asset('x-gallery'), 'utf8') !== output)
    throw Error('X Muse 未同步，请运行 pnpm recipes:build');
} else {
  writeFileSync(asset('x-gallery'), output);
}
