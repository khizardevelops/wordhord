<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    k,
    children,
    mono = false,
  }: { k: string; children: Snippet; mono?: boolean } = $props();
</script>

<div class="kv">
  <span class="k">{k}</span>
  <span class={['v', mono ? 'mono' : ''].filter(Boolean).join(' ')}>{@render children()}</span>
</div>
