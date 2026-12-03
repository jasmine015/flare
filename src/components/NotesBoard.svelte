<script lang="ts">
  import { onDestroy, tick } from 'svelte'
  import type { Note } from '../../shared/types'
  import { MAX_NOTE_CONTENT_LENGTH, NOTE_LIST_LIMIT } from '../../shared/notes'
  import { api, getErrorMessage, isUnauthorizedError } from '../lib/api'
  import {
    clearNoteDraft,
    groupNotesByDay,
    isPinned,
    readNoteDraft,
    removeNote,
    sortNotes,
    upsertNote,
    writeNoteDraft,
  } from '../lib/notes'
  import { toastStore } from '../lib/toast'

  const DELETE_CONFIRM_WINDOW_MS = 4000

  export let variant: 'drawer' | 'page' = 'drawer'
  export let isAuthenticated = false
  export let onRequestLogin: (() => void) | undefined = undefined

  let notes: Note[] = []
  let total = 0
  let loading = false
  let loadError = ''
  let loadedOnce = false
  let loadingMore = false

  let draft = readNoteDraft()
  let saving = false
  let inputEl: HTMLTextAreaElement | null = null

  let query = ''
  let editingId: number | null = null
  let editingContent = ''
  let savingEditId: number | null = null
  let editEl: HTMLTextAreaElement | null = null

  let pinningId: number | null = null
  let pendingDeleteId: number | null = null
  let pendingDeleteTimer: ReturnType<typeof setTimeout> | null = null

  $: ordered = sortNotes(notes)
  $: keyword = query.trim().toLowerCase()
  $: visible = keyword
    ? ordered.filter((note) => note.content.toLowerCase().includes(keyword))
    : ordered
  $: groups = groupNotesByDay(visible)
  $: hasMore = notes.length < total

  // 登录态就绪后拉一次；退出登录时清空，避免下一个人看到上一个人的便签。
  $: if (isAuthenticated && !loadedOnce) {
    loadedOnce = true
    void load()
  }
  $: if (!isAuthenticated && loadedOnce) {
    loadedOnce = false
    notes = []
    total = 0
    loadError = ''
    editingId = null
  }

  async function load(): Promise<void> {
    if (loading) return
    loading = true
    loadError = ''
    try {
      const result = await api.notes.list({ limit: NOTE_LIST_LIMIT })
      notes = result.notes
      total = result.total
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onRequestLogin?.()
        return
      }
      loadError = getErrorMessage(error)
    } finally {
      loading = false
    }
  }

  async function loadMore(): Promise<void> {
    if (loadingMore || !hasMore) return
    loadingMore = true
    try {
      const result = await api.notes.list({ limit: NOTE_LIST_LIMIT, offset: notes.length })
      const merged = new Map(notes.map((note) => [note.id, note]))
      for (const note of result.notes) merged.set(note.id, note)
      notes = sortNotes([...merged.values()])
      total = result.total
    } catch (error) {
      toastStore.addToast(getErrorMessage(error), 'error')
    } finally {
      loadingMore = false
    }
  }

  /** 抽屉打开时把光标放进输入框。 */
  export function focus(): void {
    void tick().then(() => inputEl?.focus())
  }

  function handleDraftInput(): void {
    if (draft.length > MAX_NOTE_CONTENT_LENGTH) {
      draft = draft.slice(0, MAX_NOTE_CONTENT_LENGTH)
    }
    // 每次按键都写 localStorage 的成本可以忽略，但能保证切页/断网不丢字。
    writeNoteDraft(draft)
  }

  function isNetworkError(error: unknown): boolean {
    return error instanceof Error && /network request failed/i.test(error.message)
  }

  async function submit(): Promise<void> {
    const content = draft.trim()
    if (saving || content.length === 0) return
    if (!isAuthenticated) {
      onRequestLogin?.()
      return
    }

    saving = true
    try {
      const note = await api.notes.create({ content })
      notes = upsertNote(notes, note)
      total += 1
      draft = ''
      clearNoteDraft()
      void tick().then(() => inputEl?.focus())
    } catch (error) {
      // 提交失败时草稿必须留着：这是「离线写入不丢字」的最后一道保险。
      writeNoteDraft(content)
      toastStore.addToast(
        isNetworkError(error) ? '网络异常，内容已暂存，稍后再点保存' : getErrorMessage(error),
        'error',
      )
    } finally {
      saving = false
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    void submit()
  }

  function startEdit(note: Note): void {
    if (savingEditId !== null) return
    editingId = note.id
    editingContent = note.content
    void tick().then(() => {
      editEl?.focus()
      editEl?.setSelectionRange(editEl.value.length, editEl.value.length)
    })
  }

  function cancelEdit(): void {
    editingId = null
    editingContent = ''
  }

  async function commitEdit(note: Note): Promise<void> {
    if (editingId !== note.id) return
    const content = editingContent.trim()
    if (content.length === 0) {
      toastStore.addToast('内容不能为空', 'error')
      cancelEdit()
      return
    }
    if (content === note.content) {
      cancelEdit()
      return
    }

    savingEditId = note.id
    const previous = notes
    notes = upsertNote(notes, { ...note, content, updated_at: Date.now() })
    cancelEdit()
    try {
      const updated = await api.notes.update(note.id, { content })
      notes = upsertNote(notes, updated)
    } catch (error) {
      notes = previous
      toastStore.addToast(getErrorMessage(error), 'error')
    } finally {
      savingEditId = null
    }
  }

  function handleEditKeydown(event: KeyboardEvent, note: Note): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelEdit()
      return
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void commitEdit(note)
    }
  }

  async function togglePin(note: Note): Promise<void> {
    if (pinningId !== null) return
    const nextPinned = !isPinned(note)
    pinningId = note.id
    const previous = notes
    notes = upsertNote(notes, { ...note, pinned: nextPinned ? 1 : 0, updated_at: Date.now() })
    try {
      const updated = await api.notes.setPinned(note.id, nextPinned)
      notes = upsertNote(notes, updated)
    } catch (error) {
      notes = previous
      toastStore.addToast(getErrorMessage(error), 'error')
    } finally {
      pinningId = null
    }
  }

  // 删除不可逆（方案 A），所以第一下只把按钮变成「确认」，
  // 4 秒内再点一次才真的删。比弹确认框轻，也避免手滑。
  function requestDelete(note: Note): void {
    if (pendingDeleteId !== note.id) {
      pendingDeleteId = note.id
      if (pendingDeleteTimer) clearTimeout(pendingDeleteTimer)
      pendingDeleteTimer = setTimeout(() => {
        pendingDeleteId = null
        pendingDeleteTimer = null
      }, DELETE_CONFIRM_WINDOW_MS)
      return
    }
    void confirmDelete(note)
  }

  async function confirmDelete(note: Note): Promise<void> {
    if (pendingDeleteTimer) clearTimeout(pendingDeleteTimer)
    pendingDeleteTimer = null
    pendingDeleteId = null

    const previous = notes
    notes = removeNote(notes, note.id)
    total = Math.max(0, total - 1)
    try {
      await api.notes.remove(note.id)
      toastStore.addToast('已删除', 'success')
    } catch (error) {
      notes = previous
      total += 1
      toastStore.addToast(getErrorMessage(error), 'error')
    }
  }

  function formatTime(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  }

  onDestroy(() => {
    if (pendingDeleteTimer) clearTimeout(pendingDeleteTimer)
  })
</script>

<div class="notes-board" class:notes-board--page={variant === 'page'}>
  {#if !isAuthenticated}
    <div class="notes-gate">
      <p class="notes-gate-title">便签是私密的</p>
      <p class="notes-gate-desc">登录管理员账号后才能查看和记录。</p>
      {#if onRequestLogin}
        <button type="button" class="notes-primary-button" on:click={() => onRequestLogin?.()}>去登录</button>
      {/if}
    </div>
  {:else}
    <div class="notes-composer">
      <textarea
        bind:this={inputEl}
        bind:value={draft}
        on:input={handleDraftInput}
        on:keydown={handleKeydown}
        placeholder="记点什么…"
        rows={variant === 'page' ? 3 : 2}
        maxlength={MAX_NOTE_CONTENT_LENGTH}
        aria-label="新便签内容"
      ></textarea>
      <div class="notes-composer-foot">
        <span class="notes-hint">Ctrl / ⌘ + Enter 保存</span>
        <button
          type="button"
          class="notes-primary-button"
          on:click={() => void submit()}
          disabled={saving || draft.trim().length === 0}
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </div>

    {#if ordered.length > 0}
      <div class="notes-search">
        <input type="search" bind:value={query} placeholder="搜索便签" aria-label="搜索便签" />
        <span class="notes-count">{keyword ? `${visible.length} / ${total}` : `${total} 条`}</span>
      </div>
    {/if}

    {#if loadError}
      <div class="notes-error">
        <span>{loadError}</span>
        <button type="button" class="notes-link-button" on:click={() => void load()}>重试</button>
      </div>
    {/if}

    {#if loading && notes.length === 0}
      <p class="notes-empty">正在加载…</p>
    {:else if visible.length === 0}
      <p class="notes-empty">
        {#if ordered.length === 0}
          还没有便签。想到什么就先记下来。
        {:else}
          没有匹配「{query.trim()}」的便签。
        {/if}
      </p>
    {:else}
      {#each groups as group (group.key)}
        <section class="notes-group" aria-label={group.label}>
          <!-- 抽屉里是连续时间流，不显示日期分组标题；/notes 页才按天分段。 -->
          <h3 class="notes-group-label" class:hidden={variant !== 'page'}>{group.label}</h3>
          <ul class="notes-list">
            {#each group.notes as note (note.id)}
              {@const pinned = isPinned(note)}
              <li class="notes-item" class:is-pinned={pinned}>
                <div class="notes-item-head">
                  {#if pinned}<span class="notes-pin-badge">置顶</span>{/if}
                  <time datetime={new Date(note.updated_at).toISOString()}>{formatTime(note.updated_at)}</time>
                </div>

                {#if editingId === note.id}
                  <textarea
                    class="notes-item-edit"
                    bind:this={editEl}
                    bind:value={editingContent}
                    on:blur={() => void commitEdit(note)}
                    on:keydown={(event) => handleEditKeydown(event, note)}
                    rows={Math.min(10, Math.max(2, editingContent.split('\n').length))}
                    maxlength={MAX_NOTE_CONTENT_LENGTH}
                    aria-label="编辑便签"
                  ></textarea>
                {:else}
                  <button type="button" class="notes-content" on:click={() => startEdit(note)}>{note.content}</button>
                {/if}

                <div class="notes-item-actions">
                  <button type="button" on:click={() => void togglePin(note)} disabled={pinningId === note.id}>
                    {pinned ? '取消置顶' : '置顶'}
                  </button>
                  <button
                    type="button"
                    class:is-confirming={pendingDeleteId === note.id}
                    on:click={() => requestDelete(note)}
                  >
                    {pendingDeleteId === note.id ? '确认删除' : '删除'}
                  </button>
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    {/if}

    {#if hasMore && !keyword}
      <button type="button" class="notes-more" on:click={() => void loadMore()} disabled={loadingMore}>
        {loadingMore ? '加载中…' : `加载更早的 ${total - notes.length} 条`}
      </button>
    {/if}
  {/if}
</div>

<style>
  .notes-board {
    --notes-text: var(--card-title-color, #0f172a);
    --notes-muted: var(--card-description-color, #475569);
    --notes-accent: var(--theme-accent-color, #2563eb);
    --notes-line: color-mix(in srgb, var(--notes-text) 14%, transparent);
    --notes-soft: color-mix(in srgb, var(--notes-text) 6%, transparent);
    display: flex;
    flex-direction: column;
    gap: 12px;
    color: var(--notes-text);
  }

  .notes-board--page {
    gap: 16px;
    max-width: 720px;
    min-height: calc(100dvh - 92px);
    margin: 0 auto;
  }

  /* /notes 页把输入条放到最后并贴底：手机上单手就能记，
     键盘弹起时浏览器会把它一起顶上去。内容不足一屏时靠 margin-top:auto 落到页尾。 */
  .notes-board--page .notes-composer {
    order: 2;
    position: sticky;
    bottom: 0;
    z-index: 2;
    margin-top: auto;
    padding-bottom: max(8px, env(safe-area-inset-bottom));
    background: rgb(var(--card-bg-rgb, 255 255 255) / max(0.9, var(--card-bg-opacity, 0.9)));
    backdrop-filter: blur(14px) saturate(140%);
    box-shadow: 0 -10px 24px rgba(15, 23, 42, 0.06);
  }

  .notes-gate {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 18px;
    border: 1px dashed var(--notes-line);
    border-radius: var(--radius-lg);
    background: var(--notes-soft);
  }

  .notes-gate-title {
    margin: 0;
    font-size: var(--font-size-base);
    font-weight: 600;
  }

  .notes-gate-desc {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--notes-muted);
  }

  .notes-composer {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px;
    border: 1px solid var(--notes-line);
    border-radius: var(--radius-lg);
    background: var(--notes-soft);
    transition: border-color var(--transition-base);
  }

  .notes-composer:focus-within {
    border-color: color-mix(in srgb, var(--notes-accent) 42%, transparent);
  }

  .notes-composer textarea {
    width: 100%;
    min-height: 2.4rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: var(--font-size-base);
    line-height: 1.55;
    resize: vertical;
    outline: none;
  }

  .notes-composer textarea::placeholder {
    color: color-mix(in srgb, var(--notes-text) 42%, transparent);
  }

  .notes-composer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .notes-hint {
    font-size: var(--font-size-xs);
    color: var(--notes-muted);
    opacity: 0.8;
  }

  .notes-primary-button {
    padding: 6px 14px;
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    background: var(--notes-accent);
    color: #fff;
    font-size: var(--font-size-sm);
    font-weight: 600;
    cursor: pointer;
    transition: opacity var(--transition-fast), transform var(--transition-fast);
  }

  .notes-primary-button:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  .notes-primary-button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }

  .notes-search {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .notes-search input {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    border: 1px solid var(--notes-line);
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    font-size: var(--font-size-sm);
    outline: none;
  }

  .notes-search input:focus {
    border-color: color-mix(in srgb, var(--notes-accent) 46%, transparent);
  }

  .notes-count {
    flex: none;
    font-size: var(--font-size-xs);
    color: var(--notes-muted);
    font-variant-numeric: tabular-nums;
  }

  .notes-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .notes-group-label {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0;
    padding: 4px 0;
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--notes-muted);
    background: linear-gradient(to bottom, rgb(var(--card-bg-rgb, 255 255 255) / 0.92), transparent);
    backdrop-filter: blur(2px);
  }

  .notes-group-label.hidden {
    display: none;
  }

  .notes-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .notes-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    border: 1px solid var(--notes-line);
    border-radius: var(--radius-md);
    background: rgb(var(--card-bg-rgb, 255 255 255) / calc(var(--card-bg-opacity, 0.9) * 0.5));
    transition: border-color var(--transition-base), background var(--transition-base);
  }

  .notes-item:hover {
    border-color: color-mix(in srgb, var(--notes-text) 24%, transparent);
  }

  .notes-item.is-pinned {
    border-color: color-mix(in srgb, var(--notes-accent) 34%, transparent);
    background: color-mix(
      in srgb,
      var(--notes-accent) 7%,
      rgb(var(--card-bg-rgb, 255 255 255) / calc(var(--card-bg-opacity, 0.9) * 0.5))
    );
  }

  .notes-item-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--font-size-xs);
    color: var(--notes-muted);
    font-variant-numeric: tabular-nums;
  }

  .notes-pin-badge {
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--notes-accent) 16%, transparent);
    color: var(--notes-accent);
    font-weight: 600;
  }

  .notes-content {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: var(--font-size-base);
    line-height: 1.6;
    text-align: left;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    cursor: text;
  }

  .notes-item-edit {
    width: 100%;
    min-height: 2.2rem;
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, var(--notes-accent) 40%, transparent);
    border-radius: var(--radius-sm);
    background: rgb(var(--card-bg-rgb, 255 255 255) / 0.6);
    color: inherit;
    font-size: var(--font-size-base);
    line-height: 1.6;
    resize: vertical;
    outline: none;
  }

  /* 悬停才露出操作按钮；移动端没有 hover，用 :focus-within 和 (hover: none) 兜住。 */
  .notes-item-actions {
    display: flex;
    gap: 8px;
    opacity: 0;
    transition: opacity var(--transition-fast);
  }

  .notes-item:hover .notes-item-actions,
  .notes-item:focus-within .notes-item-actions {
    opacity: 1;
  }

  .notes-item-actions button {
    padding: 2px 8px;
    border: 1px solid var(--notes-line);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--notes-muted);
    font-size: var(--font-size-xs);
    cursor: pointer;
    transition: color var(--transition-fast), border-color var(--transition-fast), background var(--transition-fast);
  }

  .notes-item-actions button:hover:not(:disabled) {
    color: var(--notes-text);
    border-color: color-mix(in srgb, var(--notes-text) 30%, transparent);
  }

  .notes-item-actions button.is-confirming {
    color: #fff;
    background: #dc2626;
    border-color: #dc2626;
  }

  .notes-empty {
    margin: 0;
    padding: 22px 4px;
    font-size: var(--font-size-sm);
    color: var(--notes-muted);
    text-align: center;
  }

  .notes-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, #dc2626 12%, transparent);
    color: #b91c1c;
    font-size: var(--font-size-sm);
  }

  .notes-link-button {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: var(--font-size-sm);
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
  }

  .notes-more {
    align-self: center;
    padding: 6px 14px;
    border: 1px dashed var(--notes-line);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--notes-muted);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }

  @media (hover: none) {
    .notes-item-actions {
      opacity: 1;
    }
  }

  :global([data-theme='dark']) .notes-item {
    background: rgb(var(--card-bg-rgb, 15 23 42) / calc(var(--card-bg-opacity, 0.4) * 0.7));
  }

  :global([data-theme='dark']) .notes-item-edit {
    background: rgb(2 6 23 / 0.42);
  }

  :global([data-theme='dark']) .notes-error {
    color: #fca5a5;
  }

  :global([data-theme='dark']) .notes-group-label {
    background: linear-gradient(to bottom, rgb(15 23 42 / 0.86), transparent);
  }

  :global([data-theme='dark']) .notes-board--page .notes-composer {
    background: rgb(var(--card-bg-rgb, 15 23 42) / max(0.86, var(--card-bg-opacity, 0.4)));
    box-shadow: 0 -10px 24px rgba(0, 0, 0, 0.3);
  }
</style>
