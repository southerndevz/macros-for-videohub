import type { IoGeometry } from '@videohub/protocol';
import type { Macro, MacroRoute } from './types.js';
import { normalizeRoutes, routesSignature } from './macro-match.js';

/**
 * Macro exchange file. Deliberately small and hand-editable:
 *
 * {
 *   "format": "videohub-macros",
 *   "version": 1,
 *   "videohub": { "name": "Studio Router", "model": "…", "inputs": 40, "outputs": 40 },
 *   "macros": [
 *     { "name": "All to CAM 1", "routing": ["0 0", "1 0", "2 0"] }
 *   ]
 * }
 *
 * Each routing line is "<output> <input>", numbered from 0 — exactly the lines
 * of a VIDEO OUTPUT ROUTING block in the Videohub Ethernet protocol.
 */
export const MACRO_FILE_FORMAT = 'videohub-macros';
export const MACRO_FILE_VERSION = 1;

export interface MacroFileEntry {
  name: string;
  routing: string[];
}

export interface MacroFile {
  format: typeof MACRO_FILE_FORMAT;
  version: number;
  exportedAt?: string;
  videohub?: { name: string; model: string; inputs: number; outputs: number };
  macros: MacroFileEntry[];
}

export interface ParsedMacro {
  name: string;
  routes: MacroRoute[];
}

export interface ImportPlan {
  add: ParsedMacro[];
  skipped: { name: string; reason: string }[];
}

/** Thrown with a message that can be shown to the user as-is. */
export class MacroFileError extends Error {}

export function routesToLines(routes: readonly MacroRoute[]): string[] {
  return normalizeRoutes(routes).map((r) => `${r.out} ${r.in}`);
}

export function exportMacros(
  macros: readonly Macro[],
  videohub?: { name: string; model: string; inputs: number; outputs: number }
): MacroFile {
  return {
    format: MACRO_FILE_FORMAT,
    version: MACRO_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    ...(videohub ? { videohub } : {}),
    macros: macros.map((m) => ({ name: m.name, routing: routesToLines(m.routes) })),
  };
}

const isIndex = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

function parseLine(line: string, where: string): MacroRoute {
  const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
  if (!m) {
    throw new MacroFileError(`${where}: "${line.trim()}" is not a route. Expected "<output> <input>", for example "0 5".`);
  }
  return { out: Number(m[1]), in: Number(m[2]) };
}

/**
 * Routing may be written as protocol lines (["0 5", "1 5"]), as one pasted
 * block of text, as a map ({ "0": 5 }) or as [{ "out": 0, "in": 5 }].
 */
function parseRouting(value: unknown, where: string): MacroRoute[] {
  let routes: MacroRoute[];
  if (typeof value === 'string') {
    routes = value
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.includes(':'))
      .map((l) => parseLine(l, where));
  } else if (Array.isArray(value)) {
    routes = value.map((item) => {
      if (typeof item === 'string') return parseLine(item, where);
      const r = item as { out?: unknown; in?: unknown } | null;
      if (r && isIndex(r.out) && isIndex(r.in)) return { out: r.out, in: r.in };
      throw new MacroFileError(`${where}: ${JSON.stringify(item)} is not a route.`);
    });
  } else if (value && typeof value === 'object') {
    routes = Object.entries(value).map(([out, inp]) => {
      if (!/^\d+$/.test(out) || !isIndex(inp)) {
        throw new MacroFileError(`${where}: "${out}": ${JSON.stringify(inp)} is not a route.`);
      }
      return { out: Number(out), in: inp };
    });
  } else {
    throw new MacroFileError(`${where}: "routing" is missing.`);
  }
  if (routes.length === 0) throw new MacroFileError(`${where}: has no routes.`);
  return normalizeRoutes(routes);
}

/** Validate the text of a macro file. Throws MacroFileError if any part of it is not usable. */
export function parseMacroFile(text: string): ParsedMacro[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new MacroFileError(`This is not valid JSON (${err instanceof Error ? err.message : String(err)}).`);
  }

  let list: unknown;
  if (Array.isArray(data)) {
    list = data; // a bare list of macros is accepted too
  } else if (data && typeof data === 'object') {
    const file = data as Partial<MacroFile>;
    if (file.format !== undefined && file.format !== MACRO_FILE_FORMAT) {
      throw new MacroFileError(`Unknown file format "${String(file.format)}". Expected "${MACRO_FILE_FORMAT}".`);
    }
    if (typeof file.version === 'number' && file.version > MACRO_FILE_VERSION) {
      throw new MacroFileError(`This file is version ${file.version}; this app reads version ${MACRO_FILE_VERSION}.`);
    }
    list = file.macros;
  }
  if (!Array.isArray(list)) {
    throw new MacroFileError('No "macros" list found in the file.');
  }
  if (list.length === 0) throw new MacroFileError('The file contains no macros.');

  return list.map((item, i) => {
    const entry = item as { name?: unknown; routing?: unknown; routes?: unknown } | null;
    const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
    if (!name) throw new MacroFileError(`Macro ${i + 1}: "name" is missing.`);
    return { name, routes: parseRouting(entry!.routing ?? entry!.routes, `Macro "${name}"`) };
  });
}

/**
 * Decide what an import would do: macros whose routes already exist (in the
 * app or earlier in the same file) or do not fit the hub are skipped.
 */
export function planImport(
  parsed: readonly ParsedMacro[],
  existing: readonly Macro[],
  geometry?: IoGeometry
): ImportPlan {
  const known = new Map<string, string>();
  for (const m of existing) {
    const sig = routesSignature(m.routes);
    if (!known.has(sig)) known.set(sig, m.name);
  }

  const plan: ImportPlan = { add: [], skipped: [] };
  for (const macro of parsed) {
    const sig = routesSignature(macro.routes);
    const twin = known.get(sig);
    if (twin !== undefined) {
      plan.skipped.push({ name: macro.name, reason: `same routes as "${twin}"` });
      continue;
    }
    if (geometry && geometry.outputs > 0) {
      const bad = macro.routes.find((r) => r.out >= geometry.outputs || r.in >= geometry.inputs);
      if (bad) {
        plan.skipped.push({
          name: macro.name,
          reason: `route "${bad.out} ${bad.in}" does not exist on this Videohub (${geometry.inputs}x${geometry.outputs})`,
        });
        continue;
      }
    }
    known.set(sig, macro.name);
    plan.add.push(macro);
  }
  return plan;
}
