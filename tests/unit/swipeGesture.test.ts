import { describe, expect, it } from 'vitest'
import { resolveSwipeDirection } from '../../src/lib/swipeGesture'

describe('swipe gesture thresholds', () => {
  it('recognises a decisive horizontal swipe in both directions', () => {
    expect(resolveSwipeDirection(-80, 10, 200)).toBe('left')
    expect(resolveSwipeDirection(80, -10, 200)).toBe('right')
  })

  it('ignores short movements so taps and small jitters never fire', () => {
    expect(resolveSwipeDirection(-40, 0, 150)).toBeNull()
    expect(resolveSwipeDirection(30, 2, 150)).toBeNull()
  })

  it('ignores slow drags that took too long', () => {
    expect(resolveSwipeDirection(-120, 0, 900)).toBeNull()
  })

  it('ignores diagonal gestures dominated by vertical scrolling', () => {
    expect(resolveSwipeDirection(-70, 90, 250)).toBeNull()
    expect(resolveSwipeDirection(-70, 40, 250)).toBe('left')
  })

  it('accepts custom thresholds', () => {
    expect(resolveSwipeDirection(-40, 0, 200, { minDistance: 30 })).toBe('left')
    expect(resolveSwipeDirection(-120, 0, 200, { maxDuration: 120 })).toBeNull()
    expect(resolveSwipeDirection(-100, 90, 200, { ratio: 1 })).toBe('left')
  })
})
