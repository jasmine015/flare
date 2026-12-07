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

  let bodyEl: HTMLDivElement | null = null
  let showBackToTop = false
  const BACK_TO_TOP_THRESHOLD = 240

  function handleBodyScroll(): void {
    showBackToTop = (bodyEl?.scrollTop ?? 0) > BACK_TO_TOP_THRESHOLD
  }

  function scrollToTop(): void {
    bodyEl?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleClose(): void {
    manageMode = false
    showBackToTop = false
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

  <div class="notes-drawer-body" bind:this={bodyEl} on:scroll={handleBodyScroll}>
    <NotesBoard
      bind:this={board}
      variant="drawer"
      {isAuthenticated}
      {onRequestLogin}
      {manageMode}
    />
  </div>

  {#if showBackToTop}
    <button type="button" class="notes-drawer-top" on:click={scrollToTop} title="回到顶部" aria-label="回到顶部">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M12 6l-5.5 5.5M12 6l5.5 5.5" /></svg>
    </button>
  {/if}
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
  /* 与 /notes 页同一套节奏：距顶 14px、按钮 30px、按钮下方留 12px 进内容，
     两处看起来才像同一个产品。 */
  .notes-drawer-head {
    display: none;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    /* 实测独立页是「上 14 / 按钮 30 / 下 8」——按钮底部到首张卡片 8px。
       这里对齐同一组数，抽屉才不会显得更空。
       右侧 16px：输入框右侧 14px，按钮再往里 2px，和独立页窄屏下
       （内容 12 / 按钮 16）一样是「按钮略缩进」的关系。 */
    padding: 14px 16px 8px;
    flex: none;
  }

  .notes-drawer-action,
  .notes-drawer-close {
    width: 30px;
    height: 30px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: var(--notes-fill);
    color: var(--notes-muted);
    cursor: pointer;
    transition: background var(--transition-fast), color var(--transition-fast);
  }

  .notes-drawer-action svg,
  .notes-drawer-close svg {
    width: 15px;
    height: 15px;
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
    /* 抽屉不再画自己的滚动条：页面右侧本来就有一条，两条并排怎么调都吵。
       长列表用右下角的半透明「回到顶部」代替。 */
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .notes-drawer-body::-webkit-scrollbar {
    width: 0;
    height: 0;
  }

  /* 回顶：小、半透明、贴着内容右下角，不抢便签本身的注意力。 */
  .notes-drawer-top {
    position: absolute;
    right: 16px;
    bottom: calc(18px + env(safe-area-inset-bottom));
    z-index: 3;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: color-mix(in srgb, var(--notes-panel) 72%, transparent);
    color: var(--notes-muted);
    backdrop-filter: blur(6px);
    box-shadow: 0 4px 14px -6px rgba(15, 23, 42, 0.3);
    cursor: pointer;
    transition: color var(--transition-fast), background var(--transition-fast);
  }

  .notes-drawer-top:hover {
    background: color-mix(in srgb, var(--notes-panel) 90%, transparent);
    color: var(--notes-text);
  }

  .notes-drawer-top svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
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

    /* 操作行底部那 8px 就是这里的呼吸位，内容区不再额外留白。 */
    .notes-drawer-body {
      padding-top: 0;
    }
  }
</style>
