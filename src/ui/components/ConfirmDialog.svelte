<script lang="ts">
  import type { Snippet } from 'svelte';
  import HairlineButton from './HairlineButton.svelte';
  import GlassInput from './GlassInput.svelte';

  let {
    open,
    title,
    body,
    confirmLabel = 'Confirm',
    dangerous = false,
    requirePhrase,
    busy = false,
    onconfirm,
    oncancel,
    children,
  }: {
    open: boolean;
    title: string;
    body?: string;
    confirmLabel?: string;
    dangerous?: boolean;
    requirePhrase?: string;
    busy?: boolean;
    onconfirm: () => void;
    oncancel: () => void;
    children?: Snippet;
  } = $props();

  let phrase = $state('');

  $effect(() => {
    if (!open) {
      phrase = '';
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        oncancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const canConfirm = $derived(!requirePhrase || phrase.trim() === requirePhrase);
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <button
      type="button"
      aria-label="Close dialog"
      class="absolute inset-0 cursor-default bg-black/30 backdrop-blur-[2px]"
      onclick={oncancel}
    ></button>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      class="glass-surface relative z-10 w-full max-w-md p-5"
    >
      <h2 class="text-[15px] font-semibold">{title}</h2>
      {#if body}
        <p class="mt-2 text-[13px] text-[var(--glass-text-muted)]">{body}</p>
      {/if}
      {@render children?.()}
      {#if requirePhrase}
        <div class="mt-3">
          <GlassInput
            label={`Type “${requirePhrase}” to continue`}
            bind:value={phrase}
            autofocus
          />
        </div>
      {/if}
      <div class="mt-4 flex justify-end gap-2">
        <HairlineButton onclick={oncancel}>Cancel</HairlineButton>
        <HairlineButton
          variant={dangerous ? 'danger' : 'primary'}
          disabled={!canConfirm || busy}
          onclick={onconfirm}
        >
          {busy ? 'Working…' : confirmLabel}
        </HairlineButton>
      </div>
    </div>
  </div>
{/if}
