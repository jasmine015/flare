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
  import './notesTheme.css'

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

  let editingId: number | null = null
  let editingContent = ''
  let savingEditId: number | null = null
  let editEl: HTMLTextAreaElement | null = null

  let pinningId: number | null = null
  let pendingDeleteId: number | null = null
  let pendingDeleteTimer: ReturnType<typeof setTimeout> | null = null

  $: groups = groupNotesByDay(sortNotes(notes))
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

  // 删除不可逆（方案 A），所以第一下只把按钮变成「确认删除」，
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

<div class="notes-board notes-surface" class:notes-board--page={variant === 'page'}>
  {#if !isAuthenticated}
    <div class="notes-gate">
      <p class="notes-gate-title">便签是私密的</p>
      <p class="notes-gate-desc">登录管理员账号后才能查看和记录。</p>
      {#if onRequestLogin}
        <button type="button" class="notes-save" on:click={() => onRequestLogin?.()}>去登录</button>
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
        <span class="notes-hint">⌘ / Ctrl + Enter</span>
        <button
          type="button"
          class="notes-save"
          on:click={() => void submit()}
          disabled={saving || draft.trim().length === 0}
        >
          {saving ? '保存中' : '保存'}
        </button>
      </div>
    </div>

    {#if loadError}
      <div class="notes-error">
        <span>{loadError}</span>
        <button type="button" class="notes-link" on:click={() => void load()}>重试</button>
      </div>
    {/if}

    {#if loading && notes.length === 0}
      <p class="notes-empty">正在加载…</p>
    {:else if notes.length === 0}
      <p class="notes-empty">还没有便签。想到什么就先记下来。</p>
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
                  {#if pinned}<span class="notes-pin">置顶</span>{/if}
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

    {#if hasMore}
      <button type="button" class="notes-more" on:click={() => void loadMore()} disabled={loadingMore}>
        {loadingMore ? '加载中…' : `更早的 ${total - notes.length} 条`}
      </button>
    {/if}
  {/if}
</div>

<style>
  .notes-board {
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: var(--notes-text);
  }

  .notes-board--page {
    gap: 12px;
    max-width: 680px;
    min-height: calc(100dvh - 88px);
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
    margin-bottom: max(8px, env(safe-area-inset-bottom));
    background: var(--notes-panel);
    box-shadow: 0 -14px 24px -18px rgba(15, 23, 42, 0.35);
  }

  .notes-gate {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 16px;
    border-radius: 12px;
    background: var(--notes-fill);
  }

  .notes-gate-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }

  .notes-gate-desc {
    margin: 0 0 4px;
    font-size: 12px;
    color: var(--notes-muted);
  }

  /* 输入区：整块浅色填充，无描边。 */
  .notes-composer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 11px 9px;
    border-radius: 12px;
    background: var(--notes-fill);
    transition: background var(--transition-base);
  }

  .notes-composer:focus-within {
    background: var(--notes-fill-hover);
  }

  .notes-composer textarea {
    width: 100%;
    min-height: 2.2rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: 13px;
    line-height: 1.6;
    resize: vertical;
    outline: none;
  }

  .notes-composer textarea::placeholder {
    color: var(--notes-muted);
    opacity: 0.75;
  }

  .notes-composer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .notes-hint {
    font-size: 10px;
    letter-spacing: 0.01em;
    color: var(--notes-muted);
    opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }

  .notes-save {
    padding: 4px 12px;
    border: 0;
    border-radius: 999px;
    background: var(--notes-accent);
    color: #ffffff;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.6;
    cursor: pointer;
    transition: opacity var(--transition-fast);
  }

  .notes-save:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }

  .notes-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .notes-group-label {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0;
    padding: 2px 0 4px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.1em;
    color: var(--notes-muted);
    background: var(--notes-panel);
  }

  .notes-group-label.hidden {
    display: none;
  }

  .notes-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* 便签块：色块与背景区分，不描边。 */
  .notes-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 9px 11px;
    border-radius: 10px;
    background: var(--notes-fill);
    transition: background var(--transition-fast);
  }

  .notes-item:hover {
    background: var(--notes-fill-hover);
  }

  .notes-item.is-pinned {
    background: var(--notes-accent-soft);
  }

  .notes-item-head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 14px;
    font-size: 10px;
    color: var(--notes-muted);
    font-variant-numeric: tabular-nums;
  }

  .notes-pin {
    color: var(--notes-accent-text);
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .notes-content {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: 13px;
    line-height: 1.65;
    text-align: left;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    cursor: text;
  }

  .notes-item-edit {
    width: 100%;
    min-height: 2rem;
    padding: 5px 7px;
    border: 0;
    border-radius: 8px;
    background: var(--notes-panel);
    color: inherit;
    font-size: 13px;
    line-height: 1.65;
    resize: vertical;
    outline: 2px solid var(--notes-accent-soft);
  }

  /* 悬停才露出操作；移动端没有 hover，用 (hover: none) 兜住。 */
  .notes-item-actions {
    display: flex;
    gap: 10px;
    margin-top: 1px;
    opacity: 0;
    transition: opacity var(--transition-fast);
  }

  .notes-item:hover .notes-item-actions,
  .notes-item:focus-within .notes-item-actions {
    opacity: 1;
  }

  .notes-item-actions button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--notes-muted);
    font-size: 10px;
    line-height: 1.6;
    cursor: pointer;
    transition: color var(--transition-fast);
  }

  .notes-item-actions button:hover:not(:disabled) {
    color: var(--notes-text);
  }

  .notes-item-actions button.is-confirming {
    color: var(--notes-danger);
    font-weight: 600;
  }

  .notes-empty {
    margin: 0;
    padding: 20px 2px;
    font-size: 12px;
    color: var(--notes-muted);
    text-align: center;
  }

  .notes-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 8px;
    background: var(--notes-danger-soft);
    color: var(--notes-danger);
    font-size: 11px;
  }

  .notes-link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: 11px;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
  }

  .notes-more {
    align-self: center;
    padding: 4px 10px;
    border: 0;
    border-radius: 999px;
    background: var(--notes-fill);
    color: var(--notes-muted);
    font-size: 10px;
    cursor: pointer;
  }

  @media (hover: none) {
    .notes-item-actions {
      opacity: 1;
    }
  }
</style>
