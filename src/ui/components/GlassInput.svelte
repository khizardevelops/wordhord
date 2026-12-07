<script lang="ts">
  let {
    value = $bindable(''),
    placeholder = '',
    type = 'text',
    label,
    list,
    autofocus = false,
    disabled = false,
    mono = false,
    oninput,
    class: className = '',
  }: {
    value?: string;
    placeholder?: string;
    type?: 'text' | 'search' | 'password' | 'number';
    label?: string;
    /** <datalist> id whose options back this input. */
    list?: string;
    autofocus?: boolean;
    disabled?: boolean;
    mono?: boolean;
    oninput?: (event: Event) => void;
    class?: string;
  } = $props();

  let inputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (autofocus) {
      inputEl?.focus();
    }
  });
</script>

<label class="field">
  {#if label}
    <span>{label}</span>
  {/if}
  <input
    {type}
    {placeholder}
    {list}
    {disabled}
    bind:value
    bind:this={inputEl}
    {oninput}
    class={['input', mono ? 'mono' : '', 'glass-focus', className].filter(Boolean).join(' ')}
  />
</label>
