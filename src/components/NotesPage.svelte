<script lang="ts">
  import { onMount } from 'svelte'
  import NotesBoard from './NotesBoard.svelte'

  export let isAuthenticated = false
  export let onRequestLogin: (() => void) | undefined = undefined
  export let onBack: (() => void) | undefined = undefined

  let board: NotesBoard

  onMount(() => {
    // 直接打开 /notes（手机主屏图标）时，落点就是输入框。
    board?.focus()
  })
</script>

<svelte:head>
  <title>便签</title>
  <meta name="description" content="随手记下的便签，按时间流向排列。" />
</svelte:head>

<div class="notes-page">
  <header class="notes-page-head">
    {#if onBack}
      <button type="button" class="notes-back" on:click={() => onBack?.()} aria-label="返回首页">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.5 5.5 8 12l6.5 6.5" />
        </svg>
      </button>
    {/if}
    <h1>便签</h1>
  </header>

  <main class="notes-page-body">
    <NotesBoard bind:this={board} variant="page" {isAuthenticated} {onRequestLogin} />
  </main>
</div>

<style>
  .notes-page {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    color: var(--card-title-color, #0f172a);
  }

  .notes-page-head {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
    border-bottom: 1px solid color-mix(in srgb, var(--card-title-color, #0f172a) 10%, transparent);
    background: rgb(var(--card-bg-rgb, 255 255 255) / max(0.78, var(--card-bg-opacity, 0.9)));
    backdrop-filter: blur(16px) saturate(150%);
  }

  .notes-page-head h1 {
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .notes-back {
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid color-mix(in srgb, var(--card-title-color, #0f172a) 14%, transparent);
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    cursor: pointer;
    transition: background var(--transition-fast);
  }

  .notes-back:hover {
    background: color-mix(in srgb, var(--card-title-color, #0f172a) 8%, transparent);
  }

  .notes-back svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.1;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .notes-page-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: 14px 16px 0;
  }

  :global([data-theme='dark']) .notes-page-head {
    background: rgb(var(--card-bg-rgb, 15 23 42) / max(0.82, var(--card-bg-opacity, 0.4)));
    border-bottom-color: rgba(148, 163, 184, 0.18);
  }

  @media (max-width: 599px) {
    .notes-page-body {
      padding: 10px 12px 0;
    }
  }
</style>
