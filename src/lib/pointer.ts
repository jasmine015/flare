// 触屏环境判定。
//
// 之前靠 CSS 的 `@media (hover: none)` 决定工具按钮是否常显，但没有对应的
// JS 判断，于是拖拽对所有设备都开着——手指在日期行上滑动就误触排序。
// 这里给出一个统一的、可订阅的判定，JS 与组件都用同一份，避免两套逻辑打架。
//
// `(pointer: coarse)` 覆盖手机/平板；`(hover: none)` 兜底一些只报 hover 的环境。
// svelte 的 readable 在订阅时同步给出首值，所以首帧不会闪一下桌面布局。

import { readable } from 'svelte/store'

const TOUCH_MEDIA_QUERY = '(pointer: coarse), (hover: none)'

function matchesTouchQuery(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(TOUCH_MEDIA_QUERY).matches
}

/** true = 当前是触屏交互（应隐藏常驻工具、默认禁用拖拽）。 */
export const touchUi = readable<boolean>(matchesTouchQuery(), (set) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }

  const query = window.matchMedia(TOUCH_MEDIA_QUERY)
  const handleChange = (event: MediaQueryListEvent) => set(event.matches)
  set(query.matches)
  query.addEventListener('change', handleChange)
  return () => query.removeEventListener('change', handleChange)
})
