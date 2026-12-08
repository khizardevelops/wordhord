<script lang="ts">
  export interface ModelOption {
    value: string;
    label: string;
  }

  let {
    value = $bindable(''),
    options = [],
    label = 'Model',
    hint = '',
    loading = false,
    error = null,
    emptyLabel = 'No model list yet',
    fetchLabel = 'Fetch models',
    onfetch,
    disabled = false,
  }: {
    value?: string;
    options?: ModelOption[];
    label?: string;
    hint?: string;
    loading?: boolean;
    error?: string | null;
    emptyLabel?: string;
    fetchLabel?: string;
    onfetch?: () => void;
    disabled?: boolean;
  } = $props();
</script>

<div class="model-picker">
  <div class="mp-head">
    <span class="field-label">{label}</span>
    {#if options.length > 0}
      <span class="mp-count mono">{options.length} available</span>
    {/if}
  </div>

  {#if loading && options.length === 0}
    <div class="mp-state" role="status" aria-live="polite">
      <span class="mp-spinner" aria-hidden="true"></span>
      Fetching the model list…
    </div>
  {:else if options.length > 0}
    <div class="mp-row">
      <div class="mp-select-wrap">
        <select
          class="mp-select"
          bind:value
          {disabled}
          aria-label={label}
        >
          {#each options as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
        <span class="mp-chevron" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      </div>
      {#if onfetch}
        <button
          type="button"
          class="mp-refresh"
          onclick={onfetch}
          disabled={loading}
          aria-label="Refresh model list"
          title="Refresh model list"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 5.7" stroke-linecap="round" />
            <path d="M20 4v7h-7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      {/if}
    </div>
  {:else}
    <div class="mp-state mp-empty" class:is-error={Boolean(error)} aria-live="polite">
      <span class="mp-empty-text">{error ?? emptyLabel}</span>
      {#if onfetch}
        <button
          type="button"
          class="mp-fetch"
          onclick={onfetch}
          disabled={loading}
        >
          {fetchLabel}
        </button>
      {/if}
    </div>
  {/if}

  {#if hint}
    <span class="mp-hint">{hint}</span>
  {/if}
</div>

<style>
  .model-picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .mp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 16px;
  }

  .field-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-muted);
  }

  .mp-count {
    padding: 1px 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--fg-faint);
    font-size: 9.5px;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .mp-row {
    display: flex;
    align-items: stretch;
    gap: 8px;
  }

  .mp-select-wrap {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .mp-select {
    width: 100%;
    height: 42px;
    appearance: none;
    padding: 0 40px 0 13px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--glass-inset);
    color: var(--fg);
    font-family: var(--font-mono);
    font-size: 12.5px;
    text-overflow: ellipsis;
    cursor: pointer;
    transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
  }

  .mp-select:hover:not(:disabled) {
    border-color: var(--fg-faint);
    background: var(--glass);
  }

  .mp-select:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: var(--shadow-ring);
  }

  .mp-select:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .mp-chevron {
    position: absolute;
    top: 50%;
    right: 13px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    color: var(--fg-faint);
    transform: translateY(-50%);
    pointer-events: none;
  }

  .mp-chevron svg {
    width: 14px;
    height: 14px;
  }

  .mp-refresh {
    display: grid;
    place-items: center;
    width: 42px;
    flex: 0 0 42px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--glass-inset);
    color: var(--fg-muted);
    cursor: pointer;
    transition: color 0.15s, border-color 0.15s, background 0.15s;
  }

  .mp-refresh:hover:not(:disabled) {
    color: var(--fg);
    border-color: var(--fg-faint);
    background: var(--glass);
  }

  .mp-refresh:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: var(--shadow-ring);
  }

  .mp-refresh:disabled {
    cursor: wait;
    opacity: 0.6;
  }

  .mp-refresh svg {
    width: 16px;
    height: 16px;
  }

  .mp-state {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 42px;
    padding: 9px 13px;
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--glass-inset) 70%, transparent);
    color: var(--fg-muted);
    font-size: 12.5px;
    line-height: 1.4;
  }

  .mp-empty {
    justify-content: space-between;
    flex-wrap: wrap;
  }

  .mp-empty.is-error {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 45%, transparent);
  }

  .mp-empty-text {
    flex: 1;
    min-width: 160px;
  }

  .mp-fetch {
    flex: 0 0 auto;
    padding: 6px 11px;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    background: var(--glass);
    color: var(--fg);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 0.15s, background 0.15s;
  }

  .mp-fetch:hover:not(:disabled) {
    border-color: var(--accent);
    background: var(--glass-strong);
  }

  .mp-fetch:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: var(--shadow-ring);
  }

  .mp-fetch:disabled {
    cursor: wait;
    opacity: 0.6;
  }

  .mp-spinner {
    width: 13px;
    height: 13px;
    flex: 0 0 13px;
    border-radius: 50%;
    border: 1.5px solid var(--border-strong);
    border-top-color: var(--accent);
    animation: mp-spin 0.7s linear infinite;
  }

  .mp-hint {
    display: block;
    font-size: 10.5px;
    line-height: 1.45;
    color: var(--fg-faint);
  }

  @keyframes mp-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
