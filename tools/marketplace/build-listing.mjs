// Generates the Marketplace listing images for this plugin.
//
//   node tools/marketplace/build-listing.mjs
//
// Writes into marketplace/: app-icon-288.png, thumbnail-1920x960.png and three gallery images.
// Product copy, colours, device, key layout and backdrops all come from tools/marketplace/config.json.
//
// Requires `sharp` (see tools/marketplace/package.json).

import { mkdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  PALETTE,
  deckFor,
  esc,
  frame,
  glyphMarkup,
  glyphTable,
  keyFace,
  kitDir,
  loadConfig,
  productMark,
  root,
  type,
} from "./lib.mjs";

const W = 1920;
const H = 960;

const config = loadConfig();
const table = glyphTable(config);
const accent = config.accent;
const backdropDir = path.join(kitDir, "backdrop");

// Listing scenes address a glyph either by library name (config.glyphs) or by ActionKind name.
const glyphOf = (entry) => {
  const glyph = entry.glyph ? table.byName?.get(entry.glyph) : table.byKind?.get(entry.kind);
  if (!glyph) throw new Error(`cannot resolve glyph for ${JSON.stringify(entry)}`);
  return glyph;
};

const barColor = (name) => {
  if (!name) return null;
  if (name === "accent") return accent;
  return PALETTE[name] ?? name;
};

const facesOf = (entries) =>
  entries.map((entry) => ({ glyph: glyphOf(entry), label: entry.label, bar: barColor(entry.bar) }));

const deckX = config.device === "mk2" ? 1180 : 1034;

async function backdrop(name) {
  const file = path.join(backdropDir, config.backdrops[name]);
  return sharp(file).resize(W, H, { fit: "cover", position: "centre" }).toBuffer();
}

function shade(opacity) {
  return `<rect width="${W}" height="${H}" fill="${PALETTE.ink}" opacity="${opacity}"/>`;
}

function leftScrim() {
  return `<defs><linearGradient id="scrim" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="${PALETTE.ink}" stop-opacity="0.97"/>
    <stop offset="0.55" stop-color="${PALETTE.ink}" stop-opacity="0.86"/>
    <stop offset="1" stop-color="${PALETTE.ink}" stop-opacity="0"/>
  </linearGradient></defs><rect width="${W}" height="${H}" fill="url(#scrim)"/>`;
}

function vignette() {
  return `<defs><radialGradient id="vig" cx="0.5" cy="0.5" r="0.78">
    <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
    <stop offset="1" stop-color="#000000" stop-opacity="0.55"/>
  </radialGradient></defs><rect width="${W}" height="${H}" fill="url(#vig)"/>`;
}

function chips(x, y, items) {
  let cursor = x;
  const parts = [];
  for (const item of items) {
    const width = item.length * 15 + 44;
    parts.push(
      `<rect x="${cursor}" y="${y}" width="${width}" height="52" rx="26" fill="#ffffff" fill-opacity="0.08" stroke="#ffffff" stroke-opacity="0.14"/>`,
      `<text x="${cursor + width / 2}" y="${y + 34}" text-anchor="middle" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="24" font-weight="600" fill="${PALETTE.muted}">${esc(item)}</text>`,
    );
    cursor += width + 14;
  }
  return parts.join("");
}

function deckMarkup(args) {
  return deckFor(config.device, facesOf(config.deck), args).markup;
}

function thumbnailOverlay() {
  const t = config.thumbnail;
  const size = config.product.length > 16 ? 88 : config.product.length > 12 ? 100 : 116;
  return frame(
    W,
    H,
    [
      leftScrim(),
      type.eyebrow(112, 236, t.eyebrow, accent),
      type.h1(108, 372, config.product, size),
      type.body(112, 448, t.subtitle, 38),
      ...t.bullets.map((line, index) => type.bullet(114, 556 + index * 56, line, 30, accent)),
      chips(112, 726, config.chips),
      deckMarkup({ x: deckX, y: 268, key: config.device === "mk2" ? 94 : 86, gap: 12, bezel: 32 }),
      vignette(),
    ].join(""),
  );
}

function galleryDeck(g) {
  return frame(
    W,
    H,
    [
      shade(0.42),
      leftScrim(),
      type.eyebrow(112, 214, g.eyebrow, accent),
      type.h1(108, 320, g.title, g.title.length > 22 ? 62 : 76),
      type.body(112, 392, g.body, 34),
      ...g.bullets.map((line, index) => type.bullet(114, 496 + index * 56, line, 30, accent)),
      g.footnote ? type.body(112, 720, g.footnote, 28, "#8f97a8") : "",
      deckMarkup({ x: config.device === "mk2" ? 1150 : 980, y: 300, key: config.device === "mk2" ? 86 : 78, gap: 11, bezel: 30 }),
      vignette(),
    ].join(""),
  );
}

function galleryPanel(g) {
  const cells = g.cells;
  const x0 = 128;
  const y0 = 430;
  const cellW = Math.floor((W - x0 * 2) / cells.length);
  const parts = cells.map((cell, index) => {
    const x = x0 + index * cellW;
    return [
      `<rect x="${x}" y="${y0}" width="${cellW - 18}" height="300" rx="26" fill="#101218" stroke="#ffffff" stroke-opacity="0.10"/>`,
      glyphMarkup(glyphOf(cell), { x: x + 28, y: y0 + 30, scale: 0.9 }),
      `<text x="${x + 118}" y="${y0 + 74}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="28" font-weight="600" fill="${PALETTE.text}">${esc(cell.label)}</text>`,
      `<text x="${x + 118}" y="${y0 + 122}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="40" font-weight="700" fill="${accent}">${esc(cell.value)}</text>`,
      `<rect x="${x + 28}" y="${y0 + 210}" width="${cellW - 74}" height="16" rx="8" fill="#ffffff" fill-opacity="0.10"/>`,
      `<rect x="${x + 28}" y="${y0 + 210}" width="${(cellW - 74) * cell.fill}" height="16" rx="8" fill="${accent}"/>`,
      `<circle cx="${x + 28 + (cellW - 74) * cell.fill}" cy="${y0 + 218}" r="16" fill="#ffffff"/>`,
    ].join("");
  });
  return frame(
    W,
    H,
    [
      shade(0.55),
      `<defs><linearGradient id="panelScrim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${PALETTE.ink}" stop-opacity="0.85"/>
        <stop offset="0.62" stop-color="${PALETTE.ink}" stop-opacity="0.35"/>
        <stop offset="1" stop-color="${PALETTE.ink}" stop-opacity="0.9"/>
      </linearGradient></defs>`,
      `<rect width="${W}" height="${H}" fill="url(#panelScrim)"/>`,
      type.eyebrow(112, 214, g.eyebrow, accent),
      type.h1(108, 320, g.title, g.title.length > 22 ? 62 : 76),
      type.body(112, 388, g.body, 34),
      ...parts,
      g.footnote ? type.body(112, 856, g.footnote, 28, "#8f97a8") : "",
      vignette(),
    ].join(""),
  );
}

function galleryTiles(g) {
  const size = 108;
  const gap = 18;
  const x0 = 1054;
  const y0 = 226;
  const parts = g.cells.map((cell, index) => {
    const col = index % 4;
    const row = Math.floor(index / 4);
    return keyFace({
      glyph: glyphOf(cell),
      x: x0 + col * (size + gap),
      y: y0 + row * (size + gap),
      size,
      label: cell.label,
      bar: barColor(cell.bar),
    });
  });
  return frame(
    W,
    H,
    [
      shade(0.62),
      leftScrim(),
      type.eyebrow(112, 214, g.eyebrow, accent),
      type.h1(108, 320, g.title, g.title.length > 22 ? 62 : 76),
      ...g.bullets.map((line, index) => type.bullet(114, 424 + index * 56, line, 28, accent)),
      ...parts,
      vignette(),
    ].join(""),
  );
}

const scenes = { deck: galleryDeck, panel: galleryPanel, tiles: galleryTiles };

async function appIcon() {
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288"><rect width="288" height="288" rx="64" fill="#ffffff"/></svg>`,
  );
  const glow = await sharp(path.join(backdropDir, config.backdrops.glow))
    .resize(288, 288, { fit: "cover" })
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();

  const [big, small = ""] = config.wordmark ?? config.product.split(" ");
  const bigSize = Math.min(78, Math.floor(240 / (big.length * 0.60)));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 288 288">
    <defs>
      <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${accent}" stop-opacity="0.70"/></linearGradient>
      <clipPath id="tile"><rect width="288" height="288" rx="64"/></clipPath>
    </defs>
    <g clip-path="url(#tile)"><rect y="270" width="288" height="18" fill="url(#bar)"/></g>
    <rect x="0.75" y="0.75" width="286.5" height="286.5" rx="63.25" fill="none" stroke="#ffffff" stroke-opacity="0.10" stroke-width="1.5"/>
    <text x="144" y="152" text-anchor="middle" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${bigSize}" font-weight="700" fill="#ffffff">${esc(big)}</text>
    <text x="144" y="196" text-anchor="middle" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="7" fill="${accent}">${esc(small.toUpperCase())}</text>
  </svg>`;
  return sharp(glow).composite([{ input: Buffer.from(svg) }]).png({ compressionLevel: 9 }).toBuffer();
}

async function main() {
  mkdirSync(config.outDir, { recursive: true });
  const shots = [{ file: "thumbnail-1920x960.png", backdrop: "hero", overlay: thumbnailOverlay() }];
  config.gallery.forEach((g, index) => {
    shots.push({
      file: `gallery-${index + 1}-${g.slug}-1920x960.png`,
      backdrop: g.backdrop ?? "hero",
      overlay: scenes[g.scene](g),
    });
  });

  for (const shot of shots) {
    const base = await backdrop(shot.backdrop);
    await sharp(base)
      .composite([{ input: Buffer.from(shot.overlay), top: 0, left: 0 }])
      .png({ compressionLevel: 9 })
      .toFile(path.join(config.outDir, shot.file));
    console.log(`  ${shot.file}`);
  }

  await sharp(await appIcon()).png({ compressionLevel: 9 }).toFile(path.join(config.outDir, "app-icon-288.png"));
  console.log("  app-icon-288.png");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

