#!/usr/bin/env tsx
import * as net from 'node:net';
import * as fs from 'node:fs';
import * as path from 'node:path';

const targetHost = process.argv[2];
if (!targetHost) {
  console.error('Usage: pnpm probe <videohub-ip> [port]');
  process.exit(1);
}
const targetPort = parseInt(process.argv[3] || '9990', 10);
const timeoutMs = 5000;

console.log(`[probe] Connecting to Videohub at ${targetHost}:${targetPort}...`);

const socket = new net.Socket();
let buffer = '';
let preludeReceived = false;

const outputDir = path.resolve(process.cwd(), 'scripts/dumps');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

socket.setTimeout(timeoutMs);

socket.connect(targetPort, targetHost, () => {
  console.log(`[probe] Connected! Waiting for prelude...`);
});

socket.on('data', (chunk) => {
  const text = chunk.toString('utf8');
  buffer += text;
  process.stdout.write(text);

  if (buffer.includes('END PRELUDE:\n\n') || buffer.includes('END PRELUDE:\r\n\r\n')) {
    preludeReceived = true;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dumpFile = path.join(outputDir, `dump-${targetHost}-${timestamp}.txt`);
    fs.writeFileSync(dumpFile, buffer, 'utf8');
    console.log(`\n[probe] Prelude complete! Saved dump to: ${dumpFile}`);

    // Send a PING to verify live interaction
    console.log(`[probe] Sending PING:...`);
    socket.write('PING:\n\n');
  } else if (preludeReceived && (text.includes('ACK\n\n') || text.includes('ACK\r\n\r\n'))) {
    console.log(`[probe] Received ACK for PING. Verification successful!`);
    socket.end();
  }
});

socket.on('timeout', () => {
  console.error(`[probe] Connection timed out after ${timeoutMs}ms.`);
  socket.destroy();
  process.exit(1);
});

socket.on('error', (err) => {
  console.error(`[probe] Socket error:`, err.message);
  process.exit(1);
});

socket.on('close', () => {
  console.log(`[probe] Connection closed.`);
});
