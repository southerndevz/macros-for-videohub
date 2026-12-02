import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { startWebServer } from './web-server.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mfv-server-'));
const root = path.join(tmp, 'app');
fs.mkdirSync(root);
fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>t</title>');

let server: Server;
let plain: Server;
let base = '';
let plainBase = '';
let sessionCookie = '';

const json = (res: Response) => res.json() as Promise<Record<string, any>>;
const post = (url: string, body: unknown, cookie = '') =>
  fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

function bridgeStatus(cookie: string): Promise<number | 'open'> {
  return new Promise((resolve) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/bridge', { origin: base, headers: cookie ? { Cookie: cookie } : {} });
    ws.on('open', () => {
      ws.close();
      resolve('open');
    });
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    ws.on('error', () => {});
  });
}

beforeAll(async () => {
  server = await startWebServer({ root, host: '127.0.0.1', port: 0, dataDir: path.join(tmp, 'data'), requireLogin: true });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  plain = await startWebServer({ root, host: '127.0.0.1', port: 0 });
  plainBase = `http://127.0.0.1:${(plain.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  plain.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('server with shared storage and login', () => {
  it('reports that sign-in is needed', async () => {
    const info = await json(await fetch(base + '/api/info'));
    expect(info).toMatchObject({ shared: true, auth: true, signedIn: false });
    expect((await fetch(base + '/api/state')).status).toBe(401);
    expect(await bridgeStatus('')).toBe(401);
  });

  it('refuses a wrong password and accepts the default one', async () => {
    expect((await post('/api/login', { password: 'nope' })).status).toBe(401);
    const res = await post('/api/login', { password: 'admin' });
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ mustChangePassword: true });
    sessionCookie = cookieOf(res);
    expect(sessionCookie).toMatch(/^mfv_session=/);
    expect(await bridgeStatus(sessionCookie)).toBe('open');
  });

  it('refuses cross-site requests', async () => {
    const res = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { Origin: 'http://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'admin' }),
    });
    expect(res.status).toBe(403);
  });

  it('stores shared data and rejects stale writes', async () => {
    const get = await json(await fetch(base + '/api/state', { headers: { Cookie: sessionCookie } }));
    expect(get.revision).toBe(0);
    const put = (revision: number) =>
      fetch(base + '/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Origin: base, Cookie: sessionCookie },
        body: JSON.stringify({ revision, key: 'hubs', value: [{ id: 'a', ip: '10.0.0.1' }] }),
      });
    const ok = await put(0);
    expect(ok.status).toBe(200);
    expect((await json(ok)).revision).toBe(1);
    const stale = await put(0);
    expect(stale.status).toBe(409);
    expect((await json(stale)).hubs).toHaveLength(1);
    expect(fs.existsSync(path.join(tmp, 'data', 'state.json'))).toBe(true);
  });

  it('changes the password and signs out other sessions', async () => {
    expect((await post('/api/password', { current: 'wrong', next: 'longenough' }, sessionCookie)).status).toBe(400);
    expect((await post('/api/password', { current: 'admin', next: 'short' }, sessionCookie)).status).toBe(400);
    const res = await post('/api/password', { current: 'admin', next: 'longenough' }, sessionCookie);
    expect(res.status).toBe(200);
    const fresh = cookieOf(res);
    expect((await fetch(base + '/api/state', { headers: { Cookie: sessionCookie } })).status).toBe(401);
    expect((await fetch(base + '/api/state', { headers: { Cookie: fresh } })).status).toBe(200);
    const info = await json(await fetch(base + '/api/info', { headers: { Cookie: fresh } }));
    expect(info.mustChangePassword).toBe(false);
  });
});

describe('server without shared storage (desktop app)', () => {
  it('keeps data on the device and needs no sign-in', async () => {
    const info = await json(await fetch(plainBase + '/api/info'));
    expect(info).toMatchObject({ shared: false, auth: false, signedIn: true });
    expect((await fetch(plainBase + '/api/state')).status).toBe(404);
  });
});
