import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as net from 'node:net';
import { MockVideohubServer } from '@videohub/mock-videohub';
import { NodeTcpTransport } from '../src/transport.js';
import { probeVideohub, ProbeError } from '../src/probe.js';

describe('probeVideohub', () => {
  let hub: MockVideohubServer;
  let hubPort: number;
  let other: net.Server;
  let otherPort: number;

  beforeAll(async () => {
    hub = new MockVideohubServer({ port: 0, uniqueId: 'PROBE-TEST-ID' });
    hubPort = await hub.start();
    // Something that accepts connections but never speaks the protocol.
    other = net.createServer((s) => s.write('HTTP/1.1 400 Bad Request\r\n\r\n'));
    await new Promise<void>((r) => other.listen(0, '127.0.0.1', r));
    otherPort = (other.address() as net.AddressInfo).port;
  });

  afterAll(async () => {
    await hub.stop();
    await new Promise((r) => other.close(r));
  });

  it('reads the model, name and unique ID', async () => {
    const found = await probeVideohub(new NodeTcpTransport(), '127.0.0.1', hubPort);
    expect(found.modelName).toContain('Videohub');
    expect(found.uniqueId).toBe('PROBE-TEST-ID');
    expect(found.videoInputs).toBeGreaterThan(0);
    expect(found.videoOutputs).toBeGreaterThan(0);
  });

  it('reports a closed port as unreachable', async () => {
    const free = net.createServer();
    await new Promise<void>((r) => free.listen(0, '127.0.0.1', r));
    const port = (free.address() as net.AddressInfo).port;
    await new Promise((r) => free.close(r));

    const err = await probeVideohub(new NodeTcpTransport(), '127.0.0.1', port).catch((e) => e);
    expect(err).toBeInstanceOf(ProbeError);
    expect(err.reason).toBe('unreachable');
  });

  it('rejects a device that is not a Videohub', async () => {
    const err = await probeVideohub(new NodeTcpTransport(), '127.0.0.1', otherPort, 800).catch((e) => e);
    expect(err).toBeInstanceOf(ProbeError);
    expect(err.reason).toBe('not-videohub');
  });
});
