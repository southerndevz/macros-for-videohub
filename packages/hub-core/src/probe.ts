import { StreamParser, decodeBlock } from '@videohub/protocol';
import type { Transport } from './types.js';

export interface ProbedHub {
  host: string;
  port: number;
  modelName: string;
  friendlyName: string;
  uniqueId: string;
  videoInputs: number;
  videoOutputs: number;
}

export class ProbeError extends Error {
  constructor(
    message: string,
    /** 'unreachable': nothing answered. 'not-videohub': something answered, but not a Videohub. */
    public readonly reason: 'unreachable' | 'not-videohub'
  ) {
    super(message);
    this.name = 'ProbeError';
  }
}

/**
 * Connect, read the device block the hub sends on connect, and disconnect.
 * Nothing is sent to the hub, so this never changes anything on it.
 */
export async function probeVideohub(
  transport: Transport,
  host: string,
  port = 9990,
  timeoutMs = 5000
): Promise<ProbedHub> {
  const parser = new StreamParser();
  let settle: (result: ProbedHub | ProbeError) => void = () => {};
  const done = new Promise<ProbedHub | ProbeError>((resolve) => (settle = resolve));
  let sawPreamble = false;
  let connected = false;

  transport.onData((data) => {
    for (const block of parser.feed(data)) {
      if (block.name === 'PROTOCOL PREAMBLE') sawPreamble = true;
      const msg = decodeBlock(block);
      if (msg.type !== 'device') continue;
      const d = msg.device;
      if (d.present === false) {
        settle(new ProbeError(`The Videohub at ${host} reports no device present`, 'not-videohub'));
      } else {
        settle({
          host,
          port,
          modelName: d.modelName || 'Videohub',
          friendlyName: d.friendlyName || d.modelName || host,
          uniqueId: d.uniqueId || '',
          videoInputs: d.videoInputs ?? 0,
          videoOutputs: d.videoOutputs ?? 0,
        });
      }
    }
  });
  transport.onClose(() =>
    settle(
      sawPreamble
        ? new ProbeError(`${host} closed the connection before describing itself`, 'not-videohub')
        : new ProbeError(`Nothing answered at ${host}:${port}`, 'unreachable')
    )
  );
  transport.onError(() => {});

  const timer = setTimeout(() => {
    if (!connected) settle(new ProbeError(`No answer from ${host}:${port}`, 'unreachable'));
    else if (sawPreamble) settle(new ProbeError(`${host} did not describe itself in time`, 'not-videohub'));
    else settle(new ProbeError(`${host}:${port} answered, but not like a Videohub`, 'not-videohub'));
  }, timeoutMs);

  // Don't wait on the connect itself: the timeout above must be able to end a slow one.
  transport.connect(host, port).then(
    () => (connected = true),
    () => settle(new ProbeError(`Nothing answered at ${host}:${port}`, 'unreachable'))
  );

  const result = await done;
  clearTimeout(timer);
  await transport.close().catch(() => {});
  if (result instanceof ProbeError) throw result;
  return result;
}
