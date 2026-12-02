// Hub bridge for `pnpm dev`. Vite forwards /bridge here (see vite.config.ts).
import type { IncomingMessage } from 'node:http';
import { WebSocketServer } from 'ws';
import { attachBridge, sameOrigin } from './server/bridge.js';

const port = 3001;
const wss = new WebSocketServer({ host: '127.0.0.1', port, verifyClient: (info: { req: IncomingMessage }) => sameOrigin(info.req) });
attachBridge(wss, { log: (msg) => console.log(`[bridge] ${msg}`) });
console.log(`[bridge] listening on ws://127.0.0.1:${port}`);
