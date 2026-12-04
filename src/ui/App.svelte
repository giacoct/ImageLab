<!--
  The app: the home page (pick a tool) or a tool's page, where images are
  dropped or pasted anywhere.
-->
<script lang="ts">
  import { goHome } from "../app/router";
  import { session } from "../app/session.svelte";
  import DropOverlay from "./DropOverlay.svelte";
  import Home from "./Home.svelte";
  import ToolScreen from "./ToolScreen.svelte";

  // Each screen starts at the top.
  $effect(() => {
    void session.op;
    scrollTo(0, 0);
  });
</script>

<svelte:window
  onkeydown={(event) => {
    // Escape stops picking a color, or a run (its work isn't dropped by
    // leaving), or goes back to the tools, unless it's closing something in
    // a field.
    if (event.key !== "Escape" || !session.tool) return;
    if ((event.target as HTMLElement).matches("input, textarea, select"))
      return;
    if (session.picking) session.picking = null;
    else if (session.running) session.cancel();
    else goHome();
  }}
/>

{#if session.op}
  <ToolScreen op={session.op} />
{:else}
  <Home />
{/if}

<DropOverlay />
