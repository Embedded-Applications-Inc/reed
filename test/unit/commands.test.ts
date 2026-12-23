import { describe, expect, it } from 'vitest'
import { deleteMarker, enter, insertLink, shiftTab, tab, toggleHeading, toggleStyle } from '../../src/editor/commands.ts'
import { run } from './editorState.ts'

describe('text styles', () => {
  it.each([
    ['a |b c| d', 'a **|b c|** d'],
    ['a **|b c|** d', 'a |b c| d'],
    ['a |**b c**| d', 'a |b c| d'],
    ['a wo|rd b', 'a **wo|rd** b'],
    ['a **wo|rd** b', 'a wo|rd b'],
    ['a | b', 'a **|** b'],
    ['a **|** b', 'a | b'],
    ['a| b c |d', 'a **|b c|** d'],
    ['|x **y** z|', '**|x y z|**'],
    ['- |one\n- two|', '- **|one**\n- **two|**'],
    ['|# Title|', '# **|Title|**'],
    ['*sla|nt*', '***sla|nt***'],
    ['a **word|** b', 'a **word**| b'],
  ])('bold: %j', (before, after) => {
    expect(run(toggleStyle('bold'), before)).toBe(after)
  })

  it('italic, code and strikethrough work the same way', () => {
    expect(run(toggleStyle('italic'), '|a|')).toBe('*|a|*')
    expect(run(toggleStyle('italic'), '**|a|**')).toBe('***|a|***')
    expect(run(toggleStyle('italic'), '**|**')).toBe('***|***')
    expect(run(toggleStyle('code'), '|a|')).toBe('`|a|`')
    expect(run(toggleStyle('strikethrough'), '~~|a|~~')).toBe('|a|')
  })
})

describe('links', () => {
  it.each([
    ['see |this| now', 'see [this](|) now'],
    ['see th|is now', 'see [this](|) now'],
    ['see | now', 'see [|]() now'],
    ['|https://a.b|', '[|](https://a.b)'],
    ['[a|b](https://a.b)', '[ab](|https://a.b|)'],
  ])('%j', (before, after) => {
    expect(run(insertLink, before)).toBe(after)
  })
})

describe('headings', () => {
  it.each([
    [2, 'Ti|tle', '## Ti|tle'],
    [2, '## Ti|tle', 'Ti|tle'],
    [3, '# Ti|tle', '### Ti|tle'],
    [1, '|', '# |'],
    [2, '> - Ti|tle', '> - ## Ti|tle'],
    [1, 'Ti|tle\n---\n\nx', '# Ti|tle\n\nx'],
    [2, 'Ti|tle\n---\n\nx', 'Ti|tle\n\nx'],
    [2, '|a\n\nb|', '## |a\n\n## b|'],
    [1, '```\nco|de\n```', '```\nco|de\n```'],
  ])('level %i: %j', (level, before, after) => {
    expect(run(toggleHeading(level), before)).toBe(after)
  })
})

describe('lists', () => {
  it.each([
    ['moves an item under the one above', '- a\n- b|', '- a\n  - b|'],
    ['lines up with numbered items', '1. a\n2. b|', '1. a\n   2. b|'],
    ['leaves the first item', '- a|\n- b', '- a|\n- b'],
    ['takes children along', '- a\n- b|\n  more\n  - c\n- d', '- a\n  - b|\n    more\n    - c\n- d'],
    ['moves several items together', '- a\n- |b\n- c|', '- a\n  - |b\n  - c|'],
    ['works inside a quote', '> - a\n> - b|', '> - a\n>   - b|'],
    ['is an ordinary tab elsewhere', 'text|', 'text\t|'],
  ])('Tab %s', (_name, before, after) => {
    expect(run(tab, before)).toBe(after)
  })

  it.each([
    ['moves an item out', '- a\n  - b|', '- a\n- b|'],
    ['takes children along', '1. a\n   - b|\n     - c', '1. a\n- b|\n  - c'],
    ['leaves an outer item', '- a|', '- a|'],
  ])('Shift+Tab %s', (_name, before, after) => {
    expect(run(shiftTab, before)).toBe(after)
  })

  it.each([
    ['continues a list', '- a|', '- a\n- |'],
    ['numbers the next item', '1. a|\n2. b', '1. a\n2. |\n3. b'],
    ['adds an empty box', '- [x] a|', '- [x] a\n- [ ] |'],
    ['splits an item', '- a|b', '- a\n- |b'],
    ['moves an empty item out one level', '- a\n  - b\n  - |', '- a\n  - b\n- |'],
    ['leaves the list from an empty item', '- a\n- |', '- a\n|'],
    ['continues a quote', '> a|', '> a\n> |'],
    ['closes a formula', '$$|', '$$\n|\n$$'],
    ['closes a code block', '```js|', '```js\n|\n```'],
    ['closes a long fence', 'a\n\n~~~~|\n', 'a\n\n~~~~\n|\n~~~~\n'],
    ['closes a block in a list', '- a\n\n  ```mermaid|', '- a\n\n  ```mermaid\n  |\n  ```'],
    ['closes a block that starts an item', '- $$|', '- $$\n  |\n  $$'],
    ['closes a block in a quote', '> $$|', '> $$\n> |\n> $$'],
    ['keeps text below a new block out of it', '$$|\ntext', '$$\n|\n$$\n\ntext'],
    ['closes a new block above others', '```|\n\n```js\na\n```', '```\n|\n```\n\n```js\na\n```'],
    // The editor's usual Enter takes over.
    ['adds nothing to a closed formula', '$$|\nx\n$$', null],
    ['adds nothing to a closed code block', '```js|\nx\n```', null],
    ['adds nothing after a formula', '$$\nx\n$$|', null],
    ['adds nothing after a code block', '```\nx\n```|', null],
  ])('Enter %s', (_name, before, after) => {
    expect(run(enter, before)).toBe(after)
  })

  it('Backspace at the start of the text removes a heading or task marker', () => {
    expect(run(deleteMarker, '## |a')).toBe('|a')
    expect(run(deleteMarker, '- [ ] |a')).toBe('- |a')
    expect(run(deleteMarker, '# a|')).toBeNull()
    expect(run(deleteMarker, '- |a')).toBeNull()
  })
})
