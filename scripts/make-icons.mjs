/*
 * Makes the icon files of each system from assets/icon/reed.svg. Run after changing the drawing:
 *
 *   npm run icons
 *
 * Electron draws the pictures, so nothing else is needed. The results are kept in git.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'

const folder = join(import.meta.dirname, '../assets/icon')
const drawing = readFileSync(join(folder, 'reed.svg'), 'utf8')
/** The slit in the pen only blurs at small sizes. */
const simple = drawing.replace(/<path id="slit"[^>]*>/, '')

const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const ICNS_TYPES = { icp4: 16, icp5: 32, ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256, ic14: 512 }

const pictures = new Map()

// Not awaited here: Electron only becomes ready once this file has run to its end.
app.whenReady().then(makeIcons).then(() => app.quit(), (error) => {
  console.error(error)
  app.exit(1)
})

async function makeIcons() {
  const window = new BrowserWindow({ show: false })
  await window.loadURL('about:blank')
  for (const size of new Set([...ICO_SIZES, ...Object.values(ICNS_TYPES)])) {
    const svg = `data:image/svg+xml;base64,${Buffer.from(size <= 32 ? simple : drawing).toString('base64')}`
    const png = await window.webContents.executeJavaScript(`(async () => {
      const image = new Image(${size}, ${size})
      image.src = '${svg}'
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} })
      canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size})
      return canvas.toDataURL('image/png').split(',')[1]
    })()`)
    pictures.set(size, Buffer.from(png, 'base64'))
  }

  writeFileSync(join(folder, 'reed.ico'), ico(ICO_SIZES))
  writeFileSync(join(folder, 'reed.icns'), icns(ICNS_TYPES))
  writeFileSync(join(folder, 'reed.png'), pictures.get(512))
}

/** A list of sizes and places, then the pictures themselves. */
function ico(sizes) {
  const list = Buffer.alloc(6 + sizes.length * 16)
  list.writeUInt16LE(1, 2)
  list.writeUInt16LE(sizes.length, 4)
  let place = list.length
  sizes.forEach((size, i) => {
    const entry = 6 + i * 16
    const { length } = pictures.get(size)
    list.writeUInt8(size % 256, entry)
    list.writeUInt8(size % 256, entry + 1)
    list.writeUInt16LE(1, entry + 4)
    list.writeUInt16LE(32, entry + 6)
    list.writeUInt32LE(length, entry + 8)
    list.writeUInt32LE(place, entry + 12)
    place += length
  })
  return Buffer.concat([list, ...sizes.map((size) => pictures.get(size))])
}

function icns(types) {
  const part = (type, content) => {
    const start = Buffer.alloc(8)
    start.write(type, 'latin1')
    start.writeUInt32BE(content.length + 8, 4)
    return Buffer.concat([start, content])
  }
  return part('icns', Buffer.concat(Object.entries(types).map(([type, size]) => part(type, pictures.get(size)))))
}
