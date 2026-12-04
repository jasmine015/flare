// 便签的前端逻辑：排序、置顶分段、时间格式化、草稿暂存。
//
// 这些全是纯函数（草稿读写除了 storage 之外无副作用），抽屉和 /notes 页共用，
// 单测也直接打这里，不需要渲染组件。

import type { Note } from '../../shared/types'

export const NOTE_DRAFT_STORAGE_KEY = 'cf-navs.notes.draft'

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function isPinned(note: Pick<Note, 'pinned'>): boolean {
  return note.pinned === 1 || (note.pinned as unknown) === true
}

/**
 * 置顶优先，其次按手动 sort，最后用 updated_at / id 兜底。
 * 与后端 ORDER BY 完全一致，所以本地插入、拖动后的顺序不会和服务端打架。
 */
export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => (
    Number(isPinned(b)) - Number(isPinned(a)) ||
    (a.sort ?? 0) - (b.sort ?? 0) ||
    b.updated_at - a.updated_at ||
    b.id - a.id
  ))
}

/** 新增或替换一条便签，返回重新排好序的新数组。 */
export function upsertNote(notes: Note[], next: Note): Note[] {
  const rest = notes.filter((note) => note.id !== next.id)
  return sortNotes([next, ...rest])
}

export function removeNote(notes: Note[], id: number): Note[] {
  return notes.filter((note) => note.id !== id)
}

/**
 * 拆成「置顶」「普通」两段。拖拽只在段内生效（两段的容器 group 名不同），
 * 所以渲染和排序都用这两个数组。
 */
export function splitByPin(notes: Note[]): { pinned: Note[]; regular: Note[] } {
  const sorted = sortNotes(notes)
  return {
    pinned: sorted.filter(isPinned),
    regular: sorted.filter((note) => !isPinned(note)),
  }
}

/** 拖动后把新顺序写回本地 sort，保持与服务端一致。 */
export function applyOrder(notes: Note[], orderedIds: number[]): Note[] {
  const positions = new Map(orderedIds.map((id, index) => [id, index]))
  return sortNotes(notes.map((note) => (
    positions.has(note.id) ? { ...note, sort: positions.get(note.id) } : note
  )))
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** 卡片左上角的时间：M月D日 HH:mm，跨年补年份。 */
export function formatNoteDateTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const day = `${date.getMonth() + 1}月${date.getDate()}日`
  return date.getFullYear() === new Date(now).getFullYear()
    ? `${day} ${time}`
    : `${date.getFullYear()}年${day} ${time}`
}

export function readNoteDraft(storage?: Storage | null): string {
  const target = resolveStorage(storage)
  if (!target) return ''
  try {
    return target.getItem(NOTE_DRAFT_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function writeNoteDraft(value: string, storage?: Storage | null): void {
  const target = resolveStorage(storage)
  if (!target) return
  try {
    if (value.length === 0) {
      target.removeItem(NOTE_DRAFT_STORAGE_KEY)
      return
    }
    target.setItem(NOTE_DRAFT_STORAGE_KEY, value)
  } catch {
    // 隐私模式 / 配额满：草稿存不下不该让输入框用不了。
  }
}

export function clearNoteDraft(storage?: Storage | null): void {
  writeNoteDraft('', storage)
}
