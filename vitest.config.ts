import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Tests run against the packages' source, so no build is needed first.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@videohub\/protocol$/, replacement: src('./packages/protocol/src/index.ts') },
      { find: /^@videohub\/hub-core$/, replacement: src('./packages/hub-core/src/index.ts') },
      { find: /^@videohub\/hub-core\/node$/, replacement: src('./packages/hub-core/src/node.ts') },
      { find: /^@videohub\/mock-videohub$/, replacement: src('./packages/mock-videohub/src/index.ts') },
    ],
  },
});
