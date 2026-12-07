<script lang="ts">
  import type { Snippet } from 'svelte';
  import Modal from './Modal.svelte';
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
    }
  });

  const canConfirm = $derived(!requirePhrase || phrase.trim() === requirePhrase);
</script>

<Modal {open} {title} onclose={oncancel}>
  {#if body}
    <p class="sub">{body}</p>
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
  <div class="actions">
    <HairlineButton variant="ghost" onclick={oncancel}>Cancel</HairlineButton>
    <HairlineButton
      variant={dangerous ? 'danger' : 'primary'}
      disabled={!canConfirm || busy}
      onclick={onconfirm}
    >
      {busy ? 'Working…' : confirmLabel}
    </HairlineButton>
  </div>
</Modal>
