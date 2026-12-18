import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';
import { chmodSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, process.argv[2] === 'pack' ? '.output/capx-cli' : '.output/capx-dev');
const extension = join(root, 'apps/extension/.output/chrome-mv3');
const args = process.argv.slice(2);
const pack = args[0] === 'pack';
const localExtension =
  args[0] === 'setup' &&
  !args.includes('--help') &&
  !args.some(
    (a) =>
      a === '--id' || a.startsWith('--id=') || a === '--extension-dir' || a.startsWith('--extension-dir='),
  );
if (pack || localExtension) {
  execFileSync('pnpm', ['ext:build'], { cwd: root, stdio: 'inherit' });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Each entry is self-contained. Chrome and MCP must survive eviction of the npx cache.
for (const file of ['cli.mjs', 'server.mjs']) {
  await build({
    input: join(import.meta.dirname, file),
    platform: 'node',
    transform: {
      define: { CAPX_REPO_SERVER: JSON.stringify(pack ? null : join(import.meta.dirname, 'server.mjs')) },
    },
    output: { file: join(out, file), format: 'esm', codeSplitting: false, minify: true },
  });
}
chmodSync(join(out, 'cli.mjs'), 0o755);
for (const file of ['native.mjs', 'transport.mjs', 'pulse.mjs', 'backup.mjs']) cpSync(join(import.meta.dirname, file), join(out, file));
cpSync(join(root, 'skills/capx'), join(out, 'skill'), { recursive: true });
if (pack) {
  cpSync(join(root,'site/install.sh'),join(out,'install.sh'));
  cpSync(extension, join(out, 'chrome-mv3'), { recursive: true });
  const { version } = JSON.parse(readFileSync(join(extension, 'manifest.json')));
  writeFileSync(
    join(out, 'package.json'),
    JSON.stringify(
      {
        name: 'capx',
        version,
        type: 'module',
        bin: { capx: './cli.mjs' },
        engines: { node: '>=22.18' },
        description: 'Set up the Capx Chrome extension, recipe skill and local MCP bridge on macOS',
        repository: 'github:iamwilllee/capx',
      },
      null,
      2,
    ),
  );
  execFileSync('npm', ['pack', '--pack-destination', join(root, '.output')], { cwd: out, stdio: 'inherit' });
} else {
  if (localExtension) args.push('--extension-dir', extension);
  process.argv = [process.execPath, join(out, 'cli.mjs'), ...args];
  await import(pathToFileURL(join(out, 'cli.mjs')));
}
