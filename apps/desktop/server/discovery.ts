import { MdnsDiscovery } from '@videohub/hub-core/node';

export interface FoundHub {
  host: string;
  port: number;
  name: string;
}

let running: Promise<FoundHub[]> | null = null;

/** Listens for Videohubs announcing themselves on the local network (mDNS). */
export function discoverHubs(listenMs = 2500): Promise<FoundHub[]> {
  running ??= new Promise<FoundHub[]>((resolve) => {
    const mdns = new MdnsDiscovery();
    try {
      mdns.start();
    } catch {
      resolve([]);
      return;
    }
    setTimeout(() => {
      const found = mdns.getDiscovered().map((h) => ({ host: h.host, port: h.port || 9990, name: h.name }));
      mdns.stop();
      resolve(found);
    }, listenMs);
  }).finally(() => {
    running = null;
  });
  return running;
}
