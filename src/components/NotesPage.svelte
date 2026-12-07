<script lang="ts">
  import { onMount } from 'svelte'
  import NotesBoard from './NotesBoard.svelte'
  import { touchUi } from '../lib/pointer'
  import { swipe } from '../lib/swipeGesture'
  import './notesTheme.css'

  export let isAuthenticated = false
  export let onRequestLogin: (() => void) | undefined = undefined
  export let onBack: (() => void) | undefined = undefined

  let board: NotesBoard
  // 触屏管理态：和抽屉里那套一致，按键放在顶部左侧。
  let manageMode = false

  // 触屏：整页右滑返回首页；管理态不响应，免得和拖动/换色打架。
  $: backSwipe = {
    direction: 'right' as const,
    onTrigger: () => onBack?.(),
    disabled: () => manageMode || !onBack,
    insetLeft: 24,
  }

  onMount(() => {
    // 桌面：直接打开 /notes 时落点就是输入框；触屏不弹输入法。
    if (!$touchUi) board?.focus()
  })
</script>

<svelte:head>
  <title>便签</title>
  <meta name="description" content="随手记下的便签，按时间流向排列。" />
</svelte:head>

<!-- 结构与抽屉一致：顶部一行按钮（不悬浮、不遮挡内容）+ 下面独立的滚动区。 -->
<div class="notes-page notes-surface" use:swipe={backSwipe}>
  <div class="notes-page-head">
    {#if onBack}
      <button type="button" class="notes-back" on:click={() => onBack?.()} aria-label="返回首页">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.5 5.5 8 12l6.5 6.5" />
        </svg>
      </button>
    {/if}

    {#if isAuthenticated}
      <button
        type="button"
        class="notes-manage"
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
    {/if}
  </div>

  <main class="notes-page-body">
    <NotesBoard
      bind:this={board}
      variant="page"
      {isAuthenticated}
      {onRequestLogin}
      {manageMode}
    />
  </main>
</div>

<style>
  .notes-page {
    /* 整页自己管滚动：外层定高 + 内容区 overflow，页面本身不再跟着滚，
       这样输入框可以跟着列表一起滚走（和抽屉一样，不吸顶）。 */
    height: 100dvh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding-top: var(--notes-safe-top);
    /* 和抽屉同一块面板色：之前这里是透明的，首页的背景渐变会透上来，
       同一份便签在抽屉和独立页看起来像两个东西。 */
    background: var(--notes-panel);
    color: var(--notes-text);
  }

  /* 顶部操作行：在流里占位，不画分割线，也不浮在内容上。
     与抽屉同一套节奏：上 14 / 按钮 30 / 下 8。 */
  .notes-page-head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 14px 16px 8px;
    flex: none;
  }

  .notes-back,
  .notes-manage {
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
    transition: color var(--transition-fast), background var(--transition-fast);
  }

  .notes-back:hover,
  .notes-manage:hover {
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

  /* 管理键与返回键同尺寸同底色，紧跟其后。
     桌面（精细指针 + 宽屏）用不到它，隐藏以免多一个多余按钮。 */
  .notes-manage {
    display: none;
  }

  .notes-manage svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .notes-manage.is-active {
    background: var(--notes-accent-soft);
    color: var(--notes-accent-text);
  }

  .notes-page-body {
    flex: 1;
    min-height: 0;
    padding: 0 16px calc(16px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--notes-scroll-thumb) transparent;
  }

  .notes-page-body::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }

  .notes-page-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .notes-page-body::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: var(--notes-scroll-thumb);
  }

  .notes-page-body::-webkit-scrollbar-thumb:hover {
    background: var(--notes-scroll-thumb-hover);
  }

  @media (max-width: 599px) {
    .notes-page-head {
      padding: 12px 12px 8px;
    }

    .notes-page-body {
      padding: 0 12px calc(12px + env(safe-area-inset-bottom));
    }
  }

  @media (max-width: 799px), (hover: none) {
    .notes-manage {
      display: flex;
    }
  }
</style>
