import * as net from 'node:net';
import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export interface BridgeOptions {
  /** TCP ports the bridge may open. Videohubs listen on 9990. */
  allowedPorts?: number[];
  log?: (msg: string) => void;
}

// Only pages served from this same host may use the bridge, so a random
// website open in someone's browser can't drive the router.
export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // not a browser
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * WebSocket <-> TCP relay. The first message is { cmd: 'connect', host, port },
 * after that every frame is raw Videohub protocol text in both directions.
 */
export function attachBridge(wss: WebSocketServer, options: BridgeOptions = {}): void {
  const allowed = options.allowedPorts ?? [9990];
  const log = options.log ?? (() => {});

  wss.on('connection', (ws) => {
    let tcp: net.Socket | null = null;
    let open = false;

    const drop = () => {
      tcp?.destroy();
      tcp = null;
    };

    ws.on('message', (raw) => {
      const text = raw.toString('utf8');

      if (tcp) {
        if (open) tcp.write(text, 'utf8');
        return;
      }

      let msg: { cmd?: string; host?: string; port?: number };
      try {
        msg = JSON.parse(text);
      } catch {
        ws.close(1003, 'Expected a connect message');
        return;
      }
      const { host, port } = msg;
      if (msg.cmd !== 'connect' || typeof host !== 'string' || !host || typeof port !== 'number') {
        ws.close(1003, 'Expected a connect message');
        return;
      }
      if (!allowed.includes(port)) {
        ws.send(JSON.stringify({ cmd: 'error', message: `Port ${port} is not allowed` }));
        ws.close(1008, 'Port not allowed');
        return;
      }

      log(`connecting to ${host}:${port}`);
      tcp = net.createConnection({ host, port }, () => {
        open = true;
        ws.send(JSON.stringify({ cmd: 'connected', host, port }));
      });
      tcp.setEncoding('utf8');
      tcp.on('data', (chunk: string) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(chunk);
      });
      tcp.on('end', () => {
        if (ws.readyState === WebSocket.OPEN) ws.close(1000, 'Videohub closed the connection');
      });
      tcp.on('error', (err) => {
        log(`${host}:${port} ${err.message}`);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ cmd: 'error', message: err.message }));
          ws.close(1011, err.message.slice(0, 120));
        }
      });
    });

    ws.on('close', drop);
    ws.on('error', drop);
  });
}
