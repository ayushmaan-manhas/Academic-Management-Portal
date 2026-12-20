// Draws the installed app's icons from the academy's logo mark (docs/brand).
// Run it from the repo root after the logo changes:
//
//   node apps/web/scripts/make-icons.mjs
//
// The pictures it writes to apps/web/public/icons are kept in the repository, so a
// normal build does not need this script.
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const BRAND = fileURLToPath(new URL('../../../docs/brand/', import.meta.url));
const OUT = fileURLToPath(new URL('../public/icons/', import.meta.url));

// The app's dark surface (--color-surface-base). The icon is the light mark on it.
const SURFACE = '#0e0816';
const mark = await readFile(`${BRAND}logo-mark-on-dark.svg`);

// The mark at `share` of the icon's width, centred on a square of the surface colour.
async function onSurface(size, share) {
  const inner = Math.round(size * share);
  const drawing = await sharp(mark, { density: 600 }).resize(inner, inner).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: SURFACE } })
    .composite([{ input: drawing, gravity: 'centre' }])
    .png();
}

// The mark's outline in white, for the small symbol Android shows in the status bar.
// Android paints every opaque pixel in one colour, so only the shape matters.
async function silhouette(size) {
  const inner = Math.round(size * 0.86);
  const alpha = await sharp(mark, { density: 600 })
    .resize(inner, inner)
    .ensureAlpha()
    .extractChannel('alpha')
    .toBuffer();
  const white = await sharp({
    create: { width: inner, height: inner, channels: 3, background: '#ffffff' },
  })
    .joinChannel(alpha)
    .png()
    .toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: white, gravity: 'centre' }])
    .png();
}

await mkdir(OUT, { recursive: true });

const icons = [
  // Shown as they are: on the install sheet, in the app switcher, on notifications.
  ['icon-192.png', await onSurface(192, 0.78)],
  ['icon-512.png', await onSurface(512, 0.78)],
  // "Maskable": Android cuts these to its own shape (a circle, a squircle), so the mark
  // stays inside the middle 60%, which every shape keeps.
  ['maskable-512.png', await onSurface(512, 0.58)],
  // The iPhone's Home Screen icon. iOS rounds the corners itself.
  ['apple-touch-icon.png', await onSurface(180, 0.74)],
  ['badge-96.png', await silhouette(96)],
];

for (const [name, image] of icons) {
  const { size } = await image.toFile(`${OUT}${name}`);
  console.log(`${name}  ${(size / 1024).toFixed(1)} kB`);
}
