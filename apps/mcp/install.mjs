import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { directory, hostName, privateDirectory } from './transport.mjs';

if (process.platform !== 'darwin') throw Error('当前安装程序只支持 macOS Google Chrome');
const extension = process.argv[2]
  ? null
  : realpathSync(fileURLToPath(new URL('../extension/.output/chrome-mv3', import.meta.url)));
const id =
  process.argv[2] ??
  createHash('sha256')
    .update(extension)
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
if (!/^[a-p]{32}$/.test(id)) throw Error('请使用 chrome://extensions 中的 32 位扩展 ID');
privateDirectory();
const hosts = join(homedir(), 'Library/Application Support/Google/Chrome/NativeMessagingHosts');
mkdirSync(hosts, { recursive: true });
const target = join(hosts, hostName + '.json');
const path = join(directory, 'capx-native');
const native = join(directory, 'native.mjs');
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
const node = process.env.CAPX_NODE || process.execPath;
if (existsSync(target) && JSON.parse(readFileSync(target)).path !== path) throw Error('已存在其他本机服务配置');
for (const file of ['native.mjs', 'transport.mjs'])
  writeFileSync(join(directory, file), readFileSync(new URL(file, import.meta.url)), { mode: 0o600 });
writeFileSync(path, '#!/bin/sh\nexec ' + quote(node) + ' ' + quote(native) + ' "$@"\n', { mode: 0o700 });
writeFileSync(
  target,
  JSON.stringify(
    {
      name: hostName,
      description: 'Capx local bridge',
      path,
      type: 'stdio',
      allowed_origins: ['chrome-extension://' + id + '/'],
    },
    null,
    2,
  ) + '\n',
  { mode: 0o600 },
);
console.log('Chrome host:', target, '\nExtension ID:', id);
