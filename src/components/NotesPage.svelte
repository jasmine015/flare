<script lang="ts">
  import { onMount } from 'svelte'
  import NotesBoard from './NotesBoard.svelte'
  import './notesTheme.css'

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

<!-- 不设标题栏和分割线：整页只有「返回」和便签本身。 -->
<div class="notes-page notes-surface">
  {#if onBack}
    <button type="button" class="notes-back" on:click={() => onBack?.()} aria-label="返回首页">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 5.5 8 12l6.5 6.5" />
      </svg>
    </button>
  {/if}

  <main class="notes-page-body">
    <NotesBoard bind:this={board} variant="page" {isAuthenticated} {onRequestLogin} />
  </main>
</div>

<style>
  .notes-page {
    min-height: 100dvh;
    color: var(--notes-text);
  }

  /* 返回键浮在左上角，不占一整行高度，也不画分割线。 */
  .notes-back {
    position: fixed;
    top: calc(14px + env(safe-area-inset-top));
    left: 16px;
    z-index: 5;
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: var(--notes-fill);
    color: var(--notes-muted);
    cursor: pointer;
    backdrop-filter: blur(8px);
    transition: color var(--transition-fast), background var(--transition-fast);
  }

  .notes-back:hover {
    color: var(--notes-text);
    background: var(--notes-fill-hover);
  }

  .notes-back svg {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .notes-page-body {
    padding: calc(56px + env(safe-area-inset-top)) 16px 0;
  }

  @media (max-width: 599px) {
    .notes-page-body {
      padding: calc(52px + env(safe-area-inset-top)) 12px 0;
    }
  }
</style>
