<script lang="ts">
  let {
    accept = '',
    title = 'Drop a file here',
    hint,
    onfile,
  }: {
    accept?: string;
    title?: string;
    hint?: string;
    onfile: (file: File) => void;
  } = $props();

  let over = $state(false);
  let input = $state<HTMLInputElement | null>(null);

  function handle(file: File | undefined): void {
    if (file) {
      onfile(file);
    }
  }
</script>

<div
  class={['dropzone', over ? 'over' : ''].join(' ')}
  role="button"
  tabindex="0"
  aria-label={title}
  onclick={() => input?.click()}
  onkeydown={(event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      input?.click();
    }
  }}
  ondragover={(event) => {
    event.preventDefault();
    over = true;
  }}
  ondragleave={() => (over = false)}
  ondrop={(event) => {
    event.preventDefault();
    over = false;
    handle(event.dataTransfer?.files?.[0]);
  }}
>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 16V4M7 9l5-5 5 5"></path>
    <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"></path>
  </svg>
  <p class="text-[13px] font-semibold text-[var(--fg)]">{title}</p>
  {#if hint}
    <p class="text-[12px] text-[var(--fg-muted)]">{hint}</p>
  {/if}
  <input
    bind:this={input}
    type="file"
    {accept}
    class="hidden"
    onchange={(event) => {
      handle((event.currentTarget as HTMLInputElement).files?.[0]);
      (event.currentTarget as HTMLInputElement).value = '';
    }}
  />
</div>
