<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    class: className = '',
    padded = true,
  }: { children: Snippet; class?: string; padded?: boolean } = $props();
</script>

<section class={['glass-surface', padded ? 'p-5' : '', className].filter(Boolean).join(' ')}>
  {@render children()}
</section>
