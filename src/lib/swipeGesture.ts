// 触屏左右滑动手势。
//
// 只监听 touch 事件，所以鼠标 / 触控板不会误触发，桌面完全走原路径。
// 判定放在松手时做（不在 move 里），避免和纵向滚动抢事件。

export type SwipeThresholds = {
  /** 触发所需的最小水平位移（px） */
  minDistance?: number
  /** 超过这个时长就不算滑动，当作慢慢拖动 */
  maxDuration?: number
  /** 水平位移必须大于纵向的多少倍，滤掉斜着划的 */
  ratio?: number
}

export type SwipeDirection = 'left' | 'right'

const DEFAULT_MIN_DISTANCE = 64
const DEFAULT_MAX_DURATION = 600
const DEFAULT_RATIO = 1.6

/**
 * 纯函数：给定位移与耗时，判断算不算一次横向滑动。
 * 返回 null 表示不满足条件（太短、太慢、角度太斜）。
 */
export function resolveSwipeDirection(
  dx: number,
  dy: number,
  duration: number,
  thresholds: SwipeThresholds = {},
): SwipeDirection | null {
  const minDistance = thresholds.minDistance ?? DEFAULT_MIN_DISTANCE
  const maxDuration = thresholds.maxDuration ?? DEFAULT_MAX_DURATION
  const ratio = thresholds.ratio ?? DEFAULT_RATIO

  if (duration > maxDuration) return null

  const absX = Math.abs(dx)
  if (absX < minDistance) return null
  if (absX < Math.abs(dy) * ratio) return null

  return dx < 0 ? 'left' : 'right'
}

export type SwipeOptions = SwipeThresholds & {
  /** 只认这个方向的滑动 */
  direction: SwipeDirection
  onTrigger: () => void
  /** 返回 true 时整段手势不生效（例如处于编辑态、抽屉已开） */
  disabled?: () => boolean
  /** 起点距左边缘小于该值时忽略（避开 iOS 侧滑返回） */
  insetLeft?: number
  /** 起点距右边缘小于该值时忽略（避开 Android 手势返回） */
  insetRight?: number
  /** 只接受屏幕右侧这一比例之后起手；不传则整块区域都算 */
  startZone?: number
  /** 起点落在这些元素上时不生效 */
  ignore?: string
}

const DEFAULT_IGNORE = 'textarea, input, select, [contenteditable="true"]'

type SwipeStart = { x: number; y: number; at: number }

/** Svelte action：给节点挂上左右滑动识别。 */
export function swipe(node: HTMLElement, options: SwipeOptions) {
  let current = options
  let start: SwipeStart | null = null

  function handleStart(event: TouchEvent): void {
    start = null
    if (event.touches.length !== 1) return
    if (current.disabled?.()) return

    const touch = event.touches[0]
    const target = event.target as HTMLElement | null
    if (target?.closest(current.ignore ?? DEFAULT_IGNORE)) return

    if (current.insetLeft !== undefined && touch.clientX < current.insetLeft) return
    if (current.insetRight !== undefined && touch.clientX > window.innerWidth - current.insetRight) return
    if (current.startZone !== undefined && touch.clientX < window.innerWidth * current.startZone) return

    start = { x: touch.clientX, y: touch.clientY, at: Date.now() }
  }

  function handleEnd(event: TouchEvent): void {
    const from = start
    start = null
    if (!from || event.changedTouches.length === 0) return

    const touch = event.changedTouches[0]
    const direction = resolveSwipeDirection(
      touch.clientX - from.x,
      touch.clientY - from.y,
      Date.now() - from.at,
      current,
    )
    if (direction === current.direction) current.onTrigger()
  }

  function handleCancel(): void {
    start = null
  }

  node.addEventListener('touchstart', handleStart, { passive: true })
  node.addEventListener('touchend', handleEnd, { passive: true })
  node.addEventListener('touchcancel', handleCancel, { passive: true })

  return {
    update(next: SwipeOptions) {
      current = next
    },
    destroy() {
      node.removeEventListener('touchstart', handleStart)
      node.removeEventListener('touchend', handleEnd)
      node.removeEventListener('touchcancel', handleCancel)
    },
  }
}
