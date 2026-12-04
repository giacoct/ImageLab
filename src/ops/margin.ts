/**
 * Add or remove margin: surround the image with a colored or transparent
 * border, or crop that much off its edges. Both measure the margin the same
 * way (pixels or percent, the same on every side or each its own).
 */

import { marginPixels, type Sides, type Size } from "../core/geometry";
import { p, type Values } from "../core/params";
import { context2d, createCanvas } from "../engine/canvas";
import { mapOp } from "./op";

const side = (label: string) =>
  p.number({
    label,
    default: 40,
    min: 0,
    max: 5000,
    slider: false,
    when: (v) => !v.same,
  });

const PARAMS = {
  mode: p.choice({
    label: "Margin",
    default: "add",
    options: [
      { value: "add", label: "Add" },
      { value: "remove", label: "Remove" },
    ],
  }),
  unit: p.choice({
    label: "Measured in",
    default: "px",
    options: [
      { value: "px", label: "Pixels" },
      { value: "percent", label: "% of the shorter side" },
    ],
  }),
  same: p.boolean({ label: "Same on every side", default: true }),
  size: p.number({
    label: "Each side",
    default: 40,
    min: 0,
    max: 5000,
    slider: false,
    when: (v) => Boolean(v.same),
  }),
  top: side("Top"),
  right: side("Right"),
  bottom: side("Bottom"),
  left: side("Left"),
  transparent: p.boolean({
    label: "Transparent",
    default: false,
    when: (v) => v.mode !== "remove",
  }),
  color: p.color({
    label: "Color",
    default: "#ffffff",
    when: (v) => v.mode !== "remove" && !v.transparent,
  }),
};

/** The margin on each side of a full-size image of `size`, in pixels. */
function sidesOf(values: Values<typeof PARAMS>, size: Size): Sides {
  const { same, size: all } = values;
  const sides = same
    ? { top: all, right: all, bottom: all, left: all }
    : values;
  return marginPixels(sides, values.unit, size);
}

export const TOO_MUCH = "The margins to remove are larger than the image.";

/**
 * For the preview, which shows the whole image and dims what's cut: the
 * pixels removing the margins cuts off each side of an image of `size`, or
 * null when they're added.
 */
export function cutSides(
  params: Record<string, unknown>,
  size: Size,
): Sides | null {
  const values = params as Values<typeof PARAMS>;
  return values.mode === "remove" ? sidesOf(values, size) : null;
}

/** The full-size result: the image with its margins added or removed. */
function resultSize(values: Values<typeof PARAMS>, size: Size): Size {
  const { top, right, bottom, left } = sidesOf(values, size);
  const sign = values.mode === "remove" ? -1 : 1;
  return {
    width: size.width + sign * (left + right),
    height: size.height + sign * (top + bottom),
  };
}

export const margin = mapOp({
  id: "margin",
  kind: "map",
  title: "Add or remove margin",
  description: "Surround the image with a border, or crop its edges away.",
  suffix: "margin",
  params: PARAMS,
  size(size, values) {
    const { width, height } = resultSize(values, size);
    return { width: Math.max(1, width), height: Math.max(1, height) };
  },
  run(image, values, context) {
    // Measured on the full-size image, then brought to this one's scale.
    const full = {
      width: image.width / context.scale,
      height: image.height / context.scale,
    };
    const result = resultSize(values, full);
    if (result.width < 1 || result.height < 1) throw new Error(TOO_MUCH);
    const px = sidesOf(values, full);
    const [top, right, bottom, left] = [
      px.top,
      px.right,
      px.bottom,
      px.left,
    ].map((n) => Math.round(n * context.scale));

    if (values.mode === "remove") {
      const out = createCanvas(
        Math.max(1, image.width - left - right),
        Math.max(1, image.height - top - bottom),
      );
      context2d(out).drawImage(image, -left, -top);
      return out;
    }
    const out = createCanvas(
      image.width + left + right,
      image.height + top + bottom,
    );
    const ctx = context2d(out);
    if (!values.transparent) {
      ctx.fillStyle = values.color;
      ctx.fillRect(0, 0, out.width, out.height);
    }
    ctx.drawImage(image, left, top);
    return out;
  },
});
