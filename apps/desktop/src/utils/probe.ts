import { probeVideohub, type ProbedHub } from '@videohub/hub-core';
import { WsTransport } from '../transport/ws-transport.js';

export type { ProbedHub };

/** Ask the device at this address what it is, through the server's bridge. Read-only. */
export const probeHub = (ip: string, port = 9990): Promise<ProbedHub> => probeVideohub(new WsTransport(), ip, port);
