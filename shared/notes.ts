// 便签的共享约束：前后端都用这一份，避免「前端放行、后端拒绝」的错位。

// 纯文本便签，D1 单行上限约 2MB；20000 字符远低于该上限，
// 但足够挡住「粘贴一整本书」把单行写爆的情况。
export const MAX_NOTE_CONTENT_LENGTH = 20000

// 列表默认返回 200 条，前端按这个量级一次拉完；上限 500 防止被当成导出口。
export const NOTE_LIST_LIMIT = 200
export const NOTE_LIST_LIMIT_MAX = 500

// 导入便签的上限。便签是短文本，5 万条已经远超个人使用量级。
export const MAX_IMPORT_NOTES = 50000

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
