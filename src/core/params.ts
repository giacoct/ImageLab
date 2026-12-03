/**
 * Declarative settings schemas. An operation declares its settings once with
 * these builders; the schema gives the defaults and drives the generated form
 * in the UI (`ParamForm`).
 */

/** Read-only view of a whole settings object, for `when`. */
export type AnyValues = Readonly<Record<string, unknown>>;

/** A text, or one that depends on the other settings (e.g. on a direction). */
export type Text = string | ((values: AnyValues) => string);

/** The text as shown with these settings. */
export function textOf(text: Text, values: AnyValues): string {
  return typeof text === "function" ? text(values) : text;
}

interface BaseParam<T> {
  label: Text;
  default: T;
  hint?: string;
  /** Show the field only when this returns true (the value is kept either way). */
  when?: (values: AnyValues) => boolean;
  /**
   * The heading of the collapsible section the field goes in, for a tool
   * with many settings; neighbouring fields with the same one share it.
   */
  section?: string;
}

export interface NumberParam extends BaseParam<number> {
  kind: "number";
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** Range slider (true) or a number box (false). */
  slider: boolean;
}

export interface ChoiceOption<V extends string = string> {
  value: V;
  label: Text;
  /** A Lucide icon's name (the UI maps it, see `ui/icons.ts`). */
  icon?: Text;
  /** Or a picture of the choice: an SVG drawn in `currentColor`. */
  picture?: string;
}

export interface ChoiceParam<V extends string = string> extends BaseParam<V> {
  kind: "choice";
  options: readonly ChoiceOption<V>[];
  /**
   * Buttons side by side (with their icons, if any), buttons with only
   * their icons (the label is their tooltip), or a drop-down for long lists.
   */
  display: "segmented" | "icons" | "select";
}

export interface BooleanParam extends BaseParam<boolean> {
  kind: "boolean";
}

/** A `#rrggbb` color. */
export interface ColorParam extends BaseParam<string> {
  kind: "color";
}

/** A line of text, or several. */
export interface TextParam extends BaseParam<string> {
  kind: "text";
  multiline: boolean;
  placeholder?: string;
}

/** An image the user picks for a setting (a QR code's logo). */
export interface ImageValue {
  /** Unique per pick: settings are compared as JSON, where a Blob shows as `{}`. */
  id: string;
  name: string;
  blob: Blob;
}

export interface ImageParam extends BaseParam<ImageValue | null> {
  kind: "image";
}

/** A value edited by a custom editor (e.g. the crop box), never by the generated form. */
export interface CustomParam<T> extends BaseParam<T> {
  kind: "custom";
}

export type Param =
  | NumberParam
  | ChoiceParam
  | BooleanParam
  | ColorParam
  | TextParam
  | ImageParam
  | CustomParam<unknown>;

export type Schema = Readonly<Record<string, Param>>;

type ValueOf<P> = P extends BaseParam<infer T> ? T : never;

/** The settings object a schema describes. */
export type Values<S extends Schema> = {
  -readonly [K in keyof S]: ValueOf<S[K]>;
};

type Common<T> = Pick<
  BaseParam<T>,
  "label" | "default" | "hint" | "when" | "section"
>;

export const p = {
  number(
    options: Common<number> & {
      min: number;
      max: number;
      step?: number;
      unit?: string;
      slider?: boolean;
    },
  ): NumberParam {
    return { kind: "number", slider: true, step: 1, ...options };
  },

  choice<const V extends string>(
    options: Common<V> & {
      options: readonly ChoiceOption<V>[];
      display?: ChoiceParam["display"];
    },
  ): ChoiceParam<V> {
    return {
      kind: "choice",
      display: options.options.length > 4 ? "select" : "segmented",
      ...options,
    };
  },

  boolean(options: Common<boolean>): BooleanParam {
    return { kind: "boolean", ...options };
  },

  color(options: Common<string>): ColorParam {
    return { kind: "color", ...options };
  },

  text(
    options: Common<string> & { multiline?: boolean; placeholder?: string },
  ): TextParam {
    return { kind: "text", multiline: false, ...options };
  },

  image(options: Omit<Common<ImageValue | null>, "default">): ImageParam {
    return { kind: "image", default: null, ...options };
  },

  custom<T>(options: Common<T>): CustomParam<T> {
    return { kind: "custom", ...options };
  },
};

/** The schema's default settings. */
export function defaults<S extends Schema>(schema: S): Values<S> {
  return Object.fromEntries(
    Object.entries(schema).map(([key, param]) => [
      key,
      structuredClone(param.default),
    ]),
  ) as Values<S>;
}

/** A run of neighbouring fields in the same section (or in none). */
export interface Group<F> {
  section?: string;
  fields: F[];
}

/** The fields, in order, gathered into their sections. */
export function sectioned<F extends readonly [string, Param]>(
  fields: readonly F[],
): Group<F>[] {
  const groups: Group<F>[] = [];
  for (const field of fields) {
    const section = field[1].section;
    const last = groups.at(-1);
    if (last && last.section === section) last.fields.push(field);
    else groups.push({ section, fields: [field] });
  }
  return groups;
}
