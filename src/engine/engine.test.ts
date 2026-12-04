/**
 * Engine tests in a real browser (Vitest browser mode, Chromium): decoding,
 * encoding, every operation, applying tools one after another, previews,
 * and the worker round trip.
 * Images are drawn synthetically so the expected pixels are known.
 */

import jsQR from "jsqr";
import { beforeEach, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import zxingWasm from "zxing-wasm/reader/zxing_reader.wasm?url";

import { initialEncoding, type Encoding } from "../core/encoding";
import { embedMetadata } from "../core/embed";
import type { ImageFormat } from "../core/files";
import { profileOf, readMetadata } from "../core/metadata";
import { defaults } from "../core/params";
import { placement, qrCode } from "../core/qr";
import {
  BALL_SHAPES,
  BODY_SHAPES,
  FRAME_SHAPES,
  drawing,
  eyes,
} from "../core/qr-draw";
import { QR_ICONS } from "../core/qr-icons";
import { getOp } from "../ops";
import type { Action, RunContext } from "../ops/op";
import { cropForImage } from "../ops/transform";
import {
  context2d,
  createCanvas,
  readPixels,
  workIn,
  type Img,
} from "./canvas";
import { Cancelled, engine } from "./client";
import { decode } from "./decode";
import { encodeImage } from "./encode";
import heicUrl from "./fixtures/logo.heic?url";
import {
  apply,
  backgroundOf,
  create,
  finish,
  open,
  renderDetail,
  renderPreview,
  save,
  type Output,
  type Version,
} from "./pipeline";

// The test images are drawn in sRGB, whatever the last request worked in.
beforeEach(() => workIn("srgb"));

const context: RunContext = {
  scale: 1,
  asset: (path) => new URL(path, `${location.origin}/`).href,
};

/** A `width`×`height` image: left half red, right half blue. */
function twoTone(width = 40, height = 20): Img {
  const canvas = createCanvas(width, height);
  const ctx = context2d(canvas);
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(0, 0, width / 2, height);
  ctx.fillStyle = "#0000ff";
  ctx.fillRect(width / 2, 0, width / 2, height);
  return canvas;
}

function pixel(image: Img, x: number, y: number): number[] {
  return [...context2d(image).getImageData(x, y, 1, 1).data];
}

function pngBlob(image: Img): Promise<Blob> {
  return image.convertToBlob({ type: "image/png" });
}

function action(op: string, params: Record<string, unknown> = {}): Action {
  return { op, params: { ...defaults(getOp(op).params), ...params } };
}

/** Save as `format`, as Convert format would. */
const as = (
  format: ImageFormat,
  settings: Partial<Encoding> = {},
): Encoding => ({
  ...initialEncoding("image/png"),
  format,
  chosen: true,
  ...settings,
});

/** A 300×300 image of noise, which compresses badly. */
function noise(): Img {
  const canvas = createCanvas(300, 300);
  const data = readPixels(canvas);
  for (let i = 0; i < data.data.length; i++)
    data.data[i] = i % 4 === 3 ? 255 : (i * 2654435761) % 256;
  context2d(canvas).putImageData(data.image, 0, 0);
  return canvas;
}

async function run(
  op: string,
  image: Img,
  params: Record<string, unknown> = {},
) {
  const definition = getOp(op);
  if (definition.kind !== "map") throw new Error("not a map op");
  return definition.run(image, action(op, params).params, context);
}

describe("decode", () => {
  it("decodes PNG and sniffs the type", async () => {
    const { image, type } = await decode(await pngBlob(twoTone()));
    expect(type).toBe("image/png");
    expect([image.width, image.height]).toEqual([40, 20]);
  });

  it("decodes HEIC through libheif", async () => {
    const blob = await (await fetch(heicUrl)).blob();
    const { image, type } = await decode(blob);
    expect(type).toBe("image/heic");
    expect([image.width, image.height]).toEqual([64, 64]);
  });

  it("rejects files that are not images", async () => {
    await expect(
      decode(new Blob(["hello"], { type: "text/plain" })),
    ).rejects.toThrow(/not an image/);
  });
});

describe("encode", () => {
  it.each(["jpeg", "png", "webp", "avif"] as const)(
    "writes %s",
    async (format) => {
      const { blob, width } = await encodeImage(
        twoTone(),
        as(`image/${format}`),
      );
      expect(blob.type).toBe(`image/${format}`);
      expect(width).toBe(40);
      const { image } = await decode(blob);
      expect(image.width).toBe(40);
    },
  );

  it("keeps the input format, switching JPEG to PNG for transparency", async () => {
    const kept = initialEncoding("image/jpeg");
    expect((await encodeImage(twoTone(), kept)).blob.type).toBe("image/jpeg");
    expect((await encodeImage(createCanvas(10, 10), kept)).blob.type).toBe(
      "image/png",
    );
  });

  it("meets a target size by lowering the quality", async () => {
    const best = await encodeImage(noise(), as("image/jpeg", { quality: 100 }));
    const { blob } = await encodeImage(
      noise(),
      as("image/jpeg", { targetBytes: 30 * 1024 }),
    );
    expect(blob.size).toBeLessThanOrEqual(30 * 1024);
    expect(best.blob.size).toBeGreaterThan(30 * 1024);
  });

  it("meets a target size for PNG by lowering the dimensions", async () => {
    const full = (await encodeImage(noise(), as("image/png"))).blob.size;
    const smaller = await encodeImage(
      noise(),
      as("image/png", { targetBytes: full / 2 }),
    );
    expect(smaller.blob.size).toBeLessThanOrEqual(full / 2);
    expect(smaller.width).toBeLessThan(300);
    // Already small enough: kept whole.
    const fits = await encodeImage(
      noise(),
      as("image/png", { targetBytes: full }),
    );
    expect(fits.width).toBe(300);
  });
});

describe("operations", () => {
  it("rotates, flips and crops", async () => {
    const rotated = await run("transform", twoTone(), { rotate: "90" });
    expect([rotated.width, rotated.height]).toEqual([20, 40]);
    expect(pixel(rotated, 10, 5)).toEqual([255, 0, 0, 255]); // red half now on top

    const flipped = await run("transform", twoTone(), { flipH: true });
    expect(pixel(flipped, 2, 2)).toEqual([0, 0, 255, 255]);

    const cropped = await run("transform", twoTone(), {
      crop: { x: 0.5, y: 0, width: 0.5, height: 1 },
    });
    expect([cropped.width, cropped.height]).toEqual([20, 20]);
    expect(pixel(cropped, 5, 5)).toEqual([0, 0, 255, 255]);
  });

  it("adapts a ratio crop to each image", () => {
    const crop = cropForImage({ x: 0, y: 0, width: 1, height: 1 }, "1:1", {
      width: 400,
      height: 200,
    });
    expect(crop.width * 400).toBeCloseTo(crop.height * 200);
  });

  it("scales by percentage, box and width", async () => {
    expect(
      (await run("scale", twoTone(), { mode: "percent", percent: 50 })).width,
    ).toBe(20);
    const boxed = await run("scale", twoTone(400, 200), {
      mode: "fit",
      width: 100,
      height: 100,
    });
    expect([boxed.width, boxed.height]).toEqual([100, 50]);
    const small = await run("scale", twoTone(), { mode: "width", width: 400 });
    expect(small.width).toBe(40); // never enlarges unless asked
  });

  it("adds a margin, in pixels or percent, colored or transparent", async () => {
    const framed = await run("margin", twoTone(), {
      size: 5,
      color: "#00ff00",
    });
    expect([framed.width, framed.height]).toEqual([50, 30]);
    expect(pixel(framed, 1, 1)).toEqual([0, 255, 0, 255]);
    expect(pixel(framed, 6, 6)).toEqual([255, 0, 0, 255]);
    const sides = await run("margin", twoTone(), {
      unit: "percent",
      same: false,
      top: 50,
      right: 0,
      bottom: 0,
      left: 0,
      transparent: true,
    });
    expect([sides.width, sides.height]).toEqual([40, 30]); // 50% of the 20 px side on top
    expect(pixel(sides, 1, 1)[3]).toBe(0);
  });

  it("removes a margin: crops the edges away", async () => {
    const cropped = await run("margin", twoTone(), { mode: "remove", size: 5 });
    expect([cropped.width, cropped.height]).toEqual([30, 10]);
    expect(pixel(cropped, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(cropped, 29, 9)).toEqual([0, 0, 255, 255]);
    const left = await run("margin", twoTone(), {
      mode: "remove",
      same: false,
      top: 0,
      right: 0,
      bottom: 0,
      left: 20,
    });
    expect([left.width, left.height]).toEqual([20, 20]); // only the blue half
    expect(pixel(left, 0, 0)).toEqual([0, 0, 255, 255]);
    await expect(
      run("margin", twoTone(), { mode: "remove", size: 10 }),
    ).rejects.toThrow("larger than the image");
  });

  it("refuses an image too large for the browser, instead of leaving it blank", async () => {
    // Past Chrome's limits: 16384² pixels, 65535 a side.
    expect(() => createCanvas(16385, 16384)).toThrow(
      "Too large for this browser",
    );
    expect(() => createCanvas(70_000, 100)).toThrow(
      "Too large for this browser",
    );
    const large = createCanvas(8000, 4000);
    expect(pixel(large, 7999, 3999)).toEqual([0, 0, 0, 0]); // tried, left blank
    // A tool's result past them: a 5000 px margin around a 6500 px square.
    await expect(
      run("margin", createCanvas(6500, 6500), { size: 5000 }),
    ).rejects.toThrow("16500 × 16500 px");
  });

  it("detects the background color and removes it", async () => {
    const canvas = createCanvas(30, 30);
    const ctx = context2d(canvas);
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(0, 0, 30, 30);
    ctx.fillStyle = "#0000ff";
    ctx.fillRect(10, 10, 10, 10);
    const color = await backgroundOf(
      await open(await pngBlob(canvas), "a.png"),
    );
    expect(color).toBe("#00ff00");
    const keyed = await run("remove-background", canvas, { color });
    expect(pixel(keyed, 2, 2)[3]).toBe(0);
    expect(pixel(keyed, 15, 15)).toEqual([0, 0, 255, 255]);
  });

  it("adjusts colors", async () => {
    const gray = await run("adjust", twoTone(), { grayscale: 100 });
    const [r, g, b] = pixel(gray, 2, 2);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it("upscales 4× or 2× with the model, keeping transparency", async () => {
    const four = await run("upscale", twoTone(16, 8));
    expect([four.width, four.height]).toEqual([64, 32]);
    expect(pixel(four, 4, 16)[0]).toBeGreaterThan(200); // still red on the left
    expect(pixel(four, 60, 16)[2]).toBeGreaterThan(200); // still blue on the right
    const two = await run("upscale", twoTone(16, 8), { factor: "2" });
    expect([two.width, two.height]).toEqual([32, 16]);
    const holed = twoTone(16, 8);
    context2d(holed).clearRect(0, 0, 4, 8);
    const kept = await run("upscale", holed);
    expect(pixel(kept, 2, 16)[3]).toBe(0);
    expect(pixel(kept, 60, 16)[3]).toBe(255);
  });

  it("refuses images too large to upscale", async () => {
    await expect(run("upscale", createCanvas(2000, 10))).rejects.toThrow(
      /at most 1500/,
    );
  });
});

describe("pipeline", () => {
  const file = async (name = "photo.png", image = twoTone()) =>
    open(await pngBlob(image), name);

  /** Apply one tool to one image. */
  async function applyOne(
    input: Version,
    op: string,
    params: Record<string, unknown> = {},
  ): Promise<Version> {
    const outputs = await apply([input], action(op, params), context);
    expect(outputs).toHaveLength(1);
    return outputs[0];
  }

  it("opens a file: size, format, thumbnail and metadata", async () => {
    const version = await file();
    expect(version).toMatchObject({
      name: "photo.png",
      width: 40,
      height: 20,
      suffix: null,
      metadata: [],
      encoding: { format: "image/png" },
      file: { original: true },
    });
    expect(version.thumbnail.type).toBe("image/webp");
  });

  it("takes results further, and names the file after the last tool", async () => {
    const scaled = await applyOne(await file(), "scale", { percent: 50 });
    const rotated = await applyOne(scaled, "transform", { rotate: "90" });
    expect([rotated.width, rotated.height]).toEqual([10, 20]);
    const saved = await save(rotated);
    expect(saved.name).toBe("photo-edited.png");
    expect(saved.blob.type).toBe("image/png");
  });

  it("applies a tool to each image on its own", async () => {
    const outputs = await apply(
      [await file("a.png"), await file("b.png", twoTone(20, 10))],
      action("scale", { percent: 50 }),
      context,
    );
    expect(outputs.map((v) => [v.name, v.width])).toEqual([
      ["a.png", 20],
      ["b.png", 10],
    ]);
  });

  it("keeps a converted format through later tools", async () => {
    const converted = await applyOne(await file(), "convert", {
      format: "jpeg",
    });
    const adjusted = await applyOne(converted, "adjust", { brightness: 120 });
    const saved = await save(adjusted);
    expect(saved.name).toBe("photo-adjusted.jpg");
    expect(saved.blob.type).toBe("image/jpeg");
  });

  it("takes the untouched pixels further, not the compressed file", async () => {
    const input = await file();
    const compressed = await applyOne(input, "compress", { quality: 10 });
    expect(compressed.pixels).toBe(input.pixels);
    expect(compressed.file?.blob.type).toBe("image/png");
    const jpeg = await applyOne(input, "convert", {
      format: "jpeg",
      quality: 10,
    });
    const scaled = await applyOne(jpeg, "scale", { percent: 50 });
    // A JPEG at quality 10 would have smeared red into blue.
    const { image } = await decode(scaled.pixels);
    expect(pixel(image, 2, 2)).toEqual([255, 0, 0, 255]);
    expect(pixel(image, 17, 7)).toEqual([0, 0, 255, 255]);
  });

  it("compresses to a file size, and still fits after later tools", async () => {
    const jpeg = await applyOne(await file("noise.png", noise()), "convert", {
      format: "jpeg",
      quality: 100,
    });
    const compressed = await applyOne(jpeg, "compress", {
      mode: "target",
      targetKb: 30,
    });
    expect(compressed.file!.blob.size).toBeLessThanOrEqual(30 * 1024);
    const adjusted = await applyOne(compressed, "adjust", { contrast: 120 });
    const saved = await save(adjusted);
    expect(saved.blob.type).toBe("image/jpeg");
    expect(saved.blob.size).toBeLessThanOrEqual(30 * 1024);
  });

  it("saves the file Convert format wrote", async () => {
    const image = noise();
    const written = await encodeImage(image, as("image/webp", { quality: 50 }));
    const converted = await applyOne(
      await file("noise.png", image),
      "convert",
      {
        format: "webp",
        quality: 50,
      },
    );
    // Re-encoding would give a different file.
    expect((await save(converted)).blob.size).toBe(written.blob.size);
  });

  it("saves an untouched file as it is, or as JPEG if the app cannot write it", async () => {
    const jpeg = (await encodeImage(twoTone(), as("image/jpeg"))).blob;
    const kept = await save(await open(jpeg, "photo.jpg"));
    expect(kept.name).toBe("photo.jpg");
    expect(kept.blob.size).toBe(jpeg.size);
    const heic = await (await fetch(heicUrl)).blob();
    const converted = await save(await open(heic, "logo.heic"));
    expect(converted.name).toBe("logo.jpg");
    expect(converted.blob.type).toBe("image/jpeg");
  });

  it("makes small thumbnails", async () => {
    const version = await file("big.png", twoTone(2000, 1000));
    const { image } = await decode(version.thumbnail);
    expect([image.width, image.height]).toEqual([480, 240]);
  });

  it("merges all the images into one", async () => {
    const outputs = await apply(
      [await file("a.png"), await file("b.png", twoTone(20, 10))],
      action("merge", { gap: 4 }),
      context,
    );
    expect(outputs).toHaveLength(1);
    expect(outputs[0]).toMatchObject({ name: "a.png", width: 40, height: 34 });
    expect((await save(outputs[0])).name).toBe("a-merged.png");
  });

  it("strips metadata without re-encoding", async () => {
    const jpeg = (await encodeImage(twoTone(), as("image/jpeg"))).blob;
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    const comment = [
      0xff,
      0xfe,
      0,
      7,
      ...[..."hello"].map((c) => c.charCodeAt(0)),
    ];
    const tagged = new Blob(
      [bytes.subarray(0, 2), new Uint8Array(comment), bytes.subarray(2)],
      { type: "image/jpeg" },
    );
    const input = await open(tagged, "photo.jpg");
    expect(input.metadata.length).toBeGreaterThan(0);
    const clean = await applyOne(input, "strip-metadata");
    expect(clean.metadata).toEqual([]);
    const saved = await save(clean);
    expect(saved.name).toBe("photo-clean.jpg");
    expect(new Uint8Array(await saved.blob.arrayBuffer())).toEqual(bytes);
  });

  it("keeps the photo's EXIF in the files it writes, but AVIF, until it's stripped", async () => {
    const bytes = async (blob: Blob) =>
      new Uint8Array(await blob.arrayBuffer());
    const jpeg = await bytes(
      (await encodeImage(twoTone(), as("image/jpeg"))).blob,
    );
    // Big-endian TIFF, IFD0: Make "Cam", Orientation 6 (turned a quarter).
    const tiff = new Uint8Array([
      ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 2],
      ...[0x01, 0x0f, 0, 2, 0, 0, 0, 4, 0x43, 0x61, 0x6d, 0],
      ...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0],
      ...[0, 0, 0, 0],
    ]);
    const tagged = new Blob([embedMetadata(jpeg, { exif: tiff })!], {
      type: "image/jpeg",
    });
    const input = await open(tagged, "photo.jpg");
    expect([input.width, input.height]).toEqual([20, 40]); // turned upright
    expect(input.metadata).toEqual(["Camera: Cam"]);

    const scaled = await applyOne(input, "scale", { percent: 50 });
    expect(scaled.metadata).toEqual(["Camera: Cam"]);
    for (const format of ["jpeg", "png", "webp"]) {
      const converted = await applyOne(scaled, "convert", { format });
      expect(converted.metadata).toEqual(["Camera: Cam"]);
      const { blob } = await save(converted);
      expect(readMetadata(await bytes(blob))).toEqual({
        found: ["Camera: Cam"],
        orientation: 1,
      });
      const { image } = await decode(blob);
      expect([image.width, image.height]).toEqual([10, 20]); // not turned again
      const clean = await applyOne(converted, "strip-metadata");
      expect(clean.metadata).toEqual([]);
      expect(readMetadata(await bytes((await save(clean)).blob)).found).toEqual(
        [],
      );
    }
    expect(
      (await applyOne(scaled, "convert", { format: "avif" })).metadata,
    ).toEqual([]);
    // Stripped before it's written: written without.
    const stripped = await applyOne(scaled, "strip-metadata");
    expect(stripped.metadata).toEqual([]);
    expect(
      readMetadata(await bytes((await save(stripped)).blob)).found,
    ).toEqual([]);
  });

  it("reads the text in an image, dark on light or light on dark", async () => {
    const textImage = (text: string, ink: string, paper: string) => {
      const canvas = createCanvas(640, 120);
      const ctx = context2d(canvas);
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, 640, 120);
      ctx.fillStyle = ink;
      ctx.font = "bold 56px sans-serif";
      ctx.fillText(text, 20, 85);
      return canvas;
    };
    const dark = await finish(
      await file("note.png", textImage("HELLO WORLD", "#000000", "#ffffff")),
      action("ocr"),
      context,
    );
    expect(dark).toMatchObject({ name: "note-text.txt", text: "HELLO WORLD" });
    expect(await dark.blob.text()).toBe("HELLO WORLD");
    const light = await finish(
      await file("sign.png", textImage("INVERTED", "#ffffff", "#1a3a8a")),
      action("ocr", { layout: "sparse" }),
      context,
    );
    expect(light.text).toBe("INVERTED");
  });

  it("traces an image to SVG at its original size", async () => {
    const output = await finish(await file(), action("vectorize"), context);
    expect(output.name).toBe("photo-vector.svg");
    const svg = await output.blob.text();
    expect(svg).toMatch(/<svg[^>]*width="40" height="20" viewBox/);
    expect(svg).toContain("<path");
    const bw = await finish(
      await file(),
      action("vectorize", { colors: "bw" }),
      context,
    );
    expect(await bw.blob.text()).toContain("<path");
  });

  it("keeps image tools, final tools and create tools apart", async () => {
    await expect(apply([await file()], action("ocr"), context)).rejects.toThrow(
      /doesn't take images/,
    );
    await expect(apply([await file()], action("qr"), context)).rejects.toThrow(
      /doesn't take images/,
    );
    await expect(
      finish(await file(), action("scale"), context),
    ).rejects.toThrow(/makes images/);
    await expect(create(action("scale"), context)).rejects.toThrow(
      /needs images/,
    );
  });
});

describe("QR code", () => {
  const link = "https://example.com/imagelab?q=1";
  /** A logo full of detail: stripes and noise, the worst for a reader. */
  async function logo() {
    const canvas = noise();
    const ctx = context2d(canvas);
    for (let x = 0; x < 300; x += 20) ctx.fillRect(x, 0, 10, 300);
    const blob = await pngBlob(canvas);
    return { id: "logo", name: "logo.png", blob };
  }

  /** What a reader makes of the image, on white as it'd be printed. */
  function read(image: CanvasImageSource & { width: number; height: number }) {
    const canvas = createCanvas(image.width, image.height);
    const ctx = context2d(canvas);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const { data, width, height } = readPixels(canvas);
    return jsQR(data, width, height)?.data ?? null;
  }

  /**
   * What ZXing (the reader behind many phone apps, stricter than jsQR about
   * some things and more forgiving about others) makes of the image.
   */
  async function zxingRead(
    image: CanvasImageSource & { width: number; height: number },
  ): Promise<string | null> {
    prepareZXingModule({
      overrides: { locateFile: () => zxingWasm },
    });
    const canvas = createCanvas(image.width, image.height);
    const ctx = context2d(canvas);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const [found] = await readBarcodes(
      ctx.getImageData(0, 0, canvas.width, canvas.height),
      {
        formats: ["QRCode"],
        tryHarder: false,
        tryRotate: false,
        tryInvert: false,
      },
    );
    return found?.text ?? null;
  }

  it("makes a PNG at the size asked, which takes further tools", async () => {
    const made = await create(action("qr", { text: link, size: 500 }), context);
    const version = made as Version;
    expect(version).toMatchObject({
      name: "qr-code.png",
      width: 500,
      height: 500,
      file: null,
      exif: null,
    });
    const image = (await decode(version.pixels)).image;
    expect(read(image)).toBe(link);
    // Sharp: only the two colors, no gray at the edges of the modules.
    const { data } = readPixels(image);
    for (let i = 0; i < data.length; i += 4)
      expect([0, 255]).toContain(data[i]);
    const [margined] = await apply([version], action("margin"), context);
    expect((await save(margined)).name).toBe("qr-code-margin.png");
  });

  it("scans with a large logo, on a transparent background, in colors", async () => {
    const made = (await create(
      action("qr", {
        text: link,
        logo: "upload",
        logoImage: await logo(),
        logoSize: 25,
        transparent: true,
        dark: "#1c3d8f",
      }),
      context,
    )) as Version;
    const image = (await decode(made.pixels)).image;
    expect(pixel(image, 2, 2)[3]).toBe(0);
    expect(read(image)).toBe(link);
    // The logo's margin is cut out of the code: transparent, half a module
    // left of the logo, whatever module was there.
    const code = qrCode(link, { logo: { aspect: 1, share: 0.25 } });
    const { module, offset } = placement(code.size, 1024, true);
    const at = (modules: number) => Math.round(offset + modules * module);
    const box = code.logo!;
    const middle = at(code.size / 2);
    expect(pixel(image, at(box.x - 0.5), middle)[3]).toBe(0);
  });

  it("writes an SVG, logo included, that scans", async () => {
    const output = (await create(
      action("qr", {
        text: link,
        format: "svg",
        logo: "upload",
        logoImage: await logo(),
      }),
      context,
    )) as Output;
    expect(output.name).toBe("qr-code.svg");
    expect(output.blob.type).toBe("image/svg+xml");
    const url = URL.createObjectURL(output.blob);
    const image = new Image();
    image.src = url;
    await image.decode();
    URL.revokeObjectURL(url);
    expect([image.width, image.height]).toEqual([1024, 1024]);
    expect(read(image)).toBe(link);
  });

  it("writes an SVG in the shapes chosen, that scans", async () => {
    const output = (await create(
      action("qr", {
        text: link,
        format: "svg",
        body: "rounded",
        frame: "leaf",
        ball: "circle",
      }),
      context,
    )) as Output;
    const svg = await output.blob.text();
    expect(svg).toContain(" 0 0 1 "); // the arcs of the rounded corners
    const image = new Image();
    image.src = URL.createObjectURL(output.blob);
    await image.decode();
    URL.revokeObjectURL(image.src);
    expect(await zxingRead(image)).toBe(link);
  });

  it("scans in every combination of shapes, short and long", async () => {
    const long = `${link}&${"data-".repeat(60)}`;
    for (const body of BODY_SHAPES)
      for (const frame of FRAME_SHAPES)
        for (const ball of BALL_SHAPES)
          for (const text of [link, long]) {
            const made = (await create(
              action("qr", { text, size: 600, body, frame, ball }),
              context,
            )) as Version;
            const image = (await decode(made.pixels)).image;
            expect
              .soft(await zxingRead(image), `${body} ${frame} ${ball}`)
              .toBe(text);
          }
  });

  it("covers the center of every dark module, and only those, in every body shape", () => {
    const code = qrCode(link, { logo: null });
    const corners = eyes(code.size);
    const ctx = context2d(createCanvas(1, 1));
    for (const body of BODY_SHAPES) {
      const [drawn] = drawing(
        code,
        { body, frame: "square", ball: "square" },
        { body: "#000000", frame: "#000000", ball: "#000000" },
      ).code;
      const path = new Path2D(drawn.d);
      code.dark.forEach((row, y) =>
        row.forEach((dark, x) => {
          const inEye = corners.some(
            (eye) => x >= eye.x && x < eye.x + 7 && y >= eye.y && y < eye.y + 7,
          );
          expect(ctx.isPointInPath(path, x + 0.5, y + 0.5), body).toBe(
            dark && !inEye,
          );
        }),
      );
    }
  });

  it("scans with every icon from the gallery, in a circle or not, as PNG and SVG", async () => {
    const code = qrCode(link, { logo: { aspect: 1, share: 0.25 } });
    const { module, offset } = placement(code.size, 600, true);
    const at = (modules: number) => Math.round(offset + modules * module);
    const middle = at(code.size / 2);
    const radius = code.logo!.width / 2;
    for (const icon of Object.keys(QR_ICONS))
      for (const iconCircle of [true, false]) {
        const made = (await create(
          action("qr", {
            text: link,
            size: 600,
            logo: "gallery",
            icon,
            iconCircle,
            iconColor: "#a61e4d",
          }),
          context,
        )) as Version;
        const image = (await decode(made.pixels)).image;
        expect(await zxingRead(image), `${icon} ${iconCircle}`).toBe(link);
        if (!iconCircle) continue;
        // The circle in the icon's color, then the margin, back to the background.
        expect(pixel(image, at(code.size / 2 + radius - 0.1), middle)).toEqual([
          0xa6, 0x1e, 0x4d, 255,
        ]);
        expect(pixel(image, at(code.size / 2 + radius + 0.6), middle)).toEqual([
          255, 255, 255, 255,
        ]);
      }
    const output = (await create(
      action("qr", {
        text: link,
        format: "svg",
        logo: "gallery",
        icon: "wifi",
        fill: "radial",
        transparent: true,
      }),
      context,
    )) as Output;
    const svg = await output.blob.text();
    expect(svg).toContain('stroke="#000000"');
    expect(svg).toContain('mask="url(#qr-clear)"');
    expect(svg).not.toContain("<image");
    const image = new Image();
    image.src = URL.createObjectURL(output.blob);
    await image.decode();
    URL.revokeObjectURL(image.src);
    expect(await zxingRead(image)).toBe(link);
  });

  it("scans in gradients, and with eyes in their own colors", async () => {
    const colors = [
      { fill: "linear", dark: "#1c3d8f", darkEnd: "#a61e4d" },
      { fill: "radial", dark: "#000000", darkEnd: "#2b8a3e", body: "dots" },
      {
        eyeColors: true,
        frameColor: "#a61e4d",
        ballColor: "#1c3d8f",
        frame: "circle",
      },
    ];
    for (const params of colors) {
      const made = (await create(
        action("qr", { text: link, size: 600, ...params }),
        context,
      )) as Version;
      const image = (await decode(made.pixels)).image;
      expect(await zxingRead(image), JSON.stringify(params)).toBe(link);
    }
    // The gradient runs from the top left corner to the bottom right one.
    const made = (await create(
      action("qr", { text: link, size: 600, ...colors[0] }),
      context,
    )) as Version;
    const image = (await decode(made.pixels)).image;
    const start = pixel(image, 70, 70);
    const end = pixel(image, 530, 530);
    expect(start[2]).toBeGreaterThan(start[0]);
    expect(end[0]).toBeGreaterThan(end[2]);
  });

  it("says what's wrong instead of making a code that won't scan", async () => {
    const make = (params: Record<string, unknown>) =>
      create(action("qr", { text: link, ...params }), context);
    await expect(make({ text: "" })).rejects.toThrow(/Type the text/);
    await expect(make({ dark: "#dddddd" })).rejects.toThrow(/darker/);
    await expect(make({ fill: "linear", darkEnd: "#eeeeee" })).rejects.toThrow(
      /end color must be much darker/,
    );
    await expect(
      make({ eyeColors: true, ballColor: "#ffeeee" }),
    ).rejects.toThrow(/eye ball color/);
    await expect(make({ text: "x".repeat(2000), size: 128 })).rejects.toThrow(
      /Too small/,
    );
    await expect(
      make({
        logo: "upload",
        logoImage: { id: "bad", name: "bad.png", blob: new Blob(["nope"]) },
      }),
    ).rejects.toThrow(/Can't read the logo/);
    await expect(
      make({ content: "wifi", ssid: "Home", password: "" }),
    ).rejects.toThrow(/password/);
  });

  it("previews at the preview's size, and in detail at full size", async () => {
    const tool = action("qr", { text: link, size: 2000 });
    const preview = await renderPreview(
      { images: [], action: tool, maxSide: 400 },
      context.asset,
    );
    expect(preview.scale).toBeCloseTo(0.2);
    expect([preview.image.width, preview.image.height]).toEqual([400, 400]);
    expect(read(preview.image)).toBe(link);
    const detail = await renderDetail(
      {
        images: [],
        action: tool,
        region: { x: 0, y: 0, width: 0.5, height: 0.5 },
        density: 1,
      },
      context.asset,
    );
    expect(detail.density).toBe(1);
    expect(detail.image.width).toBe(1000);
  });

  it("holds each kind of content as phones read it", async () => {
    const contents: [Record<string, unknown>, string][] = [
      [
        { content: "email", email: "ann@example.com", subject: "Hi" },
        "mailto:ann@example.com?subject=Hi",
      ],
      [{ content: "phone", phone: "+1 555 0100" }, "tel:+15550100"],
      [
        { content: "sms", phone: "+1 555 0100", message: "On my way" },
        "SMSTO:+15550100:On my way",
      ],
      [
        { content: "contact", firstName: "Ann", lastName: "Lee" },
        "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lee;Ann;;;\r\nFN:Ann Lee\r\nEND:VCARD",
      ],
      [
        { content: "place", place: "45.4642, 9.19" },
        "https://www.google.com/maps/search/?api=1&query=45.4642%2C%209.19",
      ],
    ];
    for (const [params, text] of contents) {
      const made = (await create(
        action("qr", { size: 600, ...params }),
        context,
      )) as Version;
      const image = (await decode(made.pixels)).image;
      expect(await zxingRead(image)).toBe(text);
    }
    await expect(
      create(action("qr", { content: "contact" }), context),
    ).rejects.toThrow(/contact's name/);
  });

  it("is made in the engine worker", async () => {
    const made = await engine.run("create", {
      action: action("qr", { content: "wifi", ssid: "Home", password: "pw" }),
    });
    expect("pixels" in made && made.width).toBe(1024);
  });
});

describe("wide gamut", () => {
  /** A photo in Display P3: its own red (past sRGB's) on the left, sRGB's blue #3366cc on the right. */
  async function p3Photo(type = "image/jpeg"): Promise<Blob> {
    const canvas = new OffscreenCanvas(40, 20);
    const ctx = canvas.getContext("2d", { colorSpace: "display-p3" })!;
    ctx.fillStyle = "color(display-p3 1 0 0)";
    ctx.fillRect(0, 0, 20, 20);
    ctx.fillStyle = "#3366cc";
    ctx.fillRect(20, 0, 20, 20);
    return canvas.convertToBlob({ type, quality: 1 });
  }

  /** The color at (x, y) of a file, read in Display P3. */
  async function p3At(blob: Blob, x: number, y: number): Promise<number[]> {
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d", { colorSpace: "display-p3" })!;
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
  }

  const near = (actual: number[], expected: number[], within: number) =>
    actual.every((v, i) => Math.abs(v - expected[i]) <= within);

  it("keeps a Display P3 photo's colors through a tool, in every format", async () => {
    const input = await open(await p3Photo(), "photo.jpg");
    expect(input.colorSpace).toBe("display-p3");
    // Clipped to sRGB, the red would read about 234, 51, 35 in Display P3.
    expect(near(await p3At(input.pixels, 5, 5), [255, 0, 0], 3)).toBe(true);
    const scaled = await apply(
      [input],
      action("scale", { percent: 50 }),
      context,
    );
    expect(scaled[0].colorSpace).toBe("display-p3");
    for (const format of ["png", "jpeg", "webp", "avif"]) {
      const converted = await apply(
        scaled,
        action("convert", { format, quality: 95 }),
        context,
      );
      const { blob } = await save(converted[0]);
      expect(blob.type).toBe(`image/${format}`);
      expect(near(await p3At(blob, 2, 5), [255, 0, 0], 12), format).toBe(true);
    }
  });

  it("leaves an sRGB image in sRGB, its files without a profile", async () => {
    const input = await open(await pngBlob(twoTone()), "photo.png");
    expect(input.colorSpace).toBe("srgb");
    const [jpeg] = await apply(
      [input],
      action("convert", { format: "jpeg" }),
      context,
    );
    expect(
      profileOf(new Uint8Array(await jpeg.file!.blob.arrayBuffer())),
    ).toBeNull();
  });

  it("detects and removes an sRGB background color on a Display P3 image", async () => {
    // The blue half is the background: it's the most common edge color.
    const canvas = new OffscreenCanvas(40, 40);
    const ctx = canvas.getContext("2d", { colorSpace: "display-p3" })!;
    ctx.fillStyle = "#3366cc";
    ctx.fillRect(0, 0, 40, 40);
    ctx.fillStyle = "color(display-p3 1 0 0)";
    ctx.fillRect(10, 10, 20, 20);
    const input = await open(
      await canvas.convertToBlob({ type: "image/png" }),
      "logo.png",
    );
    expect(input.colorSpace).toBe("display-p3");
    const color = await backgroundOf(input);
    expect(color).toBe("#3366cc");
    const [removed] = await apply(
      [input],
      action("remove-background", { color }),
      context,
    );
    const { image } = await decode(removed.pixels);
    expect(pixel(image, 2, 2)[3]).toBe(0); // the background, gone
    expect(pixel(image, 20, 20)[3]).toBe(255); // the subject, kept
  });
});

describe("preview", () => {
  const shown = async (key: string, image: Img) => ({
    key,
    version: await open(await pngBlob(image), `${key}.png`),
  });

  it("previews on a downscaled copy, scaling pixel settings", async () => {
    const images = [await shown("a", twoTone(400, 200))];
    const tool = action("scale", { mode: "width", width: 200 });
    // 400×200 → 100×50 preview; 200 px wide at full size is 50 px at this scale.
    const { image: preview, scale } = await renderPreview(
      { images, action: tool, maxSide: 100 },
      context.asset,
    );
    expect([preview.width, preview.height]).toEqual([50, 25]);
    expect(scale).toBe(0.25);
    // Another size comes from the same cached copy, scaled the same way.
    const { image: larger } = await renderPreview(
      { images, action: tool, maxSide: 200 },
      context.asset,
    );
    expect([larger.width, larger.height]).toEqual([100, 50]);
  });

  it("previews a tool that enlarges the image at the result's size", async () => {
    const images = [await shown("small", twoTone(400, 200))];
    // 400% of 400×200 is 1600×800: previewed 200 px wide, at 1/8 of it.
    const enlarged = await renderPreview(
      { images, action: action("scale", { percent: 400 }), maxSide: 200 },
      context.asset,
    );
    expect([enlarged.image.width, enlarged.image.height]).toEqual([200, 100]);
    expect(enlarged.scale).toBe(0.125);
    // A 300 px margin makes it 1000×800: 200 px wide, the margin 60 px.
    const framed = await renderPreview(
      { images, action: action("margin", { size: 300 }), maxSide: 200 },
      context.asset,
    );
    expect([framed.image.width, framed.image.height]).toEqual([200, 160]);
    expect(pixel(framed.image, 59, 80)).toEqual([255, 255, 255, 255]);
    expect(pixel(framed.image, 61, 80)).toEqual([255, 0, 0, 255]);
  });

  it("shows the image as it is without a tool, or with a final or heavy one", async () => {
    const images = [await shown("plain", twoTone())];
    for (const tool of [null, action("ocr"), action("upscale")]) {
      const { image: preview } = await renderPreview(
        { images, action: tool, maxSide: 100 },
        context.asset,
      );
      expect([preview.width, preview.height]).toEqual([40, 20]);
    }
  });

  it("renders a part of the result at full size when zoomed in", async () => {
    // 2400×200, past what a preview holds (1600 px): the right half is blue.
    const images = [await shown("wide", twoTone(2400, 200))];
    const margin = action("margin", { same: true, size: 100 });
    const region = { x: 0.75, y: 0.5, width: 0.5, height: 0.5 };
    const detail = await renderDetail(
      { images, action: margin, region, density: 1 },
      context.asset,
    );
    // The margin makes it 2600×400: the part asked, cut at its edge.
    expect(detail.density).toBe(1);
    expect([detail.image.width, detail.image.height]).toEqual([650, 200]);
    expect(detail.region).toEqual({
      x: 0.75,
      y: 0.5,
      width: 0.25,
      height: 0.5,
    });
    expect(pixel(detail.image, 10, 10)).toEqual([0, 0, 255, 255]);
    // Below the image (300 px down), the margin: white.
    expect(pixel(detail.image, 10, 150)).toEqual([255, 255, 255, 255]);

    // A lower density is rounded up to a power of two.
    const half = await renderDetail(
      { images, action: margin, region, density: 0.3 },
      context.asset,
    );
    expect(half.density).toBe(0.5);
    expect(half.image.width).toBe(325);
  });

  it("shows the file a file tool writes", async () => {
    // Transparent pixels saved as JPEG are flattened onto white.
    const clear = createCanvas(20, 20);
    context2d(clear); // a canvas needs a context to be encoded
    const images = [await shown("clear", clear)];
    const { image: preview } = await renderPreview(
      { images, action: action("convert", { format: "jpeg" }), maxSide: 100 },
      context.asset,
    );
    expect(pixel(preview, 5, 5)).toEqual([255, 255, 255, 255]);
  });

  it("previews a merge at one common scale", async () => {
    const images = [
      await shown("m1", twoTone(400, 200)),
      await shown("m2", twoTone(200, 100)),
    ];
    const { image: preview } = await renderPreview(
      { images, action: action("merge"), maxSide: 200 },
      context.asset,
    );
    // Both at the scale where the larger fits 200 px, smaller for two images (÷√2).
    expect(preview.width).toBe(Math.round(400 * (0.5 / Math.SQRT2)));
    expect(preview.height).toBeGreaterThan(preview.width / 2);
  });
});

describe("worker client", () => {
  it("opens, applies tools and saves in the engine worker", async () => {
    const blob = await pngBlob(twoTone());
    const version = await engine.run("open", { blob, name: "photo.png" });
    expect(version).toMatchObject({ width: 40, height: 20, metadata: [] });
    const [scaled] = await engine.run("apply", {
      inputs: [version],
      action: action("scale", { percent: 25 }),
    });
    const [converted] = await engine.run("apply", {
      inputs: [scaled],
      action: action("convert", { format: "jpeg" }),
    });
    const saved = await engine.run("save", { version: converted });
    expect(saved.name).toBe("photo-converted.jpg");
    expect((await decode(saved.blob)).image.width).toBe(10);
  });

  it("renders previews in the preview worker", async () => {
    const version = await engine.run("open", {
      blob: await pngBlob(twoTone()),
      name: "p.png",
    });
    const { bitmap } = await engine.preview({
      images: [{ key: "worker", version }],
      action: null,
      maxSide: 100,
    });
    expect([bitmap.width, bitmap.height]).toEqual([40, 20]);
  });

  it("reports errors from the worker", async () => {
    await expect(
      engine.run("open", { blob: new Blob(["nope"]), name: "nope.png" }),
    ).rejects.toThrow(/not an image/);
  });

  it("keeps serving requests that wait behind a cancelled batch", async () => {
    const blob = await pngBlob(noise());
    const version = await open(blob, "n.png");
    const tool = action("convert", { format: "avif", quality: 100 });
    const controller = new AbortController();
    // More jobs than workers, so some of them wait for a free one.
    const batch = Array.from({ length: 12 }, () =>
      engine.run(
        "apply",
        { inputs: [version], action: tool },
        controller.signal,
      ),
    );
    const waiting = engine.run("open", { blob, name: "n.png" });
    controller.abort();
    const settled = await Promise.allSettled(batch);
    expect(
      settled.every(
        (r) => r.status === "rejected" && r.reason instanceof Cancelled,
      ),
    ).toBe(true);
    expect((await waiting).width).toBe(300);
  });
});
