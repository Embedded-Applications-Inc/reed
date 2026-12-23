# Reed: open questions

Things not settled yet. When one is answered, move it to **Settled** with the date and reason, and update [BUILD-PLAN.md](BUILD-PLAN.md) if it changes the work.

## 1. What should the phone version do?

**Status:** open. The approach is settled (see [Settled](#settled)): a web app that uses the same editor. What it needs to do is not. **Decide by:** the end of step 2.

- [ ] Is it for reading, quick edits, or full writing? Reading alone is far simpler.
- [ ] Android, iPhone, or both? Phone, tablet, or both?
- [ ] Where would the files live: on the device, in a cloud drive, or in a git repository?
- [ ] Where would the web app be hosted? It needs an `https` address.

**Trials**

- [ ] Editor in a phone browser: typing, selection, backspace next to rendered items. Ready to try with `npm run phone`
- [ ] Chrome on Android: open a file and save back to it, since sources disagree on whether that works

If saving files on phones turns out to be too limited, look again at Capacitor or Tauri.

## 2. Will other people install Reed?

**Status:** open. If so, budget for signing certificates, which avoid security warnings on install. **Decide by:** the start of step 5.

## 3. Is there a Mac available?

**Status:** open. Building and testing the macOS desktop version needs one. **Decide by:** the start of step 5.

## 4. Which Typora features are missing from the plan?

**Status:** open. List the ones you use most, so version 1 covers them. **Decide by:** the start of step 4.

## Settled

### Electron on the desktop, a web app for phones

**Decided by Cliff, 22 December 2026.** Desktop comes first, and the phone version follows later.

- **Why Electron:** saving files matters most on the desktop, rendering is the same on every system, and PDF export is built in.
- **Why a web app for phones:** it reuses the same TypeScript editor, needs no app store, and needs no Mac to support iPhones.
- **What it asks of the code:** `src/editor` stays free of Electron code, and every file operation goes through one small interface.
- **Not chosen:** Tauri for everything, Capacitor, and WebAssembly. The comparison is below.

#### What is Tauri?

Tauri is a toolkit for turning a web-based interface into an installable app, like Electron. Two things set it apart:

- **It uses the web engine already on the device** instead of shipping its own, so apps are much smaller. Tauri says a minimal app can be under 600 KB.
- **It covers Android and iOS** as well as Windows, macOS and Linux.

Reed's editor would still be TypeScript. The part that opens files and manages windows would use Tauri's ready-made plugins, plus some Rust where those fall short.

#### The options

| | Electron only | Electron, then Capacitor for mobile | Tauri for everything |
| --- | --- | --- | --- |
| Desktop | Yes | Yes | Yes |
| Android and iOS | No | Yes, as a second app shell | Yes, from one project |
| Editor code | TypeScript | Same code in both | TypeScript |
| Desktop rendering | Same everywhere | Same everywhere | Can differ: Chromium-based on Windows, WebKit on macOS and Linux |
| PDF export | Built in | Built in on desktop | No official cross-platform method found; needs a trial |
| Install size | Roughly 100 MB or more | Same on desktop | Much smaller |
| Extra setup on this PC | None | Android Studio for Android | Rust and Microsoft C++ Build Tools, plus Android Studio for Android |

#### What about WebAssembly, or a web app?

These are two separate ideas.

**WebAssembly** lets code written in languages such as Rust or C++ run inside a web page. It does not replace the app shell: something still has to provide the window and open files. It also cannot change what is on the page without going through JavaScript, and showing and editing text on a page is most of what Reed does. CodeMirror, KaTeX and Mermaid are already JavaScript, so using WebAssembly for the whole editor would mean replacing them for little gain. It could still suit one heavy job later, such as creating PDFs without a browser engine.

**A web app** runs Reed in the browser, with an option to install it to the home screen or desktop. It uses the same TypeScript editor and needs no WebAssembly.

| | Web app |
| --- | --- |
| Runs on | Any device with a modern browser, including phones |
| Getting it to people | Send a link. No app store, no installer signing, and no Mac needed for iPhones |
| Opening and saving real files | Works in Chrome and Edge on desktop. Not available in Safari (including iPhone) or Firefox, which can only import a file and download a copy. Sources disagree about Chrome on Android |
| Opening `.md` files by double-click | Possible for an installed app in some browsers; marked experimental |
| Images stored next to a document | Needs permission to the whole folder, where that is supported |
| PDF export | Through the browser's print window |
| Needs | An `https` address to host it, and offline support if it should work without a connection |

It is a good way to reach phones cheaply, but a poor replacement for the desktop app, because saving files is the part browsers restrict most.

#### True whichever way we go

- **An installed iOS app needs a Mac to build.** Apple's Xcode only runs on macOS. A web app avoids this.
- **Files work differently on phones.** Apps are kept to their own folder unless you pick a file. Tauri's file dialogs support Android and iOS but cannot pick a folder there, which affects images stored next to a document.
- **Typing needs real testing.** People have reported CodeMirror problems with on-screen keyboards, such as backspace next to rendered items on Android and missing selection handles on iOS. We don't know which are still present.
- **The layout needs work.** Menus, the outline and `Ctrl` shortcuts all need touch versions.

## Sources

Checked 22 December 2026.

- [What is Tauri?](https://v2.tauri.app/start/)
- [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
- [Web engines Tauri uses](https://v2.tauri.app/reference/webview-versions/)
- [Tauri file dialogs](https://v2.tauri.app/plugin/dialog/) and [file access](https://v2.tauri.app/plugin/file-system/)
- [WebAssembly concepts](https://developer.mozilla.org/en-US/docs/WebAssembly/Guides/Concepts)
- [Browser support for opening and saving real files](https://caniuse.com/native-filesystem-api), and [Chrome's own page](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access), which disagree about Android
- [Installing web apps](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) and [opening file types with them](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/file_handlers)
- [CodeMirror: backspace next to rendered items on Android](https://discuss.codemirror.net/t/cant-backspace-on-empty-line-with-widget-on-android-in-cm6/3557)
- [CodeMirror: missing selection handles on iOS](https://discuss.codemirror.net/t/ios-safari-missing-selection-drag-handles/9679)
