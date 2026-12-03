import jsQR from "jsqr";
import { encode } from "uqr";
import { describe, expect, it } from "vitest";

import {
  checkColors,
  MAX_LOGO,
  modulePixels,
  placement,
  qrCode,
  qrSvg,
  QUIET,
  wifiText,
  type QrCode,
  type QrOptions,
} from "./qr";

/** What a reader makes of the code, drawn at 3 px per module with its quiet zone. */
function read(code: QrCode): string | null {
  const module = 3;
  const side = (code.size + 2 * QUIET) * module;
  const grid = modulePixels(code, "#000000", "#ffffff");
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const mx = Math.floor(x / module) - QUIET;
      const my = Math.floor(y / module) - QUIET;
      if (mx < 0 || my < 0 || mx >= code.size || my >= code.size) continue;
      pixels.set(
        grid.subarray((my * code.size + mx) * 4, (my * code.size + mx) * 4 + 4),
        (y * side + x) * 4,
      );
    }
  return (
    jsQR(pixels, side, side, { inversionAttempts: "dontInvert" })?.data ?? null
  );
}

/** Text of `length` characters, varied like a real one. */
const textOf = (length: number) =>
  Array.from({ length }, (_, i) => "https://example.com/Ab9-"[i % 24]).join("");

const plain: QrOptions = { correction: "M", logo: null };

describe("qrCode", () => {
  it("encodes text of any length, at every correction level", () => {
    for (const correction of ["L", "M", "Q", "H"] as const)
      for (const length of [1, 20, 120, 600, 1200]) {
        const text = textOf(length);
        expect(read(qrCode(text, { correction, logo: null }))).toBe(text);
      }
  });

  it("encodes any text as UTF-8, broken surrogates too", () => {
    const text = "Città ✓ 日本語 🙂";
    expect(read(qrCode(text, plain))).toBe(text);
    expect(read(qrCode("a\ud800b", plain))).toBe("a�b");
  });

  it("says what to do when the text is empty or too long", () => {
    expect(() => qrCode("", plain)).toThrow("Type the text");
    const long = textOf(3000);
    expect(() => qrCode(long, plain)).toThrow("or lower the error correction");
    expect(() => qrCode(long, { correction: "L", logo: null })).toThrow(
      /shorten the text\.$/,
    );
    expect(() =>
      qrCode(textOf(1500), {
        correction: "L",
        logo: { aspect: 1, share: 0.2 },
      }),
    ).toThrow("or remove the logo");
  });

  it("scans with a logo of any shape at the largest size, whatever the logo looks like", () => {
    for (const length of [1, 40, 150, 400, 800, 1200])
      for (const aspect of [1, 3, 1 / 3]) {
        const text = textOf(length);
        const code = qrCode(text, {
          correction: "L",
          logo: { aspect, share: MAX_LOGO },
        });
        const box = code.cleared!;
        expect(box.width).toBeGreaterThanOrEqual(3);
        expect(Math.max(box.width, box.height)).toBeLessThanOrEqual(
          code.size * MAX_LOGO,
        );
        expect(read(code)).toBe(text);
        // The worst a logo can do: every module under it read wrong.
        const original = encode(text, {
          ecc: "H",
          boostEcc: true,
          minVersion: 4,
          border: 0,
        }).data;
        const flipped = code.dark.map((row, y) =>
          row.map((on, x) =>
            x >= box.x &&
            x < box.x + box.width &&
            y >= box.y &&
            y < box.y + box.height
              ? !original[y][x]
              : on,
          ),
        );
        expect(read({ ...code, dark: flipped })).toBe(text);
      }
  });

  it("puts the logo in the middle of the cleared modules, about the size asked", () => {
    const code = qrCode("https://example.com", {
      correction: "M",
      logo: { aspect: 2, share: MAX_LOGO },
    });
    const { cleared, logo } = code;
    expect(code.size).toBeGreaterThanOrEqual(33);
    expect(cleared!.x * 2 + cleared!.width).toBe(code.size);
    expect(logo!.width / logo!.height).toBeCloseTo(2);
    expect(logo!.x).toBeGreaterThanOrEqual(cleared!.x + 0.5);
    expect(logo!.x + logo!.width).toBeLessThanOrEqual(
      cleared!.x + cleared!.width - 0.5,
    );
    // 25% of 33 modules is 8.25: 7 cleared (odd), the logo 6 of them wide.
    expect(cleared!.width).toBe(7);
    expect(logo!.width).toBe(6);
    for (let y = cleared!.y; y < cleared!.y + cleared!.height; y++)
      for (let x = cleared!.x; x < cleared!.x + cleared!.width; x++)
        expect(code.dark[y][x]).toBe(false);
  });
});

describe("wifiText", () => {
  it("writes the network as phones read it, escaping what the format uses", () => {
    expect(
      wifiText({
        ssid: 'Home;"5G"',
        password: "a\\b:c,d",
        security: "WPA",
        hidden: false,
      }),
    ).toBe('WIFI:T:WPA;S:Home\\;\\"5G\\";P:a\\\\b\\:c\\,d;;');
    expect(
      wifiText({
        ssid: "Cafe",
        password: "x",
        security: "nopass",
        hidden: true,
      }),
    ).toBe("WIFI:T:nopass;S:Cafe;H:true;;");
  });

  it("asks for what's missing", () => {
    const wifi = {
      ssid: "",
      password: "",
      security: "WPA",
      hidden: false,
    } as const;
    expect(() => wifiText(wifi)).toThrow("network's name");
    expect(() => wifiText({ ...wifi, ssid: "Home" })).toThrow("password");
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

describe("qrSvg", () => {
  it("draws exactly the dark modules, and the logo in its place", () => {
    const code = qrCode("https://example.com/svg", {
      correction: "M",
      logo: { aspect: 1, share: 0.2 },
    });
    const svg = qrSvg(code, {
      side: 512,
      quiet: true,
      dark: "#112233",
      light: null,
      logo: "data:image/png;base64,AAAA",
    });
    expect(svg).toMatch(/^<svg [^>]*width="512" height="512"/);
    expect(svg).not.toContain("<rect");
    const total = code.size + 2 * QUIET;
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`);
    // Paint the path's rectangles back into a grid: the same as the code.
    const painted = code.dark.map((row) => row.map(() => false));
    const d = svg.match(/ d="([^"]*)"/)![1];
    for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
      for (let i = 0; i < Number(w); i++)
        painted[Number(y) - QUIET][Number(x) - QUIET + i] = true;
    expect(painted).toEqual(code.dark);
    const logo = code.logo!;
    expect(svg).toContain(
      `<image href="data:image/png;base64,AAAA" x="${logo.x + QUIET}" y="${logo.y + QUIET}"`,
    );
  });
});
