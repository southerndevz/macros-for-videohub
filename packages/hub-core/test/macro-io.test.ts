import { describe, it, expect } from 'vitest';
import { exportMacros, parseMacroFile, planImport, MacroFileError } from '../src/macro-io.js';
import type { Macro, MacroRoute } from '../src/types.js';

const macro = (name: string, routes: MacroRoute[]): Macro => ({
  id: name,
  name,
  hubUniqueId: 'HUB',
  geometry: { inputs: 4, outputs: 4 },
  mode: 'full',
  routes,
  createdAt: '',
  updatedAt: '',
});

describe('macro files', () => {
  const stored = [macro('A', [{ out: 1, in: 2 }, { out: 0, in: 1 }]), macro('B', [{ out: 3, in: 3 }])];

  it('round-trips through export and parse', () => {
    const file = exportMacros(stored, { name: 'Hub', model: 'M', inputs: 4, outputs: 4 });
    expect(file.macros[0]).toEqual({ name: 'A', routing: ['0 1', '1 2'] });
    const parsed = parseMacroFile(JSON.stringify(file));
    expect(parsed).toEqual([
      { name: 'A', routes: [{ out: 0, in: 1 }, { out: 1, in: 2 }] },
      { name: 'B', routes: [{ out: 3, in: 3 }] },
    ]);
  });

  it('accepts a bare list, a pasted block, a map and route objects', () => {
    const parsed = parseMacroFile(
      JSON.stringify([
        { name: 'block', routing: 'VIDEO OUTPUT ROUTING:\n0 1\n1 2\n' },
        { name: 'map', routing: { '2': 0 } },
        { name: 'objects', routes: [{ out: 3, in: 1 }] },
      ])
    );
    expect(parsed.map((p) => p.routes)).toEqual([
      [{ out: 0, in: 1 }, { out: 1, in: 2 }],
      [{ out: 2, in: 0 }],
      [{ out: 3, in: 1 }],
    ]);
  });

  it('rejects files that are not usable', () => {
    const bad = [
      'not json',
      '{"format":"something-else","macros":[]}',
      '{"macros":[]}',
      '{"hello":1}',
      '[{"routing":["0 1"]}]',
      '[{"name":"x","routing":["0 one"]}]',
      '[{"name":"x","routing":["0 -1"]}]',
      '[{"name":"x","routing":[]}]',
      '[{"name":"x"}]',
      '{"format":"videohub-macros","version":2,"macros":[{"name":"x","routing":["0 1"]}]}',
    ];
    for (const text of bad) expect(() => parseMacroFile(text), text).toThrow(MacroFileError);
  });

  it('skips duplicates of stored macros, duplicates within the file, and routes off the hub', () => {
    const parsed = parseMacroFile(
      JSON.stringify([
        { name: 'A again', routing: ['1 2', '0 1'] },
        { name: 'New', routing: ['2 2'] },
        { name: 'New twin', routing: ['2 2'] },
        { name: 'Too big', routing: ['9 0'] },
      ])
    );
    const plan = planImport(parsed, stored, { inputs: 4, outputs: 4 });
    expect(plan.add.map((m) => m.name)).toEqual(['New']);
    expect(plan.skipped.map((s) => s.name)).toEqual(['A again', 'New twin', 'Too big']);
    expect(plan.skipped[0]!.reason).toContain('"A"');
    expect(plan.skipped[1]!.reason).toContain('"New"');
  });
});
