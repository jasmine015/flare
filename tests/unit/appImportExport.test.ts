import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminData } from '../../shared/types'

const { getAdminData, addToast, listNotes } = vi.hoisted(() => ({
  getAdminData: vi.fn(),
  addToast: vi.fn(),
  listNotes: vi.fn(),
}))

vi.mock('../../src/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/lib/api')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      admin: { ...actual.api.admin, getData: getAdminData },
      notes: { ...actual.api.notes, list: listNotes },
    },
  }
})

vi.mock('../../src/lib/toast', () => ({
  toastStore: {
    addToast,
    dismissToast: vi.fn(),
    subscribe: vi.fn(),
  },
}))

import { createImportExportState, exportDataToFile } from '../../src/lib/appImportExport'

const remoteData: AdminData = {
  categories: [{ id: 1, parent_id: null, title: 'Fresh category', icon: null, sort: 0, created_at: 1 }],
  bookmarks: [{
    id: 2,
    category_id: 1,
    title: 'Fresh bookmark',
    url: 'https://example.com/fresh',
    icon: null,
    icon_source: null,
    icon_background_color: null,
    icon_blob: null,
    icon_cached: null,
    description: null,
    open_method: 1,
    sort: 0,
    created_at: 2,
  }],
  settings: null,
}

describe('fresh backup export', () => {
  let downloadedJson = ''
  let anchor: { href: string; download: string; click: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    vi.clearAllMocks()
    downloadedJson = ''
    anchor = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
    getAdminData.mockResolvedValue(remoteData)
    // 备份会额外拉一次便签；不 mock 走真实 fetch，会连带出错误提示。
    listNotes.mockResolvedValue({
      notes: [{ id: 5, content: '备份里的便签', pinned: 0, color: null, tags: null, created_at: 5, updated_at: 6 }],
      total: 1,
    })

    vi.stubGlobal('Blob', class {
      constructor(parts: unknown[]) {
        downloadedJson = parts.map(String).join('')
      }
    })
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:test'),
      revokeObjectURL: vi.fn(),
    })
    vi.stubGlobal('document', {
      createElement: vi.fn(() => anchor),
      body: { appendChild: vi.fn() },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('waits for the latest admin API data before downloading', async () => {
    let resolveRemote: ((data: AdminData) => void) | undefined
    getAdminData.mockReturnValue(new Promise<AdminData>((resolve) => {
      resolveRemote = resolve
    }))

    const state = createImportExportState()
    const exportPromise = exportDataToFile(state, {
      categoryIds: new Set([1]),
      includeSettings: false,
    })

    await Promise.resolve()
    expect(anchor.click).not.toHaveBeenCalled()
    expect(getAdminData).toHaveBeenCalledOnce()

    resolveRemote?.(remoteData)
    await exportPromise

    const payload = JSON.parse(downloadedJson) as AdminData & { settings: null; notes?: Array<{ content: string }> }
    expect(payload.categories[0].title).toBe('Fresh category')
    expect(payload.bookmarks[0].title).toBe('Fresh bookmark')
    expect(payload.settings).toBeNull()
    expect(payload.notes?.map((note) => note.content)).toEqual(['备份里的便签'])
    expect(state.exporting).toBe(false)
    expect(addToast).toHaveBeenCalledOnce()
  })

  it('surfaces a fresh-data request failure without downloading', async () => {
    getAdminData.mockRejectedValue(new Error('fresh request failed'))

    const state = createImportExportState()
    await exportDataToFile(state, { categoryIds: new Set([1]), includeSettings: true })

    expect(state.backupError).toBe('fresh request failed')
    expect(anchor.click).not.toHaveBeenCalled()
    expect(state.exporting).toBe(false)
  })
})
