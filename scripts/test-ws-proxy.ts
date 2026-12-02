/**
 * test-ws-proxy.ts — Integration test: WebSocket proxy → TCP (mock Videohub)
 *
 * Tests that the WS proxy correctly:
 *  1. Accepts a WS connection
 *  2. Opens a TCP connection to 127.0.0.1:9990
 *  3. Streams the PROTOCOL PREAMBLE back to the WS client
 */
import WebSocket from 'ws';

const PROXY_URL = 'ws://127.0.0.1:3001';
const TIMEOUT_MS = 10_000;

async function runTest(): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Test timed out after 10s'));
    }, TIMEOUT_MS);

    const ws = new WebSocket(PROXY_URL);
    const chunks: string[] = [];
    let gotConnected = false;
    let gotPreamble = false;

    ws.on('open', () => {
      console.log('[test] WS connected to proxy');
      ws.send(JSON.stringify({ cmd: 'connect', host: '127.0.0.1', port: 9990 }));
    });

    ws.on('message', (data: Buffer) => {
      const text = data.toString('utf8');

      if (text.startsWith('{')) {
        try {
          const msg = JSON.parse(text) as { cmd: string };
          if (msg.cmd === 'connected') {
            gotConnected = true;
            console.log('[test] ✅ Proxy confirmed TCP connection to 127.0.0.1:9990');
            return;
          }
          if (msg.cmd === 'error') {
            clearTimeout(timer);
            reject(new Error(`[test] ❌ Proxy error: ${(msg as any).message}`));
            return;
          }
        } catch {}
      }

      chunks.push(text);
      const full = chunks.join('');
      if (full.includes('PROTOCOL PREAMBLE:')) {
        gotPreamble = true;
        console.log('[test] ✅ Received PROTOCOL PREAMBLE from mock Videohub via proxy');
      }
      if (full.includes('END PRELUDE:')) {
        console.log('[test] ✅ Received full prelude — connection verified!');
        clearTimeout(timer);
        ws.close(1000, 'test complete');
        resolve();
      }
    });

    ws.on('close', (code, reason) => {
      if (!gotPreamble) {
        clearTimeout(timer);
        reject(new Error(`[test] WS closed before prelude (${code} ${reason.toString()})`));
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`[test] WS error: ${err.message}`));
    });
  });
}

runTest()
  .then(() => {
    console.log('\n[test] ✅ All assertions passed — WS proxy bridge is working!');
    process.exit(0);
  })
  .catch((err) => {
    console.error(`\n[test] ❌ FAILED: ${err.message}`);
    process.exit(1);
  });
