import { readFile } from 'fs/promises';
import { join } from 'path';

/**
 * Public Sans for the generated share images (opengraph-image.tsx).
 * The image maker needs .woff/.ttf files, so they live in apps/web/assets/fonts.
 */
export async function ogFonts() {
  const dir = join(process.cwd(), 'assets', 'fonts');
  const load = (w: 400 | 700 | 800) => readFile(join(dir, `public-sans-latin-${w}-normal.woff`));
  const [regular, bold, extra] = await Promise.all([load(400), load(700), load(800)]);
  return [
    { name: 'Public Sans', data: regular, weight: 400 as const, style: 'normal' as const },
    { name: 'Public Sans', data: bold, weight: 700 as const, style: 'normal' as const },
    { name: 'Public Sans', data: extra, weight: 800 as const, style: 'normal' as const },
  ];
}
