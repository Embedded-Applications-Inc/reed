import type { Mermaid } from 'mermaid'

/** What came of drawing a diagram: a picture, or why there is none. */
export type Drawing = { svg: string; width: number; height: number } | { problem: string }

const FONT = "'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', 'Noto Sans', sans-serif"
const TEXT_WIDTH = 780
const REMEMBERED = 200

/** Drawings by theme and source, the most recently used last. */
const drawings = new Map<string, Drawing>()
let library: Promise<Mermaid> | null = null

const keyOf = (source: string, dark: boolean): string => `${dark ? 'dark' : 'light'} ${source}`

export function knownDrawing(source: string, dark: boolean): Drawing | null {
  const key = keyOf(source, dark)
  const drawing = drawings.get(key)
  if (!drawing) return null
  drawings.delete(key)
  drawings.set(key, drawing)
  return drawing
}

/** Whether a diagram could be drawn, in either theme. */
export function hasPicture(source: string): boolean {
  return [true, false].some((dark) => {
    const drawing = drawings.get(keyOf(source, dark))
    return drawing !== undefined && 'svg' in drawing
  })
}

export async function draw(source: string, dark: boolean): Promise<Drawing> {
  const known = knownDrawing(source, dark)
  if (known) return known
  let mermaid: Mermaid
  try {
    mermaid = await loadMermaid()
  } catch {
    return { problem: 'The diagram tools could not be loaded.' }
  }
  const drawing = await drawWith(mermaid, source, dark)
  drawings.set(keyOf(source, dark), drawing)
  for (const oldest of drawings.keys()) {
    if (drawings.size <= REMEMBERED) break
    drawings.delete(oldest)
  }
  return drawing
}

/** Mermaid is large, so it loads when the first diagram appears. */
function loadMermaid(): Promise<Mermaid> {
  library ??= import('mermaid').then(
    ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', fontFamily: FONT })
      return mermaid
    },
    (error: unknown) => {
      library = null
      throw error
    },
  )
  return library
}

async function drawWith(mermaid: Mermaid, source: string, dark: boolean): Promise<Drawing> {
  // Not the `auto` theme: in Mermaid 13.0.0 it keeps some light boxes, such as actors, on a dark page.
  // A Gantt chart is as wide as it is told, and shrinking a wider one makes its text too small to read.
  const options = { config: { theme: dark ? 'dark' : 'default', gantt: { useWidth: TEXT_WIDTH } } } as const
  try {
    await mermaid.prepare(source, options)
    const { svg, width, height } = mermaid.renderSync(source, options)
    return { svg, width, height }
  } catch (error) {
    return { problem: explain(error) }
  }
}

function explain(error: unknown): string {
  const { code, shortMessage, line } = error as { code?: string; shortMessage?: string; line?: number }
  if (code === 'UNSUPPORTED_DIAGRAM') return 'Unknown diagram type. The first line should name one, such as "flowchart LR".'
  const message = shortMessage ?? (error instanceof Error ? error.message : String(error))
  return line === undefined ? message : `Line ${line}: ${message}`
}
