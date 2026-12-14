import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const output = resolve(root, '.output/release');
const { version } = JSON.parse(readFileSync(resolve(root, '.output/capx-cli/package.json')));
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== 'v' + version)
  throw Error('Release tag does not match Capx version ' + version);
mkdirSync(output, { recursive: true });
copyFileSync(resolve(root, '.output/capx-' + version + '.tgz'), resolve(output, 'capx.tgz'));
copyFileSync(resolve(root, 'site/install.sh'), resolve(output, 'install.sh'));
const zip = resolve(output, 'capx-chrome.zip');
const bytes = execFileSync('zip', ['-q', '-r', '-', '.'], {
  cwd: resolve(root, '.output/capx-cli/chrome-mv3'),
  maxBuffer: 10000000,
});
writeFileSync(zip, bytes);
const sums = ['capx.tgz', 'capx-chrome.zip', 'install.sh'].map((name) => {
  const hash = createHash('sha256')
    .update(readFileSync(resolve(output, name)))
    .digest('hex');
  return hash + '  ' + name + '\n';
});
writeFileSync(resolve(output, 'SHA256SUMS'), sums.join(''));
console.log('Capx v' + version, output);
