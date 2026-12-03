import { describe, expect, it } from "vitest";

import { qrCode } from "./qr";
import {
  BALL_SHAPES,
  BODY_SHAPES,
  FRAME_SHAPES,
  layers,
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

const code = qrCode("https://example.com/draw", {
  correction: "M",
  logo: null,
});
const square = { body: "square", frame: "square", ball: "square" } as const;
const black = { body: "#000000", frame: "#111111", ball: "#222222" };

/** Which module centers the layers paint. */
const painted = (drawn: Layer[]) =>
  code.dark.map((row, y) =>
    row.map((_, x) => drawn.some((layer) => covers(layer.d, x + 0.5, y + 0.5))),
  );

describe("layers", () => {
  it("in squares, paints exactly the dark modules, eyes by their own colors", () => {
    const drawn = layers(code, square, black);
    expect(drawn.map((layer) => layer.fill)).toEqual([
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
      expect(painted(layers(code, { ...square, body }, black))).toEqual(
        code.dark,
      );
  });

  it("draws every shape as valid path data", () => {
    const valid = /^([MHVLAZhvz][\d. -]*)*$/;
    for (const body of BODY_SHAPES)
      for (const frame of FRAME_SHAPES)
        for (const ball of BALL_SHAPES)
          for (const layer of layers(code, { body, frame, ball }, black))
            expect(layer.d).toMatch(valid);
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
  it("writes the layers in the quiet zone, and the logo in its place", () => {
    const logoCode = qrCode("https://example.com/svg", {
      correction: "M",
      logo: { aspect: 1, share: 0.2 },
    });
    const drawn = layers(logoCode, square, black);
    const svg = qrSvg(logoCode, drawn, {
      side: 512,
      quiet: true,
      light: null,
      logo: "data:image/png;base64,AAAA",
    });
    expect(svg).toMatch(/^<svg [^>]*width="512" height="512"/);
    expect(svg).not.toContain("<rect");
    const total = logoCode.size + 8;
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`);
    expect(svg).toContain('<g transform="translate(4 4)">');
    for (const layer of drawn)
      expect(svg).toContain(`<path fill="${layer.fill}" d="${layer.d}"/>`);
    const logo = logoCode.logo!;
    expect(svg).toContain(
      `<image href="data:image/png;base64,AAAA" x="${logo.x}" y="${logo.y}"`,
    );
    expect(
      qrSvg(logoCode, drawn, {
        side: 512,
        quiet: false,
        light: "#ffeedd",
        logo: null,
      }),
    ).toContain(
      `<rect width="${logoCode.size}" height="${logoCode.size}" fill="#ffeedd"/>`,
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
    const drawn = layers(code, square, {
      body: gradient,
      frame: gradient,
      ball: "#112233",
    });
    const svg = qrSvg(code, drawn, {
      side: 256,
      quiet: false,
      light: "#ffffff",
      logo: null,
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
