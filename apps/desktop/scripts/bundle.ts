// Bundles the server (Docker) and the Electron main process into single files,
// and renders the app icon from the brand logo.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { build } from 'esbuild';
import sharp from 'sharp';

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../..');
const brandId = process.env.BRAND || 'public';
const targets = process.argv.slice(2).length ? process.argv.slice(2) : ['server', 'electron'];

const common = {
  bundle: true,
  platform: 'node' as const,
  format: 'cjs' as const,
  target: 'node20',
  // Optional native speed-ups for ws; it works without them.
  external: ['bufferutil', 'utf-8-validate'],
  logLevel: 'warning' as const,
};

async function icon(outFile: string, size: number) {
  const brand = JSON.parse(fs.readFileSync(path.join(repoRoot, 'brands', brandId, 'brand.json'), 'utf8'));
  const logo = path.join(repoRoot, 'brands', brandId, brand.logo?.file ?? 'logo.svg');
  if (!fs.existsSync(logo)) return console.warn(`[bundle] no logo at ${logo}, using the default icon`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await sharp(logo, { density: 600 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(outFile);
}

async function main() {
  if (targets.includes('server')) {
    await build({ ...common, entryPoints: [path.join(appDir, 'server/main.ts')], outfile: path.join(appDir, 'dist/server/server.cjs') });
    console.log('[bundle] dist/server/server.cjs');
  }
  if (targets.includes('electron')) {
    await build({
      ...common,
      entryPoints: [path.join(appDir, 'electron/main.ts')],
      outfile: path.join(appDir, 'dist/electron/main.cjs'),
      external: [...common.external, 'electron'],
    });
    await icon(path.join(appDir, 'dist/electron/icon.png'), 256);
    await icon(path.join(appDir, 'dist/build-res/icon.png'), 512);
    console.log('[bundle] dist/electron/main.cjs');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
