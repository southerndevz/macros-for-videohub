import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MacroEngine,
  findActiveMacroIds,
  findDuplicateMacro,
  normalizeRoutes,
  exportMacros,
  parseMacroFile,
  planImport,
  MacroFileError,
  type HubSession,
  type Macro,
  type MacroRoute,
} from '@videohub/hub-core';
import type { HubState } from '@videohub/protocol';
import { useMacroStore, macrosForHub } from '../stores/macro-store.js';
import { formatMacroFile, macroFileName, downloadText } from '../utils/macro-file.js';
import { useHubState, useConnectionState, useRoutingResync } from '../hooks/use-hub.js';
import { Button } from '../components/Button.js';
import { Dialog } from '../components/Dialog.js';
import { Checkbox, SearchField } from '../components/Controls.js';
import {
  DiagnosticsIcon,
  EditIcon,
  GearIcon,
  GridIcon,
  ListIcon,
  MacroIcon,
  PasteIcon,
  ExportIcon,
  ImportIcon,
  StarIcon,
  SelectHubIcon,
} from '../components/Icons.js';

interface MacrosScreenProps {
  session: HubSession;
  onSelectHub: () => void;
}

type View = 'grid' | 'list';

function readPref<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/** Parse the body of a "VIDEO OUTPUT ROUTING:" block ("<output> <input>" per line). */
function parseRoutingBlock(text: string): MacroRoute[] {
  const routes: MacroRoute[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.includes(':')) continue; // block header
    const [a, b] = line.trim().split(/\s+/);
    const out = Number.parseInt(a ?? '', 10);
    const inp = Number.parseInt(b ?? '', 10);
    if (Number.isInteger(out) && Number.isInteger(inp) && out >= 0 && inp >= 0) {
      routes.push({ out, in: inp });
    }
  }
  return normalizeRoutes(routes);
}

function routeCount(macro: Macro): string {
  const n = normalizeRoutes(macro.routes).length;
  return `${n} ${n === 1 ? 'route' : 'routes'}`;
}

function describeRoutes(macro: Macro, hub: HubState, online: boolean): { out: string; inp: string }[] {
  const live = online && hub.device.uniqueId === macro.hubUniqueId;
  return normalizeRoutes(macro.routes).map((r) => ({
    out: (live ? hub.outputLabels[r.out] : macro.labelSnapshot?.outputs[r.out]) || `Output ${r.out + 1}`,
    inp: (live ? hub.inputLabels[r.in] : macro.labelSnapshot?.inputs[r.in]) || `Input ${r.in + 1}`,
  }));
}

export const MacrosScreen: React.FC<MacrosScreenProps> = ({ session, onSelectHub }) => {
  const { banks, macros, addMacro, updateMacro, deleteMacro, adoptUnassigned } = useMacroStore();
  const hub = useHubState(session);
  const online = useConnectionState(session) === 'READY';
  useRoutingResync(session);

  const engine = useMemo(() => new MacroEngine(session), [session]);
  // Everything on this screen works on the connected hub's own macros only.
  const hubId = hub.device.uniqueId;
  const activeBank = banks.find((b) => b.hubUniqueId === hubId);
  const hubMacros = useMemo(() => macrosForHub({ banks, macros }, hubId), [banks, macros, hubId]);

  useEffect(() => {
    if (online && hubId) {
      adoptUnassigned(hubId, { inputs: hub.device.videoInputs, outputs: hub.device.videoOutputs });
    }
  }, [online, hubId, hub.device.videoInputs, hub.device.videoOutputs, adoptUnassigned]);

  const [view, setView] = useState<View>(() => readPref<View>('mfv_view', 'grid'));
  const [useTake, setUseTake] = useState(() => readPref<string>('mfv_use_take', '0') === '1');
  const [armedId, setArmedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [pending, setPending] = useState<Macro | null>(null); // current routing, waiting for a name
  const [pendingName, setPendingName] = useState('');

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteName, setPasteName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState('');

  const [editing, setEditing] = useState<Macro | null>(null);
  const [editName, setEditName] = useState('');

  const [exportText, setExportText] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState<{
    added: string[];
    skipped: { name: string; reason: string }[];
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const [logOpen, setLogOpen] = useState(false);
  const [logText, setLogText] = useState('');

  // ── Live state: which macros match what the hub is doing right now ──────
  const activeIds = useMemo(
    () => (online ? findActiveMacroIds(hubMacros, hub.routing) : new Set<string>()),
    [online, hubMacros, hub.routing]
  );

  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const showToast = (msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // An armed macro disarms by itself if TAKE is not confirmed.
  useEffect(() => {
    if (!armedId) return;
    const t = setTimeout(() => setArmedId(null), 6000);
    return () => clearTimeout(t);
  }, [armedId]);

  const setTake = (on: boolean) => {
    setUseTake(on);
    setArmedId(null);
    writePref('mfv_use_take', on ? '1' : '0');
  };
  const chooseView = (v: View) => {
    setView(v);
    writePref('mfv_view', v);
  };

  // ── Running a macro ─────────────────────────────────────────────────────
  const runMacro = async (macro: Macro) => {
    if (!online) {
      showToast('Not connected to the Videohub');
      return;
    }
    if (activeIds.has(macro.id)) {
      setArmedId(null);
      showToast(`"${macro.name}" is already active`);
      return;
    }
    if (useTake && armedId !== macro.id) {
      setArmedId(macro.id);
      return;
    }
    setArmedId(null);
    setBusyId(macro.id);
    try {
      const result = await engine.apply(macro, { skipLocked: true });
      if (result.failed.length > 0) {
        showToast(`"${macro.name}": ${result.failed.length} route(s) failed — ${result.failed[0]!.error}`);
      } else if (result.skippedLocked.length > 0) {
        showToast(`"${macro.name}" applied — ${result.skippedLocked.length} locked output(s) skipped`);
      } else if (!result.verified) {
        showToast(`"${macro.name}" sent, but the Videohub did not confirm every route`);
      }
    } catch (err) {
      showToast(`Could not apply "${macro.name}": ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const onTile = (macro: Macro) => {
    if (editMode) {
      setEditing(macro);
      setEditName(macro.name);
    } else {
      void runMacro(macro);
    }
  };

  // ── Save the routing the Videohub has right now ─────────────────────────
  const saveCurrent = () => {
    if (!online) {
      showToast('Connect to a Videohub to save its routing');
      return;
    }
    const routes: MacroRoute[] = [];
    hub.routing.forEach((inp, out) => {
      if (inp !== null && inp !== undefined) routes.push({ out, in: inp });
    });
    if (routes.length === 0) {
      showToast('The Videohub reported no routes');
      return;
    }
    const twin = findDuplicateMacro(routes, hubMacros);
    if (twin) {
      showToast(`The current routing is already saved as "${twin.name}"`);
      return;
    }
    const now = new Date().toISOString();
    const labels = (list: string[]) => Object.fromEntries(list.map((l, i) => [i, l]));
    setEditMode(false);
    setArmedId(null);
    setPendingName('');
    setPending({
      id: globalThis.crypto?.randomUUID?.() ?? `macro-${Date.now()}`,
      name: '',
      hubUniqueId: hub.device.uniqueId,
      geometry: { inputs: hub.device.videoInputs, outputs: hub.device.videoOutputs },
      mode: 'full',
      routes,
      createdAt: now,
      updatedAt: now,
      labelSnapshot: { inputs: labels(hub.inputLabels), outputs: labels(hub.outputLabels) },
    });
  };

  const savePending = () => {
    if (!pending) return;
    const name = pendingName.trim() || `Macro ${hubMacros.length + 1}`;
    // The same routing may have been saved another way while this dialog was open.
    const twin = findDuplicateMacro(pending.routes, hubMacros);
    if (twin) {
      showToast(`That routing is already saved as "${twin.name}"`);
    } else {
      addMacro({ ...pending, name });
    }
    setPending(null);
  };

  // ── Paste a routing block ───────────────────────────────────────────────
  const savePasted = () => {
    const routes = parseRoutingBlock(pasteText);
    if (routes.length === 0) {
      setPasteError('No routes found. Each line needs an output number and an input number, e.g. "0 5".');
      return;
    }
    if (online) {
      const { videoInputs, videoOutputs } = hub.device;
      const bad = routes.find((r) => r.out >= videoOutputs || r.in >= videoInputs);
      if (bad) {
        setPasteError(
          `"${bad.out} ${bad.in}" is outside this Videohub (${videoInputs} inputs, ${videoOutputs} outputs; numbering starts at 0).`
        );
        return;
      }
    }
    const twin = findDuplicateMacro(routes, hubMacros);
    if (twin) {
      setPasteError(`These routes are identical to the macro "${twin.name}". Nothing was saved.`);
      return;
    }
    const now = new Date().toISOString();
    addMacro(
      {
        id: `pasted-${Date.now()}`,
        name: pasteName.trim() || `Macro ${hubMacros.length + 1}`,
        hubUniqueId: hub.device.uniqueId,
        geometry: { inputs: hub.device.videoInputs, outputs: hub.device.videoOutputs },
        mode: 'delta',
        routes,
        createdAt: now,
        updatedAt: now,
      }
    );
    setPasteOpen(false);
  };

  const openPaste = () => {
    setPasteName('');
    setPasteText('');
    setPasteError('');
    setPasteOpen(true);
  };

  // ── Import / export ─────────────────────────────────────────────────────
  const exportName = macroFileName(hub.device.friendlyName || hub.device.modelName);

  const openExport = () => {
    if (hubMacros.length === 0) {
      showToast('There are no macros to export');
      return;
    }
    const file = exportMacros(
      hubMacros,
      online
        ? {
            name: hub.device.friendlyName,
            model: hub.device.modelName,
            inputs: hub.device.videoInputs,
            outputs: hub.device.videoOutputs,
          }
        : undefined
    );
    setExportText(formatMacroFile(file));
  };

  const openImport = () => {
    setImportText('');
    setImportError('');
    setImportOpen(true);
  };

  const runImport = () => {
    try {
      const parsed = parseMacroFile(importText);
      const geometry = online ? { inputs: hub.device.videoInputs, outputs: hub.device.videoOutputs } : undefined;
      const plan = planImport(parsed, hubMacros, geometry);
      const now = new Date().toISOString();
      plan.add.forEach((m, i) =>
        addMacro(
          {
            id: globalThis.crypto?.randomUUID?.() ?? `macro-${Date.now()}-${i}`,
            name: m.name,
            hubUniqueId: hub.device.uniqueId,
            geometry: geometry ?? { inputs: 0, outputs: 0 },
            mode: 'delta',
            routes: m.routes,
            createdAt: now,
            updatedAt: now,
          }
        )
      );
      setImportOpen(false);
      setImportResult({ added: plan.add.map((m) => m.name), skipped: plan.skipped });
    } catch (err) {
      if (!(err instanceof MacroFileError)) throw err;
      setImportError(err.message);
    }
  };

  // ── Diagnostics ─────────────────────────────────────────────────────────
  const readLog = () =>
    session
      .getLogs()
      .map((l) => `[${l.timestamp}] [${l.direction}] ${l.text}`)
      .join('\n');

  const menu = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  // ── Tiles ───────────────────────────────────────────────────────────────
  const needle = query.trim().toLowerCase();
  const entries = (activeBank?.slots ?? [])
    .map((id, idx) => ({ macro: id ? macros[id] : undefined, n: idx + 1 }))
    .filter((e): e is { macro: Macro; n: number } => !!e.macro)
    .filter((e) => !needle || e.macro.name.toLowerCase().includes(needle));

  const tilesDisabled = !online && !editMode;

  return (
    <div className="screen">
      <div className={`sectionbar${searching ? ' sectionbar--searching' : ''}`}>
        <div className="sectionbar__title">
          <MacroIcon />
          Macros
          {!online && <span className="status status--warn">Reconnecting…</span>}
        </div>
        <div className="sectionbar__tools">
          <Checkbox label="Use TAKE" checked={useTake} onChange={setTake} />
          <SearchField
            label="Search macros"
            open={searching}
            value={query}
            onChange={setQuery}
            onOpen={() => setSearching(true)}
            onClose={() => {
              setQuery('');
              setSearching(false);
            }}
          />
        </div>
      </div>

      {editMode && (
        <div className="banner banner--edit">
          <span className="banner__text">Edit Buttons — choose a macro to rename or delete it.</span>
          <Button compact onClick={() => setEditMode(false)}>
            Done
          </Button>
        </div>
      )}

      {entries.length === 0 ? (
        <div className="empty">
          {needle ? (
            <p className="empty__text">No macros match "{query.trim()}".</p>
          ) : (
            <>
              <p className="empty__title">No macros yet</p>
              <p className="empty__text">
                <button type="button" className="link" onClick={saveCurrent}>
                  Save the current routing
                </button>{' '}
                as a macro, or{' '}
                <button type="button" className="link" onClick={openPaste}>
                  paste a routing block
                </button>
                .
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="scroll">
          <div className={view === 'grid' ? 'tilegrid' : 'rowlist'}>
            {entries.map(({ macro, n }) => {
              const active = activeIds.has(macro.id);
              const armed = armedId === macro.id;
              const sub = armed ? 'Press again to TAKE' : busyId === macro.id ? 'Applying…' : routeCount(macro);
              const state = `${active ? ' {b}--active' : ''}${armed ? ' {b}--armed' : ''}${
                editMode ? ' {b}--editing' : ''
              }`;
              return view === 'grid' ? (
                <button
                  key={macro.id}
                  type="button"
                  className={`tile${state.replaceAll('{b}', 'tile')}`}
                  aria-pressed={active}
                  disabled={tilesDisabled}
                  onClick={() => onTile(macro)}
                >
                  <span className="tile__face">
                    <span className="tile__ring">{n}</span>
                  </span>
                  <span className="tile__text">
                    <span className="tile__label" title={macro.name}>
                      {macro.name}
                    </span>
                    <span className="tile__sub">{sub}</span>
                  </span>
                </button>
              ) : (
                <button
                  key={macro.id}
                  type="button"
                  className={`row${state.replaceAll('{b}', 'row')}`}
                  aria-pressed={active}
                  disabled={tilesDisabled}
                  onClick={() => onTile(macro)}
                >
                  <span className="row__num">{n}</span>
                  <span className="row__label">{macro.name}</span>
                  <span className="row__sub">{sub}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <footer className="bottombar">
        <div className="bottombar__group">
          <button
            type="button"
            className="iconbtn"
            aria-label="Menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <GearIcon />
          </button>
        </div>
        <div className="bottombar__group">
          <button
            type="button"
            className="iconbtn"
            aria-label="Button view"
            aria-pressed={view === 'grid'}
            onClick={() => chooseView('grid')}
          >
            <GridIcon />
          </button>
          <button
            type="button"
            className="iconbtn"
            aria-label="List view"
            aria-pressed={view === 'list'}
            onClick={() => chooseView('list')}
          >
            <ListIcon />
          </button>
        </div>

        {menuOpen && (
          <>
            <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
            <div className="menu" role="menu">
              <button type="button" role="menuitem" className="menu__item" onClick={menu(onSelectHub)}>
                <SelectHubIcon />
                Select Videohub
              </button>
              <button
                type="button"
                role="menuitem"
                className="menu__item"
                disabled={!online}
                onClick={menu(saveCurrent)}
              >
                <StarIcon />
                Save Current Routing
              </button>
              <button type="button" role="menuitem" className="menu__item" onClick={menu(openPaste)}>
                <PasteIcon />
                Paste Routing Block
              </button>
              <button type="button" role="menuitem" className="menu__item" onClick={menu(openImport)}>
                <ImportIcon />
                Import Macros
              </button>
              <button type="button" role="menuitem" className="menu__item" onClick={menu(openExport)}>
                <ExportIcon />
                Export Macros
              </button>
              <button
                type="button"
                role="menuitem"
                className="menu__item"
                onClick={menu(() => setEditMode((e) => !e))}
              >
                <EditIcon />
                {editMode ? 'Finish Editing' : 'Edit Buttons'}
              </button>
              <button
                type="button"
                role="menuitem"
                className="menu__item"
                onClick={menu(() => {
                  setLogText(readLog());
                  setLogOpen(true);
                })}
              >
                <DiagnosticsIcon />
                Diagnostics
              </button>
            </div>
          </>
        )}
      </footer>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {/* Name the current routing */}
      <Dialog
        open={!!pending}
        title="Save Macro"
        onClose={() => setPending(null)}
        onSubmit={savePending}
        actions={
          <>
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </>
        }
      >
        <label className="field">
          <span className="field__label">Name:</span>
          <input
            className="field__input"
            autoFocus
            value={pendingName}
            onChange={(e) => setPendingName(e.target.value)}
          />
        </label>
        {pending && (
          <div className="routes">
            {describeRoutes(pending, hub, online).map((r, i) => (
              <div key={i}>
                <span>{r.out}</span>
                <span>← {r.inp}</span>
              </div>
            ))}
          </div>
        )}
      </Dialog>

      {/* Paste a routing block */}
      <Dialog
        open={pasteOpen}
        title="Paste Routing Block"
        width={560}
        onClose={() => setPasteOpen(false)}
        onSubmit={savePasted}
        actions={
          <>
            <Button onClick={() => setPasteOpen(false)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </>
        }
      >
        <label className="field">
          <span className="field__label">Name:</span>
          <input
            className="field__input"
            autoFocus
            value={pasteName}
            onChange={(e) => setPasteName(e.target.value)}
          />
        </label>
        <textarea
          className="field__input"
          rows={8}
          aria-label="Routing block"
          placeholder={'VIDEO OUTPUT ROUTING:\n0 1\n1 2\n2 3'}
          value={pasteText}
          onChange={(e) => {
            setPasteText(e.target.value);
            setPasteError('');
          }}
        />
        {pasteError ? (
          <p className="dialog__error" role="alert">
            {pasteError}
          </p>
        ) : (
          <p className="dialog__note">
            One route per line: output number, then input number, both starting at 0.
          </p>
        )}
      </Dialog>

      {/* Edit / delete a macro */}
      <Dialog
        open={!!editing}
        title="Edit Macro"
        onClose={() => setEditing(null)}
        onSubmit={() => {
          if (editing && editName.trim()) updateMacro(editing.id, { name: editName.trim() });
          setEditing(null);
        }}
        actions={
          <>
            <Button
              variant="danger"
              onClick={() => {
                if (editing) deleteMacro(editing.id);
                setEditing(null);
              }}
            >
              Delete
            </Button>
            <span className="spacer" />
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </>
        }
      >
        <label className="field">
          <span className="field__label">Name:</span>
          <input className="field__input" autoFocus value={editName} onChange={(e) => setEditName(e.target.value)} />
        </label>
        {editing && (
          <div className="routes">
            {describeRoutes(editing, hub, online).map((r, i) => (
              <div key={i}>
                <span>{r.out}</span>
                <span>← {r.inp}</span>
              </div>
            ))}
          </div>
        )}
      </Dialog>

      {/* Export */}
      <Dialog
        open={exportText !== null}
        title="Export Macros"
        width={640}
        onClose={() => setExportText(null)}
        actions={
          <>
            <Button
              onClick={() => void navigator.clipboard?.writeText(exportText ?? '').then(() => showToast('Copied'))}
            >
              Copy
            </Button>
            <Button onClick={() => exportText && downloadText(exportName, exportText)}>Save File</Button>
            <Button onClick={() => setExportText(null)}>Close</Button>
          </>
        }
      >
        <textarea className="field__input code" readOnly rows={12} value={exportText ?? ''} aria-label="Macro file" />
        <p className="dialog__note">
          Each routing line is "output input", numbered from 0. Import it on any Videohub that has those inputs and
          outputs.
        </p>
      </Dialog>

      {/* Import */}
      <Dialog
        open={importOpen}
        title="Import Macros"
        width={640}
        onClose={() => setImportOpen(false)}
        actions={
          <>
            <Button onClick={() => fileInput.current?.click()}>Choose File…</Button>
            <span className="spacer" />
            <Button onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button disabled={!importText.trim()} onClick={runImport}>
              Import
            </Button>
          </>
        }
      >
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            void file.text().then((text) => {
              setImportText(text);
              setImportError('');
            });
          }}
        />
        <textarea
          className="field__input code"
          rows={12}
          aria-label="Macro file"
          placeholder={'{\n  "macros": [\n    { "name": "All to CAM 1", "routing": ["0 0", "1 0", "2 0"] }\n  ]\n}'}
          value={importText}
          onChange={(e) => {
            setImportText(e.target.value);
            setImportError('');
          }}
        />
        {importError ? (
          <p className="dialog__error" role="alert">
            {importError}
          </p>
        ) : (
          <p className="dialog__note">
            Choose an exported file or paste its contents. Macros whose routes are already saved are skipped.
          </p>
        )}
      </Dialog>

      {/* Import result */}
      <Dialog
        open={!!importResult}
        title="Import Macros"
        onClose={() => setImportResult(null)}
        actions={<Button onClick={() => setImportResult(null)}>OK</Button>}
      >
        {importResult && (
          <>
            <p>
              {importResult.added.length === 0
                ? 'No macros were added.'
                : `Added ${importResult.added.length} macro${importResult.added.length === 1 ? '' : 's'}.`}
            </p>
            {importResult.skipped.length > 0 && (
              <>
                <p>Skipped {importResult.skipped.length}:</p>
                <div className="routes routes--wrap">
                  {importResult.skipped.map((s, i) => (
                    <div key={i}>
                      <span>{s.name}</span>
                      <span>{s.reason}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Dialog>

      {/* Protocol log */}
      <Dialog
        open={logOpen}
        title="Diagnostics"
        width={720}
        onClose={() => setLogOpen(false)}
        actions={
          <>
            <Button onClick={() => setLogText(readLog())}>Refresh</Button>
            <Button onClick={() => void navigator.clipboard?.writeText(logText)}>Copy</Button>
            <Button onClick={() => setLogOpen(false)}>Close</Button>
          </>
        }
      >
        <textarea className="log" readOnly value={logText} aria-label="Protocol log" />
      </Dialog>
    </div>
  );
};
