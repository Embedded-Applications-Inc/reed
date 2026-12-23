import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('asks about unsaved changes when closing', async () => {
  const path = await reed.write('a.md', 'one')
  const page = await reed.start(path)
  await typeAtEnd(page, ' two')

  await reed.answer(2)
  await reed.close(page)
  await expect.poll(() => reed.asked()).toEqual(['Save the changes to “a.md”?'])
  expect(await shown(page)).toBe('one two')
  expect(await reed.read('a.md')).toBe('one')

  await reed.answer(0)
  await reed.close(page)
  await reed.exited()
  expect(await reed.read('a.md')).toBe('one two')
  expect(await reed.recoveryCopies()).toEqual([])
})

it('throws changes away only when told to', async () => {
  const page = await reed.start(await reed.write('a.md', 'one'))
  await typeAtEnd(page, ' two')
  await expect.poll(() => reed.recoveryCopies()).toHaveLength(1)
  await reed.answer(1)
  await reed.close(page)
  await reed.exited()
  expect(await reed.read('a.md')).toBe('one')
  expect(await reed.recoveryCopies()).toEqual([])
})

it('quits every window, asking about each unsaved one', async () => {
  const first = await reed.start(await reed.write('a.md', 'a'), await reed.write('b.md', 'b'))
  await expect.poll(() => reed.app.windows().length).toBe(2)
  const second = await reed.ready(reed.app.windows().find((page) => page !== first)!)
  // Either file can get the first window, so each is given its own text.
  for (const page of [first, second]) await typeAtEnd(page, (await shown(page)) === 'a' ? '1' : '2')
  await reed.answer(0, 0)
  await reed.app.evaluate(({ app }) => app.quit()).catch(() => undefined)
  await reed.exited()
  expect([await reed.read('a.md'), await reed.read('b.md')]).toEqual(['a1', 'b2'])
})
