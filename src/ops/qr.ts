/**
 * QR code: made from a text or a link, or for phones to join a Wi-Fi
 * network, write an email, call, text, save a contact or find a place
 * (`core/qr-content.ts`), with no image in, as a PNG (which can go on to
 * other tools) or an SVG. Its modules and eyes can take other shapes and
 * colors, and a logo (an image, or an icon
 * from `core/qr-icons.ts`) can go in the middle. The code itself is
 * worked out in `core/qr.ts`, which also keeps it scannable, and drawn as
 * in `core/qr-draw.ts`, the same for both formats.
 */

import {
  p,
  type AnyValues,
  type ImageValue,
  type Values,
} from "../core/params";
import {
  checkColors,
  MAX_LOGO,
  placement,
  qrCode,
  type QrCode,
} from "../core/qr";
import {
  contactText,
  emailText,
  phoneText,
  placeText,
  smsText,
  wifiText,
} from "../core/qr-content";
import {
  BALL_SHAPES,
  BODY_SHAPES,
  FRAME_SHAPES,
  layers,
  qrSvg,
  gradientGeometry,
  shapePicture,
  type Layer,
  type Paint,
} from "../core/qr-draw";
import { isQrIcon } from "../core/qr-icons";
import {
  context2d,
  createCanvas,
  downscaled,
  type Img,
} from "../engine/canvas";
import { decode } from "../engine/decode";
import { createOp } from "./op";

/** Shown for these kinds of content. */
const is =
  (...contents: string[]) =>
  (values: AnyValues) =>
    contents.includes(values.content as string);

/** Whether the settings put a logo in: an icon, or an image that's been picked. */
function hasLogo(values: AnyValues): boolean {
  return values.logo === "image"
    ? values.logoImage !== null
    : values.logo !== "none";
}

const params = {
  content: p.choice({
    label: "Type",
    default: "text",
    options: [
      { value: "text", label: "Text or link" },
      { value: "wifi", label: "Wi-Fi" },
      { value: "email", label: "Email" },
      { value: "phone", label: "Phone call" },
      { value: "sms", label: "Text message (SMS)" },
      { value: "contact", label: "Contact" },
      { value: "place", label: "Location" },
    ],
    section: "Content",
  }),
  text: p.text({
    label: "Text or link",
    default: "",
    multiline: true,
    placeholder: "https://",
    when: is("text"),
    section: "Content",
  }),
  ssid: p.text({
    label: "Network name",
    default: "",
    when: is("wifi"),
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
    when: is("wifi"),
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
    when: is("wifi"),
    section: "Content",
  }),
  firstName: p.text({
    label: "First name",
    default: "",
    when: is("contact"),
    section: "Content",
  }),
  lastName: p.text({
    label: "Last name",
    default: "",
    when: is("contact"),
    section: "Content",
  }),
  email: p.text({
    label: (values) => (values.content === "email" ? "To" : "Email (optional)"),
    default: "",
    placeholder: "name@example.com",
    when: is("email", "contact"),
    section: "Content",
  }),
  subject: p.text({
    label: "Subject (optional)",
    default: "",
    when: is("email"),
    section: "Content",
  }),
  phone: p.text({
    label: (values) =>
      values.content === "contact" ? "Phone (optional)" : "Phone number",
    default: "",
    placeholder: "+1 555 0100",
    when: is("phone", "sms", "contact"),
    section: "Content",
  }),
  message: p.text({
    label: "Message (optional)",
    default: "",
    multiline: true,
    when: is("email", "sms"),
    section: "Content",
  }),
  organization: p.text({
    label: "Organization (optional)",
    default: "",
    when: is("contact"),
    section: "Content",
  }),
  website: p.text({
    label: "Website (optional)",
    default: "",
    placeholder: "https://",
    when: is("contact"),
    section: "Content",
  }),
  place: p.text({
    label: "Address or coordinates",
    default: "",
    placeholder: "45.4642, 9.1900",
    hint: "Opens in Google Maps on any phone.",
    when: is("place"),
    section: "Content",
  }),
  fill: p.choice({
    label: "Fill",
    default: "solid",
    options: [
      { value: "solid", label: "One color" },
      { value: "linear", label: "Linear" },
      { value: "radial", label: "Radial" },
    ],
    hint: "Linear runs from the top left corner to the bottom right one, radial from the middle out.",
    section: "Colors",
  }),
  dark: p.color({
    label: (values) =>
      values.fill === "linear"
        ? "Start color"
        : values.fill === "radial"
          ? "Middle color"
          : "Color",
    default: "#000000",
    section: "Colors",
  }),
  darkEnd: p.color({
    label: (values) =>
      values.fill === "radial" ? "Corner color" : "End color",
    default: "#3b5bdb",
    when: (values) => values.fill !== "solid",
    section: "Colors",
  }),
  light: p.color({
    label: "Background color",
    default: "#ffffff",
    when: (values) => !values.transparent,
    section: "Colors",
  }),
  transparent: p.boolean({
    label: "Transparent background",
    default: false,
    section: "Colors",
  }),
  eyeColors: p.boolean({
    label: "Own colors for the eyes",
    default: false,
    section: "Colors",
  }),
  frameColor: p.color({
    label: "Eye frame color",
    default: "#000000",
    when: (values) => values.eyeColors === true,
    section: "Colors",
  }),
  ballColor: p.color({
    label: "Eye ball color",
    default: "#000000",
    when: (values) => values.eyeColors === true,
    section: "Colors",
  }),
  logo: p.choice({
    label: "Icon or image",
    default: "none",
    options: [
      { value: "none", label: "No logo", icon: "ban" },
      { value: "image", label: "Your image", icon: "image-plus" },
      ...(
        [
          ["link", "Link"],
          ["wifi", "Wi-Fi"],
          ["mail", "Email"],
          ["phone", "Phone"],
          ["message-square", "Message"],
          ["contact-round", "Contact"],
          ["map-pin", "Location"],
          ["calendar", "Calendar"],
          ["file-text", "Document"],
        ] as const
      ).map(([value, label]) => ({ value, label, icon: value })),
    ],
    display: "icons",
    hint: "In the middle of the code, which then gets the highest error correction to still scan.",
    section: "Logo",
  }),
  logoImage: p.image({
    label: "Logo image",
    when: (values) => values.logo === "image",
    section: "Logo",
  }),
  logoSize: p.number({
    label: "Logo size",
    default: 20,
    min: 10,
    max: MAX_LOGO * 100,
    unit: "%",
    when: hasLogo,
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
    when: (values) => !hasLogo(values),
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

/** The text the code holds, as phones read it. */
function contentText(values: Values<typeof params>): string {
  switch (values.content) {
    case "wifi":
      return wifiText({
        ssid: values.ssid,
        password: values.password,
        security: values.security,
        hidden: values.hidden,
      });
    case "email":
      return emailText({
        to: values.email,
        subject: values.subject,
        body: values.message,
      });
    case "phone":
      return phoneText(values.phone);
    case "sms":
      return smsText(values.phone, values.message);
    case "contact":
      return contactText(values);
    case "place":
      return placeText(values.place);
    default:
      return values.text;
  }
}

/** The code the settings ask for, its layers, and the logo's image if there's one. */
async function codeFor(
  values: Values<typeof params>,
): Promise<{ code: QrCode; layers: Layer[]; logo: Img | null }> {
  // Transparent, it goes on some background: the colors must suit a white one.
  const light = (values.transparent ? null : values.light) ?? "#ffffff";
  const gradient = values.fill !== "solid";
  checkColors(values.dark, light, gradient ? "start color" : "color");
  if (gradient) checkColors(values.darkEnd, light, "end color");
  if (values.eyeColors) {
    checkColors(values.frameColor, light, "eye frame color");
    checkColors(values.ballColor, light, "eye ball color");
  }
  const text = contentText(values);
  const logo =
    values.logo === "image" && values.logoImage
      ? await logoImage(values.logoImage)
      : null;
  const icon = isQrIcon(values.logo) ? values.logo : null;
  const share = values.logoSize / 100;
  const code = qrCode(text, {
    correction: values.correction,
    logo: logo
      ? { aspect: logo.width / logo.height, share }
      : icon
        ? { aspect: 1, share }
        : null,
  });
  const style = { body: values.body, frame: values.frame, ball: values.ball };
  const body: Paint =
    values.fill === "solid"
      ? values.dark
      : { kind: values.fill, from: values.dark, to: values.darkEnd };
  const colors = values.eyeColors
    ? { body, frame: values.frameColor, ball: values.ballColor }
    : { body, frame: body, ball: body };
  // The icon in the background's color (white for a transparent one).
  const badge = icon && { icon, color: light };
  return { code, layers: layers(code, style, colors, badge), logo };
}

/** The paint as the canvas fills with it, in modules (as the paths). */
function canvasPaint(
  ctx: OffscreenCanvasRenderingContext2D,
  paint: Paint,
  size: number,
): string | CanvasGradient {
  if (typeof paint === "string") return paint;
  const at = gradientGeometry(paint.kind, size);
  const gradient =
    "r" in at
      ? ctx.createRadialGradient(at.cx, at.cy, 0, at.cx, at.cy, at.r)
      : ctx.createLinearGradient(at.x1, at.y1, at.x2, at.y2);
  gradient.addColorStop(0, paint.from);
  gradient.addColorStop(1, paint.to);
  return gradient;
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
    "Make a QR code for a link, Wi-Fi, a contact and more, in your colors and shapes, with a logo if you like.",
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
      const paint = canvasPaint(ctx, layer.fill, code.size);
      if (!layer.icon) {
        ctx.fillStyle = paint;
        ctx.fill(new Path2D(layer.d));
        continue;
      }
      ctx.save();
      ctx.translate(layer.icon.x, layer.icon.y);
      ctx.scale(layer.icon.scale, layer.icon.scale);
      Object.assign(ctx, {
        strokeStyle: paint,
        lineWidth: 2,
        lineCap: "round",
        lineJoin: "round",
      });
      ctx.stroke(new Path2D(layer.d));
      ctx.restore();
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
