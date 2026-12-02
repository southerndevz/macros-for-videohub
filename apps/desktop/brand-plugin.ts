/**
 * brand-plugin.ts — build-time branding for the app.
 *
 * Reads brands/<brand>/brand.json, converts the logo and device images into
 * small web formats, and exposes the result to the app as `virtual:brand`.
 * Each brand gets its own output folder, so a build can only ever contain the
 * assets of the brand it was built for.
 *
 * Pick the brand with BRAND=<name> (or `vite --mode <name>`); the default is
 * "public".
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execSync } from 'node:child_process';
import sharp from 'sharp';
import { compileImagePack, readImagePack } from '../../scripts/image-pack';
import type { Plugin } from 'vite';

const repoRoot = path.resolve(__dirname, '../..');
const brandsDir = path.join(repoRoot, 'brands');

interface BrandFile {
  appName: string;
  logo?: { file?: string; alt?: string; height?: number; heightPhone?: number; blend?: string };
  typography?: {
    fontFamily?: string;
    googleFonts?: string;
    fontFiles?: { file: string; weight?: number; style?: string }[];
    titleWeight?: number;
  };
  colors?: { accent?: string };
  /** Folder name in image-packs/ */
  deviceImages?: string;
  about?: Record<string, unknown>;
  /** Allow image packs marked private (pictures you may use but not share). */
  allowPrivatePacks?: boolean;
  defaultHubs?: unknown[];
  seedDemoMacros?: boolean;
}

export interface PreparedBrand {
  id: string;
  publicDir: string;
  runtime: Record<string, unknown>;
  headTags: string;
  title: string;
}

function fail(brandId: string, msg: string): never {
  throw new Error(`[brand:${brandId}] ${msg}`);
}

export async function prepareBrand(brandId: string): Promise<PreparedBrand> {
  const brandDir = path.join(brandsDir, brandId);
  const configPath = path.join(brandDir, 'brand.json');
  if (!fs.existsSync(configPath)) {
    fail(brandId, `brands/${brandId}/brand.json not found`);
  }
  const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as BrandFile;
  const deviceImages = cfg.deviceImages ?? 'generic';

  const publicDir = path.join(__dirname, '.brand', brandId);
  fs.rmSync(path.join(publicDir, 'brand'), { recursive: true, force: true });
  fs.mkdirSync(path.join(publicDir, 'brand'), { recursive: true });

  // ── Logo ────────────────────────────────────────────────────────────────
  const logoHeight = cfg.logo?.height ?? 46;
  let logoUrl: string | null = null;
  if (cfg.logo?.file) {
    const src = path.join(brandDir, cfg.logo.file);
    if (!fs.existsSync(src)) {
      console.warn(`[brand:${brandId}] logo "${cfg.logo.file}" not found — showing the app name instead.`);
    } else if (/\.svg$/i.test(src)) {
      fs.copyFileSync(src, path.join(publicDir, 'brand', 'logo.svg'));
      logoUrl = 'brand/logo.svg';
    } else {
      // PNG, JPEG, WebP and TIFF all end up as a PNG sized for 3x displays.
      await sharp(src)
        .resize({ height: logoHeight * 3, withoutEnlargement: true })
        .png({ compressionLevel: 9 })
        .toFile(path.join(publicDir, 'brand', 'logo.png'));
      logoUrl = 'brand/logo.png';
    }
  }

  // ── Fonts ───────────────────────────────────────────────────────────────
  const fontFamily = cfg.typography?.fontFamily ?? 'Open Sans';
  let headTags = '';
  const fontFiles = cfg.typography?.fontFiles ?? [];
  if (fontFiles.length > 0) {
    let css = '';
    for (const f of fontFiles) {
      const src = path.join(brandDir, f.file);
      if (!fs.existsSync(src)) fail(brandId, `font file "${f.file}" not found`);
      const name = path.basename(f.file);
      fs.copyFileSync(src, path.join(publicDir, 'brand', name));
      css +=
        `@font-face{font-family:"${fontFamily}";font-weight:${f.weight ?? 400};` +
        `font-style:${f.style ?? 'normal'};font-display:swap;src:url("brand/${name}")}`;
    }
    headTags += `<style>${css}</style>`;
  } else if (cfg.typography?.googleFonts) {
    headTags +=
      '<link rel="preconnect" href="https://fonts.googleapis.com" />' +
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />' +
      `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${cfg.typography.googleFonts}&display=swap" />`;
  }

  // ── Device images ───────────────────────────────────────────────────────
  const packDir = path.join(repoRoot, 'image-packs', deviceImages);
  if (readImagePack(packDir).private && !cfg.allowPrivatePacks) {
    fail(brandId, `image pack "${deviceImages}" is private; set "allowPrivatePacks": true to build it in.`);
  }
  fs.rmSync(path.join(publicDir, 'devices'), { recursive: true, force: true });
  const pack = await compileImagePack(packDir, path.join(publicDir, 'devices'));
  const rules = pack.images.map((i) => ({ match: i.match, image: `devices/${i.file}` }));
  const fallback = `devices/${pack.fallback}`;

  // ── Build info (shown in the About dialog) ──────────────────────────────
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { version: string };
  let commit = '';
  try {
    commit = execSync('git rev-parse --short HEAD', { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {}

  const runtime = {
    id: brandId,
    appName: cfg.appName,
    logo: {
      url: logoUrl,
      alt: cfg.logo?.alt ?? cfg.appName,
      height: logoHeight,
      heightPhone: cfg.logo?.heightPhone ?? Math.round(logoHeight * 0.65),
      blend: cfg.logo?.blend ?? null,
    },
    typography: { fontFamily, titleWeight: cfg.typography?.titleWeight ?? 300 },
    colors: { accent: cfg.colors?.accent ?? '#ffa800' },
    devices: { rules, fallback },
    defaultHubs: cfg.defaultHubs ?? [],
    seedDemoMacros: cfg.seedDemoMacros ?? false,
    about: cfg.about ?? null,
    build: { version: pkg.version, commit, date: new Date().toISOString().slice(0, 10) },
  };

  return { id: brandId, publicDir, runtime, headTags, title: cfg.appName };
}

export function brandPlugin(brand: PreparedBrand): Plugin {
  const virtualId = 'virtual:brand';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'videohub-brand',
    resolveId(id) {
      return id === virtualId ? resolvedId : undefined;
    },
    load(id) {
      return id === resolvedId ? `export default ${JSON.stringify(brand.runtime)};` : undefined;
    },
    transformIndexHtml(html) {
      return html
        .replace(/<title>.*?<\/title>/, `<title>${brand.title}</title>`)
        .replace('</head>', `${brand.headTags}</head>`);
    },
  };
}
