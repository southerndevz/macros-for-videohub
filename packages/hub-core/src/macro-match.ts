import type { RouteTarget } from '@videohub/protocol';
import type { Macro, MacroRoute } from './types.js';

/**
 * Collapse a route list to one entry per output (last one wins, matching what
 * the hub does when a block repeats an output) and sort it by output.
 */
export function normalizeRoutes(routes: readonly MacroRoute[]): MacroRoute[] {
  const byOutput = new Map<number, number>();
  for (const r of routes) byOutput.set(r.out, r.in);
  return Array.from(byOutput, ([out, inp]) => ({ out, in: inp })).sort((a, b) => a.out - b.out);
}

/** Stable identity of a route set: two macros with equal signatures do the same thing. */
export function routesSignature(routes: readonly MacroRoute[]): string {
  return normalizeRoutes(routes)
    .map((r) => `${r.out}>${r.in}`)
    .join(',');
}

/**
 * True when every crosspoint of the macro is already set on the hub, i.e.
 * applying the macro now would change nothing.
 */
export function isMacroActive(macro: Macro, routing: readonly RouteTarget[]): boolean {
  if (macro.routes.length === 0) return false;
  for (const r of normalizeRoutes(macro.routes)) {
    if (routing[r.out] !== r.in) return false;
  }
  return true;
}

/** Ids of all macros whose crosspoints are all currently set on the hub. */
export function findActiveMacroIds(
  macros: Iterable<Macro>,
  routing: readonly RouteTarget[]
): Set<string> {
  const active = new Set<string>();
  for (const m of macros) {
    if (isMacroActive(m, routing)) active.add(m.id);
  }
  return active;
}

/** The first stored macro with exactly the same route set, if any. */
export function findDuplicateMacro(
  routes: readonly MacroRoute[],
  macros: Iterable<Macro>,
  ignoreId?: string
): Macro | undefined {
  const sig = routesSignature(routes);
  for (const m of macros) {
    if (m.id !== ignoreId && routesSignature(m.routes) === sig) return m;
  }
  return undefined;
}
