#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { directory, privateDirectory, socketPath } from './transport.mjs';
import { checkHost, extensionId, installHost, manifestPath, pulseManifest, backupManifest } from './host.mjs';

import { installation, persist, preflight, maintain } from './lifecycle.mjs';

const home = homedir();
const node = process.execPath;
const server = join(directory, 'server.mjs');
const skill = join(import.meta.dirname, 'skill');
const base = {
  codex: process.env.CODEX_HOME || join(home, '.codex'),
  claude: process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'),
};
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const run = (cmd, args) => spawnSync(cmd, args, { cwd: home, encoding: 'utf8', timeout: 15000 });
const present = (path) => lstatSync(path, { throwIfNoEntry: false });
const same = (a, b) => present(a)?.isFile() && readFileSync(a).equals(readFileSync(b));

function config(agent) {
  if (agent === 'claude') {
    const file = join(process.env.CLAUDE_CONFIG_DIR || home, '.claude.json');
    return existsSync(file) ? json(file).mcpServers?.capx : undefined;
  }
  const result = run('codex', ['mcp', 'get', 'capx', '--json']);
  if (result.status === 0) {
    const entry = JSON.parse(result.stdout);
    if (entry.enabled === false) throw Error('请先在 Codex 中启用 capx MCP');
    return entry.transport;
  }
  if (!result.stderr?.includes("No MCP server named 'capx'")) throw Error('无法读取 Codex MCP 配置');
}

function fingerprint(path) {
  const hash = createHash('sha256');
  for (const file of readdirSync(path, { recursive: true }).sort()) {
    const src = join(path, file);
    const stat = lstatSync(src);
    if (stat.isDirectory()) continue;
    if (!stat.isFile()) throw Error('Skill 包含链接或特殊文件，请先检查 ' + src);
    hash.update(JSON.stringify([file, stat.size])).update(readFileSync(src));
  }
  return hash.digest('hex');
}

function plan(agent, replace) {
  const entry = config(agent);
  const knownServer =
    entry?.args?.length === 1 &&
    (entry.args[0] === server || (CAPX_REPO_SERVER && entry.args[0] === CAPX_REPO_SERVER));
  const sameNode =
    entry?.command &&
    isAbsolute(entry.command) &&
    existsSync(entry.command) &&
    realpathSync(entry.command) === realpathSync(node);
  if (entry && (!sameNode || !knownServer))
    throw Error(agent + ' 已有不同的 capx MCP。请检查后手动移除旧注册，再运行 setup。');
  let dest = join(base[agent], 'skills/capx');
  const universal = join(home, '.agents/skills/capx');
  if (agent === 'codex' && present(universal)) {
    if (present(dest) && realpathSync(dest) !== realpathSync(universal))
      throw Error('检测到两份 Codex Skill，请先整理 ' + dest + ' 与 ' + universal);
    dest = universal;
  }
  const marker = join(directory, agent + '-skill.sha256');
  if (present(marker) && !present(marker).isFile()) throw Error('请检查 ' + marker);
  const old = present(dest);
  if (old && !old.isDirectory()) throw Error('请先检查 Skill 路径或符号链接 ' + dest);
  const current = old && fingerprint(dest);
  const expected = fingerprint(skill);
  const managed = existsSync(marker) && readFileSync(marker, 'utf8') === current;
  if (old && current !== expected && !managed && !replace)
    throw Error(dest + ' 已存在不同内容。确认需要备份并更新时加 --replace-skill');
  return { agent, entry, dest, marker, current, expected, managed };
}

function configure({ agent, entry, dest, marker, current, expected, managed }) {
  if (current !== expected) {
    mkdirSync(dirname(dest), { recursive: true });
    const stage = mkdtempSync(join(dirname(dest), '.capx-'));
    const backup = join(directory, agent + '-skill-' + Date.now());
    try {
      cpSync(skill, stage, { recursive: true });
      if (current) {
        renameSync(dest, backup);
        console.log('Skill 备份', backup);
      }
      renameSync(stage, dest);
    } catch (error) {
      if (current && !existsSync(dest) && existsSync(backup)) renameSync(backup, dest);
      throw error;
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  if (managed || current !== expected) writeFileSync(marker, expected);
  if (!entry) {
    const scope = agent === 'claude' ? ['--scope', 'user'] : [];
    const result = run(agent, ['mcp', 'add', ...scope, 'capx', '--', node, server]);
    if (result.status !== 0) throw Error(agent + ' MCP 注册失败，请检查 CLI 权限后重新运行 setup');
  }
}

async function probe(path) {
  const client = new Client({ name: 'capx-doctor', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ command: node, args: [path], env: { HOME: home } }), {
      timeout: 5000,
    });
    const tools = await client.listTools({}, { timeout: 5000 });
    if (!tools.tools.some((t) => t.name === 'get_site')) throw Error('缺少 get_site');
    console.log('MCP 握手成功');
    if (existsSync(socketPath)) {
      const reply = await client.callTool({ name: 'get_site', arguments: {} }, undefined, { timeout: 10000 });
      const text = reply.content[0]?.text;
      if (!reply.isError && JSON.parse(text).connected) {
        console.log('Chrome 已连接', JSON.parse(text).host);
        return;
      }
      if (reply.isError && text.includes('另一个 Agent')) {
        console.log('浏览器连接正由其他 Agent 使用，未打断会话');
        return;
      }
    }
    console.log('Chrome 尚未连接。打开 HTTPS 网站，在 Capx 中启用本站，在「设置」中点击「连接我的 Agent」。');
  } finally {
    await client.close();
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      agent: { type: 'string' },
      id: { type: 'string' },
      'extension-dir': { type: 'string' },
      'replace-skill': { type: 'boolean' },
      help: { type: 'boolean' },
      install: { type: 'boolean' },
    },
  });
  const [action] = positionals;
  if (values.help || !action) {
    console.log(
      'capx setup [--agent codex|claude] [--id Chrome扩展ID] [--replace-skill]\ncapx doctor [--agent codex|claude]\ncapx update\ncapx uninstall\n默认配置检测到的 Codex 和 Claude Code。仅支持 macOS Google Chrome 和 Node 22.18+。',
    );
    return;
  }
  const state = installation();
  if (['update', 'uninstall'].includes(action) && positionals.length === 1 && !Object.keys(values).length)
    return maintain(action, state, { config, run, base, fingerprint });
  if (positionals.length !== 1 || !['setup', 'doctor'].includes(action))
    throw Error('请使用 setup 或 doctor');
  if (process.platform !== 'darwin') throw Error('当前仅支持 macOS Google Chrome');
  if (values.agent !== undefined && !Object.hasOwn(base, values.agent))
    throw Error('--agent 仅支持 codex 或 claude');
  const setup = action === 'setup';
  if (
    values.install &&
    (!setup || values['extension-dir'] || !existsSync(join(import.meta.dirname, 'install.sh')))
  )
    throw Error('请使用官网安装脚本');
  if (!setup && (values.id || values['extension-dir'] || values['replace-skill']))
    throw Error('doctor 仅支持 --agent');
  if (values.id && values['extension-dir']) throw Error('--id 和 --extension-dir 请只选一个');
  if (values.id !== undefined && !/^[a-p]{32}$/.test(values.id)) throw Error('请提供 32 位 Chrome 扩展 ID');
  const requested = values.agent ? [values.agent] : state ? Object.keys(state.agents) : Object.keys(base);
  if (requested.some((a) => !Object.hasOwn(base, a))) throw Error('未知客户端');
  const agents = requested.filter((a) => run(a, ['--version']).status === 0);
  if (state && requested.length !== agents.length) throw Error('请检查已配置的 Agent CLI 是否可用');
  if (!agents.length) throw Error('未检测到可用的 Agent CLI，请安装 Codex CLI 或 Claude Code');
  console.log('检测到', agents.join('、'));
  const plans = agents.map((a) => plan(a, setup && values['replace-skill']));
  const owned = values.install && preflight(state);
  if (setup) {
    const ext = values['extension-dir'] || join(directory, 'chrome-mv3');
    if (present(ext) && !present(ext).isDirectory() && !values.id) throw Error('请检查扩展目录 ' + ext);
    const existing = existsSync(manifestPath) && json(manifestPath).allowed_origins?.[0];
    if (
      existing &&
      !values.id &&
      (!existsSync(ext) || existing !== 'chrome-extension://' + extensionId(ext) + '/')
    )
      throw Error('检测到已注册的扩展，请用 --id 明确指定 chrome://extensions 中的实际 ID');
    checkHost();
    privateDirectory();
    if (!values.id && !values['extension-dir']) {
      cpSync(join(import.meta.dirname, 'chrome-mv3'), ext, { recursive: true });
    }
    const id = values.id || extensionId(ext);
    installHost(id);
    cpSync(join(import.meta.dirname, 'server.mjs'), server);
    for (const item of plans) configure(item);
    if (!values.id) console.log('请在 chrome://extensions 打开开发者模式，加载或重新加载', ext);
  }
  const manifest = existsSync(manifestPath) && json(manifestPath);
  const backup = existsSync(backupManifest) && json(backupManifest);
  const pulse = existsSync(pulseManifest) && json(pulseManifest);
  if (
    !manifest ||
    manifest.path !== join(directory, 'capx-native') ||
    !present(manifest.path)?.isFile() ||
    !(present(manifest.path).mode & 0o100) ||
    manifest.name !== 'com.capx.bridge' ||
    manifest.type !== 'stdio' ||
    manifest.allowed_origins?.length !== 1 ||
    backup?.name !== 'com.capx.backup' ||
    backup.type !== 'stdio' ||
    backup.path !== join(directory, 'capx-backup') ||
    !present(backup.path)?.isFile() ||
    !(present(backup.path).mode & 0o100) ||
    backup.allowed_origins?.length !== 1 ||
    backup.allowed_origins[0] !== manifest.allowed_origins[0] ||
    pulse?.name !== 'com.capx.pulse' ||
    pulse.type !== 'stdio' ||
    pulse.path !== join(directory, 'capx-pulse') ||
    !present(pulse.path)?.isFile() ||
    !(present(pulse.path).mode & 0o100) ||
    pulse.allowed_origins?.length !== 1 ||
    pulse.allowed_origins[0] !== manifest.allowed_origins[0] ||
    !/^chrome-extension:\/\/[a-p]{32}\/$/.test(manifest.allowed_origins?.[0]) ||
    !['server.mjs', 'native.mjs', 'transport.mjs', 'pulse.mjs', 'backup.mjs'].every((f) =>
      same(join(directory, f), join(import.meta.dirname, f)),
    )
  )
    throw Error('本机服务缺失或版本不一致，请运行 setup');
  const paths = new Set();
  for (const agent of agents) {
    const item = plan(agent, false);
    if (!item.entry || !item.current) throw Error(agent + ' 配置不完整，请运行 setup');
    if (item.current !== item.expected) throw Error(agent + ' Skill 需要更新，请运行 setup');
    paths.add(item.entry.args[0]);
    console.log(agent, 'Skill 和 MCP 已配置', item.entry.args[0]);
  }
  for (const path of paths) await probe(path);
  if (values.install) persist(state, owned, plans, values);
  if (setup) console.log('请打开新的 Agent 会话。');
}

main().catch((e) => {
  console.error('Capx:', e.message);
  process.exitCode = 1;
});
