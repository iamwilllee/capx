// A separate native host. No page, MCP or Codex transport has access to this port.
import { spawn } from 'node:child_process';
import { receive, send } from './transport.mjs';

const file = 'backups/capx-v1.json';
const limit = 10 * 1024 * 1024;
function api(path, body, raw = false) {
  return new Promise((resolve, reject) => {
    const args = ['api', '--hostname', 'github.com', path];
    if (body) args.push('--method', 'PUT', '--input', '-');
    if (raw) args.push('-H', 'Accept: application/vnd.github.raw+json');
    const child = spawn(process.env.CAPX_GH || 'gh', args, {
      timeout: 60000,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks = [];
    let size = 0;
    child.stdout.on('data', (buf) => {
      size += buf.length;
      if (size > limit) child.kill();
      else chunks.push(buf);
    });
    child.stdin.on('error', () => {});
    child.on('error', () => reject(Error('找不到 GitHub CLI，请安装 gh 并运行 gh auth login')));
    child.on('close', (code) => {
      if (size > limit) return reject(Error('备份过大'));
      const data = Buffer.concat(chunks).toString();
      if (code !== 0) return reject(Error('GitHub 请求失败，请检查 gh 登录、网络和仓库权限'));
      try {
        resolve(raw ? data : JSON.parse(data));
      } catch {
        reject(Error('GitHub 返回异常'));
      }
    });
    child.stdin.end(body ? JSON.stringify(body) : undefined);
  });
}
let data = '';
let busy = false;
async function processRequest({ action, repo, sha, text }) {
  if (!/^[a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$/.test(repo)) throw Error('请输入 owner/repo');
  const root = 'repos/' + repo;
  const info = await api(root);
  if (
    info.private !== true ||
    info.visibility !== 'private' ||
    info.full_name.toLowerCase() !== repo.toLowerCase() ||
    !info.permissions?.push
  )
    throw Error('只支持有写入权限的私有仓库');
  if (action === 'check') return { repo: info.full_name };
  const path = root + '/contents/' + file;
  if (action === 'history') {
    const items = await api(root + '/commits?path=' + file + '&per_page=30');
    return { items: items.map(({ sha, commit }) => ({ sha, at: commit.committer.date })) };
  }
  if (action === 'read' && /^[a-f0-9]{40}$/.test(sha)) {
    const result = await api(path + '?ref=' + sha, null, true);
    for (let i = 0; i < result.length; i += 8000) send(process.stdout, { chunk: result.slice(i, i + 8000) });
    return { done: true };
  }
  if (action === 'write' && text && Buffer.byteLength(text) <= limit && JSON.parse(text).version === 1) {
    const items = await api(root + '/commits?path=' + file + '&per_page=1');
    const current = items.length ? await api(path) : null;
    const content = Buffer.from(text).toString('base64');
    const saved = await api(path, { message: 'Capx personal backup', content, sha: current?.sha });
    return { sha: saved.commit.sha };
  }
  throw Error('无效的备份请求');
}
process.stdin.on('error', () => process.exit(1));
process.stdout.on('error', () => process.exit(1));
receive(process.stdin, (msg) => {
  if (busy) return;
  if (typeof msg.chunk === 'string' && data.length + msg.chunk.length <= limit) {
    data += msg.chunk;
    return;
  }
  busy = true;
  processRequest({ ...msg, text: data }).then(
    (reply) => send(process.stdout, reply),
    (err) =>
      send(process.stdout, {
        error: err instanceof SyntaxError ? '备份格式错误' : err.message.slice(0, 120),
      }),
  );
});
