// 便签 CRUD、搜索分页与导入还原。
//
// 单用户、无 user_id：本站的鉴权粒度就是「登录 / 未登录」，
// 所以这里所有语句都不带 owner 条件。

import type { Note } from '../../../shared/types'
import { NOTE_LIST_LIMIT, NOTE_LIST_LIMIT_MAX, escapeLikePattern } from '../../../shared/notes'
import { withSchemaRetry } from './schema'

const NOTE_COLUMNS = 'id, content, pinned, color, tags, created_at, updated_at'

// 列顺序与 idx_notes_pinned_updated 一致；id 兜底保证同一毫秒内写入的条目顺序稳定。
const NOTE_ORDER_BY = 'pinned DESC, updated_at DESC, id DESC'

// D1 单条预处理语句最多绑定 100 个参数，便签导入每行 7 个 → 最多 14 行。
const NOTE_IMPORT_CHUNK_SIZE = 14

export interface NoteListOptions {
  q?: string | null
  limit?: number
  offset?: number
}

export interface NoteListResult {
  notes: Note[]
  total: number
}

function normalizeLimit(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return NOTE_LIST_LIMIT
  return Math.min(Math.floor(value), NOTE_LIST_LIMIT_MAX)
}

function normalizeOffset(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

export async function listNotes(db: D1Database, options: NoteListOptions = {}): Promise<NoteListResult> {
  return await withSchemaRetry(db, async () => {
    const keyword = options.q?.trim() ?? ''
    const limit = normalizeLimit(options.limit)
    const offset = normalizeOffset(options.offset)
    const where = keyword ? "WHERE content LIKE ? ESCAPE '\\'" : ''
    const filterParams: unknown[] = keyword ? [`%${escapeLikePattern(keyword)}%`] : []

    const results = await db.batch([
      db
        .prepare(`SELECT ${NOTE_COLUMNS} FROM notes ${where} ORDER BY ${NOTE_ORDER_BY} LIMIT ? OFFSET ?`)
        .bind(...filterParams, limit, offset),
      db.prepare(`SELECT COUNT(*) AS total FROM notes ${where}`).bind(...filterParams),
    ])

    const notes = (results[0]?.results ?? []) as Note[]
    const totalRow = results[1]?.results?.[0] as { total?: number } | undefined
    return { notes, total: Number(totalRow?.total ?? 0) }
  })
}

export async function createNote(db: D1Database, content: string, pinned = false): Promise<Note | null> {
  const now = Date.now()
  return await withSchemaRetry(db, async () => (
    await db
      .prepare(`INSERT INTO notes (content, pinned, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING ${NOTE_COLUMNS}`)
      .bind(content, pinned ? 1 : 0, now, now)
      .first<Note>()
  ))
}

export interface NoteUpdatePatch {
  content?: string
  pinned?: boolean
}

export async function updateNote(db: D1Database, id: number, patch: NoteUpdatePatch): Promise<Note | null> {
  const assignments: string[] = []
  const params: unknown[] = []

  if (patch.content !== undefined) {
    assignments.push('content = ?')
    params.push(patch.content)
  }
  if (patch.pinned !== undefined) {
    assignments.push('pinned = ?')
    params.push(patch.pinned ? 1 : 0)
  }
  // 只有置顶状态时也要刷新 updated_at：用户看到的是「最近改动」，
  // 置顶本身就是一次有意义的改动。
  assignments.push('updated_at = ?')
  params.push(Date.now())
  params.push(id)

  return await withSchemaRetry(db, async () => (
    await db
      .prepare(`UPDATE notes SET ${assignments.join(', ')} WHERE id = ? RETURNING ${NOTE_COLUMNS}`)
      .bind(...params)
      .first<Note>()
  ))
}

export async function deleteNote(db: D1Database, id: number): Promise<boolean> {
  const res = await withSchemaRetry(db, async () => (
    await db.prepare('DELETE FROM notes WHERE id = ?').bind(id).run()
  ))
  return (res.meta.changes ?? 0) > 0
}

/** 覆盖式导入：清空后按备份里的 id 重建，返回写入条数。 */
export async function replaceNotes(db: D1Database, notes: Note[]): Promise<number> {
  await withSchemaRetry(db, async () => {
    const stmts: D1PreparedStatement[] = [db.prepare('DELETE FROM notes')]
    for (const chunk of chunkNotes(notes)) {
      stmts.push(noteInsertStatement(db, chunk))
    }
    await db.batch(stmts)
  })
  return notes.length
}

/**
 * 追加式导入：按「创建时间 + 内容」去重，只补备份里多出来的部分。
 * 用内容而不是 id 判断重复，是因为同一个备份文件可能被导入到另一台实例，
 * id 在那台机器上可能已经属于别的便签。
 */
export async function appendNotes(db: D1Database, notes: Note[]): Promise<number> {
  const inserted = await withSchemaRetry(db, async () => {
    const { results } = await db.prepare('SELECT content, created_at FROM notes').all<{ content: string; created_at: number }>()
    const existing = new Set((results ?? []).map((row) => noteKey(row.content, row.created_at)))
    const fresh = notes.filter((note) => !existing.has(noteKey(note.content, note.created_at)))
    if (fresh.length === 0) return 0

    const stmts: D1PreparedStatement[] = chunkNotes(fresh).map((chunk) => noteInsertStatement(db, chunk))
    await db.batch(stmts)
    return fresh.length
  })
  return inserted
}

function noteKey(content: string, createdAt: number): string {
  return `${createdAt}\u0000${content}`
}

function chunkNotes(notes: Note[]): Note[][] {
  const chunks: Note[][] = []
  for (let index = 0; index < notes.length; index += NOTE_IMPORT_CHUNK_SIZE) {
    chunks.push(notes.slice(index, index + NOTE_IMPORT_CHUNK_SIZE))
  }
  return chunks
}

function noteInsertStatement(db: D1Database, chunk: Note[]): D1PreparedStatement {
  const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')
  return db
    .prepare(`INSERT INTO notes (id, content, pinned, color, tags, created_at, updated_at) VALUES ${placeholders}`)
    .bind(...chunk.flatMap((note) => [
      note.id,
      note.content,
      note.pinned ? 1 : 0,
      note.color ?? null,
      note.tags ?? null,
      note.created_at,
      note.updated_at,
    ]))
}
