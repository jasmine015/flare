<script lang="ts">
  import { onMount } from 'svelte'
  import NotesBoard from './NotesBoard.svelte'
  import './notesTheme.css'

  export let isAuthenticated = false
  export let onRequestLogin: (() => void) | undefined = undefined
  export let onBack: (() => void) | undefined = undefined

  let board: NotesBoard
  // 触屏管理态：和抽屉里那套一致，只是按键放在左上角返回键旁边。
  let manageMode = false

  onMount(() => {
    // 直接打开 /notes（手机主屏图标）时，落点就是输入框。
    board?.focus()
  })
</script>

<svelte:head>
  <title>便签</title>
  <meta name="description" content="随手记下的便签，按时间流向排列。" />
</svelte:head>

<!-- 不设标题栏和分割线：整页只有左上角的返回/管理两个键和便签本身。 -->
<div class="notes-page notes-surface">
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
    min-height: 100dvh;
    /* 和抽屉同一块面板色：之前这里是透明的，首页的背景渐变会透上来，
       同一份便签在抽屉和独立页看起来像两个东西。 */
    background: var(--notes-panel);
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

  /* 管理键紧跟在返回键右侧，尺寸/圆角/底色一致。
     桌面（精细指针 + 宽屏）用不到它，隐藏以免多一个多余按钮。 */
  .notes-manage {
    display: none;
    position: fixed;
    top: calc(14px + env(safe-area-inset-top));
    left: 54px;
    z-index: 5;
    width: 30px;
    height: 30px;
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
    padding: calc(56px + env(safe-area-inset-top)) 16px 0;
  }

  @media (max-width: 599px) {
    .notes-page-body {
      padding: calc(52px + env(safe-area-inset-top)) 12px 0;
    }
  }

  @media (max-width: 799px), (hover: none) {
    .notes-manage {
      display: flex;
    }
  }
</style>
