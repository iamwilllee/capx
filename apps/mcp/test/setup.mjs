// Integration check for the packed CLI. Run after pnpm capx:pack with both CLIs installed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { extensionId } from '../host.mjs';

const root = resolve(import.meta.dirname, '../../..');
const pkg = join(root, '.output/capx-cli');
const version = JSON.parse(readFileSync(join(pkg, 'package.json'))).version;
const home = mkdtempSync('/private/tmp/capx-setup-');
const env = {
  HOME: home,
  CFFIXED_USER_HOME: home,
  PATH: process.env.PATH,
  CODEX_HOME: join(home, '.codex'),
  CLAUDE_CONFIG_DIR: join(home, '.claude'),
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  npm_config_cache: join(home, '.npm'),
};
const data = join(home, 'Library/Application Support/Capx');
const manifest = join(
  home,
  'Library/Application Support/Google/Chrome/NativeMessagingHosts/com.capx.bridge.json',
);
function check(args, expected, status = 0) {
  const result = spawnSync(
    'npx',
    ['--offline', '--yes', '--package=' + join(root, '.output', 'capx-' + version + '.tgz'), 'capx', ...args],
    { env, cwd: home, encoding: 'utf8', timeout: 30000 },
  );
  const log = result.stdout + result.stderr;
  assert.equal(result.status, status, log);
  assert.match(log, expected);
}
try {
  mkdirSync(env.CODEX_HOME);
  check(['setup', '--id', 'bad'], /32 位/, 1);
  assert(!existsSync(data));
  check(['setup', '--agent', 'codex'], /MCP 握手成功/);
  assert(!existsSync(join(env.CLAUDE_CONFIG_DIR, 'skills/capx')));
  const ext = join(data, 'chrome-mv3');
  assert.equal(JSON.parse(readFileSync(join(ext, 'manifest.json'))).version, version);
  const config = readFileSync(manifest, 'utf8');
  const pulse = JSON.parse(readFileSync(manifest.replace('bridge.json', 'pulse.json')));
  assert.equal(pulse.name, 'com.capx.pulse');
  assert.equal(pulse.path, join(data, 'capx-pulse'));
  assert.deepEqual(pulse.allowed_origins, JSON.parse(config).allowed_origins);
  assert.deepEqual(JSON.parse(config).allowed_origins, ['chrome-extension://' + extensionId(ext) + '/']);
  check(['setup'], /claude Skill 和 MCP 已配置/);
  check(['setup'], /MCP 握手成功/);
  assert.equal(readFileSync(manifest, 'utf8'), config);
  const local = join(env.CODEX_HOME, 'skills/capx/SKILL.md');
  writeFileSync(local, 'custom');
  check(['setup'], /--replace-skill/, 1);
  assert.equal(readFileSync(local, 'utf8'), 'custom');
  check(['setup', '--replace-skill'], /Skill 备份/);
  const backup = readdirSync(data).find((f) => f.startsWith('codex-skill-'));
  assert.equal(readFileSync(join(data, backup, 'SKILL.md'), 'utf8'), 'custom');
  assert.equal(readFileSync(local, 'utf8'), readFileSync(join(pkg, 'skill/SKILL.md'), 'utf8'));
  renameSync(env.npm_config_cache, join(home, 'offline-cache'));
  check(['doctor'], /Chrome 尚未连接/);
  const claudeFile = join(env.CLAUDE_CONFIG_DIR, '.claude.json');
  const claude = JSON.parse(readFileSync(claudeFile));
  claude.mcpServers.capx.command = 'other';
  writeFileSync(claudeFile, JSON.stringify(claude));
  check(['setup', '--id', 'b'.repeat(32)], /已有不同的 capx MCP/, 1);
  assert.equal(readFileSync(manifest, 'utf8'), config);
  assert.equal(JSON.parse(readFileSync(claudeFile)).mcpServers.capx.command, 'other');
  console.log('PASS offline npx, Codex, Claude Code, repeat setup, custom Skill backup and MCP conflicts');
} finally {
  rmSync(home, { recursive: true, force: true });
}
