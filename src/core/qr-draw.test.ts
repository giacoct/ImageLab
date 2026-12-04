import { describe, expect, it } from "vitest";

import { qrCode } from "./qr";
import {
  BALL_SHAPES,
  BODY_SHAPES,
  FRAME_SHAPES,
  drawing,
  qrSvg,
  shapePicture,
  type Layer,
} from "./qr-draw";

/**
 * Whether straight-edged path data (M, H, V, L, h, v, z) covers the point,
 * by the nonzero rule: the winding number of its edges around it.
 */
function covers(d: string, px: number, py: number): boolean {
  let winding = 0;
  let [x, y, startX, startY] = [0, 0, 0, 0];
  const edge = (toX: number, toY: number) => {
    if (y <= py && toY > py) {
      if ((toX - x) * (py - y) - (px - x) * (toY - y) > 0) winding++;
    } else if (y > py && toY <= py) {
      if ((toX - x) * (py - y) - (px - x) * (toY - y) < 0) winding--;
    }
    [x, y] = [toX, toY];
  };
  for (const [, command, args] of d.matchAll(/([MHVLhvz])([^MHVLhvz]*)/gi)) {
    const v = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (command === "M") [x, y, startX, startY] = [v[0], v[1], v[0], v[1]];
    else if (command === "H") edge(v[0], y);
    else if (command === "V") edge(x, v[0]);
    else if (command === "L") edge(v[0], v[1]);
    else if (command === "h") edge(x + v[0], y);
    else if (command === "v") edge(x, y + v[0]);
    else edge(startX, startY);
  }
  return winding !== 0;
}

const code = qrCode("https://example.com/draw", { logo: null });
const square = { body: "square", frame: "square", ball: "square" } as const;
const black = { body: "#000000", frame: "#111111", ball: "#222222" };
const layers = (
  ...args: Parameters<typeof drawing> extends [unknown, ...infer R] ? R : never
) => drawing(code, ...args).code;

/** Which module centers the layers paint. */
const painted = (drawn: Layer[]) =>
  code.dark.map((row, y) =>
    row.map((_, x) => drawn.some((layer) => covers(layer.d, x + 0.5, y + 0.5))),
  );

describe("drawing", () => {
  it("in squares, paints exactly the dark modules, eyes by their own colors", () => {
    const drawn = layers(square, black);
    expect(drawn.map((layer) => layer.paint)).toEqual([
      "#000000",
      "#111111",
      "#222222",
    ]);
    expect(painted(drawn)).toEqual(code.dark);
    // The eyes aren't in the body: the frame's corner is its own.
    expect(covers(drawn[0].d, 0.5, 0.5)).toBe(false);
    expect(covers(drawn[1].d, 0.5, 0.5)).toBe(true);
    // The frame is a ring: its middle is the ball's.
    expect(covers(drawn[1].d, 3.5, 3.5)).toBe(false);
    expect(covers(drawn[2].d, 3.5, 3.5)).toBe(true);
  });

  it("covers every dark module's center, in the straight shapes too", () => {
    for (const body of ["small", "diamonds"] as const)
      expect(painted(layers({ ...square, body }, black))).toEqual(code.dark);
  });

  it("draws every shape as valid path data", () => {
    const valid = /^([MHVLAZhvz][\d. -]*)*$/;
    for (const body of BODY_SHAPES)
      for (const frame of FRAME_SHAPES)
        for (const ball of BALL_SHAPES)
          for (const layer of layers({ body, frame, ball }, black))
            expect(layer.d).toMatch(valid);
  });

  it("leaves the code whole under a logo, with a module of margin around the logo", () => {
    const withLogo = qrCode("https://example.com/logo", {
      logo: { aspect: 2, share: 0.2 },
    });
    const box = withLogo.logo!;
    const drawn = drawing(withLogo, square, black, { kind: "image" });
    expect(drawn.logo).toEqual([]);
    // Every dark module is drawn, the ones under the logo too.
    expect(
      withLogo.dark.every((row, y) =>
        row.every(
          (dark, x) =>
            !dark ||
            drawn.code.some((layer) => covers(layer.d, x + 0.5, y + 0.5)),
        ),
      ),
    ).toBe(true);
    const [margin] = drawn.clear;
    expect(covers(margin.d, box.x - 0.9, box.y + 1)).toBe(true);
    expect(covers(margin.d, box.x - 1.1, box.y + 1)).toBe(false);
    expect(covers(margin.d, box.x + box.width + 0.9, box.y + 1)).toBe(true);
  });

  it("draws a gallery icon in its color, in a circle or on its own", () => {
    const withLogo = qrCode("https://example.com/icon", {
      logo: { aspect: 1, share: 0.25 },
    });
    const box = withLogo.logo!;
    const icon = { kind: "icon", icon: "wifi", color: "#a61e4d" } as const;
    const circled = drawing(withLogo, square, black, { ...icon, circle: true });
    // The ring, then the icon's lines, in its color.
    expect(circled.logo.map((layer) => [layer.paint, layer.filled])).toEqual([
      ["#a61e4d", true],
      ["#a61e4d", false],
    ]);
    expect(circled.logo[1].line).toBe(2);
    expect(circled.clear[0].d).toContain(
      `A${String(Math.round((box.width / 2 + 1) * 1000) / 1000)}`,
    );
    // On its own, the margin follows the icon's lines, a module wider each side.
    const alone = drawing(withLogo, square, black, { ...icon, circle: false });
    expect(alone.logo).toHaveLength(1);
    const [outline] = alone.clear;
    const scale = box.width / 24;
    expect(outline.d).toBe(alone.logo[0].d);
    expect(outline.filled).toBe(true);
    expect(outline.line).toBeCloseTo(2 + 2 / scale);
    expect(outline.at).toEqual(alone.logo[0].at);
  });
});

describe("shapePicture", () => {
  it("draws the shape in the text's color", () => {
    const svg = shapePicture("frame", "circle");
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 7 7"/);
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain("A3.5 3.5");
  });
});

describe("qrSvg", () => {
  const withLogo = qrCode("https://example.com/svg", {
    logo: { aspect: 1, share: 0.2 },
  });
  const drawn = drawing(withLogo, square, black, { kind: "image" });
  const options = {
    side: 512,
    quiet: true,
    light: null,
    image: "data:image/png;base64,AAAA",
  };

  it("writes the layers in the quiet zone, and the logo image in its place", () => {
    const svg = qrSvg(withLogo, drawn, options);
    expect(svg).toMatch(/^<svg [^>]*width="512" height="512"/);
    const total = withLogo.size + 8;
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`);
    expect(svg).toContain('<g transform="translate(4 4)">');
    for (const layer of drawn.code)
      expect(svg).toContain(`<path fill="${layer.paint}" d="${layer.d}"/>`);
    expect(svg).toMatch(/<image href="data:image\/png;base64,AAAA" x="[\d.]+"/);
  });

  it("cuts the logo's margin out of the code when transparent, paints it on a background", () => {
    const transparent = qrSvg(withLogo, drawn, options);
    expect(transparent).toContain('<mask id="qr-clear"');
    expect(transparent).toContain('<g mask="url(#qr-clear)">');
    expect(transparent).not.toMatch(/^<svg [^>]*><rect/);
    const opaque = qrSvg(withLogo, drawn, { ...options, light: "#ffeedd" });
    expect(opaque).not.toContain("<mask");
    expect(opaque).toContain(`<path fill="#ffeedd" d="${drawn.clear[0].d}"/>`);
    // The margin comes after the code, the image after the margin.
    expect(opaque.indexOf(drawn.clear[0].d)).toBeGreaterThan(
      opaque.indexOf(drawn.code[2].d),
    );
    expect(opaque.indexOf("<image")).toBeGreaterThan(
      opaque.indexOf(drawn.clear[0].d),
    );
  });

  it("draws icon lines with their width, ends and place", () => {
    const icon = drawing(withLogo, square, black, {
      kind: "icon",
      icon: "link",
      color: "#000000",
      circle: false,
    });
    const svg = qrSvg(withLogo, icon, {
      ...options,
      light: "#ffffff",
      image: null,
    });
    expect(svg).toMatch(
      /<path fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate\([\d.]+ [\d.]+\) scale\([\d.]+\)" d="M10 13/,
    );
  });
});

describe("qrSvg with gradients", () => {
  it("defines each gradient once, in the code's modules", () => {
    const gradient = {
      kind: "radial",
      from: "#000000",
      to: "#3b5bdb",
    } as const;
    const drawn = drawing(code, square, {
      body: gradient,
      frame: gradient,
      ball: "#112233",
    });
    const svg = qrSvg(code, drawn, {
      side: 256,
      quiet: false,
      light: "#ffffff",
      image: null,
    });
    const half = code.size / 2;
    expect(svg.match(/<radialGradient /g)).toHaveLength(1);
    expect(svg).toContain(
      `<radialGradient id="qr-gradient-0" gradientUnits="userSpaceOnUse" cx="${half}" cy="${half}"`,
    );
    expect(svg).toContain('<stop offset="1" stop-color="#3b5bdb"/>');
    expect(svg.match(/fill="url\(#qr-gradient-0\)"/g)).toHaveLength(2);
    expect(svg).toContain('<path fill="#112233"');
  });
});
