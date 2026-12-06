<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    description,
    children,
  }: { title: string; description?: string; children?: Snippet } = $props();
</script>

<div class="flex flex-col items-center gap-2 px-6 py-10 text-center">
  <p class="text-[15px] font-semibold">{title}</p>
  {#if description}
    <p class="max-w-sm text-[13px] text-[var(--glass-text-muted)]">{description}</p>
  {/if}
  {#if children}
    <div class="mt-2">{@render children()}</div>
  {/if}
</div>
