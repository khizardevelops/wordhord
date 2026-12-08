<script lang="ts">
  export interface SelectMenuOption {
    value: string;
    label: string;
  }

  let {
    value = $bindable(''),
    options = [],
    ariaLabel,
    disabled = false,
    onchange,
    class: className = '',
    menuUp = false,
  }: {
    value?: string;
    options?: SelectMenuOption[];
    ariaLabel?: string;
    disabled?: boolean;
    onchange?: (value: string) => void;
    class?: string;
    menuUp?: boolean;
  } = $props();

  const uid = $props.id();
  let open = $state(false);
  let activeIndex = $state(-1);
  let root = $state<HTMLDivElement | null>(null);
  let trigger = $state<HTMLButtonElement | null>(null);

  const selectedIndex = $derived(options.findIndex((option) => option.value === value));
  const currentLabel = $derived(
    options[selectedIndex]?.label ?? options[0]?.label ?? '',
  );

  function openMenu(direction: 1 | -1 = 1): void {
    if (disabled || options.length === 0) {
      return;
    }
    open = true;
    const start = selectedIndex >= 0 ? selectedIndex : direction === 1 ? 0 : options.length - 1;
    activeIndex = start;
    requestAnimationFrame(scrollActiveIntoView);
  }

  function closeMenu(): void {
    open = false;
    activeIndex = -1;
  }

  function choose(next: string): void {
    value = next;
    onchange?.(next);
    closeMenu();
    trigger?.focus();
  }

  function scrollActiveIntoView(): void {
    const active = root?.querySelector<HTMLElement>('[data-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }

  function onTriggerKeydown(event: KeyboardEvent): void {
    if (disabled) {
      return;
    }
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        openMenu(event.key === 'ArrowUp' ? -1 : 1);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        activeIndex = (activeIndex + 1) % options.length;
        requestAnimationFrame(scrollActiveIntoView);
        break;
      case 'ArrowUp':
        event.preventDefault();
        activeIndex = (activeIndex - 1 + options.length) % options.length;
        requestAnimationFrame(scrollActiveIntoView);
        break;
      case 'Home':
        event.preventDefault();
        activeIndex = 0;
        requestAnimationFrame(scrollActiveIntoView);
        break;
      case 'End':
        event.preventDefault();
        activeIndex = options.length - 1;
        requestAnimationFrame(scrollActiveIntoView);
        break;
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const option = options[activeIndex];
        if (option) {
          choose(option.value);
        }
        break;
      }
      case 'Escape':
        event.preventDefault();
        closeMenu();
        break;
      case 'Tab':
        closeMenu();
        break;
    }
  }

  $effect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (root && !event.composedPath().includes(root)) {
        closeMenu();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  });
</script>

<div class="select" bind:this={root}>
  <button
    bind:this={trigger}
    type="button"
    class={['trigger', className].filter(Boolean).join(' ')}
    {disabled}
    aria-label={ariaLabel}
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-controls={open ? `${uid}-menu` : undefined}
    aria-activedescendant={open && activeIndex >= 0 ? `${uid}-option-${activeIndex}` : undefined}
    onclick={() => (open ? closeMenu() : openMenu())}
    onkeydown={onTriggerKeydown}
  >
    <span class="value">{currentLabel}</span>
    <span class="chevron" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
  </button>

  {#if open}
    <div
      id={`${uid}-menu`}
      class="menu"
      class:up={menuUp}
      role="listbox"
      aria-label={ariaLabel}
    >
      {#each options as option, index (option.value)}
        <button
          id={`${uid}-option-${index}`}
          type="button"
          role="option"
          class="option"
          class:active={index === activeIndex}
          class:selected={option.value === value}
          aria-selected={option.value === value}
          tabindex="-1"
          data-active={index === activeIndex}
          onmousedown={(event) => event.preventDefault()}
          onmouseenter={() => (activeIndex = index)}
          onclick={() => choose(option.value)}
        >
          <span class="option-label">{option.label}</span>
          {#if option.value === value}
            <span class="check" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="m5 12 5 5L20 7" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .select {
    position: relative;
    width: 100%;
  }

  .trigger {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 38px;
    padding: 8.5px 12px 8.5px 13px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--glass-inset);
    color: var(--fg);
    font: inherit;
    font-size: 13.5px;
    text-align: left;
    cursor: pointer;
    transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
  }

  .trigger:hover:not(:disabled) {
    border-color: var(--fg-faint);
    background: var(--glass);
  }

  .trigger[aria-expanded='true'] {
    border-color: var(--accent);
    box-shadow: var(--shadow-ring);
  }

  .trigger:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: var(--shadow-ring);
  }

  .trigger:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .value {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chevron {
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
    color: var(--fg-faint);
    transition: transform 0.16s;
  }

  .trigger[aria-expanded='true'] .chevron {
    transform: rotate(180deg);
  }

  .chevron svg {
    width: 14px;
    height: 14px;
  }

  .menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 80;
    max-height: 280px;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 5px;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-md);
    background: var(--menu-bg);
    box-shadow: var(--shadow-lg), var(--specular);
  }

  .menu.up {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 7px 9px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--fg);
    font: inherit;
    font-size: 13px;
    line-height: 1.35;
    text-align: left;
    cursor: pointer;
  }

  .option.active {
    background: color-mix(in srgb, var(--accent) 13%, transparent);
    color: var(--fg);
  }

  .option.selected {
    font-weight: 600;
  }

  .option.selected.active,
  .option.selected:hover {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }

  .option:focus-visible {
    outline: none;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }

  .option-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .check {
    display: grid;
    place-items: center;
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
    color: var(--accent);
  }

  .check svg {
    width: 13px;
    height: 13px;
  }

  .menu::-webkit-scrollbar {
    width: 8px;
  }

  .menu::-webkit-scrollbar-thumb {
    border: 2px solid transparent;
    border-radius: 999px;
    background: var(--border-strong);
    background-clip: padding-box;
  }
</style>
