import type { Text } from '@codemirror/state'

const LONGEST = 500
const known = new WeakMap<Text, number>()

/**
 * Where the settings that some files start with end, or 0 if there are none. They are lines such
 * as `title: Notes` between two `---` lines. Markdown would read them as a rule and a heading.
 */
export function frontMatterEnd(doc: Text): number {
  let end = known.get(doc)
  if (end === undefined) known.set(doc, (end = find(doc)))
  return end
}

function find(doc: Text): number {
  if (doc.lines < 3 || doc.line(1).text.trimEnd() !== '---') return 0
  if (!/^(#|["']?[\w-][^:]*:(\s|$))/.test(doc.line(2).text)) return 0
  for (let number = 3; number <= Math.min(doc.lines, LONGEST); number++) {
    const line = doc.line(number)
    if (/^(---|\.\.\.)\s*$/.test(line.text)) return line.to
  }
  return 0
}
