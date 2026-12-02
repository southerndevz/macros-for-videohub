export type LockState = 'U' | 'O' | 'L'; // unlocked / owned by me / locked by other
export type InputIndex = number; // 0-based
export type OutputIndex = number; // 0-based
export type RouteTarget = InputIndex | null; // null = hub reported -1

export interface DeviceInfo {
  protocolVersion: string; // "2.8"
  present: boolean;
  modelName: string; // "Blackmagic Videohub 40x40 12G"
  friendlyName: string;
  uniqueId: string; // stable key for macros & saved hubs
  videoInputs: number;
  videoOutputs: number;
  videoProcessingUnits: number;
  videoMonitoringOutputs: number;
  serialPorts: number;
}

export interface NetworkInterface {
  index: number;
  name: string;
  priority: number;
  mac: string;
  dynamicIp: boolean;
  currentAddress: string;
  currentGateway: string;
  staticAddress: string;
  staticGateway: string;
}

export interface HubState {
  device: DeviceInfo;
  network: NetworkInterface[];
  inputLabels: string[]; // length === videoInputs
  outputLabels: string[]; // length === videoOutputs
  locks: LockState[]; // length === videoOutputs
  routing: RouteTarget[]; // length === videoOutputs (index = output)
  takeModeGlobal: boolean;
  takeModePerOutput: boolean[];
  ready: boolean; // true after END PRELUDE
  unknownBlocks: { name: string; lines: string[] }[];
}

export interface IoGeometry {
  inputs: number;
  outputs: number;
}

export const geometryOf = (d: DeviceInfo): IoGeometry => ({
  inputs: d.videoInputs,
  outputs: d.videoOutputs,
});

export interface Block {
  name: string;
  lines: string[];
}

export type TypedMessage =
  | { type: 'preamble'; version: string }
  | { type: 'device'; device: Partial<DeviceInfo> }
  | { type: 'network'; iface: Partial<NetworkInterface> }
  | { type: 'inputLabels'; labels: { index: number; name: string }[] }
  | { type: 'outputLabels'; labels: { index: number; name: string }[] }
  | { type: 'locks'; locks: { index: number; lock: LockState }[] }
  | { type: 'routing'; routes: { output: number; input: RouteTarget }[] }
  | { type: 'configuration'; takeModeGlobal: boolean }
  | { type: 'takeMode'; modes: { index: number; takeMode: boolean }[] }
  | { type: 'ack' }
  | { type: 'nak' }
  | { type: 'endPrelude' }
  | { type: 'unknown'; name: string; lines: string[] };
