<script lang="ts">
  import SelectMenu from './SelectMenu.svelte';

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
    onchange?: (value: string) => void;
    class?: string;
  } = $props();
</script>

<div class="field">
  {#if label}
    <span>{label}</span>
  {/if}
  <SelectMenu
    bind:value
    {options}
    ariaLabel={ariaLabel ?? label}
    {disabled}
    {onchange}
    class={className}
  />
</div>
