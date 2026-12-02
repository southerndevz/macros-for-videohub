import * as fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as path from 'node:path';
import { Auth, SESSION_COOKIE } from './auth.js';
import { sameOrigin } from './bridge.js';
import { discoverHubs } from './discovery.js';
import { SharedStateStore, validValue, type SharedKey } from './shared-state.js';

export interface ApiOptions {
  /** Folder for shared hubs and macros. Without it the app keeps them on each device. */
  dataDir?: string;
  /** Require the admin password. Only used together with dataDir. */
  requireLogin?: boolean;
  defaultPassword?: string;
  /** Allow looking for Videohubs on the local network. */
  discovery?: boolean;
}

export interface Api {
  /** Handles /api/* requests. */
  handle(req: IncomingMessage, res: ServerResponse, urlPath: string): void;
  /** Whether this request may use the app (bridge, data). */
  allowed(req: IncomingMessage): boolean;
}

const MAX_BODY = 4 * 1024 * 1024;
const MIN_PASSWORD = 6;

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string | string[]> = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        resolve(v && typeof v === 'object' ? v : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const clientIp = (req: IncomingMessage) => req.socket.remoteAddress ?? '';
const isHttps = (req: IncomingMessage) => req.headers['x-forwarded-proto'] === 'https';

function cookie(req: IncomingMessage, value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
}

export function createApi(options: ApiOptions): Api {
  if (options.dataDir) fs.mkdirSync(options.dataDir, { recursive: true });
  const shared = options.dataDir ? new SharedStateStore(path.join(options.dataDir, 'state.json')) : null;
  const auth =
    options.dataDir && options.requireLogin
      ? new Auth(path.join(options.dataDir, 'auth.json'), options.defaultPassword || 'admin')
      : null;

  const allowed = (req: IncomingMessage) => !auth || auth.isSignedIn(req);

  async function route(req: IncomingMessage, res: ServerResponse, urlPath: string): Promise<void> {
    const method = req.method ?? 'GET';
    if (method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'Cross-site request refused' });

    if (urlPath === '/api/info' && method === 'GET') {
      const signedIn = allowed(req);
      return send(res, 200, {
        shared: !!shared,
        auth: !!auth,
        signedIn,
        mustChangePassword: !!auth && signedIn && auth.mustChangePassword,
        discovery: !!options.discovery,
      });
    }

    if (urlPath === '/api/login' && method === 'POST' && auth) {
      const wait = auth.lockedFor(clientIp(req));
      if (wait) return send(res, 429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.` });
      const { password } = await readJson(req);
      if (typeof password !== 'string' || !auth.verify(password, clientIp(req))) {
        return send(res, 401, { error: 'Wrong password' });
      }
      const s = auth.issueSession();
      return send(res, 200, { mustChangePassword: auth.mustChangePassword }, { 'Set-Cookie': cookie(req, s.value, s.maxAge) });
    }

    if (urlPath === '/api/logout' && method === 'POST') {
      return send(res, 200, {}, { 'Set-Cookie': cookie(req, '', 0) });
    }

    if (!allowed(req)) return send(res, 401, { error: 'Sign in first' });

    if (urlPath === '/api/password' && method === 'POST' && auth) {
      const { current, next } = await readJson(req);
      if (typeof current !== 'string' || !auth.verify(current, clientIp(req))) {
        return send(res, 400, { error: 'The current password is wrong' });
      }
      if (typeof next !== 'string' || next.length < MIN_PASSWORD) {
        return send(res, 400, { error: `Use at least ${MIN_PASSWORD} characters` });
      }
      auth.setPassword(next);
      const s = auth.issueSession();
      return send(res, 200, {}, { 'Set-Cookie': cookie(req, s.value, s.maxAge) });
    }

    if (urlPath === '/api/state' && shared) {
      if (method === 'GET') return send(res, 200, shared.get());
      if (method === 'PUT') {
        const { revision, key, value } = await readJson(req);
        if (typeof revision !== 'number' || (key !== 'hubs' && key !== 'macros') || !validValue(key as SharedKey, value)) {
          return send(res, 400, { error: 'Bad update' });
        }
        const result = shared.update(revision, key as SharedKey, value);
        return result.ok ? send(res, 200, { revision: result.revision }) : send(res, 409, result.state);
      }
    }

    if (urlPath === '/api/events' && shared && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      const push = (state: unknown) => res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
      push(shared.get());
      const unsubscribe = shared.subscribe(push);
      const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), 25_000);
      req.on('close', () => {
        clearInterval(keepAlive);
        unsubscribe();
      });
      return;
    }

    if (urlPath === '/api/discover' && options.discovery && method === 'GET') {
      return send(res, 200, { hubs: await discoverHubs() });
    }

    send(res, 404, { error: 'Not found' });
  }

  return {
    allowed,
    handle(req, res, urlPath) {
      route(req, res, urlPath).catch(() => {
        if (!res.headersSent) send(res, 400, { error: 'Bad request' });
        else res.end();
      });
    },
  };
}
