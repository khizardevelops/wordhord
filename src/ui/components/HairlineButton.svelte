<script lang="ts">
  import type { Snippet } from 'svelte';

  type Variant = 'primary' | 'ghost' | 'danger';

  let {
    children,
    variant = 'ghost',
    type = 'button',
    disabled = false,
    title,
    ariaLabel,
    onclick,
    class: className = '',
  }: {
    children?: Snippet;
    variant?: Variant;
    type?: 'button' | 'submit';
    disabled?: boolean;
    title?: string;
    ariaLabel?: string;
    onclick?: (event: MouseEvent) => void;
    class?: string;
  } = $props();

  const VARIANTS: Record<Variant, string> = {
    primary:
      'bg-[var(--glass-text)] text-[var(--glass-bg)] border border-transparent hover:opacity-90',
    ghost:
      'border border-[var(--glass-border)] bg-transparent hover:bg-black/5 dark:hover:bg-white/10',
    danger:
      'border border-rose-400/60 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20',
  };
</script>

<button
  {type}
  {disabled}
  {title}
  aria-label={ariaLabel}
  class={[
    'glass-focus inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
    VARIANTS[variant],
    className,
  ]
    .filter(Boolean)
    .join(' ')}
  onclick={onclick}
>
  {@render children?.()}
</button>
