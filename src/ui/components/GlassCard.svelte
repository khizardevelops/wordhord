<script lang="ts">
  import type { Snippet } from 'svelte';

  type Elevation = 'resting' | 'hero' | 'floating';

  let {
    children,
    class: className = '',
    padded = true,
    elevation = 'resting',
    hoverable = false,
  }: {
    children: Snippet;
    class?: string;
    padded?: boolean;
    elevation?: Elevation;
    hoverable?: boolean;
  } = $props();

  const ELEVATION: Record<Elevation, string> = {
    resting: 'card',
    hero: 'card stage',
    floating: 'card floating',
  };
</script>

<section
  class={[ELEVATION[elevation], padded ? 'pad' : '', hoverable ? 'hoverable' : '', className]
    .filter(Boolean)
    .join(' ')}
>
  {@render children()}
</section>
