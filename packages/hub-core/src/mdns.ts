import { Bonjour, type Service } from 'bonjour-service';

export interface DiscoveredHub {
  name: string;
  host: string;
  port: number;
  addresses: string[];
  model?: string;
  uniqueId?: string;
}

export class MdnsDiscovery {
  private bonjour: Bonjour | null = null;
  private browser: any = null;
  private discovered: Map<string, DiscoveredHub> = new Map();
  private listeners: ((hubs: DiscoveredHub[]) => void)[] = [];

  public start(): void {
    if (this.bonjour) return;

    this.bonjour = new Bonjour();
    this.browser = this.bonjour.find({ type: 'blackmagic' }, (service: Service) => {
      this.handleService(service);
    });
  }

  private handleService(service: Service): void {
    const addresses = service.addresses || [];
    const ipv4 = addresses.find((ip) => ip.includes('.')) || service.host;

    const hub: DiscoveredHub = {
      name: service.name,
      host: ipv4,
      port: service.port || 9990,
      addresses,
      model: service.txt?.model,
      uniqueId: service.txt?.uniqueId,
    };

    const key = `${hub.host}:${hub.port}`;
    this.discovered.set(key, hub);
    this.notify();
  }

  public getDiscovered(): DiscoveredHub[] {
    return Array.from(this.discovered.values());
  }

  public onDiscovery(cb: (hubs: DiscoveredHub[]) => void): () => void {
    this.listeners.push(cb);
    cb(this.getDiscovered());
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  private notify(): void {
    const list = this.getDiscovered();
    for (const listener of this.listeners) {
      try {
        listener(list);
      } catch {}
    }
  }

  public stop(): void {
    if (this.browser) {
      this.browser.stop();
      this.browser = null;
    }
    if (this.bonjour) {
      this.bonjour.destroy();
      this.bonjour = null;
    }
  }
}
