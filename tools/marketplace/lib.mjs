// Shared parsing and artwork helpers for the Marketplace asset scripts.
//
// Two glyph sources are supported:
//   * plugins that paint line icons at runtime — the paths come from render.rs, and the action IDs
//     from actions.rs, so artwork can never drift from what the plugin draws;
//   * plugins with no per-action artwork — a shared library (glyphs.json) plus a UUID-to-glyph map
//     in config.json.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const kitDir = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(kitDir, "../..");

export function loadConfig() {
  const config = JSON.parse(readFileSync(path.join(kitDir, "config.json"), "utf8"));
  config.pluginDir = path.join(root, config.plugin);
  config.imagesDir = path.join(config.pluginDir, config.images ?? "images");
  config.outDir = path.join(root, "marketplace");
  config.device = config.device ?? "xl";
  return config;
}

export const PALETTE = {
  ink: "#0b0c10",
  panel: "#14161c",
  key: "#1b1f27",
  text: "#f4f6fb",
  muted: "#b9c0cf",
  accent: "#8b6cff",
  program: "#e23b3b",
  preview: "#3cbe6c",
  amber: "#f0a33a",
  blue: "#4aa8ff",
};

export const esc = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const slug = (kind) => kind.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

export function parseGlyphs(renderPath) {
  const source = readFileSync(renderPath, "utf8");
  const start = source.indexOf("fn icon_path");
  if (start < 0) throw new Error(`icon_path not found in ${renderPath}`);
  const rest = source.slice(start);
  const end = rest.indexOf("\n}\n");
  const block = rest.slice(0, end < 0 ? undefined : end);
  // A match arm can list any number of ActionKind alternatives before "=>".
  const arm = /((?:ActionKind::\w+\s*\|?\s*)+)=>\s*\{?\s*r#"([\s\S]*?)"#/g;
  const glyphs = new Map();
  for (const match of block.matchAll(arm)) {
    const glyph = match[2].trim();
    for (const kind of match[1].matchAll(/ActionKind::(\w+)/g)) glyphs.set(kind[1], glyph);
  }
  if (!glyphs.size) throw new Error(`no glyphs parsed from ${renderPath}`);
  return glyphs;
}

export function parseActionKinds(actionsPath) {
  const source = readFileSync(actionsPath, "utf8");
  const re = /\w+!\(\s*\w+,\s*"([\w.-]+)",\s*ActionKind::(\w+)\s*\)/g;
  const map = new Map();
  for (const match of source.matchAll(re)) map.set(match[1], match[2]);
  if (!map.size) throw new Error(`no actions parsed from ${actionsPath}`);
  return map;
}

/**
 * Returns { glyphs: Map<actionUuid, path>, name: (uuid) => string }.
 */
export function glyphTable(config) {
  const manifest = JSON.parse(readFileSync(path.join(config.pluginDir, "manifest.json"), "utf8"));
  const uuids = manifest.Actions.map((action) => action.UUID);

  if (config.glyphs) {
    const library = JSON.parse(readFileSync(path.join(kitDir, "glyphs.json"), "utf8"));
    const glyphs = new Map();
    for (const uuid of uuids) {
      const suffix = uuid.slice(config.uuid.length + 1);
      const name = config.glyphs[suffix];
      if (!name) throw new Error(`config.glyphs has no entry for ${suffix}`);
      const glyph = library[name];
      if (!glyph) throw new Error(`glyphs.json has no "${name}" (for ${suffix})`);
      glyphs.set(uuid, glyph);
    }
    const byName = new Map(Object.entries(library));
    return {
      glyphs,
      byKind: null,
      byName,
      name: (uuid) => {
        const suffix = uuid.slice(config.uuid.length + 1);
        return config.fileNames?.[suffix] ?? slug(suffix);
      },
    };
  }

  const kinds = parseActionKinds(path.join(root, config.actions));
  const render = parseGlyphs(path.join(root, config.render));
  const glyphs = new Map();
  for (const uuid of uuids) {
    const kind = kinds.get(uuid);
    if (!kind) throw new Error(`no ActionKind for ${uuid}`);
    const glyph = render.get(kind);
    if (!glyph) throw new Error(`no glyph for ActionKind::${kind} (${uuid})`);
    glyphs.set(uuid, glyph);
  }
  return { glyphs, byKind: render, byName: null, name: (uuid) => slug(kinds.get(uuid)) };
}

export function glyphMarkup(glyph, { stroke = "#FFFFFF", strokeWidth = 6, x = 0, y = 0, scale = 1 } = {}) {
  return `<g fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${x} ${y}) scale(${scale})">${glyph}</g>`;
}

// One Stream Deck key as the plugin draws it: dark face, white glyph, coloured bottom bar.
export function keyFace({ glyph, x = 0, y = 0, size = 96, bar = null, barHeight = 22, label = null, labelColor = "#FFFFFF", glyphScale = 1 }) {
  const radius = size * 0.14;
  const inset = size * 0.19;
  const glyphSize = size - inset * 2;
  const scale = (glyphSize / 64) * glyphScale;
  const parts = [
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}" fill="${PALETTE.key}"/>`,
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="${size - 1}" height="${size - 1}" rx="${radius}" fill="none" stroke="#ffffff" stroke-opacity="0.06"/>`,
  ];
  if (glyph) parts.push(glyphMarkup(glyph, { x: x + inset, y: y + inset, scale }));
  if (bar) {
    const barY = y + size - barHeight;
    parts.push(
      `<path d="M${x} ${barY} H${x + size} V${y + size - radius} A${radius} ${radius} 0 0 1 ${x + size - radius} ${y + size} H${x + radius} A${radius} ${radius} 0 0 1 ${x} ${y + size - radius} Z" fill="${bar}"/>`,
    );
  }
  if (label) {
    parts.push(
      `<text x="${x + size / 2}" y="${y + size - barHeight / 2 + 6}" text-anchor="middle" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${Math.round(size * 0.15)}" font-weight="700" fill="${labelColor}">${esc(label)}</text>`,
    );
  }
  return parts.join("");
}

function deckShell(keys, { x, y, key, gap, bezel, cols, rows }) {
  const width = cols * key + (cols - 1) * gap + bezel * 2;
  const height = rows * key + (rows - 1) * gap + bezel * 2;
  const radius = 30;
  const parts = [
    `<rect x="${x}" y="${y + 10}" width="${width}" height="${height}" rx="${radius}" fill="#05060a" opacity="0.55"/>`,
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="url(#deckBody)"/>`,
    `<rect x="${x + 0.75}" y="${y + 0.75}" width="${width - 1.5}" height="${height - 1.5}" rx="${radius - 0.75}" fill="none" stroke="#ffffff" stroke-opacity="0.10"/>`,
  ];
  keys.slice(0, cols * rows).forEach((face, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    parts.push(keyFace({ ...face, x: x + bezel + col * (key + gap), y: y + bezel + row * (key + gap), size: key }));
  });
  // Unused slots stay as plain dark keys, like an unassigned deck.
  for (let index = keys.length; index < cols * rows; index += 1) {
    const col = index % cols;
    const row = Math.floor(index / cols);
    parts.push(
      keyFace({ glyph: null, x: x + bezel + col * (key + gap), y: y + bezel + row * (key + gap), size: key }),
    );
  }
  return { markup: parts.join(""), width, height };
}

export function streamDeckXl(keys, opts = {}) {
  return deckShell(keys, { x: 0, y: 0, key: 96, gap: 14, bezel: 34, ...opts, cols: 8, rows: 4 });
}

export function streamDeckMk2(keys, opts = {}) {
  return deckShell(keys, { x: 0, y: 0, key: 104, gap: 18, bezel: 36, ...opts, cols: 5, rows: 3 });
}

export function deckFor(device, keys, opts) {
  return device === "mk2" ? streamDeckMk2(keys, opts) : streamDeckXl(keys, opts);
}

export const deckDefs = `<defs>
  <linearGradient id="deckBody" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#20242c"/><stop offset="0.5" stop-color="#15181e"/><stop offset="1" stop-color="#0d0f14"/>
  </linearGradient>
</defs>`;

export const type = {
  eyebrow: (x, y, text, color = PALETTE.accent, size = 26) =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${size}" font-weight="700" letter-spacing="7" fill="${color}">${esc(text)}</text>`,
  h1: (x, y, text, size = 104, color = PALETTE.text) =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${size}" font-weight="700" fill="${color}">${esc(text)}</text>`,
  body: (x, y, text, size = 30, color = PALETTE.muted) =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${size}" font-weight="400" fill="${color}">${esc(text)}</text>`,
  bullet: (x, y, text, size = 30, color = PALETTE.accent, textColor = PALETTE.muted) =>
    `<circle cx="${x}" cy="${y - 10}" r="5" fill="${color}"/>` +
    `<text x="${x + 26}" y="${y}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${size}" font-weight="400" fill="${textColor}">${esc(text)}</text>`,
};

export function frame(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${deckDefs}${body}</svg>`;
}

export function productMark(name, accent) {
  const marks = {
    switch: `
      <polygon points="52,80 96,108 52,136" fill="${PALETTE.preview}"/>
      <polygon points="192,80 148,108 192,136" fill="${PALETTE.program}"/>
      <rect x="116" y="52" width="20" height="112" rx="10" fill="#FFFFFF"/>`,
    stream: `
      <circle cx="128" cy="128" r="18" fill="none" stroke="#FFFFFF" stroke-width="10"/>
      <path d="M86 86a60 60 0 0 0 0 84M170 86a60 60 0 0 1 0 84" fill="none" stroke="#FFFFFF" stroke-width="12" stroke-linecap="round"/>
      <path d="M62 62a94 94 0 0 0 0 132M194 62a94 94 0 0 1 0 132" fill="none" stroke="${accent}" stroke-width="12" stroke-linecap="round" opacity="0.9"/>`,
    transport: `
      <polygon points="92,68 176,128 92,188" fill="#FFFFFF"/>
      <rect x="60" y="68" width="18" height="120" rx="9" fill="${accent}"/>`,
    deck: `
      <rect x="56" y="76" width="64" height="46" rx="8" fill="none" stroke="#FFFFFF" stroke-width="10"/>
      <rect x="136" y="76" width="64" height="46" rx="8" fill="none" stroke="${accent}" stroke-width="10"/>
      <rect x="56" y="136" width="64" height="46" rx="8" fill="none" stroke="${accent}" stroke-width="10"/>
      <rect x="136" y="136" width="64" height="46" rx="8" fill="none" stroke="#FFFFFF" stroke-width="10"/>`,
    http: `
      <path d="M92 76H60v104h32M164 76h32v104h-32" fill="none" stroke="#FFFFFF" stroke-width="12" stroke-linecap="round"/>
      <path d="M108 128h40M132 108l20 20-20 20" fill="none" stroke="${accent}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`,
  };
  return marks[name] ?? marks.switch;
}

export function categoryMark(name) {
  const marks = {
    switch: `<polygon points="10,20 26,32 10,44" fill="#FFFFFF"/><polygon points="54,20 38,32 54,44" fill="#FFFFFF"/><rect x="29" y="12" width="6" height="40" rx="3" fill="#FFFFFF"/>`,
    stream: `<circle cx="32" cy="32" r="5" fill="#FFFFFF"/><path d="M22 22a14 14 0 0 0 0 20M42 22a14 14 0 0 1 0 20M13 13a27 27 0 0 0 0 38M51 13a27 27 0 0 1 0 38" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>`,
    transport: `<polygon points="20,14 46,32 20,50" fill="#FFFFFF"/><rect x="12" y="14" width="5" height="36" rx="2.5" fill="#FFFFFF"/>`,
    deck: `<rect x="12" y="14" width="18" height="14" rx="3" fill="none" stroke="#FFFFFF" stroke-width="4"/><rect x="34" y="14" width="18" height="14" rx="3" fill="none" stroke="#FFFFFF" stroke-width="4"/><rect x="12" y="36" width="18" height="14" rx="3" fill="none" stroke="#FFFFFF" stroke-width="4"/><rect x="34" y="36" width="18" height="14" rx="3" fill="none" stroke="#FFFFFF" stroke-width="4"/>`,
    http: `<path d="M24 16H13v32h11M40 16h11v32H40" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/><path d="M25 32h14M33 26l6 6-6 6" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  };
  return marks[name] ?? marks.switch;
}

export function pluginIconSvg(mark, accent) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#252b36"/><stop offset="1" stop-color="#0c0e13"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${accent}" stop-opacity="0.70"/>
    </linearGradient>
    <clipPath id="tile"><rect width="256" height="256" rx="56"/></clipPath>
  </defs>
  <g clip-path="url(#tile)">
    <rect width="256" height="256" fill="url(#bg)"/>
    <rect y="228" width="256" height="28" fill="url(#accent)"/>
  </g>
  <rect x="0.75" y="0.75" width="254.5" height="254.5" rx="55.25" fill="none" stroke="#FFFFFF" stroke-opacity="0.10" stroke-width="1.5"/>
  ${productMark(mark, accent)}
</svg>`;
}
