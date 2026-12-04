import jsQR from "jsqr";
import { describe, expect, it } from "vitest";

import {
  checkColors,
  MAX_LOGO,
  placement,
  qrCode,
  QUIET,
  type QrCode,
  type QrOptions,
} from "./qr";

/** What a reader makes of the code, drawn at 3 px per module with its quiet zone. */
function read(code: QrCode): string | null {
  const module = 3;
  const side = (code.size + 2 * QUIET) * module;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const mx = Math.floor(x / module) - QUIET;
      const my = Math.floor(y / module) - QUIET;
      if (code.dark[my]?.[mx])
        pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
    }
  return (
    jsQR(pixels, side, side, { inversionAttempts: "dontInvert" })?.data ?? null
  );
}

/** Text of `length` characters, varied like a real one. */
const textOf = (length: number) =>
  Array.from({ length }, (_, i) => "https://example.com/Ab9-"[i % 24]).join("");

const plain: QrOptions = { logo: null };

/** The code with every module the logo touches read wrong: the worst a logo can do. */
const flipped = (code: QrCode): QrCode => {
  const box = code.covered!;
  return {
    ...code,
    dark: code.dark.map((row, y) =>
      row.map((on, x) =>
        x >= box.x &&
        x < box.x + box.width &&
        y >= box.y &&
        y < box.y + box.height
          ? !on
          : on,
      ),
    ),
  };
};

describe("qrCode", () => {
  it("encodes text of any length", () => {
    for (const length of [1, 20, 120, 600, 1200, 2000]) {
      const text = textOf(length);
      expect(read(qrCode(text, plain))).toBe(text);
    }
  });

  it("chooses the error correction: Medium or more, Low only for long texts", () => {
    // 20 characters fit version 2 at Medium, which has room for more.
    expect(qrCode(textOf(20), plain).size).toBe(25);
    // Too long for Medium (2331 bytes at most), it still fits at Low.
    const long = textOf(2500);
    expect(read(qrCode(long, plain))).toBe(long);
  });

  it("encodes any text as UTF-8, broken surrogates too", () => {
    const text = "Città ✓ 日本語 🙂";
    expect(read(qrCode(text, plain))).toBe(text);
    expect(read(qrCode("a\ud800b", plain))).toBe("a�b");
  });

  it("says what to do when the text is empty or too long", () => {
    expect(() => qrCode("", plain)).toThrow("Type the text");
    expect(() => qrCode(textOf(3000), plain)).toThrow(/shorten the text\.$/);
    expect(() =>
      qrCode(textOf(1500), { logo: { aspect: 1, share: 0.2 } }),
    ).toThrow("or remove the logo");
  });

  it("scans with the largest logo of any shape, whatever the logo looks like", () => {
    for (const length of [1, 40, 160, 400, 800, 1200])
      for (const aspect of [1, 3, 1 / 3]) {
        const text = textOf(length);
        const code = qrCode(text, { logo: { aspect, share: MAX_LOGO } });
        const logo = code.logo!;
        expect(Math.max(logo.width, logo.height)).toBeLessThanOrEqual(
          code.size * MAX_LOGO,
        );
        expect(read(code)).toBe(text);
        expect(read(flipped(code)), `${length} ${aspect}`).toBe(text);
      }
  });

  it("puts the logo in the middle, the modules it touches with its margin around it", () => {
    const code = qrCode("https://example.com", {
      logo: { aspect: 2, share: 0.2 },
    });
    const { logo, covered } = code;
    expect(code.size).toBe(33);
    // 20% of 33 modules: 6.6 wide, 3.3 high, in the middle.
    expect(logo!.width).toBeCloseTo(6.6);
    expect(logo!.height).toBeCloseTo(3.3);
    expect(logo!.x * 2 + logo!.width).toBeCloseTo(33);
    // With its margin, from 12.2 to 20.8 across, 13.85 to 20.15 down.
    expect(covered).toEqual({ x: 12, y: 13, width: 9, height: 7 });
  });
});

describe("placement", () => {
  it("gives every module the same whole number of pixels, centered", () => {
    // 25 modules + 8 of quiet zone in 100 px: 3 px each, 12.5 px left over.
    expect(placement(25, 100, true)).toEqual({ module: 3, offset: 12 });
    expect(placement(25, 100, false)).toEqual({ module: 4, offset: 0 });
  });

  it("refuses a size too small for the code", () => {
    expect(() => placement(25, 32, true)).toThrow("at least 33 px");
  });
});

describe("checkColors", () => {
  it("wants dark modules clearly darker than the light ones", () => {
    expect(() => checkColors("#000000", "#ffffff")).not.toThrow();
    expect(() => checkColors("#1c3d8f", "#fff8e7")).not.toThrow();
    expect(() => checkColors("#ffffff", "#000000")).toThrow("much darker");
    expect(() => checkColors("#777777", "#999999")).toThrow("much darker");
  });
});
