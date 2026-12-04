// 便签的前端逻辑：排序、置顶分段、时间格式化、草稿暂存。
//
// 这些全是纯函数（草稿读写除了 storage 之外无副作用），抽屉和 /notes 页共用，
// 单测也直接打这里，不需要渲染组件。

import type { Note } from '../../shared/types'
import { NOTE_COLOR_TOKENS } from '../../shared/notes'

export const NOTE_DRAFT_STORAGE_KEY = 'cf-navs.notes.draft'

/** 色点顺序即展示顺序，默认排在第一个（=取消底色）。 */
export const NOTE_COLOR_OPTIONS: Array<{ token: string; label: string }> = [
  { token: 'default', label: '默认' },
  { token: 'yellow', label: '米黄' },
  { token: 'green', label: '浅绿' },
  { token: 'blue', label: '浅蓝' },
  { token: 'pink', label: '浅粉' },
  { token: 'stone', label: '灰蓝' },
]

/** 旧数据 color 可能是 null 或历史脏值，统一收敛到 default。 */
export function noteColorToken(note: Pick<Note, 'color'>): string {
  const value = (note.color ?? '').trim().toLowerCase()
  return (NOTE_COLOR_TOKENS as readonly string[]).includes(value) ? value : 'default'
}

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

// 只认 http / https：`javascript:`、`data:` 这类压根匹配不进来，
// 所以不需要额外的协议黑名单（也就不存在漏一个就中招的问题）。
const NOTE_URL_PATTERN = /https?:\/\/[^\s<>"'`\u3000]+/gi

// 中文里链接后面常直接跟标点，句号不算 URL 的一部分。
const NOTE_URL_TRAILING_CHARS = `.,;:!?'"。，；：！？、…）】》」』`

export type NoteSegment =
  | { type: 'text'; value: string }
  | { type: 'link'; value: string; href: string }

/** 去掉句末标点；但括号要成对，`https://x.com/a_(b)` 的右括号得留着。 */
function trimUrlTail(url: string): string {
  let result = url
  while (result.length > 0) {
    const last = result[result.length - 1]
    if (last === ')') {
      const open = (result.match(/\(/g) ?? []).length
      const close = (result.match(/\)/g) ?? []).length
      if (close <= open) break
      result = result.slice(0, -1)
      continue
    }
    if (NOTE_URL_TRAILING_CHARS.includes(last)) {
      result = result.slice(0, -1)
      continue
    }
    break
  }
  return result
}

/**
 * 把正文切成「文字 / 链接」片段，交给模板逐段渲染。
 * 不用 innerHTML，所以正文里的 HTML 永远只是文字。
 */
export function splitNoteLinks(content: string): NoteSegment[] {
  const segments: NoteSegment[] = []
  let cursor = 0
  NOTE_URL_PATTERN.lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = NOTE_URL_PATTERN.exec(content)) !== null) {
    const url = trimUrlTail(match[0])
    // 只剩个协议（或协议 + 空主机）就别当链接，原样留作文字。
    if (url.replace(/^https?:\/\//i, '').length === 0) continue

    if (match.index > cursor) {
      segments.push({ type: 'text', value: content.slice(cursor, match.index) })
    }
    segments.push({ type: 'link', value: url, href: url })
    cursor = match.index + url.length
    // 被判定成标点吃掉的尾巴，下一轮从那里继续当文字扫。
    NOTE_URL_PATTERN.lastIndex = cursor
  }

  if (cursor < content.length) {
    segments.push({ type: 'text', value: content.slice(cursor) })
  }
  return segments
}
