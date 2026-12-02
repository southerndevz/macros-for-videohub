import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import * as path from 'node:path';
import { prepareBrand, brandPlugin } from './brand-plugin';

const KNOWN_MODES = new Set(['development', 'production', 'test']);

export default defineConfig(async ({ mode }) => {
  // BRAND=<name>, or `vite --mode <name>`. Defaults to the public brand.
  const brandId = process.env.BRAND || (KNOWN_MODES.has(mode) ? 'public' : mode);
  const brand = await prepareBrand(brandId);
  console.log(`[brand] building "${brand.id}"`);

  return {
    plugins: [react(), brandPlugin(brand)],
    root: '.',
    base: './',
    publicDir: brand.publicDir,
    resolve: {
      alias: {
        '@videohub/protocol': path.resolve(__dirname, '../../packages/protocol/src/index.ts'),
        '@videohub/hub-core': path.resolve(__dirname, '../../packages/hub-core/src/index.ts'),
      },
    },
    server: {
      port: 3000,
      host: '127.0.0.1',
      proxy: { '/bridge': { target: 'ws://127.0.0.1:3001', ws: true } },
    },
    build: {
      outDir: `dist/${brand.id}`,
    },
  };
});
