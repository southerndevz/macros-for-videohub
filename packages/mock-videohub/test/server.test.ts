import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as net from 'node:net';
import { MockVideohubServer } from '../src/server.js';

describe('MockVideohubServer', () => {
  let server: MockVideohubServer;
  let port: number;

  beforeAll(async () => {
    server = new MockVideohubServer({
      port: 0, // dynamic port for testing
      lockedOutputs: new Set([7]),
    });
    port = await server.start();
  });

  afterAll(async () => {
    await server.stop();
  });

  function connectClient(): Promise<{ socket: net.Socket; initialData: string }> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ port, host: '127.0.0.1' });
      let data = '';

      socket.on('data', (chunk) => {
        data += chunk.toString('utf8');
        if (data.includes('END PRELUDE:\n\n')) {
          resolve({ socket, initialData: data });
        }
      });

      socket.on('error', reject);
    });
  }

  function sendAndReceive(socket: net.Socket, text: string): Promise<string> {
    return new Promise((resolve) => {
      let received = '';
      const onData = (chunk: Buffer) => {
        received += chunk.toString('utf8');
        if (received.includes('\n\n')) {
          socket.off('data', onData);
          resolve(received);
        }
      };
      socket.on('data', onData);
      socket.write(text);
    });
  }

  it('streams 40x40 prelude on connection until END PRELUDE:', async () => {
    const { socket, initialData } = await connectClient();
    expect(initialData).toContain('PROTOCOL PREAMBLE:\nVersion: 2.8');
    expect(initialData).toContain('Model name: Blackmagic Videohub 40x40 12G');
    expect(initialData).toContain('END PRELUDE:\n\n');
    socket.destroy();
  });

  it('answers PING: with ACK', async () => {
    const { socket } = await connectClient();
    const res = await sendAndReceive(socket, 'PING:\n\n');
    expect(res).toBe('ACK\n\n');
    socket.destroy();
  });

  it('accepts valid routing commands with ACK and broadcasts update', async () => {
    const client1 = await connectClient();
    const client2 = await connectClient();

    const broadcastPromise = new Promise<string>((resolve) => {
      client2.socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (text.includes('VIDEO OUTPUT ROUTING:')) {
          resolve(text);
        }
      });
    });

    const res = await sendAndReceive(client1.socket, 'VIDEO OUTPUT ROUTING:\n0 15\n\n');
    expect(res).toContain('ACK\n\n');

    const broadcast = await broadcastPromise;
    expect(broadcast).toContain('VIDEO OUTPUT ROUTING:\n0 15\n\n');
    expect(server.getRoute(0)).toBe(15);

    client1.socket.destroy();
    client2.socket.destroy();
  });

  it('rejects routing to locked output with NAK', async () => {
    const { socket } = await connectClient();
    // Output 7 is configured as locked
    const res = await sendAndReceive(socket, 'VIDEO OUTPUT ROUTING:\n7 3\n\n');
    expect(res).toBe('NAK\n\n');
    socket.destroy();
  });

  it('handles resend request for VIDEO OUTPUT ROUTING:', async () => {
    const { socket } = await connectClient();
    const res = await sendAndReceive(socket, 'VIDEO OUTPUT ROUTING:\n\n');
    expect(res).toContain('ACK\n\n');
    socket.destroy();
  });
});
