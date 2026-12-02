import { describe, it, expect } from 'vitest';
import { decodeBlock } from '../src/decoder.js';

describe('decodeBlock', () => {
  it('decodes PROTOCOL PREAMBLE', () => {
    const msg = decodeBlock({
      name: 'PROTOCOL PREAMBLE',
      lines: ['Version: 2.8'],
    });
    expect(msg).toEqual({ type: 'preamble', version: '2.8' });
  });

  it('decodes VIDEOHUB DEVICE', () => {
    const msg = decodeBlock({
      name: 'VIDEOHUB DEVICE',
      lines: [
        'Device present: true',
        'Model name: Blackmagic Videohub 40x40 12G',
        'Friendly name: Studio Hub',
        'Unique ID: 0123456789ABCDEF0123456789ABCDEF',
        'Video inputs: 40',
        'Video outputs: 40',
        'Video processing units: 0',
        'Video monitoring outputs: 0',
        'Serial ports: 0',
      ],
    });
    expect(msg.type).toBe('device');
    if (msg.type === 'device') {
      expect(msg.device.present).toBe(true);
      expect(msg.device.modelName).toBe('Blackmagic Videohub 40x40 12G');
      expect(msg.device.friendlyName).toBe('Studio Hub');
      expect(msg.device.uniqueId).toBe('0123456789ABCDEF0123456789ABCDEF');
      expect(msg.device.videoInputs).toBe(40);
      expect(msg.device.videoOutputs).toBe(40);
    }
  });

  it('decodes NETWORK INTERFACE', () => {
    const msg = decodeBlock({
      name: 'NETWORK INTERFACE 0',
      lines: [
        'Interface: 0',
        'Name: eth0',
        'Priority: 0',
        'MAC: 00:11:22:33:44:55',
        'Dynamic IP: false',
        'Current address: 192.0.2.10',
        'Current gateway: 192.0.2.1',
      ],
    });
    expect(msg.type).toBe('network');
    if (msg.type === 'network') {
      expect(msg.iface.currentAddress).toBe('192.0.2.10');
      expect(msg.iface.mac).toBe('00:11:22:33:44:55');
      expect(msg.iface.dynamicIp).toBe(false);
    }
  });

  it('decodes INPUT LABELS with spaces', () => {
    const msg = decodeBlock({
      name: 'INPUT LABELS',
      lines: ['0 CAM 1 - MAIN ON AIR', '1 SWITCHER MV'],
    });
    expect(msg).toEqual({
      type: 'inputLabels',
      labels: [
        { index: 0, name: 'CAM 1 - MAIN ON AIR' },
        { index: 1, name: 'SWITCHER MV' },
      ],
    });
  });

  it('decodes VIDEO OUTPUT LOCKS', () => {
    const msg = decodeBlock({
      name: 'VIDEO OUTPUT LOCKS',
      lines: ['0 U', '1 O', '2 L'],
    });
    expect(msg).toEqual({
      type: 'locks',
      locks: [
        { index: 0, lock: 'U' },
        { index: 1, lock: 'O' },
        { index: 2, lock: 'L' },
      ],
    });
  });

  it('decodes VIDEO OUTPUT ROUTING with -1 as null (unrouted)', () => {
    const msg = decodeBlock({
      name: 'VIDEO OUTPUT ROUTING',
      lines: ['0 10', '1 -1', '2 5'],
    });
    expect(msg).toEqual({
      type: 'routing',
      routes: [
        { output: 0, input: 10 },
        { output: 1, input: null },
        { output: 2, input: 5 },
      ],
    });
  });

  it('decodes CONFIGURATION and TAKE MODE', () => {
    const cfg = decodeBlock({
      name: 'CONFIGURATION',
      lines: ['Take Mode: true'],
    });
    expect(cfg).toEqual({ type: 'configuration', takeModeGlobal: true });

    const tm = decodeBlock({
      name: 'TAKE MODE',
      lines: ['0 true', '1 false'],
    });
    expect(tm).toEqual({
      type: 'takeMode',
      modes: [
        { index: 0, takeMode: true },
        { index: 1, takeMode: false },
      ],
    });
  });

  it('decodes ACK, NAK, END PRELUDE, and UNKNOWN', () => {
    expect(decodeBlock({ name: 'ACK', lines: [] })).toEqual({ type: 'ack' });
    expect(decodeBlock({ name: 'NAK', lines: [] })).toEqual({ type: 'nak' });
    expect(decodeBlock({ name: 'END PRELUDE', lines: [] })).toEqual({ type: 'endPrelude' });

    const unk = decodeBlock({ name: 'SOME FUTURE BLOCK', lines: ['foo: bar'] });
    expect(unk).toEqual({
      type: 'unknown',
      name: 'SOME FUTURE BLOCK',
      lines: ['foo: bar'],
    });
  });
});
