// Rasterises brand/*.svg into the PNG sources @capacitor/assets expects in assets/.
// Usage: npm run assets  (then @capacitor/assets writes every iOS/Android size)
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';

const out = new URL('../assets/', import.meta.url);
await mkdir(out, { recursive: true });
const svg = (f) => readFile(new URL(`../brand/${f}`, import.meta.url));
const png = (input, size, file) => sharp(input, { density: 384 }).resize(size, size).png().toFile(new URL(file, out).pathname);

await png(await svg('icon.svg'), 1024, 'icon-only.png');
await png(await svg('icon-foreground.svg'), 1024, 'icon-foreground.png');
await png(await svg('icon-background.svg'), 1024, 'icon-background.png');

// Splash: mascot centred on brand cream / ink.
const mascot = await sharp(await svg('mascot.svg'), { density: 384 }).resize(900).png().toBuffer();
for (const [file, bg] of [['splash.png', '#FFF6E9'], ['splash-dark.png', '#15132B']]) {
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: bg } })
    .composite([{ input: mascot, gravity: 'centre' }])
    .png()
    .toFile(new URL(file, out).pathname);
}
// Store listing artwork.
await png(await svg('icon.svg'), 512, 'store-icon-512.png');
console.log('assets/ ready');
