import { describe, expect, it } from 'vitest'
import type { Note } from '../../shared/types'
import {
  NOTE_DRAFT_STORAGE_KEY,
  PINNED_GROUP_KEY,
  clearNoteDraft,
  formatNoteDayLabel,
  formatNoteTimestamp,
  groupNotesByDay,
  isPinned,
  readNoteDraft,
  removeNote,
  sortNotes,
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
  it('sorts pinned notes first, then by most recent change', () => {
    const notes = [
      createNote({ id: 1, updated_at: 300 }),
      createNote({ id: 2, updated_at: 100, pinned: 1 }),
      createNote({ id: 3, updated_at: 500 }),
    ]

    expect(sortNotes(notes).map((note) => note.id)).toEqual([2, 3, 1])
    expect(isPinned(notes[1])).toBe(true)
    expect(isPinned(notes[0])).toBe(false)
  })

  it('keeps local state ordered after upsert and remove', () => {
    const notes = [createNote({ id: 1, updated_at: 100 }), createNote({ id: 2, updated_at: 300 })]

    const added = upsertNote(notes, createNote({ id: 3, updated_at: 200 }))
    expect(added.map((note) => note.id)).toEqual([2, 3, 1])

    const updated = upsertNote(added, createNote({ id: 1, updated_at: 400 }))
    expect(updated.map((note) => note.id)).toEqual([1, 2, 3])

    expect(removeNote(updated, 2).map((note) => note.id)).toEqual([1, 3])
  })

  it('groups pinned notes separately and buckets the rest by day', () => {
    const now = new Date('2026-12-03T20:00:00').getTime()
    const notes = [
      createNote({ id: 1, updated_at: new Date('2026-12-03T09:00:00').getTime() }),
      createNote({ id: 2, updated_at: new Date('2026-12-02T22:00:00').getTime() }),
      createNote({ id: 3, updated_at: new Date('2026-12-02T08:00:00').getTime() }),
      createNote({ id: 4, updated_at: new Date('2026-11-28T08:00:00').getTime() }),
      createNote({ id: 5, updated_at: new Date('2025-11-30T08:00:00').getTime(), pinned: 1 }),
    ]

    const groups = groupNotesByDay(notes, now)

    expect(groups.map((group) => group.label)).toEqual(['置顶', '今天', '昨天', '11-28'])
    expect(groups[0].key).toBe(PINNED_GROUP_KEY)
    expect(groups[0].notes.map((note) => note.id)).toEqual([5])
    expect(groups[1].notes.map((note) => note.id)).toEqual([1])
    expect(groups[2].notes.map((note) => note.id)).toEqual([2, 3])
    expect(groups[3].notes.map((note) => note.id)).toEqual([4])
  })

  it('formats day labels and timestamps for the timeline', () => {
    const now = new Date('2026-12-03T20:00:00').getTime()
    const today = new Date('2026-12-03T09:05:00').getTime()
    const yesterday = new Date('2026-12-02T22:00:00').getTime()
    const lastYear = new Date('2025-11-30T08:00:00').getTime()

    expect(formatNoteDayLabel(today, now)).toBe('今天')
    expect(formatNoteDayLabel(yesterday, now)).toBe('昨天')
    expect(formatNoteDayLabel(lastYear, now)).toBe('2025-11-30')
    expect(formatNoteTimestamp(today, now)).toBe('09:05')
    expect(formatNoteTimestamp(yesterday, now)).toBe('昨天 22:00')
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
