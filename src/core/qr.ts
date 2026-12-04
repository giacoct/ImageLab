/**
 * QR codes: their modules (`uqr`, after ISO/IEC 18004), where they go in
 * the image and which colors they may have. The text they hold is
 * `qr-content.ts`, how they look `qr-draw.ts`.
 *
 * Built to scan. Every module is the same whole number of pixels, with the
 * standard quiet zone around them. The error correction is chosen for the
 * text: Medium, or more where it doesn't make the code larger, Low only for
 * a text too long otherwise; with a logo, the highest. A logo goes over the
 * middle of the code with a module of margin around it: the modules it
 * touches are lost to readers, and rebuilt by the error correction. It's
 * never over the patterns a reader finds the code by (finders, timing,
 * format and version information). It takes at most `MAX_LOGO` of the
 * code's width, and with its margin `MAX_COVER` (both before rounding out
 * to whole modules, which can add up to a module each side). These limits
 * were found by decoding codes of every length, logos of several shapes,
 * with every module the logo and its margin touch read wrong; the tests
 * decode a sample of them that way.
 */

import { encode } from "uqr";

/** The quiet zone the standard asks for around the code, in modules. */
export const QUIET = 4;
/** The space around a logo, in modules. */
export const LOGO_MARGIN = 1;
/** The largest share of the code's width a logo may take. */
export const MAX_LOGO = 0.25;
/** The largest share of the code's width a logo and its margin may take, before rounding to whole modules. */
const MAX_COVER = 0.28;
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
  /** `dark[y][x]`: whether the module is dark. */
  dark: boolean[][];
  /**
   * `alignment[y][x]`: whether the module is in one of the alignment
   * patterns (the small targets readers correct the code's perspective by).
   */
  alignment: boolean[][];
  /** Where the logo goes, centered, or null. */
  logo: Box | null;
  /** The modules the logo and its margin touch: lost to readers. */
  covered: Box | null;
}

export interface QrOptions {
  /** The logo's width / height and the share of the code's width it takes (up to `MAX_LOGO`), if there's one. */
  logo: { aspect: number; share: number } | null;
}

/** The code for `text`, with room for the logo if there's one. */
export function qrCode(text: string, { logo }: QrOptions): QrCode {
  if (!text) throw new Error("Type the text or link to encode.");
  const encodeAt = (ecc: "L" | "M" | "H") =>
    encode(wellFormed(text), {
      ecc,
      // Higher, where it doesn't make the code larger.
      boostEcc: true,
      minVersion: logo ? LOGO_VERSION : 1,
      border: 0,
    });
  let encoded;
  try {
    // A logo needs all the error correction there is.
    encoded = encodeAt(logo ? "H" : "M");
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    if (logo)
      throw new Error(
        "Too long for a QR code with a logo: shorten the text, or remove the logo.",
      );
    try {
      encoded = encodeAt("L");
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new Error("Too long for a QR code: shorten the text.");
    }
  }
  const { size, data, types } = encoded;
  const alignment = types.map((row) => row.map((type) => type === ALIGNMENT));
  if (!logo) return { size, dark: data, alignment, logo: null, covered: null };
  return { size, dark: data, alignment, ...logoPlace(size, types, logo) };
}

/**
 * The text with any broken character (a lone UTF-16 surrogate, which
 * `uqr` can't encode) replaced by "�", as UTF-8 would write it.
 */
const wellFormed = (text: string) =>
  new TextDecoder().decode(new TextEncoder().encode(text));

/**
 * Where a logo goes: centered, `share` of the code's width along its longer
 * side, smaller if with its margin it would take more than `MAX_COVER`,
 * or touch the patterns readers need.
 */
function logoPlace(
  size: number,
  types: number[][],
  { aspect, share }: { aspect: number; share: number },
): { logo: Box; covered: Box } {
  let side = Math.min(share, MAX_LOGO) * size;
  side = Math.min(side, MAX_COVER * size - 2 * LOGO_MARGIN);
  for (; side >= 2; side -= 0.5) {
    const width = aspect >= 1 ? side : side * aspect;
    const height = aspect >= 1 ? side / aspect : side;
    const logo = {
      x: (size - width) / 2,
      y: (size - height) / 2,
      width,
      height,
    };
    const covered = touched(logo, LOGO_MARGIN);
    if (coversOnly(covered, types)) return { logo, covered };
  }
  // Can't happen from version 4 on: the middle is data there.
  throw new Error("This QR code has no room for a logo.");
}

/** The modules a box, grown by `margin`, touches. */
function touched(box: Box, margin: number): Box {
  const x = Math.floor(box.x - margin);
  const y = Math.floor(box.y - margin);
  return {
    x,
    y,
    width: Math.ceil(box.x + box.width + margin) - x,
    height: Math.ceil(box.y + box.height + margin) - y,
  };
}

function coversOnly(box: Box, types: number[][]): boolean {
  for (let y = box.y; y < box.y + box.height; y++)
    for (let x = box.x; x < box.x + box.width; x++)
      if (types[y]?.[x] !== DATA && types[y]?.[x] !== ALIGNMENT) return false;
  return true;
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
export function checkColors(dark: string, light: string, what = "color"): void {
  const [d, l] = [luminance(dark), luminance(light)];
  if ((l + 0.05) / (d + 0.05) < 3)
    throw new Error(
      `The ${what} must be much darker than the background, or the code may not scan.`,
    );
}
