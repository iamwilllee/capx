import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, realpathSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { directory, hostName, privateDirectory } from './transport.mjs';

const hosts = join(homedir(), 'Library/Application Support/Google/Chrome/NativeMessagingHosts');
const target = join(hosts, hostName + '.json');
const path = join(directory, 'capx-native');

export const manifestPath = target;
export const pulseManifest = join(hosts, 'com.capx.pulse.json');
export const backupManifest = join(hosts, 'com.capx.backup.json');
const backupPath = join(directory, 'capx-backup');
const pulsePath = join(directory, 'capx-pulse');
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
    pulsePath,
    pulseManifest,
    backupPath,
    backupManifest,
    join(directory, 'backup.mjs'),
    join(directory, 'pulse.mjs'),
    ...['native.mjs', 'transport.mjs', 'server.mjs'].map((f) => join(directory, f)),
  ]) {
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (info && !info.isFile()) throw Error('请先检查本机服务文件 ' + file);
  }
  if (existsSync(backupManifest) && JSON.parse(readFileSync(backupManifest)).path !== backupPath)
    throw Error('已有其他备份服务配置');
  if (existsSync(pulseManifest) && JSON.parse(readFileSync(pulseManifest)).path !== pulsePath)
    throw Error('已有其他 Pulse 服务配置');
  if (existsSync(target) && JSON.parse(readFileSync(target)).path !== path)
    throw Error('已存在其他本机服务配置');
}

export function installHost(id, pulseOnly = false) {
  if (!/^[a-p]{32}$/.test(id)) throw Error('请使用 chrome://extensions 中的 32 位扩展 ID');
  checkHost();
  privateDirectory();
  mkdirSync(hosts, { recursive: true });
  const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  const node = process.env.CAPX_NODE || process.execPath;
  const codex = spawnSync('/usr/bin/which', ['codex'], { encoding: 'utf8' }).stdout?.trim();
  if (pulseOnly && !codex) throw Error('找不到 Codex CLI');
  if (
    pulseOnly &&
    (!existsSync(target) ||
      !JSON.parse(readFileSync(target)).allowed_origins.includes('chrome-extension://' + id + '/'))
  )
    throw Error('请先为当前扩展配置 Capx');
  const copy = (file) =>
    writeFileSync(join(directory, file), readFileSync(new URL(file, import.meta.url)), { mode: 0o600 });
  const register = (name, target, path, file, env = '') => {
    copy(file);
    writeFileSync(
      path,
      '#!/bin/sh\n' + env + 'exec ' + quote(node) + ' ' + quote(join(directory, file)) + ' "$@"\n',
      { mode: 0o700 },
    );
    writeFileSync(
      target,
      JSON.stringify(
        {
          name,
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
  };
  if (!pulseOnly) {
    copy('transport.mjs');
    const gh = spawnSync('/usr/bin/which', ['gh'], { encoding: 'utf8' }).stdout?.trim();
    register(
      'com.capx.backup',
      backupManifest,
      backupPath,
      'backup.mjs',
      gh ? 'export CAPX_GH=' + quote(gh) + '\n' : 'export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"\n',
    );
    register(hostName, target, path, 'native.mjs');
  }
  register(
    'com.capx.pulse',
    pulseManifest,
    pulsePath,
    'pulse.mjs',
    codex ? 'export CAPX_CODEX=' + quote(codex) + '\n' : '',
  );
  console.log('Chrome host:', pulseOnly ? pulseManifest : target, '\nExtension ID:', id);
}
