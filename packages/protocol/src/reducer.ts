import type {
  HubState,
  Block,
  OutputIndex,
  InputIndex,
  RouteTarget,
  LockState,
} from './types.js';
import { decodeBlock } from './decoder.js';

export function createInitialHubState(): HubState {
  return {
    device: {
      protocolVersion: '2.8',
      present: false,
      modelName: '',
      friendlyName: '',
      uniqueId: '',
      videoInputs: 0,
      videoOutputs: 0,
      videoProcessingUnits: 0,
      videoMonitoringOutputs: 0,
      serialPorts: 0,
    },
    network: [],
    inputLabels: [],
    outputLabels: [],
    locks: [],
    routing: [],
    takeModeGlobal: false,
    takeModePerOutput: [],
    ready: false,
    unknownBlocks: [],
  };
}

export function applyBlock(state: HubState, block: Block): HubState {
  const msg = decodeBlock(block);

  switch (msg.type) {
    case 'preamble': {
      return {
        ...state,
        device: {
          ...state.device,
          protocolVersion: msg.version,
        },
      };
    }

    case 'device': {
      const updatedDevice = {
        ...state.device,
        ...msg.device,
      };

      // Ensure arrays match new inputs/outputs sizes if available
      const inputs = updatedDevice.videoInputs;
      const outputs = updatedDevice.videoOutputs;

      const inputLabels = [...state.inputLabels];
      while (inputLabels.length < inputs) {
        inputLabels.push(`Input ${(inputLabels.length + 1).toString().padStart(2, '0')}`);
      }

      const outputLabels = [...state.outputLabels];
      const locks = [...state.locks];
      const routing = [...state.routing];
      const takeModePerOutput = [...state.takeModePerOutput];

      while (outputLabels.length < outputs) {
        const idx = outputLabels.length;
        outputLabels.push(`Output ${(idx + 1).toString().padStart(2, '0')}`);
        locks.push('U');
        routing.push(idx < inputs ? idx : 0);
        takeModePerOutput.push(false);
      }

      return {
        ...state,
        device: updatedDevice,
        inputLabels,
        outputLabels,
        locks,
        routing,
        takeModePerOutput,
      };
    }

    case 'network': {
      const iface = msg.iface;
      const ifaceIndex = iface.index ?? 0;
      const network = [...state.network];
      const existingIdx = network.findIndex((n) => n.index === ifaceIndex);

      const mergedIface = {
        index: ifaceIndex,
        name: iface.name ?? '',
        priority: iface.priority ?? 0,
        mac: iface.mac ?? '',
        dynamicIp: iface.dynamicIp ?? false,
        currentAddress: iface.currentAddress ?? '',
        currentGateway: iface.currentGateway ?? '',
        staticAddress: iface.staticAddress ?? '',
        staticGateway: iface.staticGateway ?? '',
        ...(existingIdx >= 0 ? network[existingIdx] : {}),
        ...iface,
      };

      if (existingIdx >= 0) {
        network[existingIdx] = mergedIface;
      } else {
        network.push(mergedIface);
      }

      return { ...state, network };
    }

    case 'inputLabels': {
      const inputLabels = [...state.inputLabels];
      for (const item of msg.labels) {
        while (inputLabels.length <= item.index) {
          inputLabels.push(`Input ${(inputLabels.length + 1).toString().padStart(2, '0')}`);
        }
        inputLabels[item.index] = item.name;
      }
      return { ...state, inputLabels };
    }

    case 'outputLabels': {
      const outputLabels = [...state.outputLabels];
      for (const item of msg.labels) {
        while (outputLabels.length <= item.index) {
          outputLabels.push(`Output ${(outputLabels.length + 1).toString().padStart(2, '0')}`);
        }
        outputLabels[item.index] = item.name;
      }
      return { ...state, outputLabels };
    }

    case 'locks': {
      const locks = [...state.locks];
      for (const item of msg.locks) {
        while (locks.length <= item.index) {
          locks.push('U');
        }
        locks[item.index] = item.lock;
      }
      return { ...state, locks };
    }

    case 'routing': {
      const routing = [...state.routing];
      for (const item of msg.routes) {
        while (routing.length <= item.output) {
          routing.push(null);
        }
        routing[item.output] = item.input;
      }
      return { ...state, routing };
    }

    case 'configuration': {
      return {
        ...state,
        takeModeGlobal: msg.takeModeGlobal,
      };
    }

    case 'takeMode': {
      const takeModePerOutput = [...state.takeModePerOutput];
      for (const item of msg.modes) {
        while (takeModePerOutput.length <= item.index) {
          takeModePerOutput.push(false);
        }
        takeModePerOutput[item.index] = item.takeMode;
      }
      return { ...state, takeModePerOutput };
    }

    case 'endPrelude': {
      return {
        ...state,
        ready: true,
      };
    }

    case 'unknown': {
      return {
        ...state,
        unknownBlocks: [...state.unknownBlocks, { name: msg.name, lines: msg.lines }],
      };
    }

    case 'ack':
    case 'nak':
    default:
      return state;
  }
}

// Helpers
export function routeOf(state: HubState, out: OutputIndex): RouteTarget {
  return state.routing[out] ?? null;
}

export function outputsFedBy(state: HubState, inIdx: InputIndex): OutputIndex[] {
  const result: OutputIndex[] = [];
  for (let out = 0; out < state.routing.length; out++) {
    if (state.routing[out] === inIdx) {
      result.push(out);
    }
  }
  return result;
}

export function isLockedByOther(state: HubState, out: OutputIndex): boolean {
  const lock: LockState = state.locks[out] ?? 'U';
  return lock === 'L';
}
