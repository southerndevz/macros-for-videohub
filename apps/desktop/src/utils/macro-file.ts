import type { MacroFile } from '@videohub/hub-core';

/** Macro file as text, one macro per line so it is easy to read and to copy from. */
export function formatMacroFile(file: MacroFile): string {
  const { macros, ...header } = file;
  const head = JSON.stringify(header, null, 2).replace(/\n\}$/, '');
  const body = macros.map((m) => `    ${JSON.stringify(m)}`).join(',\n');
  return `${head},\n  "macros": [\n${body}\n  ]\n}\n`;
}

export function macroFileName(hubName: string): string {
  return `${(hubName || 'videohub').replace(/[^\w.-]+/g, '-')}-macros.json`;
}

/** Hand the text to the browser as a file download. */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
