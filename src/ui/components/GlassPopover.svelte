<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    open,
    x,
    y,
    onclose,
    children,
  }: {
    open: boolean;
    x: number;
    y: number;
    onclose: () => void;
    children: Snippet;
  } = $props();

  let el = $state<HTMLDivElement | null>(null);
  let position = $state({ left: 0, top: 0 });
  let placed = $state(false);

  $effect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onclose();
      }
    };
    const onPointer = (event: MouseEvent) => {
      if (el && event.target instanceof Node && !el.contains(event.target)) {
        onclose();
      }
    };
    window.addEventListener('keydown', onKey);
    // Deferred so the opening click does not immediately close the popover.
    const timer = window.setTimeout(() => window.addEventListener('mousedown', onPointer), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  });

  $effect(() => {
    if (!open || !el) {
      placed = false;
      return;
    }
    const rect = el.getBoundingClientRect();
    const margin = 12;
    const maxLeft = window.innerWidth - rect.width - margin;
    const maxTop = window.innerHeight - rect.height - margin;
    position = {
      left: Math.max(margin, Math.min(x, maxLeft)),
      top: Math.max(margin, Math.min(y, maxTop)),
    };
    placed = true;
  });
</script>

{#if open}
  <div
    bind:this={el}
    role="dialog"
    aria-modal="false"
    class="glass-surface fixed z-40 w-[320px] p-4"
    style="left: {position.left}px; top: {position.top}px; visibility: {placed ? 'visible' : 'hidden'};"
  >
    {@render children()}
  </div>
{/if}
