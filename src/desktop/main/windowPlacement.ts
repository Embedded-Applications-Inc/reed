import type { Rectangle } from 'electron'

export interface Placement {
  bounds: Rectangle
  maximized: boolean
}

const DEFAULT_SIZE = { width: 960, height: 760 }
const CASCADE = 28
const MIN_VISIBLE = 80

/** Where to put a new window: the last position if it is still on a screen, stepped down and right for each open window. */
export function placeWindow(
  saved: unknown,
  screens: readonly Rectangle[],
  openWindows: number,
): Partial<Rectangle> & { maximized: boolean } {
  if (!isPlacement(saved)) return { ...DEFAULT_SIZE, maximized: false }
  const step = CASCADE * (openWindows % 8)
  const bounds = { ...saved.bounds, x: saved.bounds.x + step, y: saved.bounds.y + step }
  const maximized = saved.maximized && openWindows === 0
  if (screens.some((screen) => titleBarIsReachable(bounds, screen))) return { ...bounds, maximized }
  return { width: bounds.width, height: bounds.height, maximized }
}

function titleBarIsReachable(window: Rectangle, screen: Rectangle): boolean {
  const visibleWidth = Math.min(window.x + window.width, screen.x + screen.width) - Math.max(window.x, screen.x)
  return visibleWidth >= MIN_VISIBLE && window.y >= screen.y - 10 && window.y <= screen.y + screen.height - MIN_VISIBLE
}

function isPlacement(value: unknown): value is Placement {
  if (typeof value !== 'object' || value === null) return false
  const { bounds, maximized } = value as Partial<Placement>
  return (
    typeof maximized === 'boolean' &&
    typeof bounds === 'object' &&
    bounds !== null &&
    [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isInteger) &&
    bounds.width >= 200 &&
    bounds.height >= 150
  )
}
