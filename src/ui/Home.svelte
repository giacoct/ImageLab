<!--
  The home page: the tools, each a page of its own, where its images are
  loaded. Images already loaded (a tool's results used as input, photos
  shared to the app) wait in a bar above them for the next tool; dropping
  or pasting images here adds to them. The tool last left can be gone back
  to from there, as it was left, until those images change.
-->
<script lang="ts">
  import Undo2 from "@lucide/svelte/icons/undo-2";

  import { returnToTool, toolHref } from "../app/router";
  import { session } from "../app/session.svelte";
  import { getOp, OPS } from "../ops";
  import BlobImage from "./BlobImage.svelte";
  import Failures from "./Failures.svelte";
  import { TOOL_LOOKS } from "./tools";

  const count = $derived(session.items.length);
  /** The tool there is to go back to. */
  const back = $derived(
    session.returnable ? getOp(session.returnable.op) : null,
  );

  /** A band of each tool's color, in the order they're listed. */
  const spectrum = `linear-gradient(90deg, ${OPS.map((op, i) => {
    const [from, to] = [i, i + 1].map((n) => (n * 100) / OPS.length);
    return `${TOOL_LOOKS[op.id].color} ${from}% ${to}%`;
  }).join(", ")})`;
</script>

<div class="home">
  <header>
    <span class="wordmark">ImageLab</span>
    <span class="hint">Everything stays in your browser.</span>
  </header>

  <main>
    {#if count || session.reading || back}
      <section class="ready" aria-label="Images ready">
        <ul class="thumbs">
          {#each session.items.slice(0, 4) as item (item.id)}
            <li class="checker">
              <BlobImage blob={item.version.thumbnail} alt="" />
            </li>
          {/each}
        </ul>
        <p>
          {#if count}
            <span class="count"
              >{count === 1 ? "1 image" : `${count} images`} ready for the next tool</span
            >
          {/if}
          {#if session.reading}
            <span class="hint">Reading {session.reading}…</span>
          {/if}
        </p>
        {#if back}
          <button
            class="primary back"
            type="button"
            title="Back to {back.title}, as you left it"
            style:--accent={TOOL_LOOKS[back.id].color}
            onclick={returnToTool}
          >
            <Undo2 size={16} /> Back to {back.title}
          </button>
        {/if}
        {#if count}
          <button
            class="quiet clear"
            type="button"
            onclick={() => session.clear()}
          >
            Clear
          </button>
        {/if}
      </section>
    {/if}
    <Failures />

    <section
      class="tools"
      aria-labelledby="tools-title"
      style:--spectrum={spectrum}
    >
      <h1 id="tools-title" class="display">Pick a tool</h1>
      <ul>
        {#each OPS as op (op.id)}
          {@const look = TOOL_LOOKS[op.id]}
          <li>
            <a
              href={toolHref(op.id)}
              style:--tool={look.color}
              style:--tool-soft={look.soft}
            >
              <span class="glyph"><look.icon size={20} /></span>
              <span class="text">
                <span class="title">{op.title}</span>
                <span class="hint">{op.description}</span>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  </main>
</div>

<style>
  .home {
    margin: 0 auto;
    max-width: 68rem;
    padding: 0 var(--gutter) calc(4rem + env(safe-area-inset-bottom));
  }

  header {
    align-items: baseline;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.9rem;
    padding: 1.1rem 0;
  }

  .wordmark {
    font-size: var(--text-lead);
    font-stretch: 85%;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  main {
    display: grid;
    gap: 1rem;
  }

  .ready {
    align-items: center;
    background: var(--sheet);
    border-radius: calc(var(--radius) * 1.5);
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.6rem 0.75rem;
  }

  .thumbs {
    display: flex;
    flex: none;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  /* Overlapping, like a small stack. */
  .thumbs li {
    border-radius: 6px;
    box-shadow: 0 0 0 2px var(--sheet);
    height: 2.5rem;
    overflow: hidden;
    width: 2.5rem;
  }

  .thumbs li + li {
    margin-left: -1rem;
  }

  .thumbs :global(img) {
    height: 100%;
    object-fit: cover;
    width: 100%;
  }

  .ready p {
    display: flex;
    flex: 1 1 10rem;
    flex-wrap: wrap;
    gap: 0 0.5rem;
    min-width: 0;
  }

  .count {
    font-weight: 550;
  }

  .clear {
    color: var(--muted);
    flex: none;
  }

  /* Solid, in the tool's color: the way back is the likeliest next step. */
  .back {
    flex: none;
    min-height: 2.25rem;
  }

  /*
   * The one bold thing on the page: the tools, topped with a stripe of
   * all their colors.
   */
  .tools {
    background: var(--sheet);
    border-radius: calc(var(--radius) * 2);
    display: grid;
    gap: 1rem;
    overflow: hidden;
    padding: clamp(1.25rem, 4vw, 2.5rem) clamp(0.5rem, 3vw, 1.75rem);
    position: relative;
  }

  .tools::before {
    background: var(--spectrum);
    content: "";
    height: 6px;
    inset: 0 0 auto;
    position: absolute;
  }

  .display {
    font-size: var(--text-display);
    font-stretch: 82%;
    font-weight: 600;
    letter-spacing: -0.025em;
    line-height: 1.02;
    padding: 0 0.75rem;
  }

  .tools ul {
    display: grid;
    gap: 0.25rem 1.5rem;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .tools a {
    align-items: start;
    border-radius: var(--radius);
    color: inherit;
    display: flex;
    gap: 0.85rem;
    padding: 0.7rem 0.75rem;
    text-decoration: none;
  }

  .tools a:hover {
    background: var(--tool-soft);
  }

  /* Each tool's icon on a tint of its own color. */
  .glyph {
    background: var(--tool-soft);
    border-radius: 10px;
    color: var(--tool);
    display: grid;
    flex: none;
    height: 2.5rem;
    place-items: center;
    width: 2.5rem;
  }

  .tools a:hover .glyph {
    background: var(--tool);
    color: #fff;
  }

  .text {
    display: grid;
    gap: 0.1rem;
    padding-top: 0.1rem;
  }

  .title {
    font-weight: 600;
  }
</style>
