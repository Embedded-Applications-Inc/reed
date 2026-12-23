import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/editor/export/markdownHtml.ts'

const html = async (markdown: string): Promise<string> => (await markdownToHtml(markdown)).html.trim()

describe('Markdown to HTML', () => {
  it.each([
    ['a *b* **c** ~~d~~ `e<f`', '<p>a <em>b</em> <strong>c</strong> <del>d</del> <code>e&lt;f</code></p>'],
    ['**a *b* c**', '<p><strong>a <em>b</em> c</strong></p>'],
    ['1 < 2 & \\*x\\* &copy;', '<p>1 &lt; 2 &amp; *x* &copy;</p>'],
    // Lines stay lines, as in the editor.
    ['one\ntwo  \nthree', '<p>one<br>\ntwo<br>\nthree</p>'],
    ['# One #', '<h1 id="one">One</h1>'],
    ['Two\n===', '<h1 id="two">Two</h1>'],
    ['# Same\n# Same', '<h1 id="same">Same</h1>\n<h1 id="same-1">Same</h1>'],
    ['- a\n- b', '<ul>\n<li>a</li>\n<li>b</li>\n</ul>'],
    ['- a\n\n- b', '<ul>\n<li><p>a</p></li>\n<li><p>b</p></li>\n</ul>'],
    ['- a\n  - b\n- c', '<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul></li>\n<li>c</li>\n</ul>'],
    ['3. a\n4. b', '<ol start="3">\n<li>a</li>\n<li>b</li>\n</ol>'],
    ['- [x] a', '<ul>\n<li class="task"><input type="checkbox" disabled checked> a</li>\n</ul>'],
    ['> a\n> b', '<blockquote>\n<p>a<br>\nb</p>\n</blockquote>'],
    ['> - a\n>\n> b', '<blockquote>\n<ul>\n<li>a</li>\n</ul>\n<p>b</p>\n</blockquote>'],
    ['---', '<hr>'],
    ['    a\n      b', '<pre><code>a\n  b</code></pre>'],
    ['> ```\n> a\n>\n> b\n> ```', '<blockquote>\n<pre><code>a\n\nb</code></pre>\n</blockquote>'],
    ['[a](b.md "t")', '<p><a href="b.md" title="t">a</a></p>'],
    ['[a][x]\n\n[x]: https://e.com', '<p><a href="https://e.com">a</a></p>'],
    ['[a] stays', '<p>[a] stays</p>'],
    ['www.e.com and <x@y.z>', '<p><a href="https://www.e.com">www.e.com</a> and <a href="mailto:x@y.z">x@y.z</a></p>'],
    ['[https://a.com](https://b.com)', '<p><a href="https://b.com">https://a.com</a></p>'],
    ['![a "b"](c.png)', '<p><img src="c.png" alt="a &quot;b&quot;"></p>'],
    ['H<sub>2</sub>O<br>x', '<p>H<sub>2</sub>O<br>x</p>'],
    // Not HTML that Reed shows, so the reader sees what was typed.
    ['List<T> and <b>open', '<p>List&lt;T&gt; and &lt;b&gt;open</p>'],
    ['a <!-- note --> b', '<p>a  b</p>'],
    ['<!-- note -->', ''],
    ['<script>x()</script>', '&lt;script>x()&lt;/script>'],
    ['<details>\n<summary>S</summary>\n\n*a*\n\n</details>', '<details>\n<summary>S</summary>\n<p><em>a</em></p>\n</details>'],
    ['---\ntitle: x\n---\n\na', '<p>a</p>'],
  ])('%j', async (markdown, expected) => {
    expect(await html(markdown)).toBe(expected)
  })

  it('writes tables', async () => {
    const result = await html('| a | b |\n|---|--:|\n| `x\\|y` | **z** |\n| only |')
    expect(result.replaceAll('\n', '')).toBe(
      '<table><thead><tr><th>a</th><th align="right">b</th></tr></thead><tbody>' +
        '<tr><td><code>x|y</code></td><td align="right"><strong>z</strong></td></tr><tr><td>only</td><td align="right"></td></tr></tbody></table>',
    )
  })

  it('colours code in a known language', async () => {
    const result = await html('```js\nconst a = "<b>"\n```')
    expect(result).toMatch(/^<pre><code><span class="[^"]+">const<\/span> /)
    expect(result).toContain('&quot;&lt;b&gt;&quot;')
    expect(await html('```nonsense\na\n```')).toBe('<pre><code>a</code></pre>')
  })

  it('sets formulas and diagrams aside to be drawn', async () => {
    const { html, drawn } = await markdownToHtml('$x$ costs $5\n\n$$\ny\n$$\n\n```mermaid\npie\n```\n\n| $a\\|b$ |\n|---|')
    expect(drawn).toEqual([
      { kind: 'math', source: 'x', block: false },
      { kind: 'math', source: expect.stringContaining('y'), block: true },
      { kind: 'diagram', source: 'pie', block: true },
      { kind: 'math', source: 'a|b', block: false },
    ])
    expect(html).toContain('<p><span data-reed="0"></span> costs $5</p>')
    expect(html).toContain('<div data-reed="2"></div>')
  })

  it('takes the title from the first heading', async () => {
    expect((await markdownToHtml('text\n\n## A *B* & `C`\n\n# D')).title).toBe('A B & C')
    expect((await markdownToHtml('text')).title).toBe('')
  })
})
