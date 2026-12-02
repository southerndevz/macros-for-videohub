// Keeps saved hubs and macros in sync with the server, when it offers shared
// storage (Docker). Changes show at once, are sent one at a time, and are
// replayed on top of the latest server copy if another device got in first.

export interface SharedDoc {
  revision: number;
  hubs: unknown[];
  macros: { banks: unknown[]; macros: Record<string, unknown> };
}

type Key = 'hubs' | 'macros';
type Change = { key: Key; apply: (value: any) => any };

let enabled = false;
let confirmed: SharedDoc = { revision: 0, hubs: [], macros: { banks: [], macros: {} } };
let pending: Change[] = [];
let view = confirmed;
let flushing = false;
/** Newest copy announced by the server while one of our writes was in flight. */
let announced: SharedDoc | null = null;
const listeners = new Set<(doc: SharedDoc) => void>();

function recompute(): void {
  view = pending.reduce<SharedDoc>((doc, c) => ({ ...doc, [c.key]: c.apply(doc[c.key]) }), confirmed);
  for (const l of listeners) l(view);
}

function adopt(doc: SharedDoc): void {
  if (doc.revision > confirmed.revision) {
    confirmed = doc;
    recompute();
  }
}

async function flush(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    while (pending.length) {
      const change = pending[0]!;
      const value = change.apply(confirmed[change.key]);
      const res = await fetch('api/state', {
        method: 'PUT',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: confirmed.revision, key: change.key, value }),
      });
      if (res.ok) {
        const { revision } = (await res.json()) as { revision: number };
        confirmed = { ...confirmed, [change.key]: value, revision };
        pending.shift();
      } else if (res.status === 409) {
        confirmed = (await res.json()) as SharedDoc; // someone else saved first; replay on their copy
      } else if (res.status === 401) {
        location.reload(); // signed out (password changed on another device)
        return;
      } else {
        pending.shift(); // the server refused it; drop rather than retry forever
      }
      if (announced) {
        const a = announced;
        announced = null;
        adopt(a);
      }
      recompute();
    }
    flushing = false;
  } catch {
    // Server unreachable: keep the changes and try again shortly.
    flushing = false;
    setTimeout(() => void flush(), 3000);
  }
}

export const shared = {
  get enabled(): boolean {
    return enabled;
  },
  get doc(): SharedDoc {
    return view;
  },

  async start(): Promise<void> {
    const res = await fetch('api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Could not load shared data (${res.status})`);
    confirmed = view = (await res.json()) as SharedDoc;
    enabled = true;

    const events = new EventSource('api/events');
    events.addEventListener('state', (e) => {
      const doc = JSON.parse((e as MessageEvent<string>).data) as SharedDoc;
      if (flushing) announced = !announced || doc.revision > announced.revision ? doc : announced;
      else adopt(doc);
    });
  },

  subscribe(listener: (doc: SharedDoc) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** `apply` must be a pure function of the current value: it may run more than once. */
  mutate<K extends Key>(key: K, apply: (value: SharedDoc[K]) => SharedDoc[K]): void {
    pending.push({ key, apply });
    recompute();
    void flush();
  },
};
