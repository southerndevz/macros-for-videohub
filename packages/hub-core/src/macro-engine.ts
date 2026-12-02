import type { OutputIndex, InputIndex } from '@videohub/protocol';
import type { Macro } from './types.js';
import type { HubSession } from './hub-session.js';

export interface MacroApplyOptions {
  skipLocked?: boolean; // Default true (per owner decision: Skip and Warn)
  verifyTimeoutMs?: number; // Default 2000ms
}

export interface MacroApplyResult {
  success: boolean;
  applied: { out: OutputIndex; in: InputIndex }[];
  skippedLocked: OutputIndex[];
  failed: { out: OutputIndex; in: InputIndex; error: string }[];
  verified: boolean;
}

export class MacroEngine {
  constructor(private session: HubSession) {}

  public async apply(
    macro: Macro,
    options: MacroApplyOptions = {}
  ): Promise<MacroApplyResult> {
    const skipLocked = options.skipLocked ?? true;
    const verifyTimeoutMs = options.verifyTimeoutMs ?? 2000;

    const hubState = this.session.getHubState();
    const geometry = {
      inputs: hubState.device.videoInputs,
      outputs: hubState.device.videoOutputs,
    };

    const routesToSend: { out: OutputIndex; in: InputIndex }[] = [];
    const skippedLocked: OutputIndex[] = [];
    const failed: { out: OutputIndex; in: InputIndex; error: string }[] = [];

    // Pre-flight validation
    for (const route of macro.routes) {
      if (route.out >= geometry.outputs || route.in >= geometry.inputs) {
        failed.push({
          out: route.out,
          in: route.in,
          error: `Route out of bounds for hub geometry (${geometry.inputs}x${geometry.outputs})`,
        });
        continue;
      }

      const lockState = hubState.locks[route.out];
      if (lockState === 'L') {
        if (skipLocked) {
          skippedLocked.push(route.out);
          continue;
        } else {
          return {
            success: false,
            applied: [],
            skippedLocked: [route.out],
            failed: [
              {
                out: route.out,
                in: route.in,
                error: `Output ${route.out} is locked by another client`,
              },
            ],
            verified: false,
          };
        }
      }

      routesToSend.push(route);
    }

    if (routesToSend.length === 0) {
      return {
        success: failed.length === 0,
        applied: [],
        skippedLocked,
        failed,
        verified: true,
      };
    }

    // Attempt batch route
    let batchSucceeded = false;
    try {
      const ack = await this.session.route(routesToSend, geometry);
      if (ack === 'ACK') {
        batchSucceeded = true;
      }
    } catch {
      batchSucceeded = false;
    }

    // Fall back to per-output send if batch was NAK'd or failed
    const applied: { out: OutputIndex; in: InputIndex }[] = [];

    if (batchSucceeded) {
      applied.push(...routesToSend);
    } else {
      for (const route of routesToSend) {
        try {
          const res = await this.session.route([route], geometry);
          if (res === 'ACK') {
            applied.push(route);
          } else {
            failed.push({
              out: route.out,
              in: route.in,
              error: 'Router rejected route with NAK',
            });
          }
        } catch (err: any) {
          failed.push({
            out: route.out,
            in: route.in,
            error: err.message,
          });
        }
      }
    }

    // Verification step: wait up to verifyTimeoutMs for state to match
    const verified = await this.verifyAppliedRoutes(applied, verifyTimeoutMs);

    return {
      success: failed.length === 0 && skippedLocked.length === 0 && verified,
      applied,
      skippedLocked,
      failed,
      verified,
    };
  }

  private async verifyAppliedRoutes(
    routes: { out: OutputIndex; in: InputIndex }[],
    timeoutMs: number
  ): Promise<boolean> {
    if (routes.length === 0) return true;

    const startTime = Date.now();

    while (Date.now() - startTime < timeoutMs) {
      const currentRouting = this.session.getHubState().routing;
      let allMatch = true;

      for (const r of routes) {
        if (currentRouting[r.out] !== r.in) {
          allMatch = false;
          break;
        }
      }

      if (allMatch) {
        return true;
      }

      // Small delay before polling state
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    return false;
  }
}
