import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createInitialHubState,
  applyBlock,
  routeOf,
  outputsFedBy,
  isLockedByOther,
} from '../src/reducer.js';
import { StreamParser } from '../src/parser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Reducer & State Folding', () => {
  it('creates clean initial state', () => {
    const state = createInitialHubState();
    expect(state.ready).toBe(false);
    expect(state.inputLabels).toEqual([]);
    expect(state.outputLabels).toEqual([]);
    expect(state.routing).toEqual([]);
    expect(state.locks).toEqual([]);
  });

  it('folds full 40x40 prelude fixture into ready HubState', () => {
    const fixturePath = path.resolve(__dirname, 'fixtures/vh-40x40-12g.txt');
    const fixture = fs.readFileSync(fixturePath, 'utf8');

    const parser = new StreamParser();
    const blocks = parser.feed(fixture);

    let state = createInitialHubState();
    for (const block of blocks) {
      state = applyBlock(state, block);
    }

    expect(state.ready).toBe(true);
    expect(state.device.modelName).toBe('Blackmagic Videohub 40x40 12G');
    expect(state.device.videoInputs).toBe(40);
    expect(state.device.videoOutputs).toBe(40);
    expect(state.inputLabels).toHaveLength(40);
    expect(state.outputLabels).toHaveLength(40);
    expect(state.routing).toHaveLength(40);
    expect(state.locks).toHaveLength(40);
    expect(state.inputLabels[0]).toBe('Input 01');
    expect(state.outputLabels[39]).toBe('Output 40');
    expect(state.takeModeGlobal).toBe(true);
    expect(state.network[0]?.currentAddress).toBe('192.0.2.10');
  });

  it('updates routing incrementally and handles helpers', () => {
    let state = createInitialHubState();
    state = applyBlock(state, {
      name: 'VIDEOHUB DEVICE',
      lines: ['Video inputs: 10', 'Video outputs: 10'],
    });

    // Route all outputs to 0 first for clean test baseline
    const resetLines = Array.from({ length: 10 }, (_, i) => `${i} 0`);
    state = applyBlock(state, {
      name: 'VIDEO OUTPUT ROUTING',
      lines: resetLines,
    });

    state = applyBlock(state, {
      name: 'VIDEO OUTPUT ROUTING',
      lines: ['0 5', '1 5', '2 3'],
    });

    expect(routeOf(state, 0)).toBe(5);
    expect(routeOf(state, 1)).toBe(5);
    expect(routeOf(state, 2)).toBe(3);
    expect(outputsFedBy(state, 5)).toEqual([0, 1]);
    expect(outputsFedBy(state, 3)).toEqual([2]);
    expect(outputsFedBy(state, 9)).toEqual([]);
  });

  it('manages locks and detects isLockedByOther', () => {
    let state = createInitialHubState();
    state = applyBlock(state, {
      name: 'VIDEOHUB DEVICE',
      lines: ['Video inputs: 4', 'Video outputs: 4'],
    });

    state = applyBlock(state, {
      name: 'VIDEO OUTPUT LOCKS',
      lines: ['0 U', '1 O', '2 L'],
    });

    expect(isLockedByOther(state, 0)).toBe(false);
    expect(isLockedByOther(state, 1)).toBe(false); // Owned by me
    expect(isLockedByOther(state, 2)).toBe(true); // Locked by other
  });

  it('stores unknown blocks safely without error', () => {
    let state = createInitialHubState();
    state = applyBlock(state, {
      name: 'CUSTOM VENDOR BLOCK',
      lines: ['vendor: Example', 'checksum: 12345'],
    });

    expect(state.unknownBlocks).toHaveLength(1);
    expect(state.unknownBlocks[0]).toEqual({
      name: 'CUSTOM VENDOR BLOCK',
      lines: ['vendor: Example', 'checksum: 12345'],
    });
  });
});
