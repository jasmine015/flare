// 浏览器标签页图标（favicon）。
//
// 站内有两张静态 icon（index.html 里的 .ico 与 .png），这里不新增文件，
// 而是把它们的 href 全部指向用户配置的地址；清空配置时还原成原始路径。
// 用 dataset 记住原始的 href/type，刷新后自然失效，不需要额外持久化。
//
// 为什么要同时改 type：index.html 里那张 png 写死了 type="image/png"，
// 直接把它指向 SVG 或 emoji 生成的 PNG 时，浏览器会因类型不符而跳过。

const ICON_SELECTOR = 'link[rel~="icon"]'
const ORIGINAL_HREF_KEY = 'faviconOriginal'
const ORIGINAL_TYPE_KEY = 'faviconOriginalType'
const ORIGINAL_SIZES_KEY = 'faviconOriginalSizes'

function readOriginal(link: HTMLLinkElement): { href: string; type: string; sizes: string } {
  if (link.dataset[ORIGINAL_HREF_KEY] === undefined) {
    link.dataset[ORIGINAL_HREF_KEY] = link.getAttribute('href') ?? ''
  }
  if (link.dataset[ORIGINAL_TYPE_KEY] === undefined) {
    link.dataset[ORIGINAL_TYPE_KEY] = link.getAttribute('type') ?? ''
  }
  if (link.dataset[ORIGINAL_SIZES_KEY] === undefined) {
    link.dataset[ORIGINAL_SIZES_KEY] = link.getAttribute('sizes') ?? ''
  }
  return {
    href: link.dataset[ORIGINAL_HREF_KEY] ?? '',
    type: link.dataset[ORIGINAL_TYPE_KEY] ?? '',
    sizes: link.dataset[ORIGINAL_SIZES_KEY] ?? '',
  }
}

/** 按地址推断图标类型；推断不出时返回空串（此时直接去掉 type 属性最稳）。 */
function iconTypeOf(url: string): string {
  const head = url.slice(0, 40).toLowerCase()
  if (head.startsWith('data:image/svg+xml')) return 'image/svg+xml'
  if (head.startsWith('data:image/png')) return 'image/png'
  if (head.startsWith('data:image/webp')) return 'image/webp'
  // 外链只看路径末尾，忽略 ?hash 之类
  if (/\.svg(?:$|[?#])/i.test(url)) return 'image/svg+xml'
  if (/\.png(?:$|[?#])/i.test(url)) return 'image/png'
  if (/\.ico(?:$|[?#])/i.test(url)) return 'image/x-icon'
  if (/\.webp(?:$|[?#])/i.test(url)) return 'image/webp'
  return ''
}

/**
 * 把标签页图标换成 url；url 为空（或全是空白）时还原内置图标。
 * 幂等：重复调用同一个 url 不会产生多余的 link 节点。
 */
export function applyFavicon(url: string | null | undefined): void {
  if (typeof document === 'undefined') return

  const links = Array.from(document.querySelectorAll<HTMLLinkElement>(ICON_SELECTOR))
  if (links.length === 0) {
    const created = document.createElement('link')
    created.rel = 'icon'
    document.head.appendChild(created)
    links.push(created)
  }

  // 数据库里可能有历史脏值，非字符串一律当作未配置。
  const next = typeof url === 'string' ? url.trim() : ''
  const customType = next ? iconTypeOf(next) : ''

  // 自定义图标时 sizes 必须跟着改：位图写成 sizes="any" 会被当成「可缩放图标」，
  // 浏览器的渲染方式跟着变（表现为图标缩小、离标签文字更远）。
  const customSizes = customType === 'image/svg+xml' ? 'any' : ''

  for (const link of links) {
    const original = readOriginal(link)
    const target = next || original.href
    if (target && link.getAttribute('href') !== target) {
      link.setAttribute('href', target)
    }

    const type = next ? customType : original.type
    if (type) {
      if (link.getAttribute('type') !== type) link.setAttribute('type', type)
    } else if (link.hasAttribute('type')) {
      link.removeAttribute('type')
    }

    const sizes = next ? customSizes : original.sizes
    if (sizes) {
      if (link.getAttribute('sizes') !== sizes) link.setAttribute('sizes', sizes)
    } else if (link.hasAttribute('sizes')) {
      link.removeAttribute('sizes')
    }
  }
}
