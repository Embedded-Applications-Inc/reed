import { type Language, LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { Text } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { highlightCode } from '@lezer/highlight'
import { GFM, parser as markdownParser } from '@lezer/markdown'
import { frontMatterEnd } from '../frontMatter.ts'
import { markdownStyle } from '../markdownStyle.ts'
import { math } from '../math.ts'
import { blockKind, blockSource } from '../preview/blocks.ts'
import { escapeHtml, isEmptyTag, isInlineTag, keepAllowedTags, readTag } from '../preview/html.ts'
import { findReferences, slug, targetOf, type LinkSource } from '../preview/links.ts'
import { closingTag, inlineParser } from '../preview/tableWidget.ts'
import { readAlignments, splitRow, tableParts } from '../tables.ts'

/** A formula or diagram, drawn later into the element marked `data-reed` with its number. */
export interface Drawn {
  kind: 'math' | 'diagram'
  source: string
  /** On lines of its own. */
  block: boolean
}

export interface MarkdownHtml {
  /** Not cleaned yet: it can hold HTML from the document. */
  html: string
  /** The first heading, or an empty string. */
  title: string
  drawn: Drawn[]
}

type Read = (from: number, to: number) => string

const parser = markdownParser.configure([GFM, math])

/** Turns Markdown into HTML, by the same rules as the editor shows it. */
export async function markdownToHtml(text: string): Promise<MarkdownHtml> {
  const tree = parser.parse(text)
  const read: Read = (from, to) => text.slice(from, to)
  const settings = frontMatterEnd(Text.of(text.split('\n')))
  const references = findReferences(tree, read)
  const codeLanguages = await loadLanguages(tree.topNode, read)
  const drawn: Drawn[] = []
  const slugs = new Map<string, number>()
  let title = ''

  const draw = (kind: Drawn['kind'], source: string, block: boolean): string => {
    const element = block ? 'div' : 'span'
    return `<${element} data-reed="${drawn.push({ kind, source, block }) - 1}"></${element}>`
  }
  const inline = (node: SyntaxNode, from = node.from, to = node.to): string =>
    inlineHtml(node, from, from + read(from, to).trimEnd().length, { read, reference: (name) => references.get(name) ?? null }, draw, false).trim()

  const blocks = (parent: SyntaxNode, tight = false): string => {
    let html = ''
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (node.from >= settings) html += block(node, tight)
    }
    return html
  }

  const block = (node: SyntaxNode, tight: boolean): string => {
    const { name } = node
    const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name)
    if (heading) {
      const [first, last] = node.getChildren('HeaderMark')
      const underlined = name.startsWith('Setext')
      const content = inline(node, underlined ? node.from : first?.to, underlined ? first?.from : last?.from)
      title ||= content.replace(/<[^>]*>/g, '').trim()
      const base = slug(read(node.from, node.to))
      const count = slugs.get(base) ?? 0
      slugs.set(base, count + 1)
      return `<h${heading[1]} id="${escapeHtml(count === 0 ? base : `${base}-${count}`)}">${content}</h${heading[1]}>\n`
    }
    switch (name) {
      case 'Paragraph':
        return tight ? `${inline(node)}\n` : `<p>${inline(node)}</p>\n`
      case 'Blockquote':
        return `<blockquote>\n${blocks(node)}</blockquote>\n`
      case 'BulletList':
        return `<ul>\n${items(node)}</ul>\n`
      case 'OrderedList': {
        const mark = node.firstChild?.getChild('ListMark')
        const start = mark ? Number.parseInt(read(mark.from, mark.to), 10) : 1
        return `<ol${start === 1 ? '' : ` start="${start}"`}>\n${items(node)}</ol>\n`
      }
      case 'Task': {
        const marker = node.getChild('TaskMarker')
        const checked = marker !== null && /x/i.test(read(marker.from, marker.to))
        const content = `<input type="checkbox" disabled${checked ? ' checked' : ''}> ${inline(node, marker?.to)}`
        return tight ? `${content}\n` : `<p>${content}</p>\n`
      }
      case 'HorizontalRule':
        return '<hr>\n'
      case 'Table':
        return tableHtml(node)
      case 'HTMLBlock':
        return `${keepAllowedTags(blockSource(node, read))}\n`
      case 'ProcessingInstructionBlock':
        return `<p>${escapeHtml(read(node.from, node.to))}</p>\n`
      case 'FencedCode':
      case 'CodeBlock':
      case 'BlockMath': {
        const kind = blockKind(node, read)
        const source = blockSource(node, read)
        if ((kind === 'math' || kind === 'diagram') && source.trim() !== '') return `${draw(kind, source, true)}\n`
        const language = codeLanguages.get(infoName(node, read))
        return `<pre><code>${language ? highlighted(source, language) : escapeHtml(source)}</code></pre>\n`
      }
      default:
        // Marks, comments and `[name]: address` lines.
        return ''
    }
  }

  const items = (list: SyntaxNode): string => {
    const all = list.getChildren('ListItem')
    const tight = !all.some((item) => hasBlankLine(item, read) || [...children(item)].some((child) => hasBlankLine(child, read)))
    return all
      .map((item) => `<li${item.getChild('Task') ? ' class="task"' : ''}>${blocks(item, tight).trimEnd()}</li>\n`)
      .join('')
  }

  const tableHtml = (table: SyntaxNode): string => {
    const parts = tableParts(table)
    if (!parts) return ''
    const alignments = readAlignments(read(parts.delimiter.from, parts.delimiter.to))
    const columns = splitRow(read(parts.header.from, parts.header.to)).length
    const source = (cell: string): LinkSource => ({ read: (from, to) => cell.slice(from, to), reference: (name) => references.get(name) ?? null })
    const row = (node: SyntaxNode, cellName: 'th' | 'td'): string => {
      const text = read(node.from, node.to)
      const cells = splitRow(text)
      const html = Array.from({ length: columns }, (_, column) => {
        const cell = cells[column] ? text.slice(cells[column].from, cells[column].to) : ''
        const align = alignments[column] ? ` align="${alignments[column]}"` : ''
        return `<${cellName}${align}>${inlineHtml(inlineParser.parse(cell).topNode, 0, cell.length, source(cell), draw, true)}</${cellName}>`
      })
      return `<tr>${html.join('')}</tr>\n`
    }
    const body = parts.rows.map((node) => row(node, 'td')).join('')
    return `<table>\n<thead>\n${row(parts.header, 'th')}</thead>\n${body === '' ? '' : `<tbody>\n${body}</tbody>\n`}</table>\n`
  }

  const html = blocks(tree.topNode)
  return { html, title: unescapeHtml(title), drawn }
}

/** The text and elements within a line, between two positions of a node. In a table cell, `\|` stands for a bar. */
function inlineHtml(root: SyntaxNode, start: number, end: number, source: LinkSource, draw: (kind: 'math', source: string, block: boolean) => string, cell: boolean): string {
  const { read } = source
  const bars = (text: string): string => (cell ? text.replaceAll('\\|', '|') : text)
  // Every line of the text stays a line, as in the editor.
  const plain = (from: number, to: number): string => escapeHtml(read(from, to)).replace(/[ \t]*\n[ \t]*/g, '<br>\n')
  const closing = new Set<number>()
  let inLink = false

  const inside = (node: SyntaxNode, from: number, to: number): string => {
    let html = ''
    let position = from
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.from < from || child.to > to) continue
      html += plain(position, child.from) + element(child)
      position = child.to
      // The space after the `>` of a quote belongs to it.
      if (child.name === 'QuoteMark' && read(position, position + 1) === ' ') position++
    }
    return html + plain(position, to)
  }

  const htmlTag = (node: SyntaxNode): string => {
    const text = read(node.from, node.to)
    const tag = readTag(text)
    if (tag && !tag.closing && isEmptyTag(tag.name)) return text
    if (tag?.closing && closing.has(node.from)) return text
    if (tag && !tag.closing && isInlineTag(tag.name)) {
      const end = closingTag(node, tag.name, read)
      if (end) {
        closing.add(end.from)
        return text
      }
    }
    return escapeHtml(text)
  }

  const element = (node: SyntaxNode): string => {
    const { name, from, to, firstChild, lastChild } = node
    switch (name) {
      case 'StrongEmphasis':
      case 'Emphasis':
      case 'Strikethrough': {
        const tag = { StrongEmphasis: 'strong', Emphasis: 'em', Strikethrough: 'del' }[name]
        return `<${tag}>${inside(node, firstChild?.to ?? from, lastChild?.from ?? to)}</${tag}>`
      }
      case 'InlineCode':
        return `<code>${escapeHtml(bars(read(firstChild?.to ?? from, lastChild?.from ?? to)).replace(/\n[ \t]*/g, ' '))}</code>`
      case 'InlineMath': {
        const [open, close] = node.getChildren('MathMark')
        if (!open || !close) return plain(from, to)
        const formula = bars(read(open.to, close.from))
        return draw('math', open.to - open.from === 2 ? `\\displaystyle ${formula}` : formula, false)
      }
      case 'Link':
      case 'Autolink':
      case 'URL': {
        const target = targetOf(node, source)
        // The text of a link can look like an address too.
        if (target === null || inLink) return inside(node, from, to)
        const [open, close] = node.getChildren('LinkMark')
        inLink = true
        const text = inside(node, open?.to ?? from, close?.from ?? to)
        inLink = false
        return `<a href="${escapeHtml(target)}"${titleAttribute(node, read)}>${text}</a>`
      }
      case 'Image': {
        const target = targetOf(node, source)
        const [open, close] = node.getChildren('LinkMark')
        if (target === null && node.getChild('URL') === null && node.getChildren('LinkMark').length < 3) return plain(from, to)
        const alternative = open && close ? read(open.to, close.from) : ''
        return `<img src="${escapeHtml(target ?? '')}" alt="${escapeHtml(alternative)}"${titleAttribute(node, read)}>`
      }
      case 'Escape':
        return plain(from + 1, to)
      case 'HardBreak':
        return '<br>\n'
      case 'Entity':
        return read(from, to)
      case 'HTMLTag':
        return htmlTag(node)
      case 'Comment':
      case 'QuoteMark':
        return ''
      default:
        return inside(node, from, to)
    }
  }
  return inside(root, start, end)
}

function titleAttribute(node: SyntaxNode, read: Read): string {
  const title = node.getChild('LinkTitle')
  return title ? ` title="${escapeHtml(read(title.from + 1, title.to - 1).replace(/\\([!-/:-@[-`{-~])/g, '$1'))}"` : ''
}

function* children(node: SyntaxNode): Generator<SyntaxNode> {
  for (let child = node.firstChild; child; child = child.nextSibling) yield child
}

/** Whether a blank line separates a block from the one before it. */
function hasBlankLine(node: SyntaxNode, read: Read): boolean {
  const before = node.prevSibling
  return before !== null && before.name !== 'ListMark' && /\n[ \t>]*\n/.test(read(before.to, node.from))
}

function infoName(node: SyntaxNode, read: Read): string {
  const info = node.getChild('CodeInfo')
  return info ? (/^[^\s{]*/.exec(read(info.from, info.to))?.[0] ?? '') : ''
}

/** The languages of the code blocks, by the names the document gives them. */
async function loadLanguages(document: SyntaxNode, read: Read): Promise<Map<string, Language>> {
  const names = new Set<string>()
  document.cursor().iterate((ref) => {
    if (ref.name === 'FencedCode') names.add(infoName(ref.node, read))
  })
  const loaded = new Map<string, Language>()
  await Promise.all(
    [...names].map(async (name) => {
      const description = name === '' ? null : LanguageDescription.matchLanguageName(languages, name, true)
      const support = await description?.load().catch(() => null)
      if (support) loaded.set(name, support.language)
    }),
  )
  return loaded
}

function highlighted(code: string, language: Language): string {
  let html = ''
  highlightCode(
    code,
    language.parser.parse(code),
    markdownStyle,
    (text, classes) => {
      html += classes === '' ? escapeHtml(text) : `<span class="${classes}">${escapeHtml(text)}</span>`
    },
    () => {
      html += '\n'
    },
  )
  return html
}

function unescapeHtml(html: string): string {
  return html.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
}
