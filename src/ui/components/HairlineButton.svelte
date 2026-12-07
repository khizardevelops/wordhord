<script lang="ts">
  import type { Snippet } from 'svelte';

  type Variant = 'primary' | 'ghost' | 'danger' | 'plain';
  type Size = 'sm' | 'md';

  let {
    children,
    variant = 'plain',
    size = 'md',
    type = 'button',
    disabled = false,
    title,
    ariaLabel,
    onclick,
    class: className = '',
  }: {
    children?: Snippet;
    variant?: Variant;
    size?: Size;
    type?: 'button' | 'submit';
    disabled?: boolean;
    title?: string;
    ariaLabel?: string;
    onclick?: (event: MouseEvent) => void;
    class?: string;
  } = $props();

  const VARIANTS: Record<Variant, string> = {
    primary: 'primary',
    ghost: 'ghost',
    danger: 'danger',
    plain: '',
  };
</script>

<button
  {type}
  {disabled}
  {title}
  aria-label={ariaLabel}
  class={['btn', VARIANTS[variant], size === 'sm' ? 'sm' : '', 'glass-focus', className]
    .filter(Boolean)
    .join(' ')}
  onclick={onclick}
>
  {@render children?.()}
</button>
