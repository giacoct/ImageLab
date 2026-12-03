/**
 * QR codes: the text a code holds (as typed, or a Wi-Fi network as phones
 * read it), its modules (`uqr`, after ISO/IEC 18004), and how it's drawn,
 * as pixels or as SVG.
 *
 * Built to scan. Every module is the same whole number of pixels, with the
 * standard quiet zone around them. A logo takes the middle of the code: the
 * modules under it are cleared, so it can't be mistaken for them. It's only
 * allowed with the highest error correction, which rebuilds them, and never
 * over the patterns a reader finds the code by (finders, timing, format and
 * version information), and at most `MAX_LOGO` of the code's width. The
 * tests decode codes made this way.
 */

import { encode } from "uqr";

export type Correction = "L" | "M" | "Q" | "H";

export interface Wifi {
  ssid: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
  hidden: boolean;
}

/** The text a phone reads as a Wi-Fi network to join. */
export function wifiText({ ssid, password, security, hidden }: Wifi): string {
  if (!ssid) throw new Error("Type the network's name.");
  if (security !== "nopass" && !password)
    throw new Error("Type the network's password.");
  // Backslash before the characters the format uses.
  const escape = (text: string) => text.replace(/[\\;,:"]/g, "\\$&");
  const fields = [`T:${security}`, `S:${escape(ssid)}`];
  if (security !== "nopass") fields.push(`P:${escape(password)}`);
  if (hidden) fields.push("H:true");
  return `WIFI:${fields.join(";")};;`;
}

/** The quiet zone the standard asks for around the code, in modules. */
export const QUIET = 4;
/** The largest share of the code's width a logo (and the space around it) may take. */
export const MAX_LOGO = 0.25;
/**
 * The smallest version a code with a logo gets (33 modules): a short text
 * would make a code too small to leave room for one.
 */
const LOGO_VERSION = 4;

/** Module kinds in `uqr`'s `types`: the ones a logo may cover. */
const DATA = 0;
const ALIGNMENT = 4;

/** A rectangle, in modules from the code's top left corner (quiet zone excluded). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface QrCode {
  /** Modules per side, quiet zone excluded. */
  size: number;
  /** `dark[y][x]`, with the modules under the logo cleared. */
  dark: boolean[][];
  /** The modules cleared for the logo, or null. */
  cleared: Box | null;
  /** Where the logo goes, in the cleared modules: half a module from their edges. */
  logo: Box | null;
}

export interface QrOptions {
  correction: Correction;
  /** The logo's width / height and the share of the code's width it may take (up to `MAX_LOGO`), if there's one. */
  logo: { aspect: number; share: number } | null;
}

/** The code for `text`, with room for the logo if there's one. */
export function qrCode(text: string, { correction, logo }: QrOptions): QrCode {
  if (!text) throw new Error("Type the text or link to encode.");
  let encoded;
  try {
    encoded = encode(wellFormed(text), {
      // A logo needs all the error correction there is.
      ecc: logo ? "H" : correction,
      // Higher, where it doesn't make the code larger.
      boostEcc: true,
      minVersion: logo ? LOGO_VERSION : 1,
      border: 0,
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    const lower = logo
      ? ", or remove the logo"
      : correction !== "L"
        ? ", or lower the error correction"
        : "";
    throw new Error(`Too long for a QR code: shorten the text${lower}.`);
  }
  const { size, data, types } = encoded;
  if (!logo) return { size, dark: data, cleared: null, logo: null };

  const cleared = logoBox(size, types, logo.aspect, logo.share);
  const dark = data.map((row, y) =>
    row.map((on, x) => on && !inside(cleared, x, y)),
  );
  // Half a module of space around the logo.
  const inset = (box: Box): Box => ({
    x: box.x + 0.5,
    y: box.y + 0.5,
    width: box.width - 1,
    height: box.height - 1,
  });
  return { size, dark, cleared, logo: fitted(inset(cleared), logo.aspect) };
}

/**
 * The text with any broken character (a lone UTF-16 surrogate, which
 * `uqr` can't encode) replaced by "�", as UTF-8 would write it.
 */
const wellFormed = (text: string) =>
  new TextDecoder().decode(new TextEncoder().encode(text));

const inside = (box: Box, x: number, y: number) =>
  x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;

/**
 * The modules cleared for a logo: centered, of the logo's shape, about
 * `share` of the code's width along its longer side (never more than
 * `MAX_LOGO`), an odd number of modules each way (so it's centered on
 * them), and only over data or alignment modules. At least 3 each way.
 */
function logoBox(
  size: number,
  types: number[][],
  aspect: number,
  share: number,
): Box {
  const odd = (n: number) => Math.max(3, Math.round((n - 1) / 2) * 2 + 1);
  const largest = Math.floor(size * MAX_LOGO);
  let side = Math.min(odd(size * share), largest - ((largest + 1) % 2));
  for (; side >= 3; side -= 2) {
    const width = aspect >= 1 ? side : odd(Math.round(side * aspect));
    const height = aspect >= 1 ? odd(Math.round(side / aspect)) : side;
    const box = {
      x: (size - width) / 2,
      y: (size - height) / 2,
      width,
      height,
    };
    if (coversOnly(box, types)) return box;
  }
  // Can't happen from version 4 on: the middle is data there.
  throw new Error("This QR code has no room for a logo.");
}

function coversOnly(box: Box, types: number[][]): boolean {
  for (let y = box.y; y < box.y + box.height; y++)
    for (let x = box.x; x < box.x + box.width; x++)
      if (types[y][x] !== DATA && types[y][x] !== ALIGNMENT) return false;
  return true;
}

/** The largest box of `aspect` inside `box`, centered in it. */
function fitted(box: Box, aspect: number): Box {
  const width = Math.min(box.width, box.height * aspect);
  const height = width / aspect;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/** Where the code goes in a square image `side` pixels wide. */
export interface Placement {
  /** Pixels per module: a whole number, so every module is as sharp as the next. */
  module: number;
  /** Pixels from the image's edge to the first module (quiet zone, and what's left over, halved). */
  offset: number;
}

export function placement(
  size: number,
  side: number,
  quiet: boolean,
): Placement {
  const modules = size + (quiet ? 2 * QUIET : 0);
  const module = Math.floor(side / modules);
  if (module < 1)
    throw new Error(
      `Too small for this QR code: it needs at least ${modules} px.`,
    );
  return { module, offset: Math.floor((side - module * size) / 2) };
}

/**
 * The code's modules as RGBA pixels, one per module (`size` × `size`):
 * the dark color, and the light one or transparent.
 */
export function modulePixels(
  code: QrCode,
  dark: string,
  light: string | null,
): Uint8ClampedArray<ArrayBuffer> {
  const [on, off] = [rgba(dark), light ? rgba(light) : [0, 0, 0, 0]];
  const pixels = new Uint8ClampedArray(code.size * code.size * 4);
  code.dark.forEach((row, y) =>
    row.forEach((isDark, x) =>
      pixels.set(isDark ? on : off, (y * code.size + x) * 4),
    ),
  );
  return pixels;
}

function rgba(hex: string): number[] {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255, 255];
}

/** WCAG's relative luminance of a `#rrggbb` color, 0–1. */
function luminance(hex: string): number {
  const [r, g, b] = rgba(hex)
    .slice(0, 3)
    .map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Readers look for dark modules on a light ground, clearly apart: the dark
 * color must be darker, by a contrast ratio of 3 at least (WCAG's measure).
 */
export function checkColors(dark: string, light: string): void {
  const [d, l] = [luminance(dark), luminance(light)];
  if ((l + 0.05) / (d + 0.05) < 3)
    throw new Error(
      "The dark color must be much darker than the light one, or the code may not scan.",
    );
}

/**
 * The code as SVG, `side` pixels wide: the dark modules as one path, on a
 * light square unless it's transparent, and the logo (an image's URL, a
 * `data:` one so the file stands alone) in its place.
 */
export function qrSvg(
  code: QrCode,
  options: {
    side: number;
    quiet: boolean;
    dark: string;
    light: string | null;
    logo: string | null;
  },
): string {
  const margin = options.quiet ? QUIET : 0;
  const total = code.size + 2 * margin;
  // One rectangle per run of dark modules in a row.
  let path = "";
  code.dark.forEach((row, y) => {
    for (let x = 0; x < code.size; x++) {
      if (!row[x]) continue;
      let end = x;
      while (end < code.size && row[end]) end++;
      path += `M${x + margin} ${y + margin}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${options.side}" height="${options.side}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">`,
  ];
  if (options.light)
    parts.push(
      `<rect width="${total}" height="${total}" fill="${options.light}"/>`,
    );
  parts.push(`<path fill="${options.dark}" d="${path}"/>`);
  if (options.logo && code.logo) {
    const { x, y, width, height } = code.logo;
    parts.push(
      `<image href="${options.logo}" x="${x + margin}" y="${y + margin}" width="${width}" height="${height}" shape-rendering="auto"/>`,
    );
  }
  parts.push("</svg>");
  return parts.join("");
}
