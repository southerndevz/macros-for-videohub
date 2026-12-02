// Compiles an image pack (image-packs/<name>/pack.json) into small WebP files.
// Format and usage: image-packs/README.md
import * as fs from 'node:fs';
import * as path from 'node:path';
import sharp from 'sharp';

/** Shown at up to ~680 CSS px wide, so this covers 2x displays. */
const IMAGE_WIDTH = 1400;

export interface ImagePack {
  name: string;
  /** Pictures that may be used but not shared; public brands refuse these. */
  private: boolean;
  images: { match: string; file: string }[];
  fallback: string;
}

export function readImagePack(packDir: string): ImagePack {
  const file = path.join(packDir, 'pack.json');
  if (!fs.existsSync(file)) throw new Error(`[image-pack] ${file} not found`);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ImagePack>;
  if (!Array.isArray(raw.images) || typeof raw.fallback !== 'string') {
    throw new Error(`[image-pack] ${file} needs "images" and "fallback"`);
  }
  return {
    name: raw.name ?? path.basename(packDir),
    private: raw.private === true,
    images: raw.images,
    fallback: raw.fallback,
  };
}

/** Convert every image of the pack into outDir and write a ready-to-use pack.json beside them. */
export async function compileImagePack(packDir: string, outDir: string): Promise<ImagePack> {
  const pack = readImagePack(packDir);
  fs.mkdirSync(outDir, { recursive: true });

  const done = new Map<string, string | null>();
  const convert = async (file: string): Promise<string | null> => {
    if (done.has(file)) return done.get(file)!;
    const src = path.resolve(packDir, file);
    let result: string | null = null;
    if (!fs.existsSync(src)) {
      console.warn(`[image-pack] ${pack.name}: "${file}" not found — skipped.`);
    } else if (/\.svg$/i.test(src)) {
      result = path.basename(src);
      fs.copyFileSync(src, path.join(outDir, result));
    } else {
      result = path.basename(src).replace(/\.[^.]+$/, '.webp');
      const out = path.join(outDir, result);
      if (!fs.existsSync(out) || fs.statSync(out).mtimeMs < fs.statSync(src).mtimeMs) {
        console.log(`[image-pack] compressing ${path.basename(src)}`);
        await sharp(src, { limitInputPixels: false })
          .trim() // drop empty margins so the device fills its frame
          .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
          .webp({ quality: 82, alphaQuality: 90, effort: 5 })
          .toFile(out);
      }
    }
    done.set(file, result);
    return result;
  };

  const images: ImagePack['images'] = [];
  for (const entry of pack.images) {
    const file = await convert(entry.file);
    if (file) images.push({ match: entry.match, file });
  }
  const fallback = (await convert(pack.fallback)) ?? images[0]?.file;
  if (!fallback) throw new Error(`[image-pack] ${pack.name}: no usable images`);

  const compiled: ImagePack = { name: pack.name, private: pack.private, images, fallback };
  fs.writeFileSync(path.join(outDir, 'pack.json'), JSON.stringify(compiled, null, 2));
  return compiled;
}

// ── Command line ──────────────────────────────────────────────────────────
if (/image-pack\.[cm]?[tj]s$/.test(process.argv[1] ?? '')) {
  const name = process.argv[2];
  if (!name) {
    console.error('Usage: pnpm build:image-pack <pack folder name in image-packs/>');
    process.exit(1);
  }
  const outDir = path.resolve('dist/image-packs', name);
  fs.rmSync(outDir, { recursive: true, force: true });
  compileImagePack(path.resolve('image-packs', name), outDir)
    .then((pack) => console.log(`[image-pack] "${pack.name}" → ${outDir} (${pack.images.length} images)`))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
