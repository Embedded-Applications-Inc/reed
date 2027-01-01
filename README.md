# Reed

**Markdown that looks finished while you write it.** Reed is a small desktop Markdown editor for Windows and Linux.

![Reed showing a document with a table, a formula and a diagram, and its outline beside it](screenshot.png)

## Write and read in the same place

There is no preview pane. Headings, tables, math and diagrams appear as you type, and the Markdown shows only where your cursor is.

Your files stay plain Markdown. Reed never reformats a document when it opens or saves it, so your git diffs show only what you changed.

## Features

- **Math and diagrams:** LaTeX formulas and Mermaid diagrams, drawn in place and offline
- **Tables:** move between cells with `Tab`, and tidy the columns when you ask
- **Finding your way:** an outline, find and replace, and a source view one key away
- **Export and print:** a PDF, a single web page with its images, formulas and diagrams inside, or paper
- **Safe with your work:** unsaved text comes back after a crash
- **Light and dark** themes that follow your system

## Install

**Windows:** download the installer from [Releases](https://github.com/Embedded-Applications-Inc/reed/releases) and run it.

**Linux:** paste this into a terminal. Run it again to update.

```bash
wget -qO- https://raw.githubusercontent.com/Embedded-Applications-Inc/reed/main/install-linux.sh | bash
```

## Build from source

With [Node.js](https://nodejs.org) 22.12 or later:

```bash
npm install
npm start
```

The [guide](docs/guide.md) covers every feature, keyboard shortcuts and packaging.

## License

[MIT](LICENSE)
