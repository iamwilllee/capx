import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { send, receive } from '../transport.mjs';

test('真实 MCP 客户端、stdio、本机套接字与 Chrome 双向帧', { timeout: 15000 }, async (t) => {
  const home = mkdtempSync('/tmp/capx-');
  const cwd = fileURLToPath(new URL('../', import.meta.url));
  const client = new Client({ name: 'capx-test', version: '1' });
  let native;
  t.after(async () => {
    await client.close();
    native?.kill();
    rmSync(home, { recursive: true, force: true });
  });
  const preset = JSON.parse(
    readFileSync(new URL('../../../skills/capx/assets/x-reader.capx.json', import.meta.url)),
  );
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ['server.mjs'], cwd, env: { HOME: home } }),
  );
  assert.equal((await client.listTools()).tools.length, 11);
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  assert.equal((await call('get_site')).isError, true);
  assert.equal(JSON.parse((await call('validate_preset', { preset })).content[0].text).valid, true);
  assert.equal((await call('preview_preset', { preset: { ...preset, css: 'unsafe' } })).isError, true);
  native = spawn(process.execPath, ['native.mjs'], {
    cwd,
    env: { HOME: home },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  await new Promise((resolve) =>
    receive(native.stdout, (msg) => {
      if (msg.event === 'ready') return resolve();
      if (msg.event) return;
      send(native.stdin, { id: msg.id, result: msg.preset ?? msg.tool });
    }),
  );
  assert.deepEqual(JSON.parse((await call('preview_preset', { preset })).content[0].text), preset);
  assert.equal(JSON.parse((await call('undo_preview')).content[0].text), 'undo_preview');
});
