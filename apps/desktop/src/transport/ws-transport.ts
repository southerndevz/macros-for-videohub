import type { Transport } from '@videohub/hub-core';

/** Talks to the Videohub through the server's WebSocket bridge (server/bridge.ts). */

// The bridge sits next to the page, so it also works behind a proxy path like /vhmacros/.
const BRIDGE_URL = (() => {
  const loc = globalThis.location;
  if (!loc?.host) return 'ws://127.0.0.1:3000/bridge';
  const url = new URL('bridge', loc.href);
  url.protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  url.hash = url.search = '';
  return url.href;
})();
const CONNECT_TIMEOUT_MS = 8_000;

export class WsTransport implements Transport {
  private ws: WebSocket | null = null;
  private dataCallbacks: ((data: string) => void)[] = [];
  private closeCallbacks: ((hadError: boolean) => void)[] = [];
  private errorCallbacks: ((err: Error) => void)[] = [];

  // ── Transport interface ───────────────────────────────────────────────────

  onData(cb: (data: string) => void): void {
    this.dataCallbacks.push(cb);
  }

  onClose(cb: (hadError: boolean) => void): void {
    this.closeCallbacks.push(cb);
  }

  onError(cb: (err: Error) => void): void {
    this.errorCallbacks.push(cb);
  }

  /** Open the proxy WebSocket and instruct it to open a TCP socket to host:port */
  connect(host: string, port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(BRIDGE_URL);
      this.ws = ws;
      let resolved = false;

      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          ws.close();
          reject(new Error(`WsTransport: proxy handshake timed out after ${CONNECT_TIMEOUT_MS}ms`));
        }
      }, CONNECT_TIMEOUT_MS);

      ws.addEventListener('open', () => {
        // Send the connect handshake to the proxy
        ws.send(JSON.stringify({ cmd: 'connect', host, port }));
      });

      ws.addEventListener('message', (event: MessageEvent) => {
        const text = typeof event.data === 'string' ? event.data : '';

        // Control frames are always JSON objects starting with '{'
        if (text.startsWith('{')) {
          let msg: { cmd: string; message?: string } | null = null;
          try {
            msg = JSON.parse(text) as { cmd: string; message?: string };
          } catch {
            // Not valid JSON — treat as protocol data below
          }

          if (msg) {
            if (msg.cmd === 'connected') {
              clearTimeout(timer);
              resolved = true;
              resolve();
              return;
            }
            if (msg.cmd === 'error') {
              clearTimeout(timer);
              const err = new Error(`WsTransport proxy: ${msg.message ?? 'unknown error'}`);
              if (!resolved) {
                resolved = true;
                reject(err);
              } else {
                for (const cb of this.errorCallbacks) cb(err);
              }
              ws.close();
              return;
            }
          }
        }

        // Raw Videohub protocol data — forward to HubSession
        for (const cb of this.dataCallbacks) cb(text);
      });

      ws.addEventListener('close', (event: CloseEvent) => {
        clearTimeout(timer);
        const hadError = event.code !== 1000 && event.code !== 1001;
        if (!resolved) {
          resolved = true;
          reject(
            new Error(
              `WsTransport: WebSocket closed before handshake complete (code ${event.code})`,
            ),
          );
        }
        for (const cb of this.closeCallbacks) cb(hadError);
      });

      ws.addEventListener('error', () => {
        // Browser WebSocket ErrorEvent contains minimal info; we synthesize a useful message
        const err = new Error(
          'Could not reach the Videohub bridge. Is the server running?',
        );
        clearTimeout(timer);
        if (!resolved) {
          resolved = true;
          reject(err);
        }
        for (const cb of this.errorCallbacks) cb(err);
      });
    });
  }

  /** Send raw Videohub protocol text to the hub via the proxy */
  send(data: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WsTransport: not connected'));
        return;
      }
      try {
        this.ws.send(data);
        resolve();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  /** Close the WebSocket (and therefore the TCP connection on the proxy side) */
  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.ws && this.ws.readyState < WebSocket.CLOSING) {
        this.ws.addEventListener('close', () => resolve(), { once: true });
        this.ws.close(1000, 'Client disconnecting');
      } else {
        resolve();
      }
      this.ws = null;
    });
  }
}
