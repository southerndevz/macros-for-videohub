import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MockVideohubServer } from '../../mock-videohub/src/index.js';
import { HubSession } from '../src/hub-session.js';
import { NodeTcpTransport } from '../src/transport.js';
import { MacroEngine } from '../src/macro-engine.js';
import { CaptureSession } from '../src/capture-session.js';
import type { Macro } from '../src/types.js';

describe('HubSession & MacroEngine Integration', () => {
  let mockServer: MockVideohubServer;
  let port: number;

  beforeAll(async () => {
    mockServer = new MockVideohubServer({
      port: 0,
      lockedOutputs: new Set([7]), // Destination 7 locked
    });
    port = await mockServer.start();
  });

  afterAll(async () => {
    await mockServer.stop();
  });

  it('completes handshake and enters READY state', async () => {
    const session = new HubSession({ transport: new NodeTcpTransport(), autoReconnect: false });
    const states: string[] = [];

    session.onStateChange((s) => states.push(s));

    await session.connect('127.0.0.1', port);

    // Wait for READY
    await new Promise<void>((resolve) => {
      if (session.getState() === 'READY') resolve();
      session.onStateChange((s) => {
        if (s === 'READY') resolve();
      });
    });

    expect(states).toContain('VALIDATING');
    expect(states).toContain('CONNECTING');
    expect(states).toContain('HANDSHAKING');
    expect(states).toContain('READY');

    const hubState = session.getHubState();
    expect(hubState.ready).toBe(true);
    expect(hubState.device.modelName).toBe('Blackmagic Videohub 40x40 12G');
    expect(hubState.device.videoInputs).toBe(40);
    expect(hubState.device.videoOutputs).toBe(40);

    await session.disconnect();
  });

  it('routes crosspoints and receives pushed state update', async () => {
    const session = new HubSession({ transport: new NodeTcpTransport(), autoReconnect: false });
    await session.connect('127.0.0.1', port);

    await new Promise<void>((resolve) => {
      if (session.getState() === 'READY') resolve();
      session.onStateChange((s) => {
        if (s === 'READY') resolve();
      });
    });

    const ack = await session.route([{ out: 2, in: 18 }]);
    expect(ack).toBe('ACK');

    // Verify state update pushed back from mock server
    await new Promise<void>((resolve) => {
      if (session.getHubState().routing[2] === 18) resolve();
      session.onHubStateUpdate((s) => {
        if (s.routing[2] === 18) resolve();
      });
    });

    expect(session.getHubState().routing[2]).toBe(18);
    await session.disconnect();
  });

  it('applies macro with Skip & Warn on locked output', async () => {
    const session = new HubSession({ transport: new NodeTcpTransport(), autoReconnect: false });
    await session.connect('127.0.0.1', port);

    await new Promise<void>((resolve) => {
      if (session.getState() === 'READY') resolve();
      session.onStateChange((s) => {
        if (s === 'READY') resolve();
      });
    });

    const engine = new MacroEngine(session);

    const macro: Macro = {
      id: 'test-macro-1',
      name: 'Salvo 1',
      hubUniqueId: session.getHubState().device.uniqueId,
      geometry: { inputs: 40, outputs: 40 },
      mode: 'delta',
      routes: [
        { out: 3, in: 22 },
        { out: 7, in: 10 }, // output 7 is locked!
        { out: 8, in: 25 },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Apply with default Skip & Warn (skipLocked: true)
    const result = await engine.apply(macro, { skipLocked: true });

    expect(result.skippedLocked).toEqual([7]);
    expect(result.applied).toEqual([
      { out: 3, in: 22 },
      { out: 8, in: 25 },
    ]);
    expect(result.verified).toBe(true);

    expect(session.getHubState().routing[3]).toBe(22);
    expect(session.getHubState().routing[8]).toBe(25);

    await session.disconnect();
  });

  it('captures delta routes during live CaptureSession', async () => {
    const session = new HubSession({ transport: new NodeTcpTransport(), autoReconnect: false });
    await session.connect('127.0.0.1', port);

    await new Promise<void>((resolve) => {
      if (session.getState() === 'READY') resolve();
      session.onStateChange((s) => {
        if (s === 'READY') resolve();
      });
    });

    const capture = new CaptureSession(session);
    capture.start();
    expect(capture.isRunning()).toBe(true);

    // Make live routing change
    await session.route([
      { out: 12, in: 30 },
      { out: 14, in: 35 },
    ]);

    // Allow event loop to process pushed updates
    await new Promise((r) => setTimeout(r, 100));

    const macro = capture.stop('Captured Live Salvo', 'delta');
    expect(capture.isRunning()).toBe(false);
    expect(macro.name).toBe('Captured Live Salvo');
    expect(macro.routes).toEqual([
      { out: 12, in: 30 },
      { out: 14, in: 35 },
    ]);

    await session.disconnect();
  });
});
