<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    selected,
    title,
    description,
    onselect,
    children,
  }: {
    selected: boolean;
    title: string;
    description?: string;
    onselect: () => void;
    children?: Snippet;
  } = $props();
</script>

<button
  type="button"
  class={['pick', selected ? 'selected' : '', 'glass-focus'].join(' ')}
  aria-pressed={selected}
  onclick={onselect}
>
  <span class="pick-title">
    <span class="radio"></span>
    {title}
  </span>
  {#if description}
    <span class="pick-desc">{description}</span>
  {/if}
  {#if children}
    <span class="pick-meta">{@render children()}</span>
  {/if}
</button>
