/**
 * QR code: made from a text, a link or a Wi-Fi network, with no image in,
 * as a PNG (which can go on to other tools) or an SVG. Its modules and
 * eyes can take other shapes, and a logo can go in the middle. The code
 * itself is worked out in `core/qr.ts`, which also keeps it scannable, and
 * drawn as in `core/qr-draw.ts`, the same for both formats.
 */

import { p, type ImageValue, type Values } from "../core/params";
import {
  checkColors,
  MAX_LOGO,
  placement,
  qrCode,
  wifiText,
  type QrCode,
} from "../core/qr";
import {
  BALL_SHAPES,
  BODY_SHAPES,
  FRAME_SHAPES,
  layers,
  qrSvg,
  shapePicture,
  type Layer,
} from "../core/qr-draw";
import {
  context2d,
  createCanvas,
  downscaled,
  type Img,
} from "../engine/canvas";
import { decode } from "../engine/decode";
import { createOp } from "./op";

const params = {
  content: p.choice({
    label: "Type",
    default: "text",
    options: [
      { value: "text", label: "Text or link" },
      { value: "wifi", label: "Wi-Fi" },
    ],
    section: "Content",
  }),
  text: p.text({
    label: "Text or link",
    default: "",
    multiline: true,
    placeholder: "https://",
    when: (values) => values.content === "text",
    section: "Content",
  }),
  ssid: p.text({
    label: "Network name",
    default: "",
    when: (values) => values.content === "wifi",
    section: "Content",
  }),
  security: p.choice({
    label: "Security",
    default: "WPA",
    options: [
      { value: "WPA", label: "WPA" },
      { value: "WEP", label: "WEP" },
      { value: "nopass", label: "None" },
    ],
    hint: "WPA also covers WPA2 and WPA3.",
    when: (values) => values.content === "wifi",
    section: "Content",
  }),
  password: p.text({
    label: "Password",
    default: "",
    when: (values) => values.content === "wifi" && values.security !== "nopass",
    section: "Content",
  }),
  hidden: p.boolean({
    label: "Hidden network",
    default: false,
    when: (values) => values.content === "wifi",
    section: "Content",
  }),
  dark: p.color({ label: "Dark color", default: "#000000", section: "Colors" }),
  light: p.color({
    label: "Light color",
    default: "#ffffff",
    when: (values) => !values.transparent,
    section: "Colors",
  }),
  transparent: p.boolean({
    label: "Transparent background",
    default: false,
    section: "Colors",
  }),
  logo: p.image({
    label: "Logo",
    hint: "In the middle of the code, which then gets the highest error correction to still scan.",
    section: "Logo",
  }),
  logoSize: p.number({
    label: "Logo size",
    default: 20,
    min: 10,
    max: MAX_LOGO * 100,
    unit: "%",
    when: (values) => values.logo !== null,
    section: "Logo",
  }),
  body: p.choice({
    label: "Body",
    default: "square",
    options: BODY_SHAPES.map((value) => ({
      value,
      label: {
        square: "Squares",
        rounded: "Rounded",
        dots: "Dots",
        lines: "Lines",
        diamonds: "Diamonds",
        small: "Small squares",
      }[value],
      picture: shapePicture("body", value),
    })),
    display: "icons",
    section: "Design",
  }),
  frame: p.choice({
    label: "Eye frames",
    default: "square",
    options: FRAME_SHAPES.map((value) => ({
      value,
      label: {
        square: "Square",
        rounded: "Rounded",
        circle: "Circle",
        leaf: "Leaf",
      }[value],
      picture: shapePicture("frame", value),
    })),
    display: "icons",
    section: "Design",
  }),
  ball: p.choice({
    label: "Eye balls",
    default: "square",
    options: BALL_SHAPES.map((value) => ({
      value,
      label: {
        square: "Square",
        rounded: "Rounded",
        circle: "Circle",
        leaf: "Leaf",
      }[value],
      picture: shapePicture("ball", value),
    })),
    display: "icons",
    section: "Design",
  }),
  correction: p.choice({
    label: "Error correction",
    default: "M",
    options: [
      { value: "L", label: "Low" },
      { value: "M", label: "Medium" },
      { value: "Q", label: "High" },
      { value: "H", label: "Highest" },
    ],
    hint: "Higher still scans when the code is damaged or dirty, but is denser.",
    when: (values) => !values.logo,
    section: "Design",
  }),
  quiet: p.boolean({
    label: "Margin around the code",
    default: true,
    section: "Design",
  }),
  format: p.choice({
    label: "Format",
    default: "png",
    options: [
      { value: "png", label: "PNG" },
      { value: "svg", label: "SVG" },
    ],
    hint: "SVG stays sharp at any size, for print; a PNG can go on to other tools.",
    section: "Format & size",
  }),
  size: p.number({
    label: "Size",
    default: 1024,
    min: 128,
    max: 4096,
    unit: "px",
    slider: false,
    section: "Format & size",
  }),
};

/** The logo last read, by its pick: previews redraw it at every change. */
let logoCache: { id: string; image: Promise<Img> } | null = null;

function logoImage(logo: ImageValue): Promise<Img> {
  if (logoCache?.id !== logo.id) {
    const image = decode(logo.blob).then(
      ({ image }) => image,
      () => {
        throw new Error("Can't read the logo: is it an image?");
      },
    );
    logoCache = { id: logo.id, image };
    image.catch(() => {
      if (logoCache?.id === logo.id) logoCache = null;
    });
  }
  return logoCache.image;
}

/** The code the settings ask for, its layers, and the logo's image if there's one. */
async function codeFor(
  values: Values<typeof params>,
): Promise<{ code: QrCode; layers: Layer[]; logo: Img | null }> {
  const light = values.transparent ? null : values.light;
  // Transparent, it goes on some background: the dark color must suit a white one.
  checkColors(values.dark, light ?? "#ffffff");
  const text =
    values.content === "wifi"
      ? wifiText({
          ssid: values.ssid,
          password: values.password,
          security: values.security,
          hidden: values.hidden,
        })
      : values.text;
  const logo = values.logo && (await logoImage(values.logo));
  const code = qrCode(text, {
    correction: values.correction,
    logo: logo && {
      aspect: logo.width / logo.height,
      share: values.logoSize / 100,
    },
  });
  const style = { body: values.body, frame: values.frame, ball: values.ball };
  const colors = { body: values.dark, frame: values.dark, ball: values.dark };
  return { code, layers: layers(code, style, colors), logo };
}

/** `image` as a PNG `data:` URL, at most `side` pixels on its longer side. */
async function dataUrl(image: Img, side: number): Promise<string> {
  const factor = Math.min(1, side / Math.max(image.width, image.height));
  const small =
    factor < 1
      ? downscaled(image, image.width * factor, image.height * factor)
      : image;
  const bytes = new Uint8Array(
    await (await small.convertToBlob({ type: "image/png" })).arrayBuffer(),
  );
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(binary)}`;
}

export const qr = createOp({
  id: "qr",
  kind: "create",
  title: "QR code",
  description:
    "Make a QR code for a link, a text or a Wi-Fi network, with a logo if you like.",
  suffix: "qr-code",
  params,
  size: ({ size }) => ({ width: size, height: size }),

  async run(values, context) {
    const { code, layers, logo } = await codeFor(values);
    const side = values.size;
    const { module, offset } = placement(code.size, side, values.quiet);
    const light = values.transparent ? null : values.light;
    const scale = context.scale;
    const canvas = createCanvas(side * scale, side * scale);
    const ctx = context2d(canvas);
    if (light) {
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    // In modules from here: a whole number of pixels each, so square ones are sharp.
    ctx.setTransform(
      module * scale,
      0,
      0,
      module * scale,
      offset * scale,
      offset * scale,
    );
    for (const layer of layers) {
      ctx.fillStyle = layer.fill;
      ctx.fill(new Path2D(layer.d));
    }
    if (logo && code.logo) {
      const box = code.logo;
      ctx.drawImage(logo, box.x, box.y, box.width, box.height);
    }
    return canvas;
  },

  async vector(values) {
    if (values.format !== "svg") return null;
    const { code, layers, logo } = await codeFor(values);
    placement(code.size, values.size, values.quiet); // too small?
    const svg = qrSvg(code, layers, {
      side: values.size,
      quiet: values.quiet,
      light: values.transparent ? null : values.light,
      // Sharp enough for the largest size the code is printed at.
      logo: logo && (await dataUrl(logo, 1024)),
    });
    return new Blob([svg], { type: "image/svg+xml" });
  },
});
