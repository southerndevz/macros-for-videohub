import { describe, it, expect } from 'vitest';
import {
  serializeRoute,
  serializeLabels,
  serializeLock,
  serializePing,
  serializeRequest,
} from '../src/serializer.js';

describe('Serializers', () => {
  it('serializes single and batch routes', () => {
    const single = serializeRoute([{ out: 0, in: 5 }]);
    expect(single).toBe('VIDEO OUTPUT ROUTING:\n0 5\n\n');

    const batch = serializeRoute([
      { out: 0, in: 10 },
      { out: 1, in: null }, // unrouted
      { out: 2, in: 15 },
    ]);
    expect(batch).toBe('VIDEO OUTPUT ROUTING:\n0 10\n1 -1\n2 15\n\n');
  });

  it('validates geometry bounds when serializing routes', () => {
    const geometry = { inputs: 20, outputs: 20 };

    expect(() =>
      serializeRoute([{ out: 25, in: 0 }], geometry)
    ).toThrow(RangeError);

    expect(() =>
      serializeRoute([{ out: 0, in: 25 }], geometry)
    ).toThrow(RangeError);

    expect(() =>
      serializeRoute([{ out: 0, in: null }], geometry)
    ).not.toThrow();
  });

  it('serializes label commands', () => {
    const inputLabels = serializeLabels('input', [
      { index: 0, name: 'CAM 1' },
      { index: 1, name: 'CAM 2\nPROD' }, // strips newlines
    ]);
    expect(inputLabels).toBe('INPUT LABELS:\n0 CAM 1\n1 CAM 2 PROD\n\n');

    const outputLabels = serializeLabels('output', [
      { index: 0, name: 'MON 1' },
    ]);
    expect(outputLabels).toBe('OUTPUT LABELS:\n0 MON 1\n\n');
  });

  it('serializes locks', () => {
    expect(serializeLock(5, 'O')).toBe('VIDEO OUTPUT LOCKS:\n5 O\n\n');
    expect(serializeLock(5, 'U')).toBe('VIDEO OUTPUT LOCKS:\n5 U\n\n');
  });

  it('serializes ping and request', () => {
    expect(serializePing()).toBe('PING:\n\n');
    expect(serializeRequest('VIDEO OUTPUT ROUTING')).toBe('VIDEO OUTPUT ROUTING:\n\n');
    expect(serializeRequest('CONFIGURATION:')).toBe('CONFIGURATION:\n\n');
  });
});
