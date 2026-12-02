// Talks to the app's own server (/api). The desktop app and `pnpm dev` don't
// have shared storage or a login, so everything here degrades to "local".

export interface ServerInfo {
  /** Hubs and macros live on the server and are shared by every device. */
  shared: boolean;
  auth: boolean;
  signedIn: boolean;
  mustChangePassword: boolean;
  /** The server can look for Videohubs on the local network. */
  discovery: boolean;
}

const LOCAL: ServerInfo = { shared: false, auth: false, signedIn: true, mustChangePassword: false, discovery: false };

export let serverInfo: ServerInfo = LOCAL;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  const body = res.headers.get('content-type')?.includes('application/json') ? await res.json() : {};
  if (!res.ok) throw Object.assign(new Error(body.error || `Request failed (${res.status})`), { status: res.status });
  return body as T;
}

export async function loadServerInfo(): Promise<ServerInfo> {
  try {
    serverInfo = { ...LOCAL, ...(await call<Partial<ServerInfo>>('api/info')) };
  } catch {
    serverInfo = LOCAL;
  }
  return serverInfo;
}

export const signIn = (password: string) =>
  call<{ mustChangePassword: boolean }>('api/login', { method: 'POST', body: JSON.stringify({ password }) });

export async function signOut(): Promise<void> {
  await call('api/logout', { method: 'POST', body: '{}' }).catch(() => {});
  location.reload();
}

export async function changePassword(current: string, next: string): Promise<void> {
  await call('api/password', { method: 'POST', body: JSON.stringify({ current, next }) });
  serverInfo = { ...serverInfo, mustChangePassword: false };
}

export interface FoundHub {
  host: string;
  port: number;
  name: string;
}

export async function discoverHubs(): Promise<FoundHub[]> {
  if (!serverInfo.discovery) return [];
  try {
    return (await call<{ hubs: FoundHub[] }>('api/discover')).hubs;
  } catch {
    return [];
  }
}
