// schema 迁移（幂等，仅缺列时添加）与旧库缺列时的重试封装

function isRecoverableSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  const normalized = message.toLowerCase()
  return (
    normalized.includes('no such column') ||
    normalized.includes('has no column named') ||
    // 老库在装上便签功能前没有 notes 表，第一次访问要能自愈，
    // 否则线上表现为「接口 500、本地新建的库一切正常」。
    normalized.includes('no such table')
  )
}

export async function withSchemaRetry<T>(db: D1Database, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (!isRecoverableSchemaError(error)) throw error
    await ensureSchema(db, true)
    return await operation()
  }
}

let _schemaChecked = false

export async function ensureSchema(db: D1Database, force = false): Promise<void> {
  if (_schemaChecked && !force) return
  _schemaChecked = true

  // 判断列是否存在，不存在则 ADD COLUMN（D1/SQLite 允许）
  const { results: bookmarkCols } = await db
    .prepare("PRAGMA table_info(bookmarks)")
    .all<{ name: string }>()
  const { results: categoryCols } = await db
    .prepare("PRAGMA table_info(categories)")
    .all<{ name: string }>()

  const bookmarkColNames = new Set((bookmarkCols ?? []).map((c) => c.name))
  const categoryColNames = new Set((categoryCols ?? []).map((c) => c.name))

  const stmts: D1PreparedStatement[] = []
  if (!bookmarkColNames.has("icon_source")) {
    stmts.push(db.prepare("ALTER TABLE bookmarks ADD COLUMN icon_source TEXT"))
  }
  if (!bookmarkColNames.has("icon_blob")) {
    stmts.push(db.prepare("ALTER TABLE bookmarks ADD COLUMN icon_blob TEXT"))
  }
  if (!bookmarkColNames.has("icon_background_color")) {
    stmts.push(db.prepare("ALTER TABLE bookmarks ADD COLUMN icon_background_color TEXT"))
  }
  if (!bookmarkColNames.has("description_mode")) {
    stmts.push(db.prepare("ALTER TABLE bookmarks ADD COLUMN description_mode TEXT"))
  }
  if (!bookmarkColNames.has("is_private")) {
    stmts.push(db.prepare("ALTER TABLE bookmarks ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0"))
  }
  if (!bookmarkColNames.has("click_count")) {
    stmts.push(db.prepare("ALTER TABLE bookmarks ADD COLUMN click_count INTEGER DEFAULT 0"))
  }
  if (!categoryColNames.has("parent_id")) {
    stmts.push(db.prepare("ALTER TABLE categories ADD COLUMN parent_id INTEGER"))
  }
  if (!categoryColNames.has("is_private")) {
    stmts.push(db.prepare("ALTER TABLE categories ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0"))
  }
  stmts.push(db.prepare("CREATE INDEX IF NOT EXISTS idx_bookmarks_sort_global ON bookmarks(sort, id)"))
  stmts.push(db.prepare("CREATE INDEX IF NOT EXISTS idx_categories_sort_id ON categories(sort, id)"))
  stmts.push(db.prepare("CREATE INDEX IF NOT EXISTS idx_categories_parent_sort_id ON categories(parent_id, sort, id)"))

  // 便签表。老库不会重跑 schema.sql（那只在 /install 首次安装时执行），
  // 所以新表必须在这里补，否则线上站点一访问便签接口就是 500。
  stmts.push(db.prepare(
    `CREATE TABLE IF NOT EXISTS notes (
       id          INTEGER PRIMARY KEY AUTOINCREMENT,
       content     TEXT NOT NULL,
       pinned      INTEGER NOT NULL DEFAULT 0,
       color       TEXT,
       tags        TEXT,
       sort        INTEGER NOT NULL DEFAULT 0,
       created_at  INTEGER NOT NULL,
       updated_at  INTEGER NOT NULL
     )`,
  ))
  stmts.push(db.prepare('CREATE INDEX IF NOT EXISTS idx_notes_pinned_updated ON notes(pinned DESC, updated_at DESC)'))

  if (stmts.length > 0) await db.batch(stmts)

  // sort 是后加的列（先上线了「按修改时间排」的版本）。老库的表虽然存在，
  // 但没有这一列，所以「建 sort 索引」必须等补列之后再执行——
  // 放在上面的 batch 里会报 no such column: sort，整批失败。
  const { results: noteCols } = await db
    .prepare('PRAGMA table_info(notes)')
    .all<{ name: string }>()
  if (!(noteCols ?? []).some((column) => column.name === 'sort')) {
    await db.prepare('ALTER TABLE notes ADD COLUMN sort INTEGER NOT NULL DEFAULT 0').run()
    // 按原来的显示顺序回填序号，否则全部是 0，排序会退化成按 id 倒序。
    await db.prepare(
      `UPDATE notes SET sort = (
         SELECT COUNT(*) FROM notes AS other
         WHERE other.pinned = notes.pinned
           AND (other.updated_at > notes.updated_at
             OR (other.updated_at = notes.updated_at AND other.id > notes.id))
       )`,
    ).run()
  }

  await db.prepare('CREATE INDEX IF NOT EXISTS idx_notes_pinned_sort ON notes(pinned DESC, sort)').run()
}
