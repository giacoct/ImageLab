/**
 * The engine's work, inside a worker: open a file, apply a tool to images,
 * turn an image into text or SVG (`finish`), make one from nothing (`create`),
 * save an image to its file, and
 * render live previews on downscaled copies with the same operations (and,
 * zoomed in, parts of the result at full size: `renderDetail`).
 *
 * An image is a `Version`: plain data the main thread keeps and sends back,
 * e.g. when a result is used as the input of another tool. Its pixels are
 * kept losslessly (the input file, or a PNG once a tool changed them), so
 * that never compounds compression; its file is written when it's saved,
 * unless Convert format or Compress already wrote it. The photo's EXIF goes
 * along (cleaned, see `core/exif.ts`) into every file written for it.
 *
 * Each request works in the color space of its images (`canvas.ts`): Display
 * P3 if one of them is wide-gamut, so its colors survive.
 */

import { edgeColor } from "../core/background";
import type { ColorSpace } from "../core/color";
import { initialEncoding, type Encoding } from "../core/encoding";
import { carriedExif } from "../core/exif";
import { extensionFor, outputName, type ImageFormat } from "../core/files";
import { downscaleFactor, type Size } from "../core/geometry";
import { describeExif, exifOf, readMetadata } from "../core/metadata";
import { getOp } from "../ops";
import type { Action, Op, RunContext } from "../ops/op";
import {
  context2d,
  createCanvas,
  downscaled,
  readPixels,
  resized,
  workIn,
  workingSpace,
  type Img,
} from "./canvas";
import { colorSpaceOf } from "./color";
import { decode } from "./decode";
import { encodeImage, losslessPng, type Picture } from "./encode";
import { PREVIEW_SIDE } from "./protocol";

/** One image as a tool left it. */
export interface Version {
  /** The name of the file it comes from (for a merge, the first image's). */
  name: string;
  /** The pixels: the input file, or a lossless PNG once a tool changed them. */
  pixels: Blob;
  width: number;
  height: number;
  /** A small WebP, for lists. */
  thumbnail: Blob;
  encoding: Encoding;
  /** The file it saves to, if already written (see `Picture`). */
  file: Picture["file"];
  /** The last tool's suffix for the saved name, or null if no tool changed it. */
  suffix: string | null;
  /** The metadata the saved file carries, in words. */
  metadata: string[];
  /** The EXIF a file written for it carries, until Strip metadata drops it. */
  exif: Uint8Array | null;
  /** Display P3 for a wide-gamut image: its pixels and files are in it. */
  colorSpace: ColorSpace;
}

/** Work in Display P3 if one of the images is in it. */
function workOn(versions: readonly Pick<Version, "colorSpace">[]): void {
  workIn(
    versions.some((version) => version.colorSpace === "display-p3")
      ? "display-p3"
      : "srgb",
  );
}

/** What a final tool (OCR, SVG) makes of an image. */
export interface Output {
  name: string;
  /** An SVG or a text file. */
  blob: Blob;
  /** The SVG itself, or the image the text was read from. */
  thumbnail: Blob;
  /** The recognized text, for OCR. */
  text?: string;
}

export interface Saved {
  name: string;
  blob: Blob;
}

/** Longest side of the thumbnails. */
const THUMBNAIL_SIDE = 480;

const EXTENSIONS: Record<string, string> = {
  "image/svg+xml": "svg",
  "text/plain": "txt",
};

const WRITABLE = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

/** Read a file: its pixels, size, format and metadata. */
export async function open(blob: Blob, name: string): Promise<Version> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  workIn(await colorSpaceOf(bytes));
  const { image, type } = await decode(blob, bytes);
  // Labelled with the sniffed type: the declared one may be missing or wrong.
  const file = new Blob([blob], { type });
  return {
    name,
    pixels: file,
    width: image.width,
    height: image.height,
    thumbnail: await thumbnailOf(image),
    encoding: initialEncoding(type),
    file: { blob: file, original: true },
    suffix: null,
    metadata: readMetadata(bytes).found,
    exif: carriedExif(exifOf(bytes)),
    colorSpace: workingSpace(),
  };
}

/**
 * Apply an image tool: to each input on its own, or to all of them at once
 * for a merge, which gives one image. Inputs are decoded one at a time, so
 * the full-size images don't all wait in memory.
 */
export async function apply(
  inputs: Version[],
  action: Action,
  context: RunContext,
): Promise<Version[]> {
  const op = getOp(action.op);
  if (op.kind === "final" || op.kind === "create")
    throw new Error(`${op.title} doesn't take images.`);
  if (inputs.length === 0) throw new Error("Add images first.");
  workOn(inputs);

  if (op.kind === "combine") {
    const images: Img[] = [];
    for (const input of inputs) images.push(await pixelsOf(input));
    const image = await op.run(images, action.params, context);
    // A new picture, not any one photo: no camera, date or place to keep.
    const picture = {
      image,
      encoding: inputs[0].encoding,
      exif: null,
      file: null,
    };
    return [await store(inputs[0], picture, op, true)];
  }

  const outputs: Version[] = [];
  for (const input of inputs) {
    const picture = {
      image: await pixelsOf(input),
      encoding: input.encoding,
      exif: input.exif,
      file: input.file,
    };
    if (op.kind === "map") {
      // New pixels: no file holds them yet.
      const image = await op.run(picture.image, action.params, context);
      outputs.push(
        await store(input, { ...picture, image, file: null }, op, true),
      );
    } else {
      const written = await op.run(picture, action.params, context);
      outputs.push(await store(input, written, op, false));
    }
  }
  return outputs;
}

async function pixelsOf(version: Version): Promise<Img> {
  return (await decode(version.pixels)).image;
}

/** The version a tool made from `from`; its pixels are only written again if they changed. */
async function store(
  from: Version,
  picture: Picture,
  op: Op,
  changed: boolean,
): Promise<Version> {
  const { image } = picture;
  return {
    name: from.name,
    pixels: changed ? await losslessPng(image) : from.pixels,
    width: image.width,
    height: image.height,
    thumbnail: changed ? await thumbnailOf(image) : from.thumbnail,
    encoding: picture.encoding,
    file: picture.file,
    suffix: op.suffix,
    metadata: await metadataOf(picture, from),
    exif: picture.exif,
    colorSpace: workingSpace(),
  };
}

/** What the file saved for the picture will carry. */
async function metadataOf(picture: Picture, from: Version): Promise<string[]> {
  const { file, exif, encoding } = picture;
  if (file?.original) return from.metadata;
  if (file)
    return readMetadata(new Uint8Array(await file.blob.arrayBuffer())).found;
  // Written when saved, with the EXIF unless it's an AVIF.
  return exif && encoding.format !== "image/avif" ? describeExif(exif) : [];
}

/** The image's background color: the most common one along its edges (in sRGB, as settings are). */
export async function backgroundOf(version: Version): Promise<string> {
  workIn("srgb");
  return edgeColor(readPixels(await pixelsOf(version)));
}

/** Run a final tool (OCR, SVG) on one image. */
export async function finish(
  input: Version,
  action: Action,
  context: RunContext,
): Promise<Output> {
  const op = getOp(action.op);
  if (op.kind !== "final") throw new Error(`${op.title} makes images.`);
  // Text and SVG colors are sRGB.
  workIn("srgb");
  const blob = await op.run(await pixelsOf(input), action.params, context);
  const type = blob.type.split(";")[0];
  const isText = type.startsWith("text/");
  return {
    name: outputName(input.name, op.suffix, EXTENSIONS[type] ?? "bin"),
    blob,
    thumbnail: isText ? input.thumbnail : blob,
    text: isText ? await blob.text() : undefined,
  };
}

/**
 * Run a create tool (QR code): the image it makes, as if it were opened
 * from a PNG file, or the file it writes instead (an SVG).
 */
export async function create(
  action: Action,
  context: RunContext,
): Promise<Version | Output> {
  const op = getOp(action.op);
  if (op.kind !== "create") throw new Error(`${op.title} needs images.`);
  // Settings' colors are sRGB.
  workIn("srgb");
  const blob = await op.vector?.(action.params, context);
  if (blob) {
    const type = blob.type.split(";")[0];
    const name = outputName(op.suffix, null, EXTENSIONS[type] ?? "bin");
    return { name, blob, thumbnail: blob };
  }
  const image = await op.run(action.params, context);
  return {
    name: `${op.suffix}.png`,
    pixels: await losslessPng(image),
    width: image.width,
    height: image.height,
    thumbnail: await thumbnailOf(image),
    encoding: initialEncoding("image/png"),
    file: null,
    suffix: null,
    metadata: [],
    exif: null,
    colorSpace: workingSpace(),
  };
}

/**
 * The file to download: the one already written, unless it's an input file
 * the app can't write (HEIC, GIF…), else the pixels encoded now.
 */
export async function save(version: Version): Promise<Saved> {
  workOn([version]);
  const written =
    version.file && WRITABLE.has(version.file.blob.type)
      ? version.file.blob
      : null;
  const blob =
    written ??
    (await encodeImage(await pixelsOf(version), version.encoding, version.exif))
      .blob;
  const extension = extensionFor(blob.type as ImageFormat);
  return { name: outputName(version.name, version.suffix, extension), blob };
}

/** A small WebP of the image. */
function thumbnailOf(image: Img): Promise<Blob> {
  const factor = downscaleFactor(image, THUMBNAIL_SIDE);
  const small = downscaled(image, image.width * factor, image.height * factor);
  return small.convertToBlob({ type: "image/webp", quality: 0.8 });
}

// --- preview -------------------------------------------------------------------

export interface PreviewRequest {
  /** The images shown: the selected one, or all of them for a merge. */
  images: {
    /** Stable id of this version, used to cache its downscaled copy. */
    key: string;
    version: Version;
  }[];
  /** The tool to preview, or null to show the image as it is. */
  action: Action | null;
  /** Longest side of each image in the preview, in pixels. */
  maxSide: number;
}

interface Proxy {
  image: Img;
  /** Proxy size / full size. */
  scale: number;
}

/**
 * Previews start from a downscaled copy of each version, decoded once at the
 * largest size a preview shows; smaller previews are derived from it. The
 * most recently used copies are kept.
 */
const PROXY_CACHE = 12;
const proxies = new Map<string, Promise<Proxy>>();

function proxyFor(key: string, pixels: Blob): Promise<Proxy> {
  let proxy = proxies.get(key);
  if (proxy) {
    proxies.delete(key); // re-inserted below: most recently used last
  } else {
    proxy = decode(pixels).then(({ image }) => {
      const scale = downscaleFactor(image, PREVIEW_SIDE);
      return {
        image:
          scale < 1
            ? downscaled(image, image.width * scale, image.height * scale)
            : image,
        scale,
      };
    });
    proxy.catch(() => proxies.delete(key));
  }
  proxies.set(key, proxy);
  if (proxies.size > PROXY_CACHE) proxies.delete(proxies.keys().next().value!);
  return proxy;
}

/**
 * Render the tool on downscaled copies of the images. All of them share one
 * scale, so a merge keeps their relative sizes; it's smaller with many
 * images, so a merged preview stays light.
 */
export async function renderPreview(
  request: PreviewRequest,
  asset: RunContext["asset"],
): Promise<Preview> {
  const op = request.action && getOp(request.action.op);
  if (op?.kind === "create") {
    workIn("srgb");
    const scale = downscaleFactor(
      op.size(request.action!.params),
      request.maxSide,
    );
    const image = await renderOn([], scale, request, asset);
    return { image, scale, colorSpace: workingSpace() };
  }
  workOn(request.images.map(({ version }) => version));
  const loaded = await Promise.all(
    request.images.map(({ key, version }) => proxyFor(key, version.pixels)),
  );
  if (loaded.length === 0) throw new Error("Nothing to preview.");
  const scale =
    Math.min(
      ...loaded.map((proxy, i) =>
        Math.min(
          proxy.scale * downscaleFactor(proxy.image, request.maxSide),
          // A tool that enlarges the image: the result fits instead, and is
          // no larger than a copy (zoomed in, details are sharper).
          downscaleFactor(
            resultSize(op, request.images[i].version, request.action),
            Math.min(request.maxSide, PREVIEW_SIDE),
          ),
        ),
      ),
    ) / Math.max(1, Math.sqrt(loaded.length));
  const images = loaded.map((proxy) => {
    const factor = scale / proxy.scale;
    return downscaled(
      proxy.image,
      proxy.image.width * factor,
      proxy.image.height * factor,
    );
  });
  const image = await renderOn(images, scale, request, asset);
  return { image, scale, colorSpace: workingSpace() };
}

/** The size of the result for a full-size image: that of the image, unless the tool says (see `MapOp.size`). */
function resultSize(op: Op | null, size: Size, action: Action | null): Size {
  return op?.kind === "map" && op.size ? op.size(size, action!.params) : size;
}

export interface Preview {
  image: Img;
  /** Preview size / full size, to show the zoom of the real image. */
  scale: number;
  colorSpace: ColorSpace;
}

/**
 * The tool rendered on `images`, copies of the request's images at `scale`
 * (which it may draw on). A final tool (OCR, SVG) or a heavy one (Upscale)
 * shows the image it starts from; a file tool, the file it writes.
 */
async function renderOn(
  images: Img[],
  scale: number,
  request: Pick<PreviewRequest, "images" | "action">,
  asset: RunContext["asset"],
): Promise<Img> {
  const op = request.action && getOp(request.action.op);
  if (!op || op.kind === "final" || op.heavy) return images[0];
  const values = request.action!.params;
  const context = { scale, asset };
  switch (op.kind) {
    case "create":
      return op.run(values, context);
    case "map":
      return op.run(images[0], values, context);
    case "combine":
      return op.run(images, values, context);
    case "file": {
      const { encoding, exif } = request.images[0].version;
      const picture = { image: images[0], encoding, exif, file: null };
      const written = await op.run(picture, values, context);
      return written.file ? (await decode(written.file.blob)).image : images[0];
    }
  }
}

// --- detail --------------------------------------------------------------------

/** A part of an image, in fractions of its width and height. */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Zoomed in past what a preview holds: a part of the result rendered from
 * the full-size images, so it's as sharp as the result will be.
 */
export interface DetailRequest {
  images: PreviewRequest["images"];
  action: Action | null;
  /** The part of the result to show. */
  region: Region;
  /** Pixels wanted per pixel of the full-size result (at most 1 is rendered). */
  density: number;
}

export interface Detail {
  image: Img;
  /** The part it shows: the one asked, on whole pixels. */
  region: Region;
  /** Its pixels per pixel of the full-size result. */
  density: number;
  colorSpace: ColorSpace;
}

/**
 * The most pixels a detail is rendered from (a merge's images together), or
 * renders (a result larger than its image): beyond, it's rendered smaller,
 * keeping memory in bounds.
 */
const DETAIL_PIXELS = 24_000_000;

/** The images at the scale of the last detail, and what it rendered. */
let detailSources: { key: string; scale: number; image: Img }[] = [];
let detailRendered: { signature: string; image: Img } | null = null;

/**
 * Render the tool on the images at the density asked (rounded up to a power
 * of two, so zooming a little doesn't render it all again), then cut out the
 * region. The whole render is kept: moving around a zoomed image only cuts
 * out another part of it.
 */
export async function renderDetail(
  request: DetailRequest,
  asset: RunContext["asset"],
): Promise<Detail> {
  const op = request.action && getOp(request.action.op);
  const made = op?.kind === "create" ? op.size(request.action!.params) : null;
  if (!made && request.images.length === 0)
    throw new Error("Nothing to preview.");
  if (made) workIn("srgb");
  else workOn(request.images.map(({ version }) => version));
  const pixels = made
    ? made.width * made.height
    : request.images.reduce((sum, { version }) => {
        // The image, or the result if it's larger.
        const result = resultSize(op, version, request.action);
        const most = Math.max(
          version.width * version.height,
          result.width * result.height,
        );
        return sum + most;
      }, 0);
  const scale = Math.min(
    1,
    Math.sqrt(DETAIL_PIXELS / pixels),
    2 ** Math.ceil(Math.log2(Math.max(request.density, 1 / 64))),
  );
  const signature = JSON.stringify([
    request.images.map(({ key }) => key),
    request.action,
    scale,
    workingSpace(),
  ]);
  if (detailRendered?.signature !== signature) {
    detailRendered = null; // let it go before rendering the next
    const sources = await sourcesAt(request.images, scale);
    const copies = sources.map((source) =>
      resized(source, source.width, source.height),
    );
    const image = await renderOn(copies, scale, request, asset);
    detailRendered = { signature, image };
  }

  const { image } = detailRendered;
  const { region } = request;
  const left = Math.max(0, Math.floor(region.x * image.width));
  const top = Math.max(0, Math.floor(region.y * image.height));
  const right = Math.min(
    image.width,
    Math.ceil((region.x + region.width) * image.width),
  );
  const bottom = Math.min(
    image.height,
    Math.ceil((region.y + region.height) * image.height),
  );
  const part = createCanvas(right - left, bottom - top);
  context2d(part).drawImage(image, -left, -top);
  return {
    image: part,
    region: {
      x: left / image.width,
      y: top / image.height,
      width: part.width / image.width,
      height: part.height / image.height,
    },
    density: scale,
    colorSpace: workingSpace(),
  };
}

/** The request's images at `scale`, decoded once; other images are let go. */
async function sourcesAt(
  images: DetailRequest["images"],
  scale: number,
): Promise<Img[]> {
  const kept = detailSources.filter((source) =>
    images.some(({ key }) => key === source.key && source.scale === scale),
  );
  detailSources = kept;
  const out: Img[] = [];
  for (const { key, version } of images) {
    let source = kept.find((candidate) => candidate.key === key);
    if (!source) {
      const full = await pixelsOf(version);
      const image =
        scale < 1
          ? downscaled(full, full.width * scale, full.height * scale)
          : full;
      source = { key, scale, image };
      detailSources.push(source);
    }
    out.push(source.image);
  }
  return out;
}
