import { Hono } from 'hono'
import { ErrCode, type NotePinReq, type NoteUpdateReq, type NoteUpsertReq, type SortReq } from '../../shared/types'
import { NOTE_LIST_LIMIT_MAX, normalizeNoteContent, parseNoteColor } from '../../shared/notes'
import { createNote, deleteNote, listNotes, reorderNotes, updateNote } from '../lib/db'
import { fail, ok } from '../lib/response'
import { badRequest, parseId, parseSortIds, readJson } from '../lib/routeHelpers'
import type { HonoEnv } from '../types'

export const notesRoutes = new Hono<HonoEnv>()

// 分页参数从 query 里来，非法值退回默认值而不是报错：
// 便签页在地址栏里手改参数不该得到一屏错误提示。
function parseCountParam(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return Math.min(Math.floor(parsed), max)
}

function parseOffsetParam(value: string | undefined): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return 0
  return Math.floor(parsed)
}

notesRoutes.get('/', async (c) => {
  try {
    const result = await listNotes(c.env.DB, {
      q: c.req.query('q') ?? null,
      limit: parseCountParam(c.req.query('limit'), 200, NOTE_LIST_LIMIT_MAX),
      offset: parseOffsetParam(c.req.query('offset')),
    })
    return c.json(ok(result))
  } catch {
    return c.json(fail(ErrCode.SERVER_ERROR, 'failed to list notes'))
  }
})

notesRoutes.post('/', async (c) => {
  const body = await readJson<NoteUpsertReq>(c)
  const content = normalizeNoteContent(body?.content)
  if (content === null) return badRequest(c, 'invalid note content')

  try {
    const note = await createNote(c.env.DB, content, body?.pinned === true)
    if (!note) return c.json(fail(ErrCode.SERVER_ERROR, 'failed to create note'))
    return c.json(ok(note))
  } catch {
    return c.json(fail(ErrCode.SERVER_ERROR, 'failed to create note'))
  }
})

notesRoutes.post('/sort', async (c) => {
  const body = await readJson<SortReq>(c)
  const ids = parseSortIds(body?.ids)
  if (!ids) return badRequest(c, 'invalid sort payload')

  try {
    await reorderNotes(c.env.DB, ids)
    return c.json(ok(null))
  } catch {
    return c.json(fail(ErrCode.SERVER_ERROR, 'failed to sort notes'))
  }
})

notesRoutes.put('/:id', async (c) => {
  const id = parseId(c)
  if (id == null) return badRequest(c, 'invalid note id')

  const body = await readJson<NoteUpdateReq>(c)
  if (!body || typeof body !== 'object') return badRequest(c, 'invalid note payload')

  // 只改传上来的字段：正文为空字符串视为「清空正文」，这是不合法的，
  // 与新建保持同一套规则；undefined 才表示「不动正文」。
  const hasContent = body.content !== undefined
  const content = hasContent ? normalizeNoteContent(body.content) : null
  if (hasContent && content === null) return badRequest(c, 'invalid note content')

  const hasColor = body.color !== undefined
  let color: string | null = null
  if (hasColor) {
    const parsed = parseNoteColor(body.color)
    if (!parsed.ok) return badRequest(c, 'invalid note color')
    color = parsed.value
  }

  if (!hasContent && body.pinned === undefined && !hasColor) return badRequest(c, 'nothing to update')

  try {
    const note = await updateNote(c.env.DB, id, {
      ...(hasContent ? { content: content as string } : {}),
      ...(body.pinned === undefined ? {} : { pinned: body.pinned === true }),
      ...(hasColor ? { color } : {}),
    })
    if (!note) return c.json(fail(ErrCode.NOT_FOUND, 'note not found'))
    return c.json(ok(note))
  } catch {
    return c.json(fail(ErrCode.SERVER_ERROR, 'failed to update note'))
  }
})

notesRoutes.post('/:id/pin', async (c) => {
  const id = parseId(c)
  if (id == null) return badRequest(c, 'invalid note id')

  const body = await readJson<NotePinReq>(c)
  if (!body || typeof body.pinned !== 'boolean') return badRequest(c, 'invalid pin payload')

  try {
    const note = await updateNote(c.env.DB, id, { pinned: body.pinned })
    if (!note) return c.json(fail(ErrCode.NOT_FOUND, 'note not found'))
    return c.json(ok(note))
  } catch {
    return c.json(fail(ErrCode.SERVER_ERROR, 'failed to pin note'))
  }
})

notesRoutes.delete('/:id', async (c) => {
  const id = parseId(c)
  if (id == null) return badRequest(c, 'invalid note id')

  try {
    const deleted = await deleteNote(c.env.DB, id)
    if (!deleted) return c.json(fail(ErrCode.NOT_FOUND, 'note not found'))
    return c.json(ok(null))
  } catch {
    return c.json(fail(ErrCode.SERVER_ERROR, 'failed to delete note'))
  }
})

export default notesRoutes
