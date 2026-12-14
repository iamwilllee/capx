import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, realpathSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { directory, hostName, privateDirectory } from './transport.mjs';

const hosts = join(homedir(), 'Library/Application Support/Google/Chrome/NativeMessagingHosts');
const target = join(hosts, hostName + '.json');
const path = join(directory, 'capx-native');

export const manifestPath = target;
export function extensionId(extension) {
  return createHash('sha256')
    .update(realpathSync(extension))
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

export function checkHost() {
  if (process.platform !== 'darwin') throw Error('当前安装程序只支持 macOS Google Chrome');
  for (const file of [
    target,
    path,
    ...['native.mjs', 'transport.mjs', 'server.mjs'].map((f) => join(directory, f)),
  ]) {
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (info && !info.isFile()) throw Error('请先检查本机服务文件 ' + file);
  }
  if (existsSync(target) && JSON.parse(readFileSync(target)).path !== path)
    throw Error('已存在其他本机服务配置');
}

export function installHost(id) {
  if (!/^[a-p]{32}$/.test(id)) throw Error('请使用 chrome://extensions 中的 32 位扩展 ID');
  checkHost();
  privateDirectory();
  mkdirSync(hosts, { recursive: true });
  const native = join(directory, 'native.mjs');
  const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  const node = process.env.CAPX_NODE || process.execPath;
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
}
