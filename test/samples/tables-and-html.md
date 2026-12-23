---
title: Tables and HTML
tags: [sample, reed]
---

# Tables and HTML

The lines above are settings that some tools read. Reed shows them as plain text.

## Tables

| Item | What it does | Price |
| :--- | :----------: | ----: |
| **Bold** | *slanted* and ~~gone~~ | $5 |
| `a \| b` | formula $\frac{a}{b}$ | 1,200 |
| [A link](https://example.com) | two<br>lines | 7 |
| Missing cells |
| Too many | b | c | dropped |

- A table in a list:

  | a | b |
  | --- | --- |
  | 1 | 2 |

> | In a quote | b |
> | --- | --- |
> | 1 | 2 |

## HTML

Press <kbd>Ctrl</kbd>+<kbd>S</kbd>, H<sub>2</sub>O, x<sup>2</sup>, <mark>marked</mark>, <u>underlined</u>, a<br>break.

<p align="center"><b>In the middle</b><br><a href="https://example.com">a link</a></p>

<details>
<summary>Folded away</summary>
<p>Hidden until opened.</p>
</details>

<table>
  <tr><th>HTML table</th><td>cell</td></tr>
</table>

These stay as text, because Reed does not run or load them:

<script>document.title = 'changed'</script>

<iframe src="https://example.com"></iframe>

<!-- A comment -->

## Last heading

The end.
