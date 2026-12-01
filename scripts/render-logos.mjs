#!/usr/bin/env node
// Renders the directory logos in assets/ from Faddy's brand mark (never redrawn, recoloured or stretched: the mark is
// only placed on a tile and resized).
//
//   node scripts/render-logos.mjs          writes assets/faddy.svg, faddy-dark.svg and the PNGs
//
// Source: integrations/shared/brand/faddy-mark.svg in the Faddy monorepo (pass another path as the first argument).
// Light: the head on a Mint square, placed as in https://console.faddy.app/brand/icon-512.png.
// Dark: the head on an Ivory rounded tile (Faddy's dark-background rule).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MARK = resolve(process.argv[2] ?? join(ROOT, '../../integrations/shared/brand/faddy-mark.svg'));
const MINT = '#aaf3ce';
const IVORY = '#fcf8eb';

if (!existsSync(MARK)) {
  console.error(`render-logos: brand mark not found at ${MARK}. Pass its path: node scripts/render-logos.mjs <faddy-mark.svg>`);
  process.exit(1);
}

const mark = readFileSync(MARK, 'utf8');
const viewBox = mark.match(/viewBox="([^"]+)"/)?.[1];
const inner = mark
  .replace(/^[\s\S]*?<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')
  .replace(/<title>[\s\S]*?<\/title>/, '')
  .trim();
if (!viewBox || !inner) throw new Error(`render-logos: ${MARK} is not the expected single-<svg> mark`);

/** A 512×512 square SVG: a tile and the mark at (x, y) with side `size`. */
const tile = (fill, rx, x, y, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<title>Faddy</title>
<rect width="512" height="512"${rx ? ` rx="${rx}"` : ''} fill="${fill}"/>
<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${viewBox}">
${inner}
</svg>
</svg>
`;

// The light tile matches icon-512.png (mark 315 px wide at 98,105); the dark tile keeps the same placement.
const light = tile(MINT, 0, 98, 105, 315);
const dark = tile(IVORY, 112, 98, 105, 315);

const png = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

const out = {
  'assets/faddy.svg': light,
  'assets/faddy-dark.svg': dark,
  'assets/faddy-512.png': png(light, 512),
  'assets/faddy-400.png': png(light, 400),
  'assets/faddy-dark-512.png': png(dark, 512),
};
for (const [file, data] of Object.entries(out)) {
  writeFileSync(join(ROOT, file), data);
  console.log(`wrote ${file}`);
}
