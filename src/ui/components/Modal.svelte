<script lang="ts">
  import { tick } from 'svelte';
  import type { Snippet } from 'svelte';

  let {
    open,
    title,
    subtitle,
    onclose,
    children,
  }: {
    open: boolean;
    title: string;
    subtitle?: string;
    onclose: () => void;
    children: Snippet;
  } = $props();

  let panel = $state<HTMLDivElement | null>(null);
  let previous: HTMLElement | null = null;

  function focusables(): HTMLElement[] {
    if (!panel) {
      return [];
    }
    return Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
  }

  $effect(() => {
    if (!open) {
      return;
    }
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void tick().then(() => {
      const first = focusables()[0];
      (first ?? panel)?.focus();
    });

    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        onclose();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const items = focusables();
      if (items.length === 0) {
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      previous?.focus();
    };
  });
</script>

{#if open}
  <div class="modal-backdrop">
    <button
      type="button"
      aria-label="Close dialog"
      class="absolute inset-0 cursor-default"
      onclick={onclose}
    ></button>
    <div
      class="modal relative z-10"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabindex="-1"
      bind:this={panel}
    >
      <h3>{title}</h3>
      {#if subtitle}
        <p class="sub">{subtitle}</p>
      {/if}
      {@render children()}
    </div>
  </div>
{/if}
