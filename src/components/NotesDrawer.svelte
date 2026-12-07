<script lang="ts">
  import { onMount } from 'svelte'
  import { fly } from 'svelte/transition'
  import NotesBoard from './NotesBoard.svelte'
  import './notesTheme.css'

  export let isAuthenticated = false
  export let onClose: () => void
  export let onRequestLogin: (() => void) | undefined = undefined

  let board: NotesBoard
  // 触屏上的管理态：关着的时候列表最干净，也不响应拖拽。
  let manageMode = false

  function handleClose(): void {
    manageMode = false
    onClose()
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') handleClose()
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
  <!-- 窄屏 / 触屏才有这一行：管理键 + 收起键，不再浮在输入框上面。 -->
  <div class="notes-drawer-head">
    <button
      type="button"
      class="notes-drawer-action"
      class:is-active={manageMode}
      aria-pressed={manageMode}
      title={manageMode ? '退出管理' : '管理便签'}
      aria-label={manageMode ? '退出管理' : '管理便签'}
      on:click={() => (manageMode = !manageMode)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 20h4L18 10l-4-4L4 16v4z" />
        <path d="M14 6l4 4" />
      </svg>
    </button>

    <button type="button" class="notes-drawer-close" on:click={handleClose} aria-label="收起便签">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  </div>

  <div class="notes-drawer-body">
    <NotesBoard
      bind:this={board}
      variant="drawer"
      {isAuthenticated}
      {onRequestLogin}
      {manageMode}
    />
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

  /* 桌面端靠点击左侧空白 / 右上角按钮 / Esc 收起，不需要这一行。 */
  .notes-drawer-head {
    display: none;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    height: 54px;
    padding: 0 12px;
    flex: none;
  }

  .notes-drawer-action,
  .notes-drawer-close {
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: var(--notes-fill);
    color: var(--notes-muted);
    cursor: pointer;
    transition: background var(--transition-fast), color var(--transition-fast);
  }

  .notes-drawer-action svg,
  .notes-drawer-close svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .notes-drawer-action.is-active {
    background: var(--notes-accent-soft);
    color: var(--notes-accent-text);
  }

  .notes-drawer-body {
    flex: 1;
    min-height: 0;
    padding: 14px 14px calc(14px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
    /* 细滚动条：抽屉自己有滚动条，页面右侧还有一条，两条并排很吵。
       这里只做 6px、低对比度，尽量让它退到背景里。 */
    scrollbar-width: thin;
    scrollbar-color: var(--notes-scroll-thumb) transparent;
  }

  .notes-drawer-body::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  .notes-drawer-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .notes-drawer-body::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: var(--notes-scroll-thumb);
  }

  .notes-drawer-body::-webkit-scrollbar-thumb:hover {
    background: var(--notes-scroll-thumb-hover);
  }

  @media (max-width: 799px) {
    .notes-drawer {
      width: min(340px, 100vw);
      box-shadow: -18px 0 36px -20px rgba(15, 23, 42, 0.32);
    }
  }

  /* 窄屏或有触屏（平板横屏时宽度可能 >799px）都要给出口与管理键。 */
  @media (max-width: 799px), (hover: none) {
    .notes-drawer-head {
      display: flex;
    }

    /* 操作行已经占住顶部空白，内容区不再额外留 14px，否则按钮看起来还是贴顶。 */
    .notes-drawer-body {
      padding-top: 2px;
    }
  }
</style>
