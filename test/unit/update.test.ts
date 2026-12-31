import { Text } from '@codemirror/state'
import { expect, it } from 'vitest'
import { difference, positionAfter } from '../../src/editor/editor.ts'

const text = (value: string): Text => Text.of(value.split('\n'))

it('finds the one stretch that differs', () => {
  expect(difference('same', 'same')).toBeNull()
  for (const [old, now] of [['abc', 'aXc'], ['aa', 'aaa'], ['aaa', 'aa'], ['', 'new'], ['old', ''], ['one two', 'two one']] as const) {
    const { from, to, insert } = difference(old, now)!
    expect(old.slice(0, from) + insert + old.slice(to)).toBe(now)
  }
})

it('keeps positions outside a change on their text, and others on their line', () => {
  const old = 'first\nsecond\nthird\nlast'
  const now = 'first\nnew\nTHIRD line\nmore\nlast'
  const change = difference(old, now)!
  const moved = (position: number) => positionAfter(text(old), text(now), change, position)
  expect(moved(3)).toBe(3)
  expect(moved(old.indexOf('last') + 2)).toBe(now.indexOf('last') + 2)
  // Column 2 of line 3, and a column that the new line 2 does not have.
  expect(moved(old.indexOf('third') + 2)).toBe(now.indexOf('THIRD') + 2)
  expect(moved(old.indexOf('second') + 5)).toBe(now.indexOf('new') + 3)
})
