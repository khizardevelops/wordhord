<script lang="ts">
  let {
    value = $bindable(''),
    placeholder = '',
    type = 'text',
    label,
    autofocus = false,
    disabled = false,
    oninput,
  }: {
    value?: string;
    placeholder?: string;
    type?: 'text' | 'search' | 'password' | 'number';
    label?: string;
    autofocus?: boolean;
    disabled?: boolean;
    oninput?: (event: Event) => void;
  } = $props();

  let inputEl = $state<HTMLInputElement | null>(null);

  // `autofocus` is applied programmatically: the attribute triggers a11y warnings and
  // does nothing when the input is mounted inside a dialog after page load.
  $effect(() => {
    if (autofocus) {
      inputEl?.focus();
    }
  });
</script>

<label class="flex w-full flex-col gap-1 text-[12px]">
  {#if label}
    <span class="text-[var(--glass-text-muted)]">{label}</span>
  {/if}
  <input
    {type}
    {placeholder}
    {disabled}
    bind:value
    bind:this={inputEl}
    {oninput}
    class="glass-focus w-full rounded-lg border border-[var(--glass-border)] bg-white/40 px-3 py-1.5 text-[13px] text-[var(--glass-text)] outline-none placeholder:text-[var(--glass-text-muted)] dark:bg-black/20"
  />
</label>
