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
    class: className = '',
  }: {
    value?: string;
    options: SelectOption[];
    label?: string;
    ariaLabel?: string;
    disabled?: boolean;
    onchange?: (event: Event) => void;
    class?: string;
  } = $props();
</script>

<label class="field">
  {#if label}
    <span>{label}</span>
  {/if}
  <select
    bind:value
    {disabled}
    {onchange}
    aria-label={ariaLabel ?? label}
    class={['input', 'glass-focus', className].filter(Boolean).join(' ')}
  >
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
</label>
