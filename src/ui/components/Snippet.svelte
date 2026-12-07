<script lang="ts">
  import { toast } from '../toast.svelte';

  let { code, label }: { code: string; label?: string } = $props();

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      toast('Copied to clipboard');
    } catch {
      toast('Could not copy', 'err');
    }
  }
</script>

<div class="field">
  <div class={['flex items-center gap-2', label ? 'justify-between' : 'justify-end'].join(' ')}>
    {#if label}
      <span class="text-[12px] font-semibold text-[var(--fg-muted)]">{label}</span>
    {/if}
    <button type="button" class="btn sm ghost glass-focus" onclick={copy}>Copy</button>
  </div>
  <pre class="snippet">{code}</pre>
</div>
