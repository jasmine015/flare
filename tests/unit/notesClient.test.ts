import { describe, expect, it } from 'vitest'
import type { Note } from '../../shared/types'
import {
  NOTE_DRAFT_STORAGE_KEY,
  applyOrder,
  clearNoteDraft,
  formatNoteDateTime,
  isPinned,
  readNoteDraft,
  removeNote,
  sortNotes,
  splitByPin,
  upsertNote,
  writeNoteDraft,
} from '../../src/lib/notes'

function createNote(overrides: Partial<Note> & Pick<Note, 'id'>): Note {
  const { id, ...rest } = overrides
  return {
    id,
    content: `note ${id}`,
    pinned: 0,
    color: null,
    tags: null,
    sort: 0,
    created_at: 1_700_000_000_000,
    updated_at: 1_700_000_000_000,
    ...rest,
  }
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key)
    },
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
  }
}

describe('note list helpers', () => {
  it('puts pinned notes first, then follows the manual order', () => {
    const notes = [
      createNote({ id: 1, sort: 2 }),
      createNote({ id: 2, sort: 1 }),
      createNote({ id: 3, sort: 0 }),
      createNote({ id: 4, sort: 9, pinned: 1 }),
    ]

    expect(sortNotes(notes).map((note) => note.id)).toEqual([4, 3, 2, 1])
    expect(isPinned(notes[3])).toBe(true)
    expect(isPinned(notes[0])).toBe(false)
  })

  it('falls back to recent changes when sort values tie', () => {
    const notes = [
      createNote({ id: 1, updated_at: 100 }),
      createNote({ id: 2, updated_at: 300 }),
      createNote({ id: 3, updated_at: 200 }),
    ]

    expect(sortNotes(notes).map((note) => note.id)).toEqual([2, 3, 1])
  })

  it('splits pinned and regular segments for independent dragging', () => {
    const notes = [
      createNote({ id: 1, sort: 0, pinned: 1 }),
      createNote({ id: 2, sort: 1, pinned: 1 }),
      createNote({ id: 3, sort: 0 }),
      createNote({ id: 4, sort: 1 }),
    ]

    const { pinned, regular } = splitByPin(notes)
    expect(pinned.map((note) => note.id)).toEqual([1, 2])
    expect(regular.map((note) => note.id)).toEqual([3, 4])
  })

  it('rewrites local sort values after a drag', () => {
    const notes = [
      createNote({ id: 1, sort: 0 }),
      createNote({ id: 2, sort: 1 }),
      createNote({ id: 3, sort: 2 }),
    ]

    const reordered = applyOrder(notes, [3, 1, 2])
    expect(reordered.map((note) => note.id)).toEqual([3, 1, 2])
    expect(reordered.map((note) => note.sort)).toEqual([0, 1, 2])
  })

  it('keeps local state ordered after upsert and remove', () => {
    const notes = [createNote({ id: 1, sort: 0 }), createNote({ id: 2, sort: 1 })]

    const added = upsertNote(notes, createNote({ id: 3, sort: -1 }))
    expect(added.map((note) => note.id)).toEqual([3, 1, 2])

    expect(removeNote(added, 1).map((note) => note.id)).toEqual([3, 2])
  })

  it('formats the card timestamp as month-day plus time', () => {
    const now = new Date('2026-12-04T20:00:00').getTime()
    const sameYear = new Date('2026-12-04T09:05:00').getTime()
    const lastYear = new Date('2025-11-30T08:00:00').getTime()

    expect(formatNoteDateTime(sameYear, now)).toBe('12月4日 09:05')
    expect(formatNoteDateTime(lastYear, now)).toBe('2025年11月30日 08:00')
  })
})

describe('note draft storage', () => {
  it('persists and clears the unsent draft', () => {
    const storage = createMemoryStorage()

    expect(readNoteDraft(storage)).toBe('')

    writeNoteDraft('还没发出去的内容', storage)
    expect(storage.getItem(NOTE_DRAFT_STORAGE_KEY)).toBe('还没发出去的内容')
    expect(readNoteDraft(storage)).toBe('还没发出去的内容')

    clearNoteDraft(storage)
    expect(readNoteDraft(storage)).toBe('')
  })

  it('degrades quietly when storage is unavailable', () => {
    const failing = {
      ...createMemoryStorage(),
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    } as unknown as Storage

    expect(readNoteDraft(failing)).toBe('')
    expect(() => writeNoteDraft('x', failing)).not.toThrow()
  })
})
