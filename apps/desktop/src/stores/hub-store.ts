import { create } from 'zustand';
import { brand } from '../brand.js';
import { shared } from './shared.js';

export interface SavedHub {
  id: string;
  name: string;
  ip: string;
  port: number;
  modelName: string;
  uniqueId: string;
}

interface HubStoreState {
  savedHubs: SavedHub[];
  /** The hub this device last opened. Kept per device, even with shared storage. */
  activeHubId: string | null;
  addHub: (hub: Omit<SavedHub, 'id'>) => string;
  removeHub: (id: string) => void;
  updateHub: (id: string, patch: Partial<Omit<SavedHub, 'id'>>) => void;
  setActiveHub: (id: string | null) => void;
}

const STORAGE_KEY = 'macros_for_videohub_saved_hubs';
const ACTIVE_KEY = 'mfv_active_hub';

function loadInitialHubs(): SavedHub[] {
  if (shared.enabled) return shared.doc.hubs as SavedHub[];
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (data) return JSON.parse(data);
  } catch {}

  // First run: the hubs listed in the brand config (none for the public brand)
  return brand.defaultHubs.map((h, i) => ({ ...h, id: `default-${i}` }));
}

function loadActive(hubs: SavedHub[]): string | null {
  let id: string | null = null;
  try {
    id = localStorage.getItem(ACTIVE_KEY);
  } catch {}
  return hubs.some((h) => h.id === id) ? id : (hubs[0]?.id ?? null);
}

const initialHubs = loadInitialHubs();

export const useHubStore = create<HubStoreState>((set, get) => {
  /** Apply a change to the hub list and save it (on the server or on this device). */
  const commit = (change: (hubs: SavedHub[]) => SavedHub[]) => {
    if (shared.enabled) {
      shared.mutate('hubs', (value) => change(value as SavedHub[]));
      return;
    }
    const updated = change(get().savedHubs);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {}
    set({ savedHubs: updated });
  };

  const setActiveHub = (id: string | null) => {
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, id);
    } catch {}
    set({ activeHubId: id });
  };

  return {
    savedHubs: initialHubs,
    activeHubId: loadActive(initialHubs),

    addHub: (hub) => {
      const id = `hub-${Date.now()}`;
      commit((hubs) => [...hubs, { ...hub, id }]);
      setActiveHub(id);
      return id;
    },

    removeHub: (id) => {
      commit((hubs) => hubs.filter((h) => h.id !== id));
      if (get().activeHubId === id) setActiveHub(get().savedHubs.find((h) => h.id !== id)?.id ?? null);
    },

    updateHub: (id, patch) => {
      const hub = get().savedHubs.find((h) => h.id === id);
      if (!hub || Object.entries(patch).every(([k, v]) => hub[k as keyof SavedHub] === v)) return;
      commit((hubs) => hubs.map((h) => (h.id === id ? { ...h, ...patch } : h)));
    },

    setActiveHub,
  };
});

// Shared storage: follow the server's copy (our own changes included).
if (shared.enabled) {
  shared.subscribe((doc) => {
    const hubs = doc.hubs as SavedHub[];
    const { activeHubId } = useHubStore.getState();
    useHubStore.setState({
      savedHubs: hubs,
      activeHubId: hubs.some((h) => h.id === activeHubId) ? activeHubId : (hubs[0]?.id ?? null),
    });
  });
}
