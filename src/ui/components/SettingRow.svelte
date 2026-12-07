<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    description,
    children,
  }: { title: string; description?: string; children: Snippet } = $props();
</script>

<div class="row">
  <div class="grow">
    <p class="title">{title}</p>
    {#if description}
      <p class="desc">{description}</p>
    {/if}
  </div>
  {@render children()}
</div>
