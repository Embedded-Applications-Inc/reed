import { chmod, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { describeError, hashBytes, hashOnDisk, readDocument, writeSafely } from '../../src/desktop/main/files.ts'
import { encodeText } from '../../src/shared/textFormat.ts'

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'reed-test-'))
})
afterEach(() => rm(folder, { recursive: true, force: true }))

const samples = new URL('../samples/', import.meta.url)

describe('files', () => {
  it('opens and saves every sample without changing a byte', async () => {
    const names = await readdir(samples)
    expect(names.length).toBeGreaterThan(4)
    for (const name of names) {
      const original = await readFile(new URL(name, samples))
      const path = join(folder, name)
      await writeFile(path, original)
      const document = await readDocument(path)
      await writeSafely(path, encodeText(document.text, document.format))
      expect(Buffer.compare(await readFile(path), original), name).toBe(0)
    }
    expect((await readdir(folder)).sort(), 'no temporary files left').toEqual(names.sort())
  })

  it('creates a new file and replaces an existing one', async () => {
    const path = join(folder, 'new.md')
    await writeSafely(path, Buffer.from('one'))
    await writeSafely(path, Buffer.from('two'))
    expect(await readFile(path, 'utf8')).toBe('two')
    expect(await hashOnDisk(path)).toBe(hashBytes(Buffer.from('two')))
  })

  it('leaves a read-only file alone and says why', async () => {
    const path = join(folder, 'locked.md')
    await writeFile(path, 'original')
    await chmod(path, 0o444)
    const error = await writeSafely(path, Buffer.from('changed')).catch((reason: unknown) => reason)
    expect(describeError(error)).toContain('read-only')
    expect(await readFile(path, 'utf8')).toBe('original')
    expect(await readdir(folder)).toEqual(['locked.md'])
    await chmod(path, 0o666)
  })

  it('fails without leaving anything behind when the folder is missing', async () => {
    const error = await writeSafely(join(folder, 'gone', 'a.md'), Buffer.from('x')).catch((reason: unknown) => reason)
    expect(describeError(error)).toContain('no longer exists')
  })

  it('updates the linked file and keeps the link', async (context) => {
    const real = join(folder, 'real.md')
    const link = join(folder, 'link.md')
    await writeFile(real, 'one')
    try {
      await symlink(real, link)
    } catch {
      return context.skip('This account may not create links')
    }
    await writeSafely(link, Buffer.from('two'))
    expect(await readFile(real, 'utf8')).toBe('two')
    expect((await readdir(folder)).sort()).toEqual(['link.md', 'real.md'])
  })

  it('refuses folders and reports a missing file as null', async () => {
    await expect(readDocument(folder)).rejects.toThrow('folder')
    expect(await hashOnDisk(join(folder, 'none.md'))).toBeNull()
  })
})
