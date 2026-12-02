import { describe, it, expect } from 'vitest';
import {
  isMacroActive,
  findActiveMacroIds,
  findDuplicateMacro,
  routesSignature,
} from '../src/macro-match.js';
import type { Macro, MacroRoute } from '../src/types.js';

const macro = (id: string, routes: MacroRoute[]): Macro => ({
  id,
  name: id,
  hubUniqueId: 'HUB',
  geometry: { inputs: 4, outputs: 4 },
  mode: 'delta',
  routes,
  createdAt: '',
  updatedAt: '',
});

describe('macro matching', () => {
  const routing = [0, 0, 3, null];

  it('is active only when every crosspoint is set', () => {
    expect(isMacroActive(macro('a', [{ out: 0, in: 0 }, { out: 2, in: 3 }]), routing)).toBe(true);
    expect(isMacroActive(macro('b', [{ out: 0, in: 0 }, { out: 2, in: 1 }]), routing)).toBe(false);
  });

  it('never treats an empty macro or an out-of-range output as active', () => {
    expect(isMacroActive(macro('e', []), routing)).toBe(false);
    expect(isMacroActive(macro('o', [{ out: 9, in: 0 }]), routing)).toBe(false);
  });

  it('uses the last entry when an output repeats', () => {
    expect(isMacroActive(macro('r', [{ out: 0, in: 2 }, { out: 0, in: 0 }]), routing)).toBe(true);
  });

  it('reports every macro that matches', () => {
    const ids = findActiveMacroIds(
      [macro('a', [{ out: 0, in: 0 }]), macro('b', [{ out: 1, in: 1 }]), macro('c', [{ out: 2, in: 3 }])],
      routing
    );
    expect([...ids]).toEqual(['a', 'c']);
  });

  it('finds duplicates regardless of order', () => {
    const stored = [macro('a', [{ out: 0, in: 1 }, { out: 1, in: 2 }])];
    expect(findDuplicateMacro([{ out: 1, in: 2 }, { out: 0, in: 1 }], stored)?.id).toBe('a');
    expect(findDuplicateMacro([{ out: 0, in: 1 }], stored)).toBeUndefined();
    expect(findDuplicateMacro([{ out: 0, in: 1 }, { out: 1, in: 2 }], stored, 'a')).toBeUndefined();
    expect(routesSignature([{ out: 1, in: 2 }, { out: 0, in: 1 }])).toBe('0>1,1>2');
  });
});
