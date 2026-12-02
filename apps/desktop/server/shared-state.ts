import * as fs from 'node:fs';

/** Saved Videohubs and macro banks, shared by every device signed in to the server. */
export interface SharedState {
  revision: number;
  hubs: unknown[];
  macros: { banks: unknown[]; macros: Record<string, unknown> };
}

export type SharedKey = 'hubs' | 'macros';

const empty = (): SharedState => ({ revision: 0, hubs: [], macros: { banks: [], macros: {} } });

export function validValue(key: SharedKey, value: unknown): boolean {
  if (key === 'hubs') return Array.isArray(value);
  const v = value as SharedState['macros'] | null;
  return !!v && Array.isArray(v.banks) && !!v.macros && typeof v.macros === 'object' && !Array.isArray(v.macros);
}

export class SharedStateStore {
  private state: SharedState;
  private listeners = new Set<(state: SharedState) => void>();

  constructor(private file: string) {
    try {
      const loaded = JSON.parse(fs.readFileSync(file, 'utf8')) as SharedState;
      this.state = { ...empty(), ...loaded };
    } catch {
      this.state = empty();
    }
  }

  get(): SharedState {
    return this.state;
  }

  /** Applies the change only if the writer saw the latest revision; otherwise returns the latest. */
  update(baseRevision: number, key: SharedKey, value: unknown): { ok: true; revision: number } | { ok: false; state: SharedState } {
    if (baseRevision !== this.state.revision) return { ok: false, state: this.state };
    this.state = { ...this.state, [key]: value, revision: this.state.revision + 1 };
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.state));
    fs.renameSync(this.file + '.tmp', this.file);
    for (const l of this.listeners) l(this.state);
    return { ok: true, revision: this.state.revision };
  }

  subscribe(listener: (state: SharedState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
