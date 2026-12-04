<!--
  The form generated from a settings schema: one field per visible setting
  (sliders, number boxes, segmented choices or drop-downs, checkboxes,
  colors, text boxes, a picked image), in collapsible sections where the
  schema gives them, one open at a time. Custom settings (the crop box) have their own editors. A color
  can also be picked from the image, when the form is given `onpick`.
-->
<script lang="ts">
  import ImagePlus from "@lucide/svelte/icons/image-plus";
  import Pipette from "@lucide/svelte/icons/pipette";
  import X from "@lucide/svelte/icons/x";
  import { untrack, type Snippet } from "svelte";

  import { chooseImage } from "../app/picker";
  import {
    sectioned,
    textOf,
    type AnyValues,
    type ImageValue,
    type NumberParam,
    type Param,
    type Schema,
  } from "../core/params";
  import BlobImage from "./BlobImage.svelte";
  import { ICONS } from "./icons";

  let {
    schema,
    values,
    onchange,
    idPrefix,
    picking = null,
    onpick,
    colorActions,
    collapsed = false,
  }: {
    schema: Schema;
    values: AnyValues;
    onchange: (key: string, value: unknown) => void;
    /** The color setting being picked from the image. */
    picking?: string | null;
    /** Start (or stop, for the one being picked) picking a color from the image. */
    onpick?: (key: string) => void;
    /** More buttons by a color field (e.g. Detect), given its key. */
    colorActions?: Snippet<[string]>;
    /** Makes input ids unique when several forms are on the page. */
    idPrefix: string;
    /** Close the open section (when the result comes). */
    collapsed?: boolean;
  } = $props();

  const visible = $derived(
    Object.entries(schema).filter(
      ([, param]) =>
        param.kind !== "custom" && (!param.when || param.when(values)),
    ),
  );

  const groups = $derived(sectioned(visible));
  const first = $derived(groups.find((group) => group.section)?.section);

  /**
   * The section that's open, by tool: one at a time (an accordion), the
   * first until another is opened, none once closed or `collapsed`.
   */
  let opened = $state<Record<string, string | null>>({});
  const open = $derived(
    idPrefix in opened ? opened[idPrefix] : (first ?? null),
  );

  // Collapsed when the result comes: it's what there is to look at.
  $effect(() => {
    if (collapsed) untrack(() => (opened[idPrefix] = null));
  });

  /** Ignore an empty or half-typed box; clamp anything else into range. */
  function setNumber(key: string, param: NumberParam, raw: string): void {
    const value = Number(raw);
    if (raw === "" || !Number.isFinite(value)) return;
    onchange(key, Math.min(param.max, Math.max(param.min, value)));
  }
</script>

{#snippet field(key: string, param: Param)}
  {@const id = `${idPrefix}-${key}`}
  {#if param.kind === "number"}
    <div class="field">
      {#if param.slider}
        <div class="field-label">
          <label for={id}>{textOf(param.label, values)}</label>
          <!-- The value, also to type in: a slider can't hit 0.1° on a phone. -->
          <span class="field-value">
            <input
              class="exact"
              type="number"
              inputmode="decimal"
              aria-label="{textOf(param.label, values)} value"
              min={param.min}
              max={param.max}
              step={param.step}
              value={values[key]}
              onchange={(event) => {
                setNumber(key, param, event.currentTarget.value);
                event.currentTarget.value = String(values[key]);
              }}
            />{param.unit ?? ""}
          </span>
        </div>
        <input
          {id}
          type="range"
          min={param.min}
          max={param.max}
          step={param.step}
          value={values[key]}
          oninput={(event) => setNumber(key, param, event.currentTarget.value)}
        />
      {:else}
        <label class="field-label" for={id}>{textOf(param.label, values)}</label
        >
        <div class="row">
          <input
            {id}
            type="number"
            inputmode="decimal"
            min={param.min}
            max={param.max}
            step={param.step}
            value={values[key]}
            onchange={(event) => {
              setNumber(key, param, event.currentTarget.value);
              // Show the value actually kept (clamped, or unchanged when invalid).
              event.currentTarget.value = String(values[key]);
            }}
          />
          <span class="muted">{param.unit ?? ""}</span>
        </div>
      {/if}
      {#if param.hint}<span class="hint">{param.hint}</span>{/if}
    </div>
  {:else if param.kind === "choice"}
    <div class="field">
      {#if param.display === "select"}
        <label class="field-label" for={id}>{textOf(param.label, values)}</label
        >
        <select
          {id}
          value={values[key]}
          onchange={(event) => onchange(key, event.currentTarget.value)}
        >
          {#each param.options as option (option.value)}
            <option value={option.value}>{textOf(option.label, values)}</option>
          {/each}
        </select>
      {:else}
        <span class="field-label" {id}>{textOf(param.label, values)}</span>
        <div
          class="segmented"
          class:icons={param.display === "icons"}
          role="group"
          aria-labelledby={id}
        >
          {#each param.options as option (option.value)}
            {@const label = textOf(option.label, values)}
            {@const Icon = option.icon && ICONS[textOf(option.icon, values)]}
            <button
              type="button"
              aria-pressed={values[key] === option.value}
              aria-label={param.display === "icons" ? label : undefined}
              title={param.display === "icons" ? label : undefined}
              onclick={() => onchange(key, option.value)}
            >
              {#if option.picture}
                <span class="picture">{@html option.picture}</span>
              {:else if Icon}<Icon size={18} />{/if}
              {#if param.display !== "icons"}{label}{/if}
            </button>
          {/each}
        </div>
      {/if}
      {#if param.hint}<span class="hint">{param.hint}</span>{/if}
    </div>
  {:else if param.kind === "color"}
    <div class="field">
      <label class="field-label" for={id}>{textOf(param.label, values)}</label>
      <div class="row">
        <input
          {id}
          type="color"
          value={values[key]}
          oninput={(event) => onchange(key, event.currentTarget.value)}
        />
        <input
          class="hex"
          aria-label="{textOf(param.label, values)} (hex)"
          value={values[key]}
          onchange={(event) => {
            const hex = event.currentTarget.value
              .trim()
              .replace(/^#?/, "#")
              .toLowerCase();
            if (/^#[0-9a-f]{6}$/.test(hex)) onchange(key, hex);
            event.currentTarget.value = String(values[key]);
          }}
        />
        {#if onpick}
          <button
            class="icon pick"
            type="button"
            aria-label="Pick {textOf(
              param.label,
              values,
            ).toLowerCase()} from the image"
            title="Pick from the image"
            aria-pressed={picking === key}
            onclick={() => onpick(key)}><Pipette size={16} /></button
          >
        {/if}
        {@render colorActions?.(key)}
      </div>
      {#if param.hint}<span class="hint">{param.hint}</span>{/if}
    </div>
  {:else if param.kind === "text"}
    <div class="field">
      <label class="field-label" for={id}>{textOf(param.label, values)}</label>
      {#if param.multiline}
        <textarea
          {id}
          rows="3"
          spellcheck="false"
          placeholder={param.placeholder}
          value={values[key] as string}
          oninput={(event) => onchange(key, event.currentTarget.value)}
        ></textarea>
      {:else}
        <input
          {id}
          autocomplete="off"
          spellcheck="false"
          placeholder={param.placeholder}
          value={values[key] as string}
          oninput={(event) => onchange(key, event.currentTarget.value)}
        />
      {/if}
      {#if param.hint}<span class="hint">{param.hint}</span>{/if}
    </div>
  {:else if param.kind === "image"}
    {@const label = textOf(param.label, values)}
    {@const image = values[key] as ImageValue | null}
    <div class="field">
      <span class="field-label">{label}</span>
      {#if image}
        <div class="row picked">
          <span class="thumb checker"
            ><BlobImage blob={image.blob} alt="" /></span
          >
          <span class="name">{image.name}</span>
          <button
            class="icon quiet"
            type="button"
            aria-label="Remove {label.toLowerCase()}"
            title="Remove"
            onclick={() => onchange(key, null)}><X size={16} /></button
          >
        </div>
      {:else}
        <div>
          <button
            type="button"
            onclick={() =>
              chooseImage((file) =>
                onchange(key, {
                  id: crypto.randomUUID(),
                  name: file.name,
                  blob: file,
                } satisfies ImageValue),
              )}
          >
            <ImagePlus size={16} /> Add {label.toLowerCase()}
          </button>
        </div>
      {/if}
      {#if param.hint}<span class="hint">{param.hint}</span>{/if}
    </div>
  {:else if param.kind === "boolean"}
    <label class="check">
      <input
        type="checkbox"
        checked={Boolean(values[key])}
        onchange={(event) => onchange(key, event.currentTarget.checked)}
      />
      {textOf(param.label, values)}
    </label>
  {/if}
{/snippet}

<div class="fields">
  {#each groups as group, index (`${group.section ?? ""}-${index}`)}
    {#if group.section}
      {@const section = group.section}
      <details
        class="section"
        name="{idPrefix}-sections"
        open={section === open}
        ontoggle={(event) => {
          if (event.currentTarget.open) opened[idPrefix] = section;
          else if (open === section) opened[idPrefix] = null;
        }}
      >
        <summary>{section}</summary>
        <div class="fields">
          {#each group.fields as [key, param] (key)}
            {@render field(key, param)}
          {/each}
        </div>
      </details>
    {:else}
      {#each group.fields as [key, param] (key)}
        {@render field(key, param)}
      {/each}
    {/if}
  {/each}
</div>

<style>
  /* The slider's value, quiet until it's edited. */
  .exact {
    appearance: textfield;
    background: transparent;
    border-color: transparent;
    margin-right: 0.1rem;
    min-height: 0;
    padding: 0 0.15rem;
    text-align: right;
    width: 4rem;
  }

  .exact::-webkit-inner-spin-button {
    appearance: none;
  }

  .exact:hover,
  .exact:focus {
    background: var(--sheet);
    border-color: var(--line);
  }

  .hex {
    font-family: ui-monospace, monospace;
    width: 7rem;
  }

  textarea {
    font: inherit;
    resize: vertical;
    width: 100%;
  }

  .picked {
    align-items: center;
  }

  .thumb {
    border-radius: 6px;
    flex: none;
    height: 2.5rem;
    overflow: hidden;
    width: 2.5rem;
  }

  .thumb :global(img) {
    height: 100%;
    object-fit: contain;
    width: 100%;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .section {
    border-top: 1px solid var(--line);
    padding-top: 0.75rem;
  }

  .section summary {
    align-items: center;
    cursor: pointer;
    display: flex;
    font-weight: 600;
    gap: 0.4rem;
    justify-content: space-between;
    list-style: none;
  }

  .section summary::-webkit-details-marker {
    display: none;
  }

  /* A chevron that turns when the section opens. */
  .section summary::after {
    border-bottom: 2px solid var(--muted);
    border-right: 2px solid var(--muted);
    content: "";
    height: 0.45rem;
    margin-right: 0.3rem;
    transform: rotate(45deg);
    width: 0.45rem;
  }

  .section[open] summary::after {
    transform: rotate(-135deg);
  }

  /* The content, sliding open and shut where the browser can size it so. */
  .section::details-content {
    contain: layout;
    interpolate-size: allow-keywords;
    overflow: clip;
  }

  .section:not([open])::details-content {
    block-size: 0;
  }

  .section > .fields {
    padding-block: 1rem 0.25rem;
  }

  @media (prefers-reduced-motion: no-preference) {
    .section summary::after {
      transition: transform 0.2s;
    }

    .section::details-content {
      transition:
        block-size 0.25s ease-in-out,
        content-visibility 0.25s allow-discrete;
    }
  }

  .picture {
    display: flex;
    height: 1.6rem;
    width: 1.6rem;
  }

  .segmented button:has(.picture) {
    padding-inline: 0.3rem;
  }

  .pick[aria-pressed="true"] {
    background: var(--accent-soft);
    color: var(--accent);
  }
</style>
