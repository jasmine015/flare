// 把「上传的图片」或「一个 emoji」变成可直接存库的图标。
//
// 不引入任何服务端存储：浏览器里用 canvas 缩到 64px 以内，导出 PNG 的
// data URI 塞进设置字段（上限 16 KB，够 64×64 用）。这样图标跟着设置一起
// 备份、跟着公开聚合下发，不需要额外的文件表或对象存储。

/** 与服务端 SETTINGS_MAX_LENGTHS.favicon_url 对齐，留一点余量。 */
const MAX_FAVICON_DATA_URL_LENGTH = 14_000

/** 依次尝试的边长：先 64（高清屏够用），超长了再退到 48 / 32。 */
const FAVICON_SIZES = [64, 48, 32] as const

export type FaviconImageResult =
  | { ok: true; value: string }
  | { ok: false; reason: 'load' | 'too-large' | 'unsupported' }

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image load failed'))
    image.src = src
  })
}

/** 等比缩放居中画到正方形画布上，四周留透明，避免非正方形图标被拉变形。 */
function drawCentered(image: HTMLImageElement, size: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return ''

  context.clearRect(0, 0, size, size)
  const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight)
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  context.drawImage(image, Math.round((size - width) / 2), Math.round((size - height) / 2), width, height)
  return canvas.toDataURL('image/png')
}

/** 图片文件 → data URI；逐级降尺寸直到塞得进设置上限。 */
export async function imageFileToFavicon(file: File): Promise<FaviconImageResult> {
  if (!file.type.startsWith('image/')) return { ok: false, reason: 'unsupported' }

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await loadImage(objectUrl)
    if (!image.naturalWidth || !image.naturalHeight) return { ok: false, reason: 'load' }

    for (const size of FAVICON_SIZES) {
      const dataUrl = drawCentered(image, size)
      if (!dataUrl) return { ok: false, reason: 'load' }
      if (dataUrl.length <= MAX_FAVICON_DATA_URL_LENGTH) return { ok: true, value: dataUrl }
    }
    return { ok: false, reason: 'too-large' }
  } catch {
    return { ok: false, reason: 'load' }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * 一个 emoji → data URI。用 canvas 的 fillText 直接绘制，
 * 走的是系统彩色 emoji 字体，所以 Windows / macOS / 安卓都能出彩色结果。
 */
export function emojiToFavicon(emoji: string): string | null {
  const trimmed = emoji.trim()
  if (!trimmed) return null

  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null

  context.clearRect(0, 0, size, size)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = '52px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'
  // 视觉重心偏下 2px：emoji 字形的墨迹大多低于中线。
  context.fillText(trimmed, size / 2, size / 2 + 2)

  const dataUrl = canvas.toDataURL('image/png')
  return dataUrl.length <= MAX_FAVICON_DATA_URL_LENGTH ? dataUrl : null
}

export function isInlineFavicon(url: string): boolean {
  return url.trim().toLowerCase().startsWith('data:image/')
}
