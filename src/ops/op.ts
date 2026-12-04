/**
 * The operation contract: every tool is one operation. Applying a tool runs
 * its operation, with the chosen settings, on all the loaded images (or, for
 * a tool that makes an image from nothing, once); the results can be saved
 * or taken further by another tool. An operation
 * declares its settings schema once (the UI generates its form from it) and
 * a `run` that the engine calls on full-size images (applying) and on
 * downscaled copies (live preview), the same code for both. The one
 * exception is Adjust & filters, previewed on the GPU so its sliders
 * respond within the frame (`engine/live.ts`, tested against `run`).
 */

import type { Size } from "../core/geometry";
import type { Schema, Values } from "../core/params";
import type { Img } from "../engine/canvas";
import type { Picture } from "../engine/encode";

/** A tool with its settings, as the UI asks the engine to apply it. */
export interface Action {
  op: string;
  params: Record<string, unknown>;
}

export interface RunContext {
  /**
   * Size of the image being processed relative to the full-size original:
   * 1 when applying, below 1 for previews. Operations multiply settings
   * given in pixels (blur radius, margins, target sizes) by it.
   */
  scale: number;
  /** Absolute URL of a file the app serves (the OCR engine, see vite.config.ts). */
  asset(path: string): string;
  /**
   * How far the run is through this image, 0–1, for the progress bar. Only
   * slow tools report it (Upscale, OCR); the others are done in a blink.
   */
  progress?(fraction: number): void;
}

interface Base<S extends Schema> {
  id: string;
  title: string;
  /** One line shown under the tool's title. */
  description: string;
  /**
   * Added to output file names, e.g. `photo-scaled.jpg`; the whole name of
   * what a create tool makes (`qr-code.png`).
   */
  suffix: string;
  params: S;
  /**
   * Slow and memory-hungry (OCR, Upscale): a batch runs one image at a
   * time, and the preview shows the image it starts from.
   */
  heavy?: boolean;
}

/** Changes the pixels: one image in, one image out. */
export interface MapOp<S extends Schema = Schema> extends Base<S> {
  kind: "map";
  run(image: Img, values: Values<S>, context: RunContext): Img | Promise<Img>;
  /**
   * The size of what `run` makes from a full-size image of `size`, for a
   * tool that can enlarge it (Scale, Add or remove margin): its previews are rendered
   * to fit the result, not the image it starts from.
   */
  size?(size: Size, values: Values<S>): Size;
}

/**
 * Changes how the image is saved (Convert format, Compress, Strip metadata),
 * not its pixels. It writes the file right away, so its size is known and the
 * preview shows the result, compression artifacts included; the next tool
 * still starts from the untouched pixels.
 */
export interface FileOp<S extends Schema = Schema> extends Base<S> {
  kind: "file";
  run(
    picture: Picture,
    values: Values<S>,
    context: RunContext,
  ): Promise<Picture>;
}

/** All images in, one image out (Merge images). */
export interface CombineOp<S extends Schema = Schema> extends Base<S> {
  kind: "combine";
  run(
    images: Img[],
    values: Values<S>,
    context: RunContext,
  ): Img | Promise<Img>;
}

/**
 * Turns the image into something else (OCR text, SVG): its results can be
 * saved but not taken further, and the live preview shows the image it
 * starts from.
 */
export interface FinalOp<S extends Schema = Schema> extends Base<S> {
  kind: "final";
  run(image: Img, values: Values<S>, context: RunContext): Promise<Blob>;
}

/**
 * Makes an image from its settings alone, with no images in (QR code). The
 * preview shows the image, and so does the result, unless `vector` gives a
 * file for the settings: then that's the result, saved as it is (an SVG),
 * like a final tool's.
 */
export interface CreateOp<S extends Schema = Schema> extends Base<S> {
  kind: "create";
  /** The size of the image `run` makes at full size. */
  size(values: Values<S>): { width: number; height: number };
  run(values: Values<S>, context: RunContext): Img | Promise<Img>;
  vector?(values: Values<S>, context: RunContext): Promise<Blob | null>;
}

export type Op = MapOp | FileOp | CombineOp | FinalOp | CreateOp;

/** Typed helpers: the `values` passed to `run` follow the schema. */
export function mapOp<S extends Schema>(op: MapOp<S>): Op {
  return op as unknown as Op;
}
export function fileOp<S extends Schema>(op: FileOp<S>): Op {
  return op as unknown as Op;
}
export function combineOp<S extends Schema>(op: CombineOp<S>): Op {
  return op as unknown as Op;
}
export function finalOp<S extends Schema>(op: FinalOp<S>): Op {
  return op as unknown as Op;
}
export function createOp<S extends Schema>(op: CreateOp<S>): Op {
  return op as unknown as Op;
}
