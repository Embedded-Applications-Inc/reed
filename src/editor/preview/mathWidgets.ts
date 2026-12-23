import { WidgetType } from '@codemirror/view'
import katex from 'katex'
import { belowStyle } from './diagramWidget.ts'

/** `trust` stays off, so a formula cannot load images or make links. `maxSize` limits lengths to 100 em. */
export const MATH_OPTIONS = { throwOnError: true, strict: 'ignore', trust: false, maxSize: 100 } as const

/** Draws a formula, or returns why it cannot. */
function drawMath(source: string, holder: HTMLElement, displayMode: boolean): string | null {
  try {
    katex.render(source, holder, { ...MATH_OPTIONS, displayMode })
    return null
  } catch (error) {
    const { rawMessage } = error as { rawMessage?: string }
    return rawMessage ?? (error instanceof Error ? error.message : String(error))
  }
}

/** Math within a line of text. */
export class InlineMathWidget extends WidgetType {
  readonly source: string
  readonly displayMode: boolean
  constructor(source: string, displayMode: boolean) {
    super()
    this.source = source
    this.displayMode = displayMode
  }

  override eq(other: InlineMathWidget): boolean {
    return other.source === this.source && other.displayMode === this.displayMode
  }

  override toDOM(): HTMLElement {
    const holder = document.createElement('span')
    holder.className = 'reed-math'
    // In a line, `$$` asks for full-size symbols and not for a line of its own.
    const problem = drawMath(this.displayMode ? `\\displaystyle ${this.source}` : this.source, holder, false)
    if (problem !== null) {
      holder.classList.add('reed-problem')
      holder.textContent = this.source
      holder.title = `Formula problem. ${problem}`
    }
    return holder
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** A formula on lines of its own. */
export class MathBlockWidget extends WidgetType {
  readonly source: string
  readonly style: string | null
  constructor(source: string, style: string | null = null) {
    super()
    this.source = source
    this.style = style
  }

  /** The same formula, to show under its source. */
  below(quoteDepth: number, listDepth: number): MathBlockWidget {
    return new MathBlockWidget(this.source, belowStyle(quoteDepth, listDepth))
  }

  override eq(other: MathBlockWidget): boolean {
    return other.source === this.source && other.style === this.style
  }

  override toDOM(): HTMLElement {
    const holder = document.createElement(this.style === null ? 'span' : 'div')
    holder.className = this.style === null ? 'reed-block' : 'reed-block reed-below'
    if (this.style !== null) holder.style.cssText = this.style
    const problem = drawMath(this.source, holder, true)
    if (problem !== null) {
      const note = document.createElement('span')
      note.className = 'reed-problem'
      note.textContent = `Formula problem. ${problem}`
      holder.replaceChildren(note)
    }
    return holder
  }

  override ignoreEvent(): boolean {
    return false
  }
}
