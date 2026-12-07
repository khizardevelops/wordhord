<script lang="ts">
  import { toastState } from '../toast.svelte';
</script>

{#if toastState.current}
  {#key toastState.current.id}
    <div class={['toast', 'show'].join(' ')} role="status" aria-live="polite">
      {toastState.current.text}
    </div>
  {/key}
{/if}
