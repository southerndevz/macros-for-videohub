import * as net from 'node:net';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface MockVideohubOptions {
  port?: number;
  fixturePath?: string;
  /** Replace the Unique ID in the recorded prelude, so the simulator is not mistaken for the hub it was recorded from. */
  uniqueId?: string;
  lockedOutputs?: Set<number>;
  simulateDisconnectOnRoute?: boolean;
  simulateHangOnConnect?: boolean;
}

export class MockVideohubServer {
  private server: net.Server | null = null;
  private clients: Set<net.Socket> = new Set();
  private routing: Map<number, number> = new Map();
  private inputLabels: Map<number, string> = new Map();
  private outputLabels: Map<number, string> = new Map();
  private locks: Map<number, 'U' | 'O' | 'L'> = new Map();
  private preludeText: string = '';
  public port: number;
  public lockedOutputs: Set<number>;
  public simulateDisconnectOnRoute: boolean;
  public simulateHangOnConnect: boolean;

  constructor(options: MockVideohubOptions = {}) {
    this.port = options.port ?? 9990;
    this.lockedOutputs = new Set(options.lockedOutputs ?? []);
    this.simulateDisconnectOnRoute = options.simulateDisconnectOnRoute ?? false;
    this.simulateHangOnConnect = options.simulateHangOnConnect ?? false;

    const fixturePath =
      options.fixturePath ??
      path.resolve(__dirname, '../../protocol/test/fixtures/vh-40x40-12g.txt');

    if (fs.existsSync(fixturePath)) {
      this.preludeText = fs.readFileSync(fixturePath, 'utf8');
      if (options.uniqueId) {
        this.preludeText = this.preludeText.replace(/^Unique ID: .*$/m, `Unique ID: ${options.uniqueId}`);
      }
      if (this.lockedOutputs.size > 0) {
        for (const locked of this.lockedOutputs) {
          this.preludeText = this.preludeText.replace(
            new RegExp(`^${locked} [UOL]$`, 'm'),
            `${locked} L`
          );
        }
      }
      this.initFromFixture(this.preludeText);
    } else {
      this.initDefaults(40, 40);
    }
  }

  private initDefaults(inputs: number, outputs: number) {
    for (let i = 0; i < inputs; i++) {
      this.inputLabels.set(i, `Input ${(i + 1).toString().padStart(2, '0')}`);
    }
    for (let i = 0; i < outputs; i++) {
      this.outputLabels.set(i, `Output ${(i + 1).toString().padStart(2, '0')}`);
      this.routing.set(i, i % inputs);
      this.locks.set(i, this.lockedOutputs.has(i) ? 'L' : 'U');
    }
  }

  private initFromFixture(fixture: string) {
    this.initDefaults(40, 40);
    // Parse routing lines if present in fixture
    const routingMatch = fixture.match(/VIDEO OUTPUT ROUTING:\r?\n([\s\S]*?)\r?\n\r?\n/);
    if (routingMatch && routingMatch[1]) {
      const lines = routingMatch[1].trim().split(/\r?\n/);
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 2) {
          const out = parseInt(parts[0]!, 10);
          const inp = parseInt(parts[1]!, 10);
          if (!isNaN(out) && !isNaN(inp)) {
            this.routing.set(out, inp);
          }
        }
      }
    }
  }

  public async start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => this.handleClient(socket));

      this.server.on('error', (err) => {
        reject(err);
      });

      this.server.listen(this.port, () => {
        const addr = this.server?.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        resolve(this.port);
      });
    });
  }

  private handleClient(socket: net.Socket) {
    this.clients.add(socket);

    if (this.simulateHangOnConnect) {
      // Do not send prelude or respond
      return;
    }

    // Immediately stream initial state dump
    socket.write(this.preludeText);

    let buffer = '';

    socket.on('data', (data) => {
      buffer += data.toString('utf8');

      // Check for completed block delimited by blank line (\n\n or \r\n\r\n)
      while (true) {
        const match = buffer.match(/^([\s\S]*?\r?\n\r?\n)/);
        if (!match || !match[1]) {
          break;
        }

        const blockText = match[1];
        buffer = buffer.slice(blockText.length);
        this.processClientBlock(socket, blockText.trim());
      }
    });

    socket.on('close', () => {
      this.clients.delete(socket);
    });

    socket.on('error', () => {
      this.clients.delete(socket);
    });
  }

  private processClientBlock(socket: net.Socket, blockText: string) {
    const lines = blockText.split(/\r?\n/);
    const header = lines[0]?.trim();

    if (!header) return;

    if (header === 'PING:') {
      socket.write('ACK\n\n');
      return;
    }

    if (header === 'VIDEO OUTPUT ROUTING:') {
      const bodyLines = lines.slice(1).filter((l) => l.trim().length > 0);

      // Resend request (empty body)
      if (bodyLines.length === 0) {
        socket.write('ACK\n\n');
        let dump = 'VIDEO OUTPUT ROUTING:\n';
        for (const [out, inp] of this.routing.entries()) {
          dump += `${out} ${inp}\n`;
        }
        dump += '\n';
        socket.write(dump);
        return;
      }

      if (this.simulateDisconnectOnRoute) {
        socket.destroy();
        return;
      }

      // Check for locks
      const updates: { out: number; inp: number }[] = [];
      for (const line of bodyLines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 2) {
          const out = parseInt(parts[0]!, 10);
          const inp = parseInt(parts[1]!, 10);
          if (this.lockedOutputs.has(out) || this.locks.get(out) === 'L') {
            socket.write('NAK\n\n');
            return;
          }
          updates.push({ out, inp });
        }
      }

      // Latch changes
      socket.write('ACK\n\n');

      let broadcastBlock = 'VIDEO OUTPUT ROUTING:\n';
      for (const u of updates) {
        this.routing.set(u.out, u.inp);
        broadcastBlock += `${u.out} ${u.inp}\n`;
      }
      broadcastBlock += '\n';

      this.broadcast(broadcastBlock);
      return;
    }

    if (header === 'VIDEO OUTPUT LOCKS:') {
      const bodyLines = lines.slice(1).filter((l) => l.trim().length > 0);
      if (bodyLines.length === 0) {
        socket.write('ACK\n\n');
        let dump = 'VIDEO OUTPUT LOCKS:\n';
        for (const [out, lock] of this.locks.entries()) {
          dump += `${out} ${lock}\n`;
        }
        dump += '\n';
        socket.write(dump);
        return;
      }

      socket.write('ACK\n\n');
      let broadcastBlock = 'VIDEO OUTPUT LOCKS:\n';
      for (const line of bodyLines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 2) {
          const out = parseInt(parts[0]!, 10);
          const lock = parts[1] as 'U' | 'O';
          this.locks.set(out, lock);
          broadcastBlock += `${out} ${lock}\n`;
        }
      }
      broadcastBlock += '\n';
      this.broadcast(broadcastBlock);
      return;
    }

    if (header === 'OUTPUT LABELS:') {
      const bodyLines = lines.slice(1).filter((l) => l.trim().length > 0);
      socket.write('ACK\n\n');
      let broadcastBlock = 'OUTPUT LABELS:\n';
      for (const line of bodyLines) {
        const spaceIdx = line.indexOf(' ');
        if (spaceIdx > 0) {
          const idx = parseInt(line.substring(0, spaceIdx), 10);
          const label = line.substring(spaceIdx + 1);
          this.outputLabels.set(idx, label);
          broadcastBlock += `${idx} ${label}\n`;
        }
      }
      broadcastBlock += '\n';
      this.broadcast(broadcastBlock);
      return;
    }

    // Default ACK for any other known/unknown block
    socket.write('ACK\n\n');
  }

  public broadcast(message: string) {
    for (const client of this.clients) {
      try {
        client.write(message);
      } catch {
        // ignore closed socket errors
      }
    }
  }

  public getRoute(output: number): number | undefined {
    return this.routing.get(output);
  }

  public async stop(): Promise<void> {
    for (const client of this.clients) {
      client.destroy();
    }
    this.clients.clear();

    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => resolve());
      } else {
        resolve();
      }
    });
  }
}
