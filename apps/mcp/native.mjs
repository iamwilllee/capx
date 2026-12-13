import net from 'node:net';
import { lstatSync, unlinkSync } from 'node:fs';
import { privateDirectory, receive, send, socketPath } from './transport.mjs';

privateDirectory();
process.umask(0o077);
let client;
let sequence = 0;
let pending;
const server = net.createServer((socket) => {
  socket.on('error', () => socket.destroy());
  if (client) {
    send(socket, { error: '另一个 Agent 已连接' });
    socket.end();
    return;
  }
  client = socket;
  receive(socket, ({ tool, preset }) => {
    if (pending || typeof tool !== 'string') return socket.destroy();
    pending = ++sequence;
    send(process.stdout, { id: pending, tool, preset });
  });
  socket.on('close', () => {
    client = null;
    pending = null;
    send(process.stdout, { event: 'client_closed' });
  });
});
receive(process.stdin, (message) => {
  if (client && pending && message.id === pending) {
    pending = null;
    send(client, message);
  }
});
function exit() {
  server.close();
  client?.destroy();
  process.exit(0);
}
process.stdin.on('end', exit).on('error', exit);
process.stdout.on('error', exit);
process.on('SIGTERM', exit);
server.once('listening', () => send(process.stdout, { event: 'ready' }));
server.once('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  // Only remove an abandoned socket, never a running bridge or a regular file.
  const old = lstatSync(socketPath);
  if (!old.isSocket()) throw err;
  const probe = net.connect(socketPath, () => process.exit(1));
  probe.once('error', (e) => {
    if (e.code !== 'ECONNREFUSED' || old.ino !== lstatSync(socketPath).ino) throw e;
    unlinkSync(socketPath);
    server.listen(socketPath);
  });
});
server.listen(socketPath);
