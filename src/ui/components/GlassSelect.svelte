<script lang="ts">
  export interface SelectOption {
    value: string;
    label: string;
  }

  let {
    value = $bindable(''),
    options,
    label,
    ariaLabel,
    disabled = false,
    onchange,
  }: {
    value?: string;
    options: SelectOption[];
    label?: string;
    ariaLabel?: string;
    disabled?: boolean;
    onchange?: (event: Event) => void;
  } = $props();
</script>

<label class="flex w-full flex-col gap-1 text-[12px]">
  {#if label}
    <span class="text-[var(--glass-text-muted)]">{label}</span>
  {/if}
  <select
    bind:value
    {disabled}
    {onchange}
    aria-label={ariaLabel ?? label}
    class="glass-focus w-full rounded-lg border border-[var(--glass-border)] bg-white/40 px-3 py-1.5 text-[13px] text-[var(--glass-text)] outline-none dark:bg-black/20"
  >
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
</label>
