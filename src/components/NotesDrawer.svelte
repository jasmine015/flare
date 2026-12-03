<script lang="ts">
  import { onMount } from 'svelte'
  import { fly } from 'svelte/transition'
  import NotesBoard from './NotesBoard.svelte'
  import './notesTheme.css'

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

<!-- 没有遮罩：抽屉停在页面右侧的独立列里，左侧导航和内容照常可点可用。 -->
<aside
  class="notes-drawer notes-surface"
  aria-label="便签"
  transition:fly={{ x: 300, duration: 180 }}
>
  <button type="button" class="notes-drawer-close" on:click={onClose} aria-label="收起便签">×</button>

  <div class="notes-drawer-body">
    <NotesBoard bind:this={board} variant="drawer" {isAuthenticated} {onRequestLogin} />
  </div>
</aside>

<style>
  .notes-drawer {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 80;
    display: flex;
    flex-direction: column;
    width: var(--notes-dock-width, 300px);
    padding-top: env(safe-area-inset-top);
    background: var(--notes-panel);
    /* 用投影而不是描边分隔左右，避免出现"线框感"。 */
    box-shadow: -18px 0 36px -24px rgba(15, 23, 42, 0.45);
  }

  /* 桌面端靠点击左侧空白 / 右上角按钮 / Esc 收起，不需要关闭键；
     窄屏抽屉几乎铺满，必须留一个明确出口。 */
  .notes-drawer-close {
    display: none;
    position: absolute;
    top: calc(10px + env(safe-area-inset-top));
    right: 12px;
    z-index: 2;
    width: 28px;
    height: 28px;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: var(--notes-fill);
    color: var(--notes-muted);
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
  }

  .notes-drawer-body {
    flex: 1;
    min-height: 0;
    padding: 14px 14px calc(14px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  @media (max-width: 799px) {
    .notes-drawer {
      width: min(340px, 100vw);
      box-shadow: -18px 0 36px -20px rgba(15, 23, 42, 0.32);
    }

    .notes-drawer-close {
      display: flex;
    }
  }
</style>
