<script lang="ts">
  import { tick } from 'svelte'
  import type { Note } from '../../shared/types'
  import { MAX_NOTE_CONTENT_LENGTH } from '../../shared/notes'
  import { formatNoteDateTime, isPinned } from '../lib/notes'

  export let note: Note
  export let editing = false
  export let pinBusy = false
  export let confirmingDelete = false

  export let onEdit: () => void
  export let onSave: (content: string) => void
  export let onCancel: () => void
  export let onTogglePin: () => void
  export let onDelete: () => void

  let value = note.content
  let textarea: HTMLTextAreaElement | null = null
  let wasEditing = false

  $: pinned = isPinned(note)
  $: timestamp = formatNoteDateTime(note.updated_at)
  $: rows = Math.min(10, Math.max(2, value.split('\n').length))

  // 进入编辑时同步一次内容并抢焦点；编辑过程中不再覆盖用户正在输入的值。
  $: if (editing && !wasEditing) {
    wasEditing = true
    value = note.content
    void tick().then(() => {
      textarea?.focus()
      textarea?.setSelectionRange(textarea.value.length, textarea.value.length)
    })
  }
  $: if (!editing) wasEditing = false

  function commit(): void {
    onSave(value)
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      commit()
    }
  }
</script>

<li class="notes-item" class:is-pinned={pinned} data-sortable-item data-sort-id={note.id}>
  <!-- 这一行同时是拖拽手柄：按住日期时间即可上下拖动，按钮本身不触发拖拽。 -->
  <div class="notes-item-head" data-drag-handle>
    <time datetime={new Date(note.updated_at).toISOString()}>{timestamp}</time>

    <div class="notes-item-tools">
      <button
        type="button"
        class="notes-tool"
        title={pinned ? '取消置顶' : '置顶'}
        aria-label={pinned ? '取消置顶' : '置顶'}
        disabled={pinBusy}
        on:click={onTogglePin}
      >
        {#if pinned}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M12 19l-5.5-5.5M12 19l5.5-5.5" /></svg>
        {:else}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M12 5l-5.5 5.5M12 5l5.5 5.5" /></svg>
        {/if}
      </button>

      <button
        type="button"
        class="notes-tool"
        class:is-confirming={confirmingDelete}
        title={confirmingDelete ? '再点一次删除' : '删除'}
        aria-label={confirmingDelete ? '再点一次删除' : '删除'}
        on:click={onDelete}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
      </button>
    </div>
  </div>

  {#if editing}
    <textarea
      class="notes-item-edit"
      bind:this={textarea}
      bind:value
      rows={rows}
      maxlength={MAX_NOTE_CONTENT_LENGTH}
      aria-label="编辑便签"
      on:blur={commit}
      on:keydown={handleKeydown}
    ></textarea>
  {:else}
    <button type="button" class="notes-content" on:click={onEdit}>{note.content}</button>
  {/if}
</li>

<style>
  .notes-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 8px 8px;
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
    justify-content: space-between;
    gap: 6px;
    min-height: 18px;
    font-size: 10px;
    color: var(--notes-muted);
    font-variant-numeric: tabular-nums;
    cursor: grab;
    user-select: none;
    touch-action: manipulation;
  }

  .notes-item-head:active {
    cursor: grabbing;
  }

  .notes-item-tools {
    display: flex;
    gap: 2px;
    opacity: 0;
    transition: opacity var(--transition-fast);
  }

  .notes-item:hover .notes-item-tools,
  .notes-item:focus-within .notes-item-tools {
    opacity: 1;
  }

  .notes-tool {
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--notes-muted);
    cursor: pointer;
    transition: color var(--transition-fast), background var(--transition-fast);
  }

  .notes-tool svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .notes-tool:hover:not(:disabled) {
    color: var(--notes-text);
    background: color-mix(in srgb, var(--notes-text) 8%, transparent);
  }

  .notes-tool.is-confirming {
    color: #fff;
    background: var(--notes-danger);
  }

  .notes-tool:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .notes-content {
    display: block;
    width: 100%;
    padding: 0 2px;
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
    margin-top: 2px;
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

  @media (hover: none) {
    .notes-item-tools {
      opacity: 1;
    }
  }
</style>
