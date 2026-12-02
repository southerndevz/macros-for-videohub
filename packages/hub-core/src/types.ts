import type { InputIndex, OutputIndex, IoGeometry } from '@videohub/protocol';

export interface MacroRoute {
  out: OutputIndex;
  in: InputIndex;
}

export interface Macro {
  id: string; // uuid
  name: string;
  color?: string; // tile accent (optional)
  hubUniqueId: string; // macros belong to a hub (by Unique ID, not IP)
  geometry: IoGeometry; // inputs/outputs at capture time
  mode: 'full' | 'delta' | 'everything'; // full = every output; delta = changed outputs; everything = all touched outputs
  routes: MacroRoute[]; // sparse list
  createdAt: string;
  updatedAt: string;
  notes?: string;
  labelSnapshot?: { inputs: Record<number, string>; outputs: Record<number, string> };
}

export interface MacroBank {
  id: string;
  name: string;
  hubUniqueId: string;
  slots: (string | null)[]; // macro ids in grid order; null = empty slot
  columns: number;
  rows: number;
}

export type ConnectionState =
  | 'IDLE'
  | 'VALIDATING'
  | 'PROBING'
  | 'CONNECTING'
  | 'HANDSHAKING'
  | 'READY'
  | 'RECONNECTING'
  | 'ERROR';

export interface Transport {
  connect(host: string, port: number): Promise<void>;
  send(data: string): Promise<void>;
  close(): Promise<void>;
  onData(cb: (data: string) => void): void;
  onClose(cb: (hadError: boolean) => void): void;
  onError(cb: (err: Error) => void): void;
}
