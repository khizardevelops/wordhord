<script lang="ts">
  let {
    label,
    value,
    sub,
    accent = false,
    delta,
  }: {
    label: string;
    value: string | number | null;
    sub?: string;
    accent?: boolean;
    delta?: string;
  } = $props();
</script>

<div class={['tile card', accent ? 'accent' : ''].filter(Boolean).join(' ')}>
  <p class="label">{label}</p>
  <p class="value">{value === null ? '—' : value}</p>
  {#if delta}
    <p class="delta">{delta}</p>
  {:else if sub}
    <p class="delta">{sub}</p>
  {/if}
</div>
