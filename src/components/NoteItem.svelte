<script lang="ts">
  import { tick } from 'svelte'
  import type { Note } from '../../shared/types'
  import { MAX_NOTE_CONTENT_LENGTH } from '../../shared/notes'
  import {
    NOTE_COLOR_OPTIONS,
    formatNoteDateTime,
    isPinned,
    noteColorToken,
    splitNoteLinks,
  } from '../lib/notes'

  export let note: Note
  export let editing = false
  export let pinBusy = false
  export let confirmingDelete = false
  // 触屏管理态：工具与色带常显。只读态下正文不响应「点一下进编辑」，
  // 管理态里正文照常可点进编辑（由 NotesBoard 的 canEdit 把关）。
  export let managing = false

  export let onEdit: () => void
  export let onSave: (content: string) => void
  export let onCancel: () => void
  export let onTogglePin: () => void
  export let onDelete: () => void
  export let onSetColor: (color: string | null) => void

  let value = note.content
  let textarea: HTMLTextAreaElement | null = null
  let wasEditing = false

  $: pinned = isPinned(note)
  $: timestamp = formatNoteDateTime(note.updated_at)
  $: rows = Math.min(10, Math.max(2, value.split('\n').length))
  $: colorToken = noteColorToken(note)
  // 只在非编辑态切分：编辑态展示的是 textarea，算它没意义。
  $: segments = editing ? [] : splitNoteLinks(note.content)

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

  // 点正文进编辑，但点链接要放行给浏览器（否则「看得到点不动」）。
  function handleContentClick(event: MouseEvent): void {
    if ((event.target as HTMLElement | null)?.closest('a')) return
    onEdit()
  }

  function handleContentKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if ((event.target as HTMLElement | null)?.closest('a')) return
    event.preventDefault()
    onEdit()
  }

  function pickColor(token: string): void {
    onSetColor(token === 'default' ? null : token)
  }
</script>

<li
  class="notes-item"
  class:is-pinned={pinned}
  class:is-managing={managing}
  data-sortable-item
  data-sort-id={note.id}
  data-color={colorToken}
>
  <!-- 这一行同时是拖拽手柄：按住日期时间即可上下拖动，按钮本身不触发拖拽。 -->
  <div class="notes-item-head" data-drag-handle>
    <time datetime={new Date(note.updated_at).toISOString()}>{timestamp}</time>

    <div class="notes-item-tools">
      <!-- 色带紧贴置顶/删除左侧，跟着工具条一起显隐：桌面端 hover 才出现，
           触屏常驻。竖条靠在一起，选中的那条打勾。 -->
      <div class="notes-strip" role="group" aria-label="便签底色">
        {#each NOTE_COLOR_OPTIONS as option}
          <button
            type="button"
            class="notes-swatch"
            class:is-active={option.token === colorToken}
            style={`--swatch: var(--notes-swatch-${option.token})`}
            title={option.label}
            aria-label={`底色：${option.label}`}
            aria-pressed={option.token === colorToken}
            on:click={() => pickColor(option.token)}
          >
            {#if option.token === colorToken}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            {/if}
          </button>
        {/each}
      </div>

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
    <div
      class="notes-content"
      role="button"
      tabindex="0"
      aria-label="编辑便签"
      on:click={handleContentClick}
      on:keydown={handleContentKeydown}
    >
      {#each segments as segment}
        {#if segment.type === 'link'}
          <a
            class="notes-url"
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            on:click|stopPropagation
          >{segment.value}</a>
        {:else}{segment.value}{/if}
      {/each}
    </div>
  {/if}

</li>

<style>
  .notes-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 8px 6px;
    border-radius: 10px;
    background: var(--note-bg, var(--notes-fill));
    transition: background var(--transition-fast);
  }

  /* 置顶只用一层极淡的强调色提示；一旦选了底色，底色优先——
     分组已经把置顶段和普通段分开了，没必要双重标记。 */
  .notes-item.is-pinned {
    background: var(--note-bg, var(--notes-accent-soft));
  }

  .notes-item[data-color='yellow'] {
    --note-bg: var(--notes-tint-yellow);
  }
  .notes-item[data-color='green'] {
    --note-bg: var(--notes-tint-green);
  }
  .notes-item[data-color='blue'] {
    --note-bg: var(--notes-tint-blue);
  }
  .notes-item[data-color='pink'] {
    --note-bg: var(--notes-tint-pink);
  }
  .notes-item[data-color='stone'] {
    --note-bg: var(--notes-tint-stone);
  }

  .notes-item[data-color='yellow']:hover {
    --note-bg: var(--notes-tint-yellow-hover);
  }
  .notes-item[data-color='green']:hover {
    --note-bg: var(--notes-tint-green-hover);
  }
  .notes-item[data-color='blue']:hover {
    --note-bg: var(--notes-tint-blue-hover);
  }
  .notes-item[data-color='pink']:hover {
    --note-bg: var(--notes-tint-pink-hover);
  }
  .notes-item[data-color='stone']:hover {
    --note-bg: var(--notes-tint-stone-hover);
  }

  .notes-item[data-color='default']:hover {
    background: var(--notes-fill-hover);
  }

  .notes-item.is-pinned[data-color='default']:hover {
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
    align-items: center;
    gap: 2px;
    opacity: 0;
    transition: opacity var(--transition-fast);
  }

  .notes-item:focus-within .notes-item-tools {
    opacity: 1;
  }

  /* 只在真能 hover 的设备上做悬停显示：触屏浏览器会把 :hover 粘住，
     点一下卡片工具就挂着不走，反而更像“每张卡都带色带”的旧样子。 */
  @media (hover: hover) and (pointer: fine) {
    .notes-item:hover .notes-item-tools {
      opacity: 1;
    }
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
    margin: 0;
    font-size: 13px;
    line-height: 1.65;
    text-align: left;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    cursor: text;
  }

  /* 链接是正文里唯一「可点即跳」的东西，所以给一点颜色 + 下划线，
     让它在视觉上就区别于旁边的文字。 */
  .notes-url {
    color: var(--notes-accent-text);
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .notes-url:hover {
    text-decoration-thickness: 2px;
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

  /* 色带：6 条 9×14 的竖条紧挨着，拼成一条分段色带。
     放在置顶/删除左侧，共用工具条的显隐，不额外占一行高度。
     靠在一起但保留 1px 分隔线，否则「默认」和「灰蓝」两块会糊成一片。 */
  .notes-strip {
    display: flex;
    align-items: stretch;
    height: 18px;
    margin-right: 4px;
    border-radius: 4px;
    overflow: hidden;
    background: var(--notes-hairline);
  }

  .notes-swatch {
    width: 15px;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: var(--swatch);
    cursor: pointer;
    opacity: 0.82;
    transition: opacity var(--transition-fast), filter var(--transition-fast);
  }

  .notes-swatch + .notes-swatch {
    box-shadow: inset 1px 0 0 rgb(255 255 255 / 0.35);
  }

  .notes-swatch:hover {
    opacity: 1;
    filter: brightness(1.06);
  }

  /* 暗色下的色块本来就深，1.06 的提亮看不出来，单独加大一档。 */
  :global([data-theme='dark']) .notes-swatch:hover {
    filter: brightness(1.24);
  }

  .notes-swatch.is-active {
    opacity: 1;
  }

  .notes-swatch svg {
    width: 9px;
    height: 9px;
    fill: none;
    stroke: var(--notes-text);
    stroke-width: 3.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.75;
    pointer-events: none;
  }

  .notes-swatch:focus-visible {
    outline: 2px solid var(--notes-accent);
    outline-offset: -2px;
  }

  /* 触屏管理态：工具与色带常显。之前靠 `@media (hover: none)` 让它们一直显示，
     结果手机上每张卡都挂着一条色带和两个图标，滑动时还容易误触拖拽。 */
  .notes-item.is-managing .notes-item-tools {
    opacity: 1;
  }

  .notes-item.is-managing .notes-content {
    cursor: default;
  }
</style>
