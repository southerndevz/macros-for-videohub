import type { Transport } from './types.js';

/**
 * Universal in-memory transport for testing and browser simulations.
 * Zero Node.js dependencies (safe for all browser and Electron renderer environments).
 */
export class MockTransport implements Transport {
  private peer: MockTransport | null = null;
  private dataCallbacks: ((data: string) => void)[] = [];
  private closeCallbacks: ((hadError: boolean) => void)[] = [];
  private errorCallbacks: ((err: Error) => void)[] = [];
  public isConnected = false;

  public setPeer(peer: MockTransport): void {
    this.peer = peer;
  }

  public connect(_host: string, _port: number): Promise<void> {
    this.isConnected = true;
    return Promise.resolve();
  }

  public send(data: string): Promise<void> {
    if (!this.isConnected) {
      return Promise.reject(new Error('MockTransport not connected'));
    }
    if (this.peer && this.peer.isConnected) {
      this.peer.receive(data);
    }
    return Promise.resolve();
  }

  public receive(data: string): void {
    for (const cb of this.dataCallbacks) {
      cb(data);
    }
  }

  public close(): Promise<void> {
    this.isConnected = false;
    for (const cb of this.closeCallbacks) {
      cb(false);
    }
    return Promise.resolve();
  }

  public simulateError(err: Error): void {
    for (const cb of this.errorCallbacks) {
      cb(err);
    }
  }

  public onData(cb: (data: string) => void): void {
    this.dataCallbacks.push(cb);
  }

  public onClose(cb: (hadError: boolean) => void): void {
    this.closeCallbacks.push(cb);
  }

  public onError(cb: (err: Error) => void): void {
    this.errorCallbacks.push(cb);
  }
}
