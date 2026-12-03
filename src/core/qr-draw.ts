/**
 * How a QR code looks: its modules (the body) in one of `BODY_SHAPES`, and
 * its three eyes (the finder patterns a reader finds it by: a 7-module
 * frame around a 3-module ball) in `FRAME_SHAPES` and `BALL_SHAPES`. Drawn
 * as layers of SVG path data in modules from the code's top left corner,
 * which the canvas fills as `Path2D`s and `qrSvg` writes as paths: the PNG
 * and the SVG are the same drawing.
 *
 * Every shape keeps what readers rely on. A body module always covers its
 * center, where readers sample it; an eye keeps the 1:1:3:1:1 rings along
 * its middle lines, where readers measure it, and so do the alignment
 * patterns (the small targets that correct perspective), drawn as small
 * eyes. The browser tests scan every combination of shapes with ZXing, the
 * reader behind many phone apps; a shape it misreads isn't offered (a
 * diamond ball, for one).
 *
 * Paths are filled with the nonzero rule: shapes are drawn clockwise, and a
 * frame's hole counterclockwise.
 */

import { QUIET, type QrCode } from "./qr";
import { QR_ICONS, type QrIcon } from "./qr-icons";

export const BODY_SHAPES = [
  "square",
  "rounded",
  "dots",
  "lines",
  "diamonds",
  "small",
] as const;
export const FRAME_SHAPES = ["square", "rounded", "circle", "leaf"] as const;
export const BALL_SHAPES = ["square", "rounded", "circle", "leaf"] as const;

export type BodyShape = (typeof BODY_SHAPES)[number];
export type FrameShape = (typeof FRAME_SHAPES)[number];
export type BallShape = (typeof BALL_SHAPES)[number];

export interface Style {
  body: BodyShape;
  frame: FrameShape;
  ball: BallShape;
}

/**
 * A gradient across the whole code: from its top left corner to its bottom
 * right one, or from its middle out to its corners.
 */
export interface Gradient {
  kind: "linear" | "radial";
  from: string;
  to: string;
}

/** What a layer is filled with: a `#rrggbb` color or a gradient. */
export type Paint = string | Gradient;

export interface Colors {
  body: Paint;
  frame: Paint;
  ball: Paint;
}

/** A filled path, in modules, or an icon's lines. */
export interface Layer {
  d: string;
  /** What fills it (or, for an icon, its lines). */
  fill: Paint;
  /**
   * For an icon (`d` in its 24 units, see `qr-icons.ts`): where its top
   * left corner goes and how many modules a unit is. Drawn as lines.
   */
  icon?: { x: number; y: number; scale: number };
}

/** An icon logo: drawn in the middle as a disc of the body's paint, with the icon in `color`. */
export interface Badge {
  icon: QrIcon;
  color: string;
}

/**
 * Where a gradient runs, in modules, in a code of `size` modules: between
 * two points (linear), or from a center out to a radius (radial).
 */
export function gradientGeometry(
  kind: Gradient["kind"],
  size: number,
):
  | { x1: number; y1: number; x2: number; y2: number }
  | { cx: number; cy: number; r: number } {
  return kind === "linear"
    ? { x1: 0, y1: 0, x2: size, y2: size }
    : { cx: size / 2, cy: size / 2, r: size / Math.SQRT2 };
}

/** Corner radii, clockwise from the top left one. */
type Radii = [number, number, number, number];

/** A number for path data, without float noise. */
const n = (value: number) => String(Math.round(value * 1000) / 1000);

/** A rectangle with rounded corners, clockwise or (for a hole) not. */
function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  [tl, tr, br, bl]: Radii = [0, 0, 0, 0],
  clockwise = true,
): string {
  const arc = (r: number, toX: number, toY: number) =>
    r ? `A${n(r)} ${n(r)} 0 0 ${clockwise ? 1 : 0} ${n(toX)} ${n(toY)}` : "";
  const [right, bottom] = [x + width, y + height];
  if (clockwise)
    return (
      `M${n(x + tl)} ${n(y)}H${n(right - tr)}${arc(tr, right, y + tr)}` +
      `V${n(bottom - br)}${arc(br, right - br, bottom)}` +
      `H${n(x + bl)}${arc(bl, x, bottom - bl)}` +
      `V${n(y + tl)}${arc(tl, x + tl, y)}Z`
    );
  return (
    `M${n(x + tl)} ${n(y)}${arc(tl, x, y + tl)}V${n(bottom - bl)}` +
    `${arc(bl, x + bl, bottom)}H${n(right - br)}` +
    `${arc(br, right, bottom - br)}V${n(y + tr)}` +
    `${arc(tr, right - tr, y)}Z`
  );
}

const round = (r: number): Radii => [r, r, r, r];

/** A diamond touching the box's sides at their middles. */
function diamond(x: number, y: number, side: number): string {
  const h = side / 2;
  return `M${n(x + h)} ${n(y)}L${n(x + side)} ${n(y + h)}L${n(x + h)} ${n(y + side)}L${n(x)} ${n(y + h)}Z`;
}

/**
 * The body: every dark module `dark(x, y)` says is dark, in a grid of
 * `size` modules (out of it, nothing is).
 */
export function bodyPath(
  size: number,
  dark: (x: number, y: number) => boolean,
  shape: BodyShape,
): string {
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < size && y < size && dark(x, y);
  let d = "";
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (shape === "square" || shape === "lines") {
        // A run of dark modules along the row, in one piece.
        if (!on(x, y) || on(x - 1, y)) continue;
        let end = x;
        while (on(end, y)) end++;
        d +=
          shape === "square"
            ? `M${x} ${y}h${end - x}v1h${x - end}z`
            : rect(x + 0.1, y + 0.1, end - x - 0.2, 0.8, round(0.4));
        continue;
      }
      if (shape === "rounded") {
        d += on(x, y) ? liquid(x, y, on) : fillets(x, y, on);
        continue;
      }
      if (!on(x, y)) continue;
      if (shape === "dots")
        d += rect(x + 0.05, y + 0.05, 0.9, 0.9, round(0.45));
      else if (shape === "small") d += rect(x + 0.1, y + 0.1, 0.8, 0.8);
      else d += diamond(x, y, 1);
    }
  return d;
}

/** A dark module, its corners rounded where no neighbour touches them. */
function liquid(
  x: number,
  y: number,
  on: (x: number, y: number) => boolean,
): string {
  const [up, right, down, left] = [
    on(x, y - 1),
    on(x + 1, y),
    on(x, y + 1),
    on(x - 1, y),
  ];
  const r = (a: boolean, b: boolean) => (a || b ? 0 : 0.5);
  return rect(x, y, 1, 1, [
    r(up, left),
    r(up, right),
    r(down, right),
    r(down, left),
  ]);
}

/**
 * A light module's corners filled in, curving, where it sits in the inside
 * corner of an L of three dark modules: the rounded body's inside corners.
 */
function fillets(
  x: number,
  y: number,
  on: (x: number, y: number) => boolean,
): string {
  const [up, right, down, left] = [
    on(x, y - 1),
    on(x + 1, y),
    on(x, y + 1),
    on(x - 1, y),
  ];
  const arc = (toX: number, toY: number) => `A.5 .5 0 0 0 ${n(toX)} ${n(toY)}`;
  let d = "";
  if (up && left && on(x - 1, y - 1))
    d += `M${x} ${y}H${n(x + 0.5)}${arc(x, y + 0.5)}Z`;
  if (up && right && on(x + 1, y - 1))
    d += `M${x + 1} ${y}V${n(y + 0.5)}${arc(x + 0.5, y)}Z`;
  if (down && right && on(x + 1, y + 1))
    d += `M${x + 1} ${y + 1}H${n(x + 0.5)}${arc(x + 1, y + 0.5)}Z`;
  if (down && left && on(x - 1, y + 1))
    d += `M${x} ${y + 1}V${n(y + 0.5)}${arc(x + 0.5, y + 1)}Z`;
  return d;
}

/**
 * Which corners of an eye are sharp in the leaf shape: the one pointing at
 * the code's middle and its opposite.
 */
function leaf(r: number, pointsDownRight: boolean): Radii {
  return pointsDownRight ? [0, r, 0, r] : [r, 0, r, 0];
}

/**
 * An eye's frame, at (x, y): 7 modules wide, or 5 for an alignment
 * pattern. Its ring is a module thick.
 */
export function framePath(
  x: number,
  y: number,
  shape: FrameShape,
  pointsDownRight = true,
  side = 7,
): string {
  const r =
    shape === "rounded"
      ? (side * 2) / 7
      : shape === "circle"
        ? side / 2
        : shape === "leaf"
          ? (side * 3) / 7
          : 0;
  const radii = (r: number) =>
    shape === "leaf" ? leaf(r, pointsDownRight) : round(r);
  return (
    rect(x, y, side, side, radii(r)) +
    rect(x + 1, y + 1, side - 2, side - 2, radii(Math.max(0, r - 1)), false)
  );
}

/** An eye's ball, at (x, y): 3 modules wide, or 1 for an alignment pattern. */
export function ballPath(
  x: number,
  y: number,
  shape: BallShape,
  pointsDownRight = true,
  side = 3,
): string {
  const radii =
    shape === "rounded"
      ? round((side * 0.8) / 3)
      : shape === "circle"
        ? round(side / 2)
        : shape === "leaf"
          ? leaf(side / 2, pointsDownRight)
          : round(0);
  return rect(x, y, side, side, radii);
}

/** The top left corners of the three eyes, in a code of `size` modules. */
export function eyes(size: number): { x: number; y: number }[] {
  return [
    { x: 0, y: 0 },
    { x: size - 7, y: 0 },
    { x: 0, y: size - 7 },
  ];
}

/** The top left corners of the code's alignment patterns. */
function alignments(code: QrCode): { x: number; y: number }[] {
  const corners = [];
  for (let y = 0; y < code.size; y++)
    for (let x = 0; x < code.size; x++)
      if (
        code.alignment[y][x] &&
        !code.alignment[y - 1]?.[x] &&
        !code.alignment[y][x - 1]
      )
        corners.push({ x, y });
  return corners;
}

/**
 * The code drawn in its style: the body, then the frames and balls of the
 * eyes. The alignment patterns are small eyes in the body's color.
 */
export function layers(
  code: QrCode,
  style: Style,
  colors: Colors,
  badge: Badge | null = null,
): Layer[] {
  const corners = eyes(code.size);
  const inEye = (x: number, y: number) =>
    corners.some(
      (eye) => x >= eye.x && x < eye.x + 7 && y >= eye.y && y < eye.y + 7,
    );
  // The top left eye's leaf points down right, at the middle; the others don't.
  const down = (eye: { x: number; y: number }) => eye.x === 0 && eye.y === 0;
  return [
    {
      d:
        bodyPath(
          code.size,
          (x, y) => code.dark[y][x] && !inEye(x, y) && !code.alignment[y][x],
          style.body,
        ) +
        alignments(code)
          .map(
            ({ x, y }) =>
              framePath(x, y, style.frame, true, 5) +
              ballPath(x + 2, y + 2, style.ball, true, 1),
          )
          .join(""),
      fill: colors.body,
    },
    {
      d: corners
        .map((eye) => framePath(eye.x, eye.y, style.frame, down(eye)))
        .join(""),
      fill: colors.frame,
    },
    {
      d: corners
        .map((eye) => ballPath(eye.x + 2, eye.y + 2, style.ball, down(eye)))
        .join(""),
      fill: colors.ball,
    },
    ...(badge && code.logo ? badgeLayers(code.logo, colors.body, badge) : []),
  ];
}

/** The disc and the icon of a badge, in the logo's place. */
function badgeLayers(
  box: { x: number; y: number; width: number },
  paint: Paint,
  badge: Badge,
): Layer[] {
  // The icon's 24 units take 60% of the disc.
  const scale = (box.width * 0.6) / 24;
  const middle = { x: box.x + box.width / 2, y: box.y + box.width / 2 };
  return [
    {
      d: rect(box.x, box.y, box.width, box.width, round(box.width / 2)),
      fill: paint,
    },
    {
      d: QR_ICONS[badge.icon],
      fill: badge.color,
      icon: {
        x: middle.x - 12 * scale,
        y: middle.y - 12 * scale,
        scale,
      },
    },
  ];
}

/** A small sample of the body: the pattern its picture shows. */
const SAMPLE = ["11011", "10010", "01110", "11001", "10111"];

/** A shape's picture, for its button: an SVG in the text's color. */
export function shapePicture(
  part: "body" | "frame" | "ball",
  shape: string,
): string {
  const [d, side] =
    part === "body"
      ? [bodyPath(5, (x, y) => SAMPLE[y][x] === "1", shape as BodyShape), 5]
      : part === "frame"
        ? [framePath(0, 0, shape as FrameShape), 7]
        : [ballPath(0, 0, shape as BallShape), 3];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
}

/**
 * The code as SVG, `side` pixels wide: its layers on a light square unless
 * it's transparent, and the logo (an image's URL, a `data:` one so the file
 * stands alone) in its place.
 */
export function qrSvg(
  code: QrCode,
  layers: Layer[],
  options: {
    side: number;
    quiet: boolean;
    light: string | null;
    logo: string | null;
  },
): string {
  const margin = options.quiet ? QUIET : 0;
  const total = code.size + 2 * margin;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${options.side}" height="${options.side}" viewBox="0 0 ${total} ${total}">`,
  ];
  if (options.light)
    parts.push(
      `<rect width="${total}" height="${total}" fill="${options.light}"/>`,
    );
  // One definition per gradient, in the code's modules (as the paths).
  const gradients: Gradient[] = [];
  const fill = (paint: Paint) => {
    if (typeof paint === "string") return paint;
    let index = gradients.indexOf(paint);
    if (index < 0) index = gradients.push(paint) - 1;
    return `url(#qr-gradient-${index})`;
  };
  const paths = layers
    .filter((layer) => layer.d)
    .map((layer) =>
      layer.icon
        ? `<path fill="none" stroke="${fill(layer.fill)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(${n(layer.icon.x)} ${n(layer.icon.y)}) scale(${n(layer.icon.scale)})" d="${layer.d}"/>`
        : `<path fill="${fill(layer.fill)}" d="${layer.d}"/>`,
    );
  parts.push(`<g transform="translate(${margin} ${margin})">`);
  if (gradients.length) {
    parts.push("<defs>");
    gradients.forEach((gradient, index) => {
      const tag =
        gradient.kind === "linear" ? "linearGradient" : "radialGradient";
      const geometry = Object.entries(
        gradientGeometry(gradient.kind, code.size),
      )
        .map(([key, value]) => ` ${key}="${n(value)}"`)
        .join("");
      parts.push(
        `<${tag} id="qr-gradient-${index}" gradientUnits="userSpaceOnUse"${geometry}>` +
          `<stop offset="0" stop-color="${gradient.from}"/>` +
          `<stop offset="1" stop-color="${gradient.to}"/></${tag}>`,
      );
    });
    parts.push("</defs>");
  }
  parts.push(...paths);
  if (options.logo && code.logo) {
    const { x, y, width, height } = code.logo;
    parts.push(
      `<image href="${options.logo}" x="${x}" y="${y}" width="${width}" height="${height}"/>`,
    );
  }
  parts.push("</g></svg>");
  return parts.join("");
}
