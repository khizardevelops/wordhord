<script lang="ts">
  let {
    checked = $bindable(false),
    label,
    ariaLabel,
    disabled = false,
    onchange,
  }: {
    checked?: boolean;
    label?: string;
    ariaLabel?: string;
    disabled?: boolean;
    onchange?: (checked: boolean) => void;
  } = $props();
</script>

<label class="switch" title={label}>
  <input
    type="checkbox"
    role="switch"
    aria-label={ariaLabel ?? label}
    {disabled}
    bind:checked
    onchange={() => onchange?.(checked)}
  />
  <span class="track"></span>
  <span class="thumb"></span>
</label>
