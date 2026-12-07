<script lang="ts">
  let {
    state,
    label,
    tone,
  }: { state?: 'New' | 'Learning' | 'Known' | 'Forgotten'; label?: string; tone?: 'ok' | 'warn' | 'err' | 'accent' } = $props();

  const STATE_CLASS: Record<string, string> = {
    New: 'new',
    Learning: 'learning',
    Known: 'known',
    Forgotten: 'forgotten',
  };
</script>

{#if state}
  <span class={['state-badge', STATE_CLASS[state]].join(' ')}>{label ?? state}</span>
{:else}
  <span class={['pill', tone ?? 'accent'].join(' ')}>
    <span class="dot"></span>
    {label}
  </span>
{/if}
