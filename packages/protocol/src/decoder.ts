import type { Block, TypedMessage, LockState, RouteTarget, DeviceInfo, NetworkInterface } from './types.js';

export function decodeBlock(block: Block): TypedMessage {
  const name = block.name.trim();

  if (name === 'ACK') {
    return { type: 'ack' };
  }

  if (name === 'NAK') {
    return { type: 'nak' };
  }

  if (name === 'END PRELUDE') {
    return { type: 'endPrelude' };
  }

  if (name === 'PROTOCOL PREAMBLE') {
    let version = '2.3';
    for (const line of block.lines) {
      const parts = line.split(':');
      if (parts[0]?.trim() === 'Version' && parts[1]) {
        version = parts[1].trim();
      }
    }
    return { type: 'preamble', version };
  }

  if (name === 'VIDEOHUB DEVICE') {
    const device: Partial<DeviceInfo> = {};
    for (const line of block.lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.substring(0, idx).trim();
      const val = line.substring(idx + 1).trim();

      switch (key) {
        case 'Device present':
          device.present = val.toLowerCase() === 'true';
          break;
        case 'Model name':
          device.modelName = val;
          break;
        case 'Friendly name':
          device.friendlyName = val;
          break;
        case 'Unique ID':
          device.uniqueId = val;
          break;
        case 'Video inputs':
          device.videoInputs = parseInt(val, 10);
          break;
        case 'Video outputs':
          device.videoOutputs = parseInt(val, 10);
          break;
        case 'Video processing units':
          device.videoProcessingUnits = parseInt(val, 10);
          break;
        case 'Video monitoring outputs':
          device.videoMonitoringOutputs = parseInt(val, 10);
          break;
        case 'Serial ports':
          device.serialPorts = parseInt(val, 10);
          break;
      }
    }
    return { type: 'device', device };
  }

  if (name.startsWith('NETWORK INTERFACE') || name === 'NETWORK') {
    const iface: Partial<NetworkInterface> = {};
    for (const line of block.lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.substring(0, idx).trim();
      const val = line.substring(idx + 1).trim();

      switch (key.toLowerCase()) {
        case 'interface':
          iface.index = parseInt(val, 10);
          break;
        case 'name':
          iface.name = val;
          break;
        case 'priority':
          iface.priority = parseInt(val, 10);
          break;
        case 'mac':
          iface.mac = val;
          break;
        case 'dynamic ip':
          iface.dynamicIp = val.toLowerCase() === 'true';
          break;
        case 'current address':
          iface.currentAddress = val;
          break;
        case 'current gateway':
          iface.currentGateway = val;
          break;
        case 'static address':
          iface.staticAddress = val;
          break;
        case 'static gateway':
          iface.staticGateway = val;
          break;
      }
    }
    return { type: 'network', iface };
  }

  if (name === 'INPUT LABELS') {
    const labels: { index: number; name: string }[] = [];
    for (const line of block.lines) {
      const spaceIdx = line.indexOf(' ');
      if (spaceIdx > 0) {
        const index = parseInt(line.substring(0, spaceIdx), 10);
        const labelName = line.substring(spaceIdx + 1);
        if (!isNaN(index)) {
          labels.push({ index, name: labelName });
        }
      }
    }
    return { type: 'inputLabels', labels };
  }

  if (name === 'OUTPUT LABELS') {
    const labels: { index: number; name: string }[] = [];
    for (const line of block.lines) {
      const spaceIdx = line.indexOf(' ');
      if (spaceIdx > 0) {
        const index = parseInt(line.substring(0, spaceIdx), 10);
        const labelName = line.substring(spaceIdx + 1);
        if (!isNaN(index)) {
          labels.push({ index, name: labelName });
        }
      }
    }
    return { type: 'outputLabels', labels };
  }

  if (name === 'VIDEO OUTPUT LOCKS') {
    const locks: { index: number; lock: LockState }[] = [];
    for (const line of block.lines) {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const index = parseInt(parts[0]!, 10);
        const lock = parts[1] as LockState;
        if (!isNaN(index) && (lock === 'U' || lock === 'O' || lock === 'L')) {
          locks.push({ index, lock });
        }
      }
    }
    return { type: 'locks', locks };
  }

  if (name === 'VIDEO OUTPUT ROUTING') {
    const routes: { output: number; input: RouteTarget }[] = [];
    for (const line of block.lines) {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const out = parseInt(parts[0]!, 10);
        const inp = parseInt(parts[1]!, 10);
        if (!isNaN(out) && !isNaN(inp)) {
          routes.push({
            output: out,
            input: inp === -1 ? null : inp,
          });
        }
      }
    }
    return { type: 'routing', routes };
  }

  if (name === 'CONFIGURATION') {
    let takeModeGlobal = false;
    for (const line of block.lines) {
      const idx = line.indexOf(':');
      if (idx !== -1) {
        const key = line.substring(0, idx).trim();
        const val = line.substring(idx + 1).trim();
        if (key === 'Take Mode') {
          takeModeGlobal = val.toLowerCase() === 'true';
        }
      }
    }
    return { type: 'configuration', takeModeGlobal };
  }

  if (name === 'TAKE MODE') {
    const modes: { index: number; takeMode: boolean }[] = [];
    for (const line of block.lines) {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const index = parseInt(parts[0]!, 10);
        const takeMode = parts[1]?.toLowerCase() === 'true';
        if (!isNaN(index)) {
          modes.push({ index, takeMode });
        }
      }
    }
    return { type: 'takeMode', modes };
  }

  return {
    type: 'unknown',
    name: block.name,
    lines: block.lines,
  };
}
