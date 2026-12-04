import { describe, expect, it } from 'vitest'
import type { Note } from '../../shared/types'
import { appendNotes, createNote, deleteNote, listNotes, reorderNotes, replaceNotes, updateNote } from '../../worker/lib/db/notes'
import { validateImportPayload } from '../../worker/lib/importValidation'

type Row = Record<string, unknown>

type FakeHandlers = {
  all?: (sql: string, params: unknown[]) => Row[]
  first?: (sql: string, params: unknown[]) => Row | null
  run?: (sql: string, params: unknown[]) => number
}

function createFakeDb(handlers: FakeHandlers) {
  const statements: Array<{ sql: string; params: unknown[] }> = []

  function prepare(sql: string) {
    const entry = { sql, params: [] as unknown[] }
    statements.push(entry)
    const statement = {
      bind(...params: unknown[]) {
        entry.params = params
        return statement
      },
      async all() {
        return { results: handlers.all?.(sql, entry.params) ?? [], meta: { changes: 0 } }
      },
      async first() {
        return handlers.first?.(sql, entry.params) ?? null
      },
      async run() {
        return { meta: { changes: handlers.run?.(sql, entry.params) ?? 0 } }
      },
    }
    return statement
  }

  const db = {
    prepare,
    async batch(batchStatements: Array<{ all: () => Promise<unknown> }>) {
      return await Promise.all(batchStatements.map((statement) => statement.all()))
    },
  }

  return { db: db as unknown as D1Database, statements }
}

const noteRow: Note = {
  id: 7,
  content: '买牛奶',
  pinned: 1,
  color: null,
  tags: null,
  created_at: 1000,
  updated_at: 2000,
}

describe('notes data access', () => {
  it('lists notes with a wildcard-escaped search and pagination bounds', async () => {
    const { db, statements } = createFakeDb({
      all: (sql) => (sql.includes('COUNT(*)') ? [{ total: 3 }] : [noteRow]),
    })

    const result = await listNotes(db, { q: '100%_a', limit: 10_000, offset: 20 })

    expect(result.notes).toEqual([noteRow])
    expect(result.total).toBe(3)
    expect(statements[0].sql).toContain("LIKE ? ESCAPE '\\'")
    expect(statements[0].params).toEqual(['%100\\%\\_a%', 500, 20])
  })

  it('omits the filter entirely when the keyword is blank', async () => {
    const { db, statements } = createFakeDb({
      all: (sql) => (sql.includes('COUNT(*)') ? [{ total: 0 }] : []),
    })

    await listNotes(db, { q: '   ' })

    expect(statements[1].sql).not.toContain('WHERE')
    expect(statements[1].params).toEqual([])
  })

  it('creates a note with timestamps and pin state', async () => {
    const { db, statements } = createFakeDb({ first: () => noteRow })

    const created = await createNote(db, '买牛奶', true)

    expect(created).toEqual(noteRow)
    expect(statements[0].sql).toContain('INSERT INTO notes')
    expect(statements[0].params[0]).toBe('买牛奶')
    expect(statements[0].params[1]).toBe(1)
    expect(typeof statements[0].params[2]).toBe('number')
  })

  it('only updates the fields that were passed in', async () => {
    const { db, statements } = createFakeDb({ first: () => noteRow })

    await updateNote(db, 7, { pinned: false })

    expect(statements[0].sql).toContain('pinned = ?')
    expect(statements[0].sql).not.toContain('content = ?')
    expect(statements[0].params).toEqual([0, expect.any(Number), 7])
  })

  it('does not touch updated_at when only the color changes', async () => {
    const { db, statements } = createFakeDb({ first: () => noteRow })

    await updateNote(db, 7, { color: 'yellow' })

    expect(statements[0].sql).toContain('color = ?')
    expect(statements[0].sql).not.toContain('updated_at = ?')
    expect(statements[0].params).toEqual(['yellow', 7])
  })

  it('reports whether a delete actually hit a row', async () => {
    const missing = createFakeDb({ run: () => 0 })
    expect(await deleteNote(missing.db, 99)).toBe(false)

    const hit = createFakeDb({ run: () => 1 })
    expect(await deleteNote(hit.db, 7)).toBe(true)
  })

  it('replaces notes wholesale but only appends the ones that are new', async () => {
    const replaceRun = createFakeDb({})
    await replaceNotes(replaceRun.db, [noteRow])

    expect(replaceRun.statements[0].sql).toBe('DELETE FROM notes')
    expect(replaceRun.statements[1].sql).toContain('INSERT INTO notes')
    expect(replaceRun.statements[1].params.slice(0, 3)).toEqual([7, '买牛奶', 1])
  })

  it('skips notes that already exist during a merge import', async () => {
    const { db, statements } = createFakeDb({
      all: (sql) => (sql.startsWith('SELECT content, created_at') ? [{ content: '买牛奶', created_at: 1000 }] : []),
      first: () => ({ max_sort: 4 }),
    })

    const inserted = await appendNotes(db, [noteRow, { ...noteRow, id: 8, content: '交房租', created_at: 3000 }])

    expect(inserted).toBe(1)
    const insert = statements.find((statement) => statement.sql.includes('INSERT INTO notes'))
    // 追加的便签排在现有顺序之后（max sort 4 → 从 5 开始）。
    expect(insert?.params).toEqual([8, '交房租', 1, null, null, 5, 3000, 2000])
  })

  it('rewrites sort values in the submitted order', async () => {
    const { db, statements } = createFakeDb({})

    await reorderNotes(db, [9, 7, 8])

    const updates = statements.filter((statement) => statement.sql.startsWith('UPDATE notes SET sort'))
    expect(updates.map((statement) => statement.params)).toEqual([[0, 9], [1, 7], [2, 8]])
  })
})

describe('notes in backup payloads', () => {
  const base = { categories: [], bookmarks: [] }

  it('accepts notes and normalizes their fields', () => {
    const result = validateImportPayload({
      ...base,
      notes: [{ id: 1, content: '  有空白  ', pinned: true, created_at: 10, updated_at: 20 }],
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.notes).toEqual([{
      id: 1,
      content: '有空白',
      pinned: 1,
      color: null,
      tags: null,
      created_at: 10,
      updated_at: 20,
    }])
  })

  it('leaves notes out of the payload when the backup does not carry any', () => {
    const result = validateImportPayload({ ...base })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.notes).toBeUndefined()
  })

  it('rejects malformed notes instead of silently dropping them', () => {
    const invalid = validateImportPayload({
      ...base,
      notes: [{ id: 1, content: '   ', created_at: 10, updated_at: 20 }],
    })
    expect(invalid.ok).toBe(false)

    const duplicate = validateImportPayload({
      ...base,
      notes: [
        { id: 1, content: 'a', created_at: 10, updated_at: 20 },
        { id: 1, content: 'b', created_at: 11, updated_at: 21 },
      ],
    })
    expect(duplicate.ok).toBe(false)

    const notArray = validateImportPayload({ ...base, notes: 'oops' })
    expect(notArray.ok).toBe(false)
  })
})
