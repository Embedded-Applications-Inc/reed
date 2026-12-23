import { describe, expect, it } from 'vitest'
import { linkAction, localPath } from '../../src/desktop/main/localLinks.ts'
import { imageUrl } from '../../src/shared/images.ts'

const document = 'C:\\notes\\day\\a.md'

describe('files next to a document', () => {
  it.each([
    ['pic.png', 'C:\\notes\\day\\pic.png'],
    ['../img/my%20pic.png?v=2#x', 'C:\\notes\\img\\my pic.png'],
    ['D:/pics/a.png', 'D:\\pics\\a.png'],
    ['file:///C:/a%20b.png', 'C:\\a b.png'],
  ])('finds %s', (source, path) => {
    expect(localPath(source, document, 'win32')).toBe(path)
  })

  it.each(['//evil.example/share/a.png', '\\\\evil.example\\share\\a.png', 'file://evil.example/share/a.png', '%5C%5C%3F%5CUNC%5Cevil%5Ca.png', '\\\\.\\pipe\\x', '%5C%5Cevil%5Cshare%5Ca.png', '', '%E0%A4%A', 'a%00.png'])(
    'refuses %j, which could reach another computer or is broken',
    (source) => {
      expect(localPath(source, document, 'win32')).toBeNull()
    },
  )

  it('stays on the share that the document came from', () => {
    const shared = '\\\\server\\team\\a.md'
    expect(localPath('b.png', shared, 'win32')).toBe('\\\\server\\team\\b.png')
    expect(localPath('\\\\other\\team\\b.png', shared, 'win32')).toBeNull()
  })

  it('needs a saved document for relative addresses, and works on other systems', () => {
    expect(localPath('a.png', null, 'win32')).toBeNull()
    expect(localPath('../a.png', '/home/me/b/c.md', 'linux')).toBe('/home/me/a.png')
  })
})

describe('following a link', () => {
  it('opens web pages and documents, and never runs anything', () => {
    const follow = (target: string) => linkAction(target, document, 'win32')
    expect(follow('https://a.b/c')).toEqual({ open: 'web', url: 'https://a.b/c' })
    expect(follow('mailto:a@b.c')).toEqual({ open: 'web', url: 'mailto:a@b.c' })
    expect(follow('../b.md#part')).toEqual({ open: 'document', path: 'C:\\notes\\b.md' })
    expect(follow('setup.exe')).toEqual({ open: 'folder', path: 'C:\\notes\\day\\setup.exe' })
    for (const bad of ['javascript:alert(1)', 'ms-settings:x', 'search-ms:query=x', '//evil/share/a.md', 'https://']) expect(follow(bad)).toBeNull()
  })
})

it('image addresses: the web over https, embedded pictures, or through the host', () => {
  const url = (source: string) => imageUrl('base://x/', source)
  expect(url('https://a.b/c.png')).toBe('https://a.b/c.png')
  expect(url('data:image/png;base64,AA')).toBe('data:image/png;base64,AA')
  expect(url('../my pic.png')).toBe('base://x/..%2Fmy%20pic.png')
  expect(url('C:\\a.png')).toBe('base://x/C%3A%5Ca.png')
  for (const bad of ['http://a.b/c.png', 'data:text/html,x', 'javascript:x', '  ']) expect(url(bad)).toBeNull()
})
