import { homedir, endianness } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, lstatSync } from 'node:fs';

export const directory = join(homedir(), 'Library/Application Support/Capx');
export const socketPath = join(directory, 'bridge.sock');
export const hostName = 'com.capx.bridge';
export function privateDirectory() {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || info.mode & 0o077)
    throw Error('Capx 目录必须为当前用户独占 (0700)');
  if (Buffer.byteLength(socketPath) > 102) throw Error('Capx 套接字路径过长');
}

// Chrome Native Messaging and the local socket share the same bounded framing.
const LE = endianness() === 'LE';
const maxBytes = 65536;
export function send(stream, message) {
  const payload = Buffer.from(JSON.stringify(message));
  if (payload.length > maxBytes) throw Error('消息超过 64 KiB');
  const header = Buffer.alloc(4);
  if (LE) header.writeUInt32LE(payload.length);
  else header.writeUInt32BE(payload.length);
  stream.write(Buffer.concat([header, payload]));
}
export function receive(stream, onMessage) {
  let pending = Buffer.alloc(0);
  stream.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    try {
      while (pending.length >= 4) {
        const n = LE ? pending.readUInt32LE() : pending.readUInt32BE();
        if (!n || n > maxBytes) throw Error('无效的消息长度');
        if (pending.length < 4 + n) return;
        const message = JSON.parse(pending.toString('utf8', 4, 4 + n));
        pending = pending.subarray(4 + n);
        onMessage(message);
      }
    } catch (err) {
      stream.destroy(err);
    }
  });
}
