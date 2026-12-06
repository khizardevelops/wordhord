<script lang="ts">
  let {
    label,
    value,
    sub,
  }: { label: string; value: string | number | null; sub?: string } = $props();
</script>

<div class="glass-surface px-4 py-3">
  <p class="text-[11px] uppercase tracking-wide text-[var(--glass-text-muted)]">{label}</p>
  <p class="glass-mono mt-1 text-2xl leading-none tabular-nums">
    {value === null ? '—' : value}
  </p>
  {#if sub}
    <p class="mt-1 text-[11px] text-[var(--glass-text-muted)]">{sub}</p>
  {/if}
</div>
