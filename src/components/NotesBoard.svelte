<script lang="ts">
  import { onDestroy, tick } from 'svelte'
  import type { Note } from '../../shared/types'
  import { MAX_NOTE_CONTENT_LENGTH, NOTE_LIST_LIMIT } from '../../shared/notes'
  import { api, getErrorMessage, isUnauthorizedError } from '../lib/api'
  import {
    applyOrder,
    clearNoteDraft,
    isPinned,
    readNoteDraft,
    removeNote,
    sortNotes,
    splitByPin,
    upsertNote,
    writeNoteDraft,
  } from '../lib/notes'
  import { touchUi } from '../lib/pointer'
  import { sortableList } from '../lib/sortableList'
  import { toastStore } from '../lib/toast'
  import NoteItem from './NoteItem.svelte'
  import './notesTheme.css'

  const DELETE_CONFIRM_WINDOW_MS = 4000

  export let variant: 'drawer' | 'page' = 'drawer'
  export let isAuthenticated = false
  export let onRequestLogin: (() => void) | undefined = undefined
  // 触屏上的「管理态」：由抽屉/独立页的铅笔键控制。
  // 关闭时不给拖拽、不露色带与置顶/删除，滑动列表绝不会误排序。
  export let manageMode = false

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
  let savingEditId: number | null = null

  let pinningId: number | null = null
  let pendingDeleteId: number | null = null
  let pendingDeleteTimer: ReturnType<typeof setTimeout> | null = null

  $: ordered = sortNotes(notes)
  $: segments = splitByPin(ordered)
  $: hasMore = notes.length < total
  // 桌面端始终可拖；触屏要先进管理态。
  $: sortEnabled = !$touchUi || manageMode
  // 触屏默认「只读」：点正文不改字，所有编辑能力都等点了编辑键才开放。
  // 桌面（精细指针）不受影响，仍是点一下就能改。
  $: canEdit = !$touchUi || manageMode
  // 进管理态时退出正在进行的正文编辑，避免拖拽与输入框抢焦点。
  // 必须只在「管理态由关变开」的那一刻清一次：如果写成
  // `$: if (manageMode && editingId !== null) editingId = null`，
  // 那么管理态里点正文刚把 editingId 设上，这条语句就会被重新触发
  // 并立刻把它清掉——表现为「点了编辑键仍点不进编辑」。
  let manageModePrev = manageMode
  $: if (manageMode !== manageModePrev) {
    manageModePrev = manageMode
    if (manageMode) editingId = null
  }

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
    // 触屏在只读态下点正文不进入编辑：要么先点右上角编辑键，要么在桌面点。
    if (!canEdit) return
    editingId = note.id
  }

  function cancelEdit(): void {
    editingId = null
  }

  async function saveEdit(note: Note, rawContent: string): Promise<void> {
    if (editingId !== note.id) return
    const content = rawContent.trim()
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

  async function togglePin(note: Note): Promise<void> {
    if (pinningId !== null) return
    const nextPinned = !isPinned(note)
    pinningId = note.id
    const previous = notes
    // 置顶后排到该段最前：取目标段当前最小 sort 再减一，与新建逻辑一致。
    const segment = nextPinned ? segments.pinned : segments.regular
    const nextSort = segment.length > 0 ? (segment[0].sort ?? 0) - 1 : 0
    notes = sortNotes(notes.map((item) => (
      item.id === note.id ? { ...item, pinned: nextPinned ? 1 : 0, sort: nextSort } : item
    )))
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

  async function setColor(note: Note, nextColor: string | null): Promise<void> {
    const current = note.color ?? null
    if (current === nextColor) return

    const previous = notes
    // 换底色不动 updated_at：它只是外观偏好，不该把旧便签顶成今天。
    notes = notes.map((item) => (item.id === note.id ? { ...item, color: nextColor } : item))
    try {
      const updated = await api.notes.update(note.id, { color: nextColor })
      notes = upsertNote(notes, updated)
    } catch (error) {
      notes = previous
      toastStore.addToast(getErrorMessage(error), 'error')
    }
  }

  // 删除不可逆（方案 A），所以第一下只把叉变成红色确认态，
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
    } catch (error) {
      notes = previous
      total += 1
      toastStore.addToast(getErrorMessage(error), 'error')
    }
  }

  // 拖拽只在本段内生效；提交时把另一段接在后面，得到完整的全局顺序。
  function handleSort(kind: 'pinned' | 'regular', orderedIds: Array<string | number>): void {
    const ids = orderedIds.map(Number)
    const pinnedIds = segments.pinned.map((note) => note.id)
    const regularIds = segments.regular.map((note) => note.id)
    const nextIds = kind === 'pinned' ? [...ids, ...regularIds] : [...pinnedIds, ...ids]
    void persistOrder(nextIds)
  }

  async function persistOrder(orderedIds: number[]): Promise<void> {
    const previous = notes
    notes = applyOrder(notes, orderedIds)
    try {
      await api.notes.sort(orderedIds)
    } catch (error) {
      notes = previous
      toastStore.addToast(getErrorMessage(error), 'error')
    }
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
        rows={2}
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
      {#if segments.pinned.length > 0}
        <ul
          class="notes-list"
          data-notes-segment="pinned"
          use:sortableList={{
            enabled: sortEnabled,
            handle: '[data-drag-handle]',
            filter: '.notes-tool, .notes-swatch',
            group: 'notes-pinned',
            onSort: (ids) => handleSort('pinned', ids),
          }}
        >
          {#each segments.pinned as note (note.id)}
            <NoteItem
              {note}
              editing={editingId === note.id}
              pinBusy={pinningId === note.id}
              confirmingDelete={pendingDeleteId === note.id}
              onEdit={() => startEdit(note)}
              onSave={(content) => void saveEdit(note, content)}
              onCancel={cancelEdit}
              onTogglePin={() => void togglePin(note)}
              onDelete={() => requestDelete(note)}
              onSetColor={(color) => void setColor(note, color)}
              managing={manageMode}
            />
          {/each}
        </ul>
      {/if}

      {#if segments.regular.length > 0}
        <ul
          class="notes-list"
          data-notes-segment="regular"
          use:sortableList={{
            enabled: sortEnabled,
            handle: '[data-drag-handle]',
            filter: '.notes-tool, .notes-swatch',
            group: 'notes-regular',
            onSort: (ids) => handleSort('regular', ids),
          }}
        >
          {#each segments.regular as note (note.id)}
            <NoteItem
              {note}
              editing={editingId === note.id}
              pinBusy={pinningId === note.id}
              confirmingDelete={pendingDeleteId === note.id}
              onEdit={() => startEdit(note)}
              onSave={(content) => void saveEdit(note, content)}
              onCancel={cancelEdit}
              onTogglePin={() => void togglePin(note)}
              onDelete={() => requestDelete(note)}
              onSetColor={(color) => void setColor(note, color)}
              managing={manageMode}
            />
          {/each}
        </ul>
      {/if}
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
    gap: 8px;
    color: var(--notes-text);
  }

  .notes-board--page {
    gap: 10px;
    max-width: 680px;
    margin: 0 auto;
  }

  /* /notes 页与抽屉同一套顺序：输入框在最上面，跟着列表一起滚走（不吸顶）。
     滚动由外层 .notes-page-body 负责，这里只排内容。 */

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

  .notes-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* 拖拽中的占位：留一个浅色空洞，方便判断会落到哪一格。 */
  .notes-list :global(.sortable-ghost) {
    background: var(--notes-fill-hover);
    opacity: 0.55;
  }

  .notes-list :global(.sortable-chosen) {
    cursor: grabbing;
  }

  .notes-list :global(.sortable-drag) {
    opacity: 0.96;
    box-shadow: 0 10px 24px -12px rgba(15, 23, 42, 0.4);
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
</style>
