import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  readlinkSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { directory, privateDirectory } from './transport.mjs';
import { manifestPath, pulseManifest, backupManifest } from './host.mjs';

const runtime = join(directory, 'cli');
const link = join(homedir(), '.local/bin/capx');
const target = join(runtime, 'cli.mjs');
const receipt = join(directory, 'installation.json');
const info = (path) => lstatSync(path, { throwIfNoEntry: false });
const ownLink = () => info(link)?.isSymbolicLink() && readlinkSync(link) === target;
const digest = (file) =>
  info(file)?.isFile() && createHash('sha256').update(readFileSync(file)).digest('hex');
const files = [
  manifestPath,
  ...['native.mjs', 'transport.mjs', 'capx-native', 'server.mjs'].map((f) => join(directory, f)),
  pulseManifest, join(directory, 'capx-pulse'), join(directory, 'pulse.mjs'),
  backupManifest, join(directory, 'capx-backup'), join(directory, 'backup.mjs'),
];

export function installation() {
  if (!info(receipt)) return null;
  if (!info(receipt).isFile()) throw Error('请检查 ' + receipt);
  const state = JSON.parse(readFileSync(receipt, 'utf8'));
  if (state.format !== 1) throw Error('无法识别 Capx 安装记录');
  return state;
}

export function preflight(state) {
  if (info(link) && !ownLink()) throw Error('已有其他命令，未覆盖 ' + link);
  if (info(runtime) && (!info(runtime).isDirectory() || !state)) throw Error('请先检查 ' + runtime);
  return files.map((file, i) => (state && i < state.files.length ? state.files[i] : !info(file)));
}

export function persist(state, owned, plans, values) {
  const stage = mkdtempSync(join(directory, '.new-'));
  const old = join(stage, 'old');
  const next = join(stage, 'cli');
  mkdirSync(dirname(link), { recursive: true });
  cpSync(import.meta.dirname, next, { recursive: true });
  const agents = state?.agents || {};
  for (const item of plans) {
    agents[item.agent] = {
      mcp: !item.entry || !!agents[item.agent]?.mcp,
      skill: item.current !== item.expected || !!agents[item.agent]?.skill,
      dest: item.dest,
    };
  }
  const record = {
    format: 1,
    node: process.execPath,
    agents,
    files: files.map((f, i) => (owned[i] ? digest(f) : null)),
    id: values.id || null,
    extension: !values.id || !!state?.extension,
  };
  if (existsSync(runtime)) renameSync(runtime, old);
  try {
    renameSync(next, runtime);
    if (!ownLink()) symlinkSync(target, link);
    writeFileSync(receipt, JSON.stringify(record, null, 2), { mode: 0o600 });
  } catch (error) {
    if (existsSync(runtime)) renameSync(runtime, next);
    if (existsSync(old)) renameSync(old, runtime);
    throw error;
  }
  rmSync(stage, { recursive: true, force: true });
  console.log('Capx CLI', link);
  if (!process.env.PATH?.split(':').includes(dirname(link)))
    console.log('请将这一行加入终端配置并重新打开终端\nexport PATH="$HOME/.local/bin:$PATH"');
}

export function maintain(action, state, { config, run, base, fingerprint }) {
  if (!state || import.meta.dirname !== runtime) throw Error('请使用官网安装的 ~/.local/bin/capx');
  privateDirectory();
  const agents = Object.keys(state.agents);
  if (action === 'update') {
    const args = agents.length === 1 ? ['--agent', agents[0]] : [];
    if (state.id) args.push('--id', state.id);
    const result = spawnSync('/bin/bash', [join(runtime, 'install.sh'), ...args], { stdio: 'inherit' });
    if (result.status !== 0) throw Error('更新未完成');
    return;
  }
  // Remove only registrations created here and still pointing at this installation.
  for (const agent of agents) {
    if (!Object.hasOwn(base, agent)) throw Error('未知客户端');
    const saved = state.agents[agent];
    if (!saved.mcp) continue;
    const entry = config(agent);
    if (!entry) continue;
    if (
      entry.args?.length !== 1 ||
      entry.args[0] !== join(directory, 'server.mjs') ||
      entry.command !== state.node
    )
      throw Error(agent + ' 的 MCP 注册已更改，停止卸载');
    const args = agent === 'claude' ? ['--scope', 'user'] : [];
    if (run(agent, ['mcp', 'remove', ...args, 'capx']).status !== 0) throw Error(agent + ' MCP 移除失败');
  }
  for (const agent of agents) {
    const { dest, skill } = state.agents[agent];
    const marker = join(directory, agent + '-skill.sha256');
    if (!skill || ![join(base[agent], 'skills/capx'), join(homedir(), '.agents/skills/capx')].includes(dest))
      continue;
    if (
      info(dest)?.isDirectory() &&
      info(marker)?.isFile() &&
      fingerprint(dest) === readFileSync(marker, 'utf8')
    ) {
      rmSync(dest, { recursive: true });
      rmSync(marker);
    } else if (info(dest)) console.log('保留已修改的 Skill', dest);
  }
  files.forEach((file, i) => {
    if (state.files[i] && digest(file) === state.files[i]) rmSync(file);
  });
  if (ownLink()) rmSync(link);
  rmSync(receipt);
  rmSync(runtime, { recursive: true });
  console.log('已卸载 Capx CLI。已保留备份和 Chrome 扩展目录，请在 Chrome 中自行移除扩展。');
}
