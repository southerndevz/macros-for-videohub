import React, { useEffect, useRef, useState } from 'react';
import { useHubStore, type SavedHub } from '../stores/hub-store.js';
import { exportMacros } from '@videohub/hub-core';
import { useMacroStore, macrosForHub } from '../stores/macro-store.js';
import { formatMacroFile, macroFileName, downloadText } from '../utils/macro-file.js';
import { probeHub, type ProbedHub } from '../utils/probe.js';
import { discoverHubs, serverInfo, signOut } from '../server-api.js';
import { resolveHubImage } from '../brand.js';
import { Dialog } from '../components/Dialog.js';
import { Button } from '../components/Button.js';
import {
  AccountIcon,
  ChevronIcon,
  ConnectIcon,
  KeyIcon,
  NetworkIcon,
  PlusIcon,
  SignOutIcon,
  TrashIcon,
} from '../components/Icons.js';
import { PasswordDialog } from '../components/PasswordDialog.js';

interface SetupScreenProps {
  /** Hub currently being connected to, if any. */
  connectingId: string | null;
  /** Last connection failure, keyed by hub id. */
  error: { hubId: string; message: string } | null;
  onSelectHub: (hub: SavedHub) => void;
}

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d?\d)$/;

export const SetupScreen: React.FC<SetupScreenProps> = ({ connectingId, error, onSelectHub }) => {
  const { savedHubs, activeHubId, addHub, removeHub, updateHub } = useHubStore();
  const [index, setIndex] = useState(() => Math.max(0, savedHubs.findIndex((h) => h.id === activeHubId)));
  const [addOpen, setAddOpen] = useState(false);
  const [ip, setIp] = useState('');
  const [ipError, setIpError] = useState('');
  const [checking, setChecking] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [found, setFound] = useState<ProbedHub[]>([]);
  const [removing, setRemoving] = useState<SavedHub | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const { banks, macros, removeHubMacros } = useMacroStore();

  // Macros are deleted together with their hub, unless the same hub is also listed under another address.
  const removingShared = !!removing && savedHubs.some((h) => h.id !== removing.id && h.uniqueId === removing.uniqueId);
  const removingMacros =
    removing && removing.uniqueId && !removingShared ? macrosForHub({ banks, macros }, removing.uniqueId) : [];

  const exportRemoving = () => {
    if (!removing || removingMacros.length === 0) return;
    const { inputs, outputs } = removingMacros[0]!.geometry;
    const file = exportMacros(removingMacros, { name: removing.name, model: removing.modelName, inputs, outputs });
    downloadText(macroFileName(removing.name), formatMacroFile(file));
  };
  const track = useRef<HTMLDivElement>(null);

  const goTo = (i: number, smooth = true) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  };

  // Start on the hub that was used last.
  useEffect(() => goTo(index, false), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Hubs saved before devices were checked on adding: fill in their details now.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const hub of savedHubs.filter((h) => !h.uniqueId)) {
        const info = await probeHub(hub.ip, hub.port).catch(() => null);
        if (cancelled) return;
        if (info) {
          updateHub(hub.id, {
            modelName: info.modelName,
            uniqueId: info.uniqueId,
            name: hub.name === hub.ip ? info.friendlyName : hub.name,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const isSaved = (h: { ip?: string; host?: string; uniqueId?: string }) =>
    savedHubs.some((s) => s.ip === (h.ip ?? h.host) || (!!h.uniqueId && s.uniqueId === h.uniqueId));

  const openAdd = () => {
    setIp('');
    setIpError('');
    setUnreachable(false);
    setChecking(false);
    setAddOpen(true);
  };

  // Videohubs announcing themselves on the network show up as cards once checked.
  useEffect(() => {
    if (!serverInfo.discovery) return;
    let cancelled = false;
    void discoverHubs()
      .then((hubs) => Promise.all(hubs.map((h) => probeHub(h.host, h.port).catch(() => null))))
      .then((probed) => {
        if (!cancelled) setFound(probed.filter((h): h is ProbedHub => !!h));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Saved hubs first, then network finds that aren't saved yet.
  const toCard = (h: ProbedHub): SavedHub => ({
    id: `found-${h.uniqueId || h.host}`,
    name: h.friendlyName,
    ip: h.host,
    port: h.port,
    modelName: h.modelName,
    uniqueId: h.uniqueId,
  });
  const cards: (SavedHub & { found?: boolean })[] = [
    ...savedHubs,
    ...found.filter((h) => !isSaved(h)).map((h) => ({ ...toCard(h), found: true })),
  ];

  // Opening a network find saves it, so its macros have somewhere to live.
  const openCard = (hub: SavedHub & { found?: boolean }) => {
    if (!hub.found) return onSelectHub(hub);
    const { id: _temp, found: _f, ...details } = hub;
    onSelectHub({ ...details, id: addHub(details) });
  };

  const saveProbed = (info: ProbedHub) => {
    addHub({ name: info.friendlyName, ip: info.host, port: info.port, modelName: info.modelName, uniqueId: info.uniqueId });
    setAddOpen(false);
    requestAnimationFrame(() => goTo(savedHubs.length));
  };

  const submitAdd = async () => {
    const value = ip.trim();
    if (checking) return;
    if (value !== 'localhost' && !IPV4.test(value)) {
      setIpError('Enter a valid IP address, for example 192.168.10.50');
      return;
    }
    if (savedHubs.some((h) => h.ip === value)) {
      setIpError('That Videohub is already in the list');
      return;
    }
    setChecking(true);
    setUnreachable(false);
    try {
      const info = await probeHub(value);
      const same = savedHubs.find((h) => info.uniqueId && h.uniqueId === info.uniqueId);
      if (same) setIpError(`That Videohub is already in the list as ${same.name} (${same.ip})`);
      else saveProbed(info);
    } catch (err) {
      setIpError(err instanceof Error ? err.message : String(err));
      setUnreachable((err as { reason?: string }).reason === 'unreachable');
    } finally {
      setChecking(false);
    }
  };

  // For a Videohub that is switched off or not on the network yet.
  const addAnyway = () => {
    const value = ip.trim();
    addHub({ name: value, ip: value, port: 9990, modelName: 'Videohub', uniqueId: '' });
    setAddOpen(false);
    requestAnimationFrame(() => goTo(savedHubs.length));
  };

  return (
    <div className="setup">
      {cards.length === 0 ? (
        <div className="empty">
          <div className="empty__circle">?</div>
          <p className="empty__title">No Videohub found</p>
          <p className="empty__text">
            Check that your Videohub is connected properly
            <br />
            or{' '}
            <button type="button" className="link" onClick={openAdd}>
              Manually enter an IP address
            </button>
            .
          </p>
        </div>
      ) : (
        <>
          <div
            className="carousel"
            ref={track}
            onScroll={(e) => {
              const el = e.currentTarget;
              setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
            }}
          >
            {cards.map((hub) => {
              const connecting = connectingId === hub.id;
              const failed = error?.hubId === hub.id;
              return (
                <section className="hubcard" key={hub.id} aria-label={hub.name}>
                  <img
                    className="hubcard__image"
                    src={resolveHubImage(hub.modelName)}
                    alt=""
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                    onClick={() => !connectingId && openCard(hub)}
                  />
                  <h2 className="hubcard__model">{hub.modelName}</h2>
                  <p className="hubcard__name">
                    {hub.name === hub.ip ? hub.ip : `${hub.name} · ${hub.ip}`}
                    <NetworkIcon />
                  </p>
                  <div className="hubcard__actions">
                    <button
                      type="button"
                      className="roundbtn"
                      aria-label={`Open ${hub.name}`}
                      disabled={!!connectingId}
                      onClick={() => openCard(hub)}
                    >
                      <ConnectIcon />
                    </button>
                    {!hub.found && (
                      <button
                        type="button"
                        className="roundbtn roundbtn--small"
                        aria-label={`Remove ${hub.name}`}
                        disabled={!!connectingId}
                        onClick={() => setRemoving(hub)}
                      >
                        <TrashIcon />
                      </button>
                    )}
                  </div>
                  <p className={`hubcard__status${failed ? ' hubcard__status--error' : ''}`} role="status">
                    {connecting ? 'Connecting…' : failed ? error.message : ''}
                  </p>
                </section>
              );
            })}
          </div>

          {index > 0 && (
            <button
              type="button"
              className="carousel__nav carousel__nav--prev"
              aria-label="Previous Videohub"
              onClick={() => goTo(index - 1)}
            >
              <ChevronIcon dir="left" />
            </button>
          )}
          {index < cards.length - 1 && (
            <button
              type="button"
              className="carousel__nav carousel__nav--next"
              aria-label="Next Videohub"
              onClick={() => goTo(index + 1)}
            >
              <ChevronIcon dir="right" />
            </button>
          )}
          {cards.length > 1 && (
            <div className="carousel__dots" aria-hidden="true">
              {cards.map((h, i) => (
                <span key={h.id} className={`carousel__dot${i === index ? ' carousel__dot--on' : ''}`} />
              ))}
            </div>
          )}
        </>
      )}

      <button type="button" className="setup__add" aria-label="Add a Videohub" onClick={openAdd}>
        <PlusIcon />
      </button>

      {serverInfo.auth && (
        <div className="setup__account">
          <button
            type="button"
            className="setup__accountbtn"
            aria-label="Account"
            aria-haspopup="menu"
            aria-expanded={accountOpen}
            onClick={() => setAccountOpen((o) => !o)}
          >
            <AccountIcon />
          </button>
          {accountOpen && (
            <>
              <div className="menu-backdrop" onClick={() => setAccountOpen(false)} />
              <div className="menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="menu__item"
                  onClick={() => {
                    setAccountOpen(false);
                    setPasswordOpen(true);
                  }}
                >
                  <KeyIcon />
                  Change Password
                </button>
                <button type="button" role="menuitem" className="menu__item" onClick={() => void signOut()}>
                  <SignOutIcon />
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      )}
      <PasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />

      <Dialog
        open={addOpen}
        title="Add a Videohub"
        onClose={() => setAddOpen(false)}
        onSubmit={() => void submitAdd()}
        actions={
          <>
            <Button onClick={() => setAddOpen(false)}>Cancel</Button>
            {unreachable && !checking ? (
              <Button onClick={addAnyway}>Add Anyway</Button>
            ) : (
              <Button type="submit" disabled={checking}>
                {checking ? 'Checking…' : 'Add'}
              </Button>
            )}
          </>
        }
      >
        <label className="field">
          <span className="field__label">IP address:</span>
          <input
            className="field__input"
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            placeholder="0.0.0.0"
            maxLength={15}
            value={ip}
            disabled={checking}
            onChange={(e) => {
              // iOS shows a comma on the decimal pad in some regions
              setIp(e.target.value.replace(/,/g, '.').replace(/[^0-9a-zA-Z.-]/g, ''));
              setIpError('');
              setUnreachable(false);
            }}
          />
        </label>
        {checking && <p className="dialog__note">Checking for a Videohub at {ip.trim()}…</p>}
        {ipError && !checking && (
          <p className="dialog__error" role="alert">
            {ipError}
          </p>
        )}
      </Dialog>

      <Dialog
        open={!!removing}
        title="Remove Videohub"
        onClose={() => setRemoving(null)}
        actions={
          <>
            {removingMacros.length > 0 && (
              <>
                <Button onClick={exportRemoving}>Export Macros</Button>
                <span className="spacer" />
              </>
            )}
            <Button onClick={() => setRemoving(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (removing) {
                  if (removingMacros.length > 0) removeHubMacros(removing.uniqueId);
                  removeHub(removing.id);
                }
                setRemoving(null);
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        <p>
          Remove {removing?.name} ({removing?.ip}) from the list?
        </p>
        {removingMacros.length > 0 && (
          <p>
            Its {removingMacros.length === 1 ? 'macro' : `${removingMacros.length} macros`} will be deleted as well.
            Export {removingMacros.length === 1 ? 'it' : 'them'} first if you want to use{' '}
            {removingMacros.length === 1 ? 'it' : 'them'} again.
          </p>
        )}
      </Dialog>
    </div>
  );
};
