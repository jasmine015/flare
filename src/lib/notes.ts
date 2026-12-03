// 便签的前端逻辑：排序、按日分组、时间格式化、草稿暂存。
//
// 这些全是纯函数（草稿读写除了 storage 之外无副作用），抽屉和 /notes 页共用，
// 单测也直接打这里，不需要渲染组件。

import type { Note } from '../../shared/types'

export const NOTE_DRAFT_STORAGE_KEY = 'cf-navs.notes.draft'

export const PINNED_GROUP_KEY = 'pinned'
export const PINNED_GROUP_LABEL = '置顶'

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
 * 置顶优先，其次按最近改动倒序，id 兜底。
 * 与后端 ORDER BY 完全一致，所以本地插入/更新后的顺序不会和服务端返回的顺序打架。
 */
export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => (
    Number(isPinned(b)) - Number(isPinned(a)) ||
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

export interface NoteGroup {
  key: string
  label: string
  notes: Note[]
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 今天 / 昨天 / 12-02（跨年时补年份）。 */
export function formatNoteDayLabel(timestamp: number, now = Date.now()): string {
  const today = startOfDay(now)
  const day = startOfDay(timestamp)
  const diffDays = Math.round((today - day) / 86_400_000)

  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'

  const date = new Date(timestamp)
  const shortLabel = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return date.getFullYear() === new Date(now).getFullYear()
    ? shortLabel
    : `${date.getFullYear()}-${shortLabel}`
}

/** 时间流右侧的简短时间：今天只显示时分，更早的补上日期。 */
export function formatNoteTimestamp(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const label = formatNoteDayLabel(timestamp, now)
  return label === '今天' ? time : `${label} ${time}`
}

/**
 * 按天分组：置顶条目单独成组放在最前面，其余按 updated_at 倒序切天。
 * 传进来的数组不必有序，内部会先排序。
 */
export function groupNotesByDay(notes: Note[], now = Date.now()): NoteGroup[] {
  const sorted = sortNotes(notes)
  const groups: NoteGroup[] = []
  const pinned = sorted.filter(isPinned)
  if (pinned.length > 0) {
    groups.push({ key: PINNED_GROUP_KEY, label: PINNED_GROUP_LABEL, notes: pinned })
  }

  for (const note of sorted) {
    if (isPinned(note)) continue
    const key = dayKey(note.updated_at)
    const last = groups[groups.length - 1]
    if (last && last.key === key) {
      last.notes.push(note)
      continue
    }
    groups.push({ key, label: formatNoteDayLabel(note.updated_at, now), notes: [note] })
  }

  return groups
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
