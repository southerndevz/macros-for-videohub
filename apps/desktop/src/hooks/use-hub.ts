import { useEffect, useSyncExternalStore } from 'react';
import type { HubSession, ConnectionState } from '@videohub/hub-core';
import type { HubState } from '@videohub/protocol';

/** Live hub state: re-renders whenever the hub reports a change (from any client). */
export function useHubState(session: HubSession): HubState {
  return useSyncExternalStore(
    (cb) => session.onHubStateUpdate(cb),
    () => session.getHubState()
  );
}

export function useConnectionState(session: HubSession): ConnectionState {
  return useSyncExternalStore(
    (cb) => session.onStateChange(cb),
    () => session.getState()
  );
}

/**
 * The hub pushes every routing change, but a sleeping laptop or a phone tab in
 * the background can miss some. Ask for the full table again when the app
 * comes back to the foreground.
 */
export function useRoutingResync(session: HubSession): void {
  useEffect(() => {
    const resync = () => {
      if (document.visibilityState === 'visible' && session.getState() === 'READY') {
        session.refreshRouting().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    window.addEventListener('online', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
      window.removeEventListener('online', resync);
    };
  }, [session]);
}
