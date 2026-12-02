import type { OutputIndex, RouteTarget, IoGeometry } from './types.js';

export function serializeRoute(
  routes: { out: OutputIndex; in: RouteTarget }[],
  geometry?: IoGeometry
): string {
  if (routes.length === 0) {
    throw new Error('Cannot serialize empty routing command');
  }

  let body = 'VIDEO OUTPUT ROUTING:\n';

  for (const r of routes) {
    if (geometry) {
      if (r.out < 0 || r.out >= geometry.outputs) {
        throw new RangeError(
          `Output index ${r.out} out of bounds (max ${geometry.outputs - 1})`
        );
      }
      if (r.in !== null && (r.in < 0 || r.in >= geometry.inputs)) {
        throw new RangeError(
          `Input index ${r.in} out of bounds (max ${geometry.inputs - 1})`
        );
      }
    }

    const inVal = r.in === null ? -1 : r.in;
    body += `${r.out} ${inVal}\n`;
  }

  body += '\n';
  return body;
}

export function serializeLabels(
  kind: 'input' | 'output',
  labels: { index: number; name: string }[],
  geometry?: IoGeometry
): string {
  if (labels.length === 0) {
    throw new Error('Cannot serialize empty labels command');
  }

  const blockHeader = kind === 'input' ? 'INPUT LABELS:' : 'OUTPUT LABELS:';
  const maxIdx = geometry ? (kind === 'input' ? geometry.inputs : geometry.outputs) : Infinity;

  let body = `${blockHeader}\n`;

  for (const l of labels) {
    if (l.index < 0 || l.index >= maxIdx) {
      throw new RangeError(
        `${kind} index ${l.index} out of bounds (max ${maxIdx - 1})`
      );
    }
    // Clean label (no newlines)
    const cleanName = l.name.replace(/[\r\n]+/g, ' ').trim();
    body += `${l.index} ${cleanName}\n`;
  }

  body += '\n';
  return body;
}

export function serializeLock(
  out: OutputIndex,
  lock: 'U' | 'O',
  geometry?: IoGeometry
): string {
  if (geometry && (out < 0 || out >= geometry.outputs)) {
    throw new RangeError(`Output index ${out} out of bounds (max ${geometry.outputs - 1})`);
  }

  return `VIDEO OUTPUT LOCKS:\n${out} ${lock}\n\n`;
}

export function serializePing(): string {
  return 'PING:\n\n';
}

export function serializeRequest(blockName: string): string {
  const clean = blockName.replace(/:$/, '').trim();
  return `${clean}:\n\n`;
}
