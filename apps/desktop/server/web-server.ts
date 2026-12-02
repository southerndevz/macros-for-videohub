import * as fs from 'node:fs';
import * as http from 'node:http';
import type { IncomingMessage } from 'node:http';
import * as path from 'node:path';
import { WebSocketServer } from 'ws';
import { createApi, type ApiOptions } from './api.js';
import { attachBridge, sameOrigin } from './bridge.js';

export interface WebServerOptions extends ApiOptions {
  /** Built app folder (the one holding index.html). */
  root: string;
  /** Folders checked, in order, for a drop-in image pack (pack.json + pictures). */
  imagePackDirs?: string[];
  host: string;
  port: number;
  allowedPorts?: number[];
  log?: (msg: string) => void;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function inside(dir: string, rel: string): string | null {
  const file = path.resolve(dir, '.' + path.posix.normalize('/' + rel));
  return file.startsWith(path.resolve(dir) + path.sep) ? file : null;
}

function isFile(file: string | null): file is string {
  try {
    return !!file && fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Serves the built app, the hub bridge (/bridge) and the API (/api/) on one port. */
export function startWebServer(options: WebServerOptions): Promise<http.Server> {
  const packDir = () => (options.imagePackDirs ?? []).find((d) => isFile(path.join(d, 'pack.json')));

  const api = createApi(options);

  const server = http.createServer((req, res) => {
    let urlPath: string;
    try {
      urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (urlPath.startsWith('/api/')) {
      api.handle(req, res, urlPath);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    if (urlPath === '/') urlPath = '/index.html';

    let file: string | null = null;
    const pack = urlPath.startsWith('/image-pack/') ? packDir() : undefined;
    if (pack) file = inside(pack, urlPath.slice('/image-pack/'.length));
    else file = inside(options.root, urlPath.slice(1));

    if (!isFile(file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      // Hashed bundles can be cached for good; everything else is checked each time.
      'Cache-Control': urlPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
  });

  const wss = new WebSocketServer({
    server,
    path: '/bridge',
    verifyClient: (info: { req: IncomingMessage }) => sameOrigin(info.req) && api.allowed(info.req),
  });
  attachBridge(wss, { allowedPorts: options.allowedPorts, log: options.log });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, options.host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
