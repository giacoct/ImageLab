<!--
  Images can be dropped or pasted anywhere, on any page but a create
  tool's (QR code), which takes none. While files are dragged over the window an overlay says
  so; dropping adds them. Drags that carry no files (e.g. selected text) are
  ignored.
-->
<script lang="ts">
  import { session } from "../app/session.svelte";

  let visible = $state(false);
  // dragenter/dragleave fire for every element crossed; count to know when the drag left the window.
  let depth = 0;

  const carriesFiles = (event: DragEvent) =>
    event.dataTransfer?.types.includes("Files") ?? false;
  const takesImages = () => session.op?.kind !== "create";

  function onPaste(event: ClipboardEvent): void {
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length === 0 || !takesImages()) return;
    event.preventDefault();
    void session.addFiles(files);
  }
</script>

<svelte:window
  onpaste={onPaste}
  ondragenter={(event) => {
    if (!carriesFiles(event) || !takesImages()) return;
    depth += 1;
    visible = true;
  }}
  ondragleave={(event) => {
    if (!carriesFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) visible = false;
  }}
  ondragover={(event) => {
    if (!carriesFiles(event)) return;
    // Refused or not, a dropped file mustn't open in place of the app.
    event.preventDefault();
    if (event.dataTransfer)
      event.dataTransfer.dropEffect = takesImages() ? "copy" : "none";
  }}
  ondrop={(event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth = 0;
    visible = false;
    if (takesImages() && event.dataTransfer?.files.length)
      void session.addFiles(event.dataTransfer.files);
  }}
/>

{#if visible}
  <div class="overlay">Drop to add</div>
{/if}

<style>
  .overlay {
    align-items: center;
    background: color-mix(in oklab, var(--page) 88%, transparent);
    border: 2px dashed var(--accent);
    border-radius: calc(var(--radius) * 2);
    color: var(--accent);
    display: flex;
    font-size: var(--text-display);
    font-stretch: 82%;
    font-weight: 600;
    inset: 0.75rem;
    justify-content: center;
    letter-spacing: -0.025em;
    pointer-events: none;
    position: fixed;
    z-index: 100;
  }
</style>
