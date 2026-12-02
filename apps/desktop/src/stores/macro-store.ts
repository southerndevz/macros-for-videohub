import { create } from 'zustand';
import type { IoGeometry } from '@videohub/protocol';
import type { Macro, MacroBank } from '@videohub/hub-core';
import { brand } from '../brand.js';
import { shared } from './shared.js';

/**
 * Macros belong to one Videohub, identified by the unique ID the device
 * reports (not its IP address, which can change). Each hub has its own bank;
 * a macro is only ever listed, matched, checked for duplicates or deleted
 * within the bank of the hub it was made on.
 */
interface MacroStoreState {
  banks: MacroBank[];
  macros: Record<string, Macro>;
  /** Adds the macro to the bank of the hub named by macro.hubUniqueId. */
  addMacro: (macro: Macro) => void;
  updateMacro: (macroId: string, patch: Partial<Omit<Macro, 'id' | 'hubUniqueId'>>) => void;
  deleteMacro: (macroId: string) => void;
  /** Deletes a hub's bank and every macro in it. */
  removeHubMacros: (hubUniqueId: string) => void;
  /** Gives macros saved before per-hub storage (no owner) to this hub, if they fit it. */
  adoptUnassigned: (hubUniqueId: string, geometry: IoGeometry) => void;
}

interface MacroData {
  banks: MacroBank[];
  macros: Record<string, Macro>;
}

const STORAGE_KEY = 'macros_for_videohub_macro_store';

const newBank = (hubUniqueId: string, slots: string[]): MacroBank => ({
  id: `bank-${hubUniqueId || 'unassigned'}`,
  name: 'Main Bank',
  hubUniqueId,
  slots,
  columns: 4,
  rows: 2,
});

/** The macros of one hub, in button order. */
export function macrosForHub(data: MacroData, hubUniqueId: string): Macro[] {
  const bank = data.banks.find((b) => b.hubUniqueId === hubUniqueId);
  return (bank?.slots ?? []).map((id) => (id ? data.macros[id] : undefined)).filter((m): m is Macro => !!m);
}

/**
 * Rebuild the banks so there is exactly one per hub, holding only that hub's
 * macros. Earlier versions kept every macro in one shared bank; this sorts
 * them back to their owners using the hub ID stored on each macro.
 */
function splitByHub(data: MacroData): MacroData {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const take = (id: string | null) => {
    if (id && data.macros[id] && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  };
  for (const bank of data.banks) bank.slots.forEach(take);
  Object.keys(data.macros).forEach(take);

  const byHub = new Map<string, string[]>();
  for (const id of ordered) {
    const owner = data.macros[id]!.hubUniqueId ?? '';
    byHub.set(owner, [...(byHub.get(owner) ?? []), id]);
  }
  return {
    banks: Array.from(byHub, ([hubUniqueId, slots]) => newBank(hubUniqueId, slots)),
    macros: Object.fromEntries(ordered.map((id) => [id, data.macros[id]!])),
  };
}

function demoData(): MacroData {
  const now = new Date().toISOString();
  const demo = (id: string, name: string, routes: Macro['routes']): Macro => ({
    id,
    name,
    // No owner: the first hub they fit takes them (see adoptUnassigned).
    hubUniqueId: '',
    geometry: { inputs: 40, outputs: 40 },
    mode: 'delta',
    routes,
    createdAt: now,
    updatedAt: now,
  });
  const list = [
    demo('macro-all-cam1', 'All -> CAM 1', [
      { out: 0, in: 0 },
      { out: 1, in: 0 },
      { out: 2, in: 0 },
      { out: 3, in: 0 },
    ]),
    demo('macro-rehearsal', 'Rehearsal Salvo', [
      { out: 0, in: 1 },
      { out: 1, in: 2 },
      { out: 2, in: 3 },
      { out: 4, in: 0 },
    ]),
  ];
  return { banks: [], macros: Object.fromEntries(list.map((m) => [m.id, m])) };
}

function loadInitialData(): MacroData {
  if (shared.enabled) return splitByHub(shared.doc.macros as MacroData);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MacroData>;
      if (Array.isArray(parsed.banks) && parsed.macros && typeof parsed.macros === 'object') {
        return splitByHub({ banks: parsed.banks, macros: parsed.macros });
      }
    }
  } catch {}
  return brand.seedDemoMacros ? splitByHub(demoData()) : { banks: [], macros: {} };
}

export const useMacroStore = create<MacroStoreState>((set) => {
  /** Apply a change and write the result to storage. */
  const commit = (change: (data: MacroData) => MacroData) => {
    if (shared.enabled) {
      const current = splitByHub(shared.doc.macros as MacroData);
      if (change(current) === current) return; // nothing to save
      shared.mutate('macros', (value) => change(splitByHub(value as MacroData)) as typeof value);
      return;
    }
    set((state) => {
      const next = change({ banks: state.banks, macros: state.macros });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  return {
    ...loadInitialData(),

    addMacro: (macro) =>
      commit(({ banks, macros }) => {
        const owner = macro.hubUniqueId ?? '';
        const exists = banks.some((b) => b.hubUniqueId === owner);
        return {
          macros: { ...macros, [macro.id]: macro },
          banks: exists
            ? banks.map((b) => (b.hubUniqueId === owner ? { ...b, slots: [...b.slots, macro.id] } : b))
            : [...banks, newBank(owner, [macro.id])],
        };
      }),

    updateMacro: (macroId, patch) =>
      commit(({ banks, macros }) => {
        const existing = macros[macroId];
        if (!existing) return { banks, macros };
        return {
          banks,
          macros: { ...macros, [macroId]: { ...existing, ...patch, updatedAt: new Date().toISOString() } },
        };
      }),

    deleteMacro: (macroId) =>
      commit(({ banks, macros }) => {
        const { [macroId]: _removed, ...rest } = macros;
        return {
          macros: rest,
          banks: banks.map((b) => ({ ...b, slots: b.slots.filter((s) => s !== macroId) })),
        };
      }),

    removeHubMacros: (hubUniqueId) =>
      commit(({ banks, macros }) => ({
        banks: banks.filter((b) => b.hubUniqueId !== hubUniqueId),
        macros: Object.fromEntries(Object.entries(macros).filter(([, m]) => (m.hubUniqueId ?? '') !== hubUniqueId)),
      })),

    adoptUnassigned: (hubUniqueId, geometry) =>
      commit((data) => {
        if (!hubUniqueId) return data;
        const fits = macrosForHub(data, '').filter((m) =>
          m.routes.every((r) => r.out < geometry.outputs && r.in < geometry.inputs)
        );
        if (fits.length === 0) return data;
        const macros = { ...data.macros };
        for (const m of fits) macros[m.id] = { ...m, hubUniqueId };
        return splitByHub({ banks: data.banks, macros });
      }),
  };
});

// Shared storage: follow the server's copy (our own changes included).
if (shared.enabled) {
  shared.subscribe((doc) => useMacroStore.setState(splitByHub(doc.macros as MacroData)));
}
