import {
  StreamParser,
  applyBlock,
  createInitialHubState,
  type HubState,
  type Block,
  type OutputIndex,
  type RouteTarget,
  serializeRoute,
  serializeLock,
  serializeLabels,
  serializePing,
} from '@videohub/protocol';
import type { ConnectionState, Transport } from './types.js';
import { MockTransport } from './mock-transport.js';

export interface ProtocolLogEntry {
  timestamp: string;
  direction: 'IN' | 'OUT' | 'SYS';
  text: string;
}

export interface HubSessionOptions {
  transport?: Transport;
  autoReconnect?: boolean;
  maxLogEntries?: number;
  pingIntervalMs?: number;
  pingTimeoutMs?: number;
}

export class HubSession {
  private transport: Transport;
  private state: ConnectionState = 'IDLE';
  private hubState: HubState = createInitialHubState();
  private parser: StreamParser = new StreamParser();
  private host: string = '';
  private port: number = 9990;
  private autoReconnect: boolean;
  private maxLogEntries: number;
  private pingIntervalMs: number;
  private pingTimeoutMs: number;

  private logs: ProtocolLogEntry[] = [];
  private stateListeners: ((state: ConnectionState) => void)[] = [];
  private hubStateListeners: ((state: HubState) => void)[] = [];
  private logListeners: ((entry: ProtocolLogEntry) => void)[] = [];

  private commandQueue: {
    resolve: (reply: 'ACK' | 'NAK') => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }[] = [];

  private preambleTimer: NodeJS.Timeout | null = null;
  private preludeTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private pingWatchdogTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private explicitlyClosed = false;

  constructor(options: HubSessionOptions = {}) {
    this.transport = options.transport ?? new MockTransport();
    this.autoReconnect = options.autoReconnect ?? true;
    this.maxLogEntries = options.maxLogEntries ?? 500;
    this.pingIntervalMs = options.pingIntervalMs ?? 10000;
    this.pingTimeoutMs = options.pingTimeoutMs ?? 5000;

    this.transport.onData((data) => this.handleData(data));
    this.transport.onClose((hadError) => this.handleClose(hadError));
    this.transport.onError((err) => this.handleError(err));
  }

  public getState(): ConnectionState {
    return this.state;
  }

  public getHubState(): HubState {
    return this.hubState;
  }

  public getLogs(): ProtocolLogEntry[] {
    return [...this.logs];
  }

  public onStateChange(cb: (state: ConnectionState) => void): () => void {
    this.stateListeners.push(cb);
    return () => {
      this.stateListeners = this.stateListeners.filter((l) => l !== cb);
    };
  }

  public onHubStateUpdate(cb: (state: HubState) => void): () => void {
    this.hubStateListeners.push(cb);
    return () => {
      this.hubStateListeners = this.hubStateListeners.filter((l) => l !== cb);
    };
  }

  public onLogEntry(cb: (entry: ProtocolLogEntry) => void): () => void {
    this.logListeners.push(cb);
    return () => {
      this.logListeners = this.logListeners.filter((l) => l !== cb);
    };
  }

  public async connect(host: string, port = 9990): Promise<void> {
    this.host = host.trim();
    this.port = port;
    this.explicitlyClosed = false;
    this.reconnectAttempt = 0;

    // A new connection may be to a different (smaller) hub: start from a clean
    // slate so nothing of the previous hub's routing or labels is left behind.
    this.hubState = createInitialHubState();
    this.notifyHubState();

    this.log('SYS', `Initiating connection to ${this.host}:${this.port}...`);
    this.setState('VALIDATING');

    // IPv4 validation
    const ipv4Regex =
      /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (this.host !== 'localhost' && !ipv4Regex.test(this.host)) {
      const err = new Error(`Invalid IPv4 address: ${this.host}`);
      this.log('SYS', `Validation error: ${err.message}`);
      this.setState('ERROR');
      throw err;
    }

    await this.doConnect();
  }

  private async doConnect(): Promise<void> {
    this.setState('CONNECTING');
    this.parser.reset();
    this.clearCommandQueue('Connection reset during handshake');
    this.clearTimers();

    try {
      await this.transport.connect(this.host, this.port);
      this.log('SYS', `Connected to ${this.host}:${this.port}. Waiting for preamble...`);
      this.setState('HANDSHAKING');

      // Handshake timers: preamble in 3s, prelude in 10s
      this.preambleTimer = setTimeout(() => {
        this.log('SYS', 'Handshake error: Preamble timeout (3s). Hub did not send protocol header.');
        this.handleFailure();
      }, 3000);

      this.preludeTimer = setTimeout(() => {
        this.log('SYS', 'Handshake error: Prelude timeout (10s). Hub did not send END PRELUDE.');
        this.handleFailure();
      }, 10000);
    } catch (err: any) {
      this.log('SYS', `Connection error: ${err.message}`);
      this.handleFailure();
    }
  }

  private handleData(data: string): void {
    this.log('IN', data);
    const blocks = this.parser.feed(data);

    for (const block of blocks) {
      this.processBlock(block);
    }
  }

  private processBlock(block: Block): void {
    if (block.name === 'PROTOCOL PREAMBLE') {
      if (this.preambleTimer) {
        clearTimeout(this.preambleTimer);
        this.preambleTimer = null;
      }
    }

    if (block.name === 'END PRELUDE') {
      if (this.preludeTimer) {
        clearTimeout(this.preludeTimer);
        this.preludeTimer = null;
      }
      this.hubState = applyBlock(this.hubState, block);
      this.setState('READY');
      this.reconnectAttempt = 0;
      this.startPingKeepAlive();
      this.notifyHubState();
      return;
    }

    if (block.name === 'ACK' || block.name === 'NAK') {
      // Clear ping watchdog if this is an ACK for ping
      if (block.name === 'ACK' && this.pingWatchdogTimer) {
        clearTimeout(this.pingWatchdogTimer);
        this.pingWatchdogTimer = null;
      }

      // Check command queue
      const pending = this.commandQueue.shift();
      if (pending) {
        clearTimeout(pending.timer);
        pending.resolve(block.name);
      }
      return;
    }

    // Incremental or initial state updates
    this.hubState = applyBlock(this.hubState, block);
    this.notifyHubState();
  }

  private startPingKeepAlive(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);

    this.pingTimer = setInterval(async () => {
      if (this.state !== 'READY') return;

      this.log('OUT', 'PING:\n\n');
      try {
        await this.transport.send(serializePing());

        // Watchdog: expect ACK within 5s
        if (!this.pingWatchdogTimer) {
          this.pingWatchdogTimer = setTimeout(() => {
            this.log('SYS', 'Keep-alive timeout: Hub did not answer PING within 5s.');
            this.handleFailure();
          }, this.pingTimeoutMs);
        }
      } catch (err: any) {
        this.log('SYS', `Ping error: ${err.message}`);
        this.handleFailure();
      }
    }, this.pingIntervalMs);
  }

  public async sendCommand(text: string, timeoutMs = 3000): Promise<'ACK' | 'NAK'> {
    if (this.state !== 'READY') {
      throw new Error(`Cannot send command in state: ${this.state}`);
    }

    this.log('OUT', text);

    return new Promise<'ACK' | 'NAK'>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.commandQueue.findIndex((c) => c.timer === timer);
        if (idx !== -1) {
          this.commandQueue.splice(idx, 1);
        }
        reject(new Error(`Command timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.commandQueue.push({ resolve, reject, timer });
      this.transport.send(text).catch((err) => {
        clearTimeout(timer);
        const idx = this.commandQueue.findIndex((c) => c.timer === timer);
        if (idx !== -1) {
          this.commandQueue.splice(idx, 1);
        }
        reject(err);
      });
    });
  }

  public async route(
    routes: { out: OutputIndex; in: RouteTarget }[],
    geometry = { inputs: this.hubState.device.videoInputs, outputs: this.hubState.device.videoOutputs }
  ): Promise<'ACK' | 'NAK'> {
    const wire = serializeRoute(routes, geometry);
    return this.sendCommand(wire);
  }

  /**
   * Ask the hub to re-send its full routing table. This is a status request
   * only (an empty block changes nothing on the hub).
   */
  public async refreshRouting(): Promise<'ACK' | 'NAK'> {
    return this.sendCommand('VIDEO OUTPUT ROUTING:\n\n');
  }

  public async setLock(out: OutputIndex, lock: 'U' | 'O'): Promise<'ACK' | 'NAK'> {
    const wire = serializeLock(out, lock);
    return this.sendCommand(wire);
  }

  public async setLabels(kind: 'input' | 'output', labels: { index: number; name: string }[]): Promise<'ACK' | 'NAK'> {
    const wire = serializeLabels(kind, labels);
    return this.sendCommand(wire);
  }

  private handleClose(hadError: boolean): void {
    this.log('SYS', `Transport closed (hadError=${hadError})`);
    if (!this.explicitlyClosed) {
      this.handleFailure();
    }
  }

  private handleError(err: Error): void {
    this.log('SYS', `Transport error: ${err.message}`);
    if (!this.explicitlyClosed) {
      this.handleFailure();
    }
  }

  private handleFailure(): void {
    this.clearTimers();
    this.clearCommandQueue('Connection lost');
    this.transport.close().catch(() => {});

    if (this.explicitlyClosed) {
      this.setState('IDLE');
      return;
    }

    if (!this.autoReconnect) {
      this.setState('ERROR');
      return;
    }

    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    this.setState('RECONNECTING');

    // Exponential backoff with jitter: 1s -> 2s -> 4s -> ... capped at 15s
    const baseDelay = Math.min(1000 * Math.pow(2, this.reconnectAttempt), 15000);
    const jitter = (Math.random() - 0.5) * 0.4 * baseDelay; // +/- 20%
    const delay = Math.max(1000, Math.floor(baseDelay + jitter));

    this.reconnectAttempt++;
    this.log('SYS', `Reconnecting in ${delay}ms (attempt ${this.reconnectAttempt})...`);

    this.reconnectTimer = setTimeout(() => {
      this.doConnect();
    }, delay);
  }

  public async disconnect(): Promise<void> {
    this.explicitlyClosed = true;
    this.clearTimers();
    this.clearCommandQueue('Session disconnected by user');
    await this.transport.close();
    this.setState('IDLE');
    this.log('SYS', 'Session disconnected.');
  }

  private clearTimers(): void {
    if (this.preambleTimer) clearTimeout(this.preambleTimer);
    if (this.preludeTimer) clearTimeout(this.preludeTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.pingWatchdogTimer) clearTimeout(this.pingWatchdogTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    this.preambleTimer = null;
    this.preludeTimer = null;
    this.pingTimer = null;
    this.pingWatchdogTimer = null;
    this.reconnectTimer = null;
  }

  private clearCommandQueue(reason: string): void {
    while (this.commandQueue.length > 0) {
      const cmd = this.commandQueue.shift();
      if (cmd) {
        clearTimeout(cmd.timer);
        cmd.reject(new Error(reason));
      }
    }
  }

  private setState(newState: ConnectionState): void {
    if (this.state !== newState) {
      this.state = newState;
      for (const listener of this.stateListeners) {
        try {
          listener(newState);
        } catch {}
      }
    }
  }

  private notifyHubState(): void {
    for (const listener of this.hubStateListeners) {
      try {
        listener(this.hubState);
      } catch {}
    }
  }

  private log(direction: 'IN' | 'OUT' | 'SYS', text: string): void {
    const entry: ProtocolLogEntry = {
      timestamp: new Date().toISOString(),
      direction,
      text,
    };
    this.logs.push(entry);
    if (this.logs.length > this.maxLogEntries) {
      this.logs.shift();
    }
    for (const listener of this.logListeners) {
      try {
        listener(entry);
      } catch {}
    }
  }
}
