import type { OutputIndex } from '@videohub/protocol';
import type { Macro, MacroRoute } from './types.js';
import type { HubSession } from './hub-session.js';

function generateUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class CaptureSession {
  private baseline: (number | null)[] = [];
  private touchedOutputs: Set<OutputIndex> = new Set();
  private isRecording = false;
  private unsubscribe: (() => void) | null = null;

  constructor(private session: HubSession) {}

  public start(): void {
    const hubState = this.session.getHubState();
    this.baseline = [...hubState.routing];
    this.touchedOutputs.clear();
    this.isRecording = true;

    this.unsubscribe = this.session.onHubStateUpdate((state) => {
      if (!this.isRecording) return;
      for (let out = 0; out < state.routing.length; out++) {
        if (state.routing[out] !== this.baseline[out]) {
          this.touchedOutputs.add(out);
        }
      }
    });
  }

  public getTouchedOutputs(): OutputIndex[] {
    return Array.from(this.touchedOutputs);
  }

  public isRunning(): boolean {
    return this.isRecording;
  }

  public stop(name: string, mode: 'delta' | 'full' | 'everything' = 'delta'): Macro {
    this.isRecording = false;
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }

    const hubState = this.session.getHubState();
    const currentRouting = hubState.routing;
    const geometry = {
      inputs: hubState.device.videoInputs,
      outputs: hubState.device.videoOutputs,
    };

    const routes: MacroRoute[] = [];

    if (mode === 'full') {
      for (let out = 0; out < currentRouting.length; out++) {
        const inp = currentRouting[out];
        if (inp !== null && inp !== undefined) {
          routes.push({ out, in: inp });
        }
      }
    } else if (mode === 'everything') {
      for (const out of this.touchedOutputs) {
        const inp = currentRouting[out];
        if (inp !== null && inp !== undefined) {
          routes.push({ out, in: inp });
        }
      }
    } else {
      // Default: delta
      for (let out = 0; out < currentRouting.length; out++) {
        const inp = currentRouting[out];
        if (inp !== this.baseline[out] && inp !== null && inp !== undefined) {
          routes.push({ out, in: inp });
        }
      }
    }

    // Capture label snapshot
    const inputLabelsMap: Record<number, string> = {};
    const outputLabelsMap: Record<number, string> = {};

    hubState.inputLabels.forEach((label, idx) => {
      inputLabelsMap[idx] = label;
    });
    hubState.outputLabels.forEach((label, idx) => {
      outputLabelsMap[idx] = label;
    });

    const now = new Date().toISOString();

    return {
      id: generateUuid(),
      name,
      hubUniqueId: hubState.device.uniqueId,
      geometry,
      mode,
      routes,
      createdAt: now,
      updatedAt: now,
      labelSnapshot: {
        inputs: inputLabelsMap,
        outputs: outputLabelsMap,
      },
    };
  }
}
