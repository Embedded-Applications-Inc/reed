import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('gives the page no access to the disk, the system or the network', async () => {
  const page = await reed.start()
  const found = await page.evaluate(async () => ({
    node: ['require', 'process', 'module', 'Buffer'].filter((name) => name in window),
    host: Object.keys(window.reedHost).sort(),
    popup: window.open('https://example.com') === null,
    network: await fetch('https://example.com').then(() => 'allowed', () => 'blocked'),
    inlineScript: await new Promise((done) => {
      const script = document.createElement('script')
      script.textContent = 'window.injected = true'
      document.body.append(script)
      setTimeout(() => done('injected' in window), 50)
    }),
  }))
  expect(found).toEqual({
    node: [],
    host: [
      'close', 'exportAs', 'go', 'keepRecoveryCopy', 'leave', 'load', 'onCommand', 'onConflict', 'onDocument', 'openDropped', 'openLink', 'print',
      'save', 'saveAs', 'setDirty',
    ],
    popup: true,
    network: 'blocked',
    inlineScript: false,
  })
  const address = page.url()
  await page.evaluate(() => {
    location.href = 'https://example.com'
  })
  await page.waitForTimeout(300)
  expect(page.url()).toBe(address)
})
