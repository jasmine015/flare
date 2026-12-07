<script lang="ts">
  import { onMount } from 'svelte'

  type AsyncVoid<T = void> = T | Promise<T>
  const BACK_TO_TOP_VISIBILITY_OFFSET = 320

  export let isAuthenticated = false
  // 深浅色只在设置里改、退出登录只在后台里点，所以首页不再放这两个按钮。
  export let onSwitchToAdmin: (() => AsyncVoid) | undefined = undefined
  export let onOpenLogin: (() => AsyncVoid) | undefined = undefined
  // 便签是登录后的私有功能：访客看到这个按钮只会被弹一次登录框，
  // 所以在未登录时干脆不出现（/notes 页面本身仍会提示登录）。
  export let onOpenNotes: (() => AsyncVoid) | undefined = undefined
  export let notesOpen = false
  // 设置里的开关只控制便签按钮；设置（≡）按钮始终保留。
  export let showNotes = true
  export let topNavigation = false

  let showBackToTop = false

  function handleSwitchToAdmin() {
    void onSwitchToAdmin?.()
  }

  function handleOpenLogin() {
    void onOpenLogin?.()
  }

  function handleOpenNotes() {
    void onOpenNotes?.()
  }

  function updateBackToTopVisibility() {
    showBackToTop = window.scrollY > BACK_TO_TOP_VISIBILITY_OFFSET
  }

  function handleBackToTop() {
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    window.scrollTo({ top: 0, behavior })
  }

  onMount(() => {
    updateBackToTopVisibility()
    window.addEventListener('scroll', updateBackToTopVisibility, { passive: true })

    return () => window.removeEventListener('scroll', updateBackToTopVisibility)
  })
</script>

<div class="floating-actions" class:below-top-navigation={topNavigation}>
  {#if showNotes && isAuthenticated && onOpenNotes}
    <button
      type="button"
      class="icon-button notes-button"
      class:is-open={notesOpen}
      data-testid="home-notes-button"
      on:click={handleOpenNotes}
      title={notesOpen ? '收起便签' : '便签'}
      aria-label={notesOpen ? '收起便签' : '便签'}
      aria-expanded={notesOpen}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 4.6h6.6L18 8.9v10.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5.6a1 1 0 0 1 1-1z" />
        <path d="M13.4 4.6v4.3H18" />
        <path d="M9 13h6M9 16h4" />
      </svg>
    </button>
  {/if}
  {#if isAuthenticated}
    <button
      type="button"
      class="icon-button"
      data-testid="home-admin-button"
      on:click={handleSwitchToAdmin}
      title="管理后台"
      aria-label="管理后台"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5.5 7.5h13M5.5 12h13M5.5 16.5h13" />
      </svg>
    </button>
  {:else}
    <button
      type="button"
      class="icon-button"
      data-testid="home-login-button"
      on:click={handleOpenLogin}
      title="管理员登录"
      aria-label="管理员登录"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5.5 7.5h13M5.5 12h13M5.5 16.5h13" />
      </svg>
    </button>
  {/if}
</div>

{#if showBackToTop}
  <button
    type="button"
    class="icon-button back-to-top-button"
    data-testid="home-back-to-top"
    on:click={handleBackToTop}
    title="回到顶部"
    aria-label="回到顶部"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 14.5 12 9l5.5 5.5" />
    </svg>
  </button>
{/if}

<style>
  .floating-actions {
    position: fixed;
    top: 1.25rem;
    /* 便签抽屉展开时整组按钮跟着让位，不被抽屉盖住。 */
    right: calc(1.25rem + var(--notes-dock-width, 0px));
    z-index: 70;
    display: flex;
    gap: 0.5rem;
    transition: right var(--transition-base);
  }

  /* 顶部导航模式：与固定导航栏（top:12px、高 52px）首行垂直居中对齐。
     悬浮在导航栏之上（z-index 70 > 导航栏 60），宽视口右缘重叠时不被遮挡（OQ-C2）。 */
  .floating-actions.below-top-navigation {
    top: 1.125rem;
  }

  /* 回顶按钮浮在内容上，和右上角那组不同：它需要一点衬底才看得清。 */
  .back-to-top-button {
    position: fixed;
    right: max(1.25rem, env(safe-area-inset-right));
    bottom: max(1.25rem, env(safe-area-inset-bottom));
    z-index: 50;
    color: #2563eb;
    background: rgba(255, 255, 255, 0.86);
    backdrop-filter: blur(6px);
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  }

  .back-to-top-button svg {
    width: 1.35rem;
    height: 1.35rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* 圆角的便签按钮常驻在右下角，位置固定在「返回顶部」正上方，
     这样返回顶部出现/消失时按钮不会跟着跳。 */
  /* 便签按钮并入右上角按钮组，排在最左边，与其余按钮共用 .icon-button 尺寸。 */
  /* 与设置按钮同为灰色图案；只有抽屉展开时才转为强调色作为状态提示。 */
  .notes-button {
    color: inherit;
  }

  .notes-button svg {
    width: 1.15rem;
    height: 1.15rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .notes-button.is-open {
    color: #2f6feb;
    opacity: 1;
  }

  /* 只有图案，没有衬底和描边：按钮靠图标本身的深浅与背景区分。 */
  .icon-button {
    width: 2.5rem;
    height: 2.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: #6b7280;
    font-size: 1.15rem;
    line-height: 1;
    cursor: pointer;
    transition: color var(--transition-base), opacity var(--transition-base);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    opacity: 0.88;
  }

  .icon-button:hover:not(:disabled) {
    color: #374151;
    opacity: 1;
  }

  .icon-button:focus-visible {
    outline: 2px solid rgba(47, 111, 235, 0.55);
    outline-offset: 2px;
  }

  .icon-button svg {
    width: 1.2rem;
    height: 1.2rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
  }

  :global([data-theme='dark']) .icon-button {
    color: #cbd5e1;
  }

  :global([data-theme='dark']) .icon-button:hover:not(:disabled) {
    color: #f1f5f9;
  }

  :global([data-theme='dark']) .back-to-top-button {
    color: #7dd3fc;
    background: rgba(15, 23, 42, 0.72);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  }

  :global([data-theme='dark']) .notes-button.is-open {
    color: #8ab4ff;
  }

  @media (max-width: 799px) {
    /* 窄屏抽屉是整屏覆盖，按钮不必让位（让位反而会被挤出屏幕）。 */
    .floating-actions {
      top: 1rem;
      right: 1rem;
    }

    .floating-actions.below-top-navigation {
      /* 移动端顶部导航 top:8px、高 48px；按钮垂直居中对齐首行，不遮挡搜索框 */
      top: 0.85rem;
    }

    .icon-button {
      width: 2.2rem;
      height: 2.2rem;
      font-size: 1rem;
    }

    .back-to-top-button {
      right: max(1rem, env(safe-area-inset-right));
      bottom: max(1rem, env(safe-area-inset-bottom));
    }
  }
</style>
