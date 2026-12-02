import brandData from 'virtual:brand';

export interface BrandHub {
  name: string;
  ip: string;
  port: number;
  modelName: string;
  uniqueId: string;
}

export interface BrandAbout {
  description?: string;
  creator?: string;
  company?: string;
  copyright?: string;
  license?: { name: string; summary?: string; url?: string };
  links?: { label: string; url: string }[];
  disclaimer?: string;
}

interface DeviceImages {
  rules: { match: string; image: string }[];
  fallback: string;
}

export interface Brand {
  id: string;
  appName: string;
  logo: { url: string | null; alt: string; height: number; heightPhone: number; blend: string | null };
  typography: { fontFamily: string; titleWeight: number };
  colors: { accent: string };
  devices: DeviceImages;
  defaultHubs: BrandHub[];
  seedDemoMacros: boolean;
  /** When present, clicking the logo opens the About dialog. */
  about: BrandAbout | null;
  build: { version: string; commit: string; date: string };
}

export const brand = brandData as Brand;

/** Push the brand's colours, font and logo size into the CSS custom properties. */
export function applyBrandTheme(): void {
  const root = document.documentElement.style;
  root.setProperty('--accent', brand.colors.accent);
  root.setProperty('--font', `'${brand.typography.fontFamily}', 'Segoe UI', system-ui, -apple-system, sans-serif`);
  root.setProperty('--title-weight', String(brand.typography.titleWeight));
  root.setProperty('--logo-h-desktop', `${brand.logo.height}px`);
  root.setProperty('--logo-h-phone', `${brand.logo.heightPhone}px`);
}

// ── Device images ─────────────────────────────────────────────────────────
// The build bakes in one image pack. An installed app can be given another
// one without rebuilding: a folder named "image-pack" next to index.html
// (made with `pnpm build:image-pack <name>`) replaces the built-in pictures.
const RUNTIME_PACK_DIR = 'image-pack';
let devices: DeviceImages = brand.devices;

export async function loadRuntimeImagePack(): Promise<void> {
  try {
    const res = await fetch(`${RUNTIME_PACK_DIR}/pack.json`, { cache: 'no-cache' });
    if (!res.ok) return;
    const pack = JSON.parse(await res.text()) as { images?: { match: string; file: string }[]; fallback?: string };
    if (!Array.isArray(pack.images) || typeof pack.fallback !== 'string') return;
    devices = {
      rules: pack.images.map((i) => ({ match: i.match, image: `${RUNTIME_PACK_DIR}/${i.file}` })),
      fallback: `${RUNTIME_PACK_DIR}/${pack.fallback}`,
    };
  } catch {
    // No pack installed (or not JSON): keep the built-in pictures.
  }
}

/** Pick the device picture for a model name such as "Blackmagic Videohub 40x40 12G". */
export function resolveHubImage(modelName: string): string {
  const normalized = modelName.toLowerCase();
  const direct = devices.rules.find((r) => normalized.includes(r.match.toLowerCase()));
  if (direct) return direct.image;
  // Same size, different generation: match on "40x40" alone (but not "20x20" inside "120x120").
  const dim = normalized.match(/\d+x\d+/)?.[0];
  const byDim = dim ? devices.rules.find((r) => new RegExp(`(^|\\D)${dim}(\\D|$)`).test(r.match)) : undefined;
  return (byDim ?? { image: devices.fallback }).image;
}
