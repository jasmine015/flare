// 便签的共享约束：前后端都用这一份，避免「前端放行、后端拒绝」的错位。

// 纯文本便签，D1 单行上限约 2MB；20000 字符远低于该上限，
// 但足够挡住「粘贴一整本书」把单行写爆的情况。
export const MAX_NOTE_CONTENT_LENGTH = 20000

// 列表默认返回 200 条，前端按这个量级一次拉完；上限 500 防止被当成导出口。
export const NOTE_LIST_LIMIT = 200
export const NOTE_LIST_LIMIT_MAX = 500

// 导入便签的上限。便签是短文本，5 万条已经远超个人使用量级。
export const MAX_IMPORT_NOTES = 50000

// 便签可选底色。存的是「令牌」而不是 HEX：暗色模式要换一套明度，
// 存色值就得写迁移，存令牌只改 CSS 一行。
export const NOTE_COLOR_TOKENS = ['default', 'yellow', 'green', 'blue', 'pink', 'stone'] as const
export type NoteColorToken = (typeof NOTE_COLOR_TOKENS)[number]

export type NoteColorParseResult =
  | { ok: true; value: string | null }
  | { ok: false }

/**
 * 解析前端传来的 color：null / 空串表示回到默认底色，非法值拒绝。
 * 返回 undefined 语义（没传）由调用方用 `!== undefined` 自己判断，这里只处理「传了」。
 */
export function parseNoteColor(input: unknown): NoteColorParseResult {
  if (input === null) return { ok: true, value: null }
  if (typeof input !== 'string') return { ok: false }
  const token = input.trim().toLowerCase()
  if (token === '' || token === 'default') return { ok: true, value: null }
  return (NOTE_COLOR_TOKENS as readonly string[]).includes(token)
    ? { ok: true, value: token }
    : { ok: false }
}

/** 去掉首尾空白后校验长度；返回 null 表示这条内容不合法。 */
export function normalizeNoteContent(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const content = input.trim()
  if (content.length === 0) return null
  if (content.length > MAX_NOTE_CONTENT_LENGTH) return null
  return content
}

/**
 * LIKE 的模式转义。用户搜 `100%` 时，`%` 是通配符而不是字面量，
 * 不转义会变成「匹配所有以 100 开头的内容」。
 */
export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (char) => `\\${char}`)
}
