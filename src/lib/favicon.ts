// 浏览器标签页图标（favicon）。
//
// 站内有两张静态 icon（index.html 里的 .ico 与 .png），这里不新增文件，
// 而是把它们的 href 全部指向用户配置的地址；清空配置时还原成原始路径。
// 用 dataset 记住原始值，刷新后自然失效，不需要额外持久化。

const ICON_SELECTOR = 'link[rel~="icon"]'
const ORIGINAL_HREF_KEY = 'faviconOriginal'

function readOriginalHref(link: HTMLLinkElement): string {
  if (!link.dataset[ORIGINAL_HREF_KEY]) {
    link.dataset[ORIGINAL_HREF_KEY] = link.getAttribute('href') ?? ''
  }
  return link.dataset[ORIGINAL_HREF_KEY] ?? ''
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
  for (const link of links) {
    const original = readOriginalHref(link)
    const target = next || original
    if (target && link.getAttribute('href') !== target) {
      link.setAttribute('href', target)
    }
  }
}
