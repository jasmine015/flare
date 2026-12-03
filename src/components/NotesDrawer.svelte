<script lang="ts">
  import { onMount } from 'svelte'
  import { fly } from 'svelte/transition'
  import NotesBoard from './NotesBoard.svelte'

  export let isAuthenticated = false
  export let onClose: () => void
  export let onRequestLogin: (() => void) | undefined = undefined

  let board: NotesBoard

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') onClose()
  }

  onMount(() => {
    window.addEventListener('keydown', handleKeydown)
    // 打开抽屉就是为了记东西，光标直接落在输入框。
    board?.focus()
    return () => window.removeEventListener('keydown', handleKeydown)
  })
</script>

<div class="notes-drawer-root">
  <button type="button" class="notes-drawer-backdrop" on:click={onClose} aria-label="关闭便签"></button>

  <aside
    class="notes-drawer"
    role="dialog"
    aria-modal="true"
    aria-label="便签"
    transition:fly={{ x: 320, duration: 200 }}
  >
    <header class="notes-drawer-head">
      <h2>便签</h2>
      <button type="button" class="notes-drawer-close" on:click={onClose} aria-label="关闭">×</button>
    </header>

    <div class="notes-drawer-body">
      <NotesBoard bind:this={board} variant="drawer" {isAuthenticated} {onRequestLogin} />
    </div>
  </aside>
</div>

<style>
  .notes-drawer-root {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: flex;
    justify-content: flex-end;
  }

  .notes-drawer-backdrop {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: rgba(15, 23, 42, 0.28);
    backdrop-filter: blur(2px);
    cursor: default;
  }

  .notes-drawer {
    position: relative;
    display: flex;
    flex-direction: column;
    width: min(300px, 92vw);
    height: 100%;
    border-left: 1px solid color-mix(in srgb, var(--card-title-color, #0f172a) 12%, transparent);
    /* 卡片透明度是给卡片用的，直接套到抽屉上会透到看不清字，
       所以把不透明度下限抬到 0.72 再叠一层背景模糊。 */
    background: rgb(var(--card-bg-rgb, 255 255 255) / max(0.72, var(--card-bg-opacity, 0.9)));
    backdrop-filter: blur(20px) saturate(150%);
    box-shadow: -18px 0 42px rgba(15, 23, 42, 0.18);
  }

  .notes-drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 14px 10px;
    border-bottom: 1px solid color-mix(in srgb, var(--card-title-color, #0f172a) 10%, transparent);
  }

  .notes-drawer-head h2 {
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: 700;
    color: var(--card-title-color, #0f172a);
  }

  .notes-drawer-close {
    width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid color-mix(in srgb, var(--card-title-color, #0f172a) 14%, transparent);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--card-title-color, #0f172a);
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    transition: background var(--transition-fast);
  }

  .notes-drawer-close:hover {
    background: color-mix(in srgb, var(--card-title-color, #0f172a) 8%, transparent);
  }

  .notes-drawer-body {
    flex: 1;
    min-height: 0;
    padding: 12px 14px calc(16px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  :global([data-theme='dark']) .notes-drawer {
    background: rgb(var(--card-bg-rgb, 15 23 42) / max(0.78, var(--card-bg-opacity, 0.4)));
    border-left-color: rgba(148, 163, 184, 0.2);
    box-shadow: -18px 0 42px rgba(0, 0, 0, 0.45);
  }

  :global([data-theme='dark']) .notes-drawer-backdrop {
    background: rgba(2, 6, 23, 0.5);
  }

  @media (max-width: 799px) {
    .notes-drawer {
      width: min(340px, 100vw);
    }
  }
</style>
