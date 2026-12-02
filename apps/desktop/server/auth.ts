import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import type { IncomingMessage } from 'node:http';

interface AuthFile {
  salt: string;
  hash: string;
  /** Signs session cookies. Replaced on every password change, which signs everyone out. */
  secret: string;
  isDefault: boolean;
}

export const SESSION_COOKIE = 'mfv_session';
const SESSION_DAYS = 30;
const MAX_FAILS = 5;
const LOCK_MS = 30_000;

const hashPassword = (password: string, salt: string) => crypto.scryptSync(password, salt, 32).toString('hex');
const sign = (secret: string, payload: string) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function readCookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** One shared admin password, stored as a scrypt hash in the data folder. */
export class Auth {
  private data: AuthFile;
  private fails = new Map<string, { count: number; until: number }>();

  constructor(
    private file: string,
    defaultPassword: string
  ) {
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8')) as AuthFile;
    } catch {
      this.data = this.make(defaultPassword, true);
      this.save();
    }
  }

  get mustChangePassword(): boolean {
    return this.data.isDefault;
  }

  private make(password: string, isDefault: boolean): AuthFile {
    const salt = crypto.randomBytes(16).toString('hex');
    return { salt, hash: hashPassword(password, salt), secret: crypto.randomBytes(32).toString('hex'), isDefault };
  }

  private save(): void {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(this.file + '.tmp', this.file);
  }

  /** Returns how long to wait (ms) when this address is locked out, else 0. */
  lockedFor(ip: string): number {
    const f = this.fails.get(ip);
    return f && f.until > Date.now() ? f.until - Date.now() : 0;
  }

  verify(password: string, ip: string): boolean {
    const ok = safeEqual(hashPassword(password, this.data.salt), this.data.hash);
    if (ok) {
      this.fails.delete(ip);
    } else {
      const f = this.fails.get(ip) ?? { count: 0, until: 0 };
      f.count += 1;
      if (f.count >= MAX_FAILS) {
        f.count = 0;
        f.until = Date.now() + LOCK_MS;
      }
      this.fails.set(ip, f);
    }
    return ok;
  }

  setPassword(password: string): void {
    this.data = this.make(password, false);
    this.save();
  }

  issueSession(): { value: string; maxAge: number } {
    const maxAge = SESSION_DAYS * 86400;
    const payload = `${Date.now() + maxAge * 1000}.${crypto.randomBytes(9).toString('base64url')}`;
    return { value: `${payload}.${sign(this.data.secret, payload)}`, maxAge };
  }

  isSignedIn(req: IncomingMessage): boolean {
    const token = readCookie(req, SESSION_COOKIE);
    if (!token) return false;
    const i = token.lastIndexOf('.');
    const payload = token.slice(0, i);
    if (i < 0 || !safeEqual(token.slice(i + 1), sign(this.data.secret, payload))) return false;
    return Number(payload.split('.')[0]) > Date.now();
  }
}
