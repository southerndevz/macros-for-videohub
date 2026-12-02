import * as net from 'node:net';
import type { Transport } from './types.js';
export { MockTransport } from './mock-transport.js';

export class NodeTcpTransport implements Transport {
  private socket: net.Socket | null = null;
  private dataCallbacks: ((data: string) => void)[] = [];
  private closeCallbacks: ((hadError: boolean) => void)[] = [];
  private errorCallbacks: ((err: Error) => void)[] = [];

  public connect(host: string, port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.close();

      const socket = new net.Socket();
      this.socket = socket;

      let connected = false;

      socket.once('connect', () => {
        connected = true;
        resolve();
      });

      socket.on('data', (chunk) => {
        const str = chunk.toString('utf8');
        for (const cb of this.dataCallbacks) {
          cb(str);
        }
      });

      socket.on('close', (hadError) => {
        for (const cb of this.closeCallbacks) {
          cb(hadError);
        }
      });

      socket.on('error', (err) => {
        if (!connected) {
          reject(err);
        }
        for (const cb of this.errorCallbacks) {
          cb(err);
        }
      });

      socket.connect(port, host);
    });
  }

  public send(data: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        reject(new Error('Socket is not connected'));
        return;
      }

      this.socket.write(data, 'utf8', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  public close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.socket && !this.socket.destroyed) {
        this.socket.destroy();
      }
      this.socket = null;
      resolve();
    });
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
