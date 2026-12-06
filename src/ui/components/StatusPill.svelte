<script lang="ts">
  import type { CardState } from '../../core/domain/VocabCard';

  let { state, label }: { state?: CardState; label?: string } = $props();

  const STYLES: Record<CardState, string> = {
    New: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    Learning: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    Known: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    Forgotten: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
  };

  const value = $derived(state ?? 'New');
</script>

<span
  class={[
    'glass-mono inline-flex items-center rounded-full border px-2 py-[2px] text-[10px] uppercase tracking-wide',
    STYLES[value],
  ].join(' ')}
>
  {label ?? value}
</span>
