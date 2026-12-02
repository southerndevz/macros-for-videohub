import React, { useMemo, useState } from 'react';
import { HubSession, MockTransport } from '@videohub/hub-core';
import { WsTransport } from './transport/ws-transport.js';
import { useHubStore, type SavedHub } from './stores/hub-store.js';
import { useHubState } from './hooks/use-hub.js';
import { brand } from './brand.js';
import { AppBar } from './components/AppBar.js';
import { SetupScreen } from './screens/SetupScreen.js';
import { MacrosScreen } from './screens/MacrosScreen.js';
import { PasswordDialog } from './components/PasswordDialog.js';
import { serverInfo } from './server-api.js';

const CONNECT_TIMEOUT_MS = 12_000;

/** Connect and wait for the hub's full status dump; give up cleanly on the first failure. */
function connectAndWait(session: HubSession, hub: SavedHub): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const finish = (err?: Error) => {
      clearTimeout(timer);
      unsubscribe();
      if (err) {
        void session.disconnect().catch(() => {});
        reject(err);
      } else {
        resolve();
      }
    };
    const unsubscribe = session.onStateChange((state) => {
      if (state === 'READY') finish();
      else if (state === 'RECONNECTING' || state === 'ERROR') {
        finish(new Error(`Could not reach a Videohub at ${hub.ip}`));
      }
    });
    const timer = setTimeout(() => finish(new Error(`No answer from ${hub.ip}`)), CONNECT_TIMEOUT_MS);
    session.connect(hub.ip, hub.port).catch((err: Error) => finish(err));
  });
}

export const App: React.FC = () => {
  const { savedHubs, activeHubId, setActiveHub, updateHub } = useHubStore();
  const [screen, setScreen] = useState<'setup' | 'macros'>('setup');
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectedId, setConnectedId] = useState<string | null>(null);
  const [error, setError] = useState<{ hubId: string; message: string } | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(serverInfo.mustChangePassword);

  // Browser, desktop app and Docker all reach the hub through the server's bridge.
  const transport = useMemo(() => {
    if (typeof WebSocket !== 'undefined') return new WsTransport();
    return new MockTransport();
  }, []);
  const session = useMemo(() => new HubSession({ transport, autoReconnect: true }), [transport]);
  const hubState = useHubState(session);

  const selectHub = async (hub: SavedHub) => {
    setActiveHub(hub.id);
    if (connectedId === hub.id && session.getState() !== 'IDLE') {
      setScreen('macros');
      return;
    }
    setError(null);
    setConnectingId(hub.id);
    try {
      if (session.getState() !== 'IDLE') await session.disconnect();
      setConnectedId(null);
      await connectAndWait(session, hub);
      const { device } = session.getHubState();
      updateHub(hub.id, {
        modelName: device.modelName || hub.modelName,
        uniqueId: device.uniqueId || hub.uniqueId,
        // Keep a name the user gave; only replace the bare-IP placeholder.
        name: hub.name === hub.ip ? device.friendlyName || hub.name : hub.name,
      });
      setConnectedId(hub.id);
      setScreen('macros');
    } catch (err) {
      setError({ hubId: hub.id, message: err instanceof Error ? err.message : String(err) });
    } finally {
      setConnectingId(null);
    }
  };

  const activeHub = savedHubs.find((h) => h.id === activeHubId);
  const title =
    screen === 'setup'
      ? brand.appName
      : hubState.device.friendlyName || hubState.device.modelName || activeHub?.name || brand.appName;

  return (
    <div className="app">
      <AppBar title={title} />
      {screen === 'setup' ? (
        <SetupScreen connectingId={connectingId} error={error} onSelectHub={selectHub} />
      ) : (
        <MacrosScreen session={session} onSelectHub={() => setScreen('setup')} />
      )}
      <PasswordDialog open={mustChangePassword} required onClose={() => setMustChangePassword(false)} />
    </div>
  );
};
