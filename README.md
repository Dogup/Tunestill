# Tunestill · 0.1.9 Preview 6 Clean

A small Windows player for YouTube music. Minimise the cover to keep a widget on your desktop.

[Download Preview 6 Clean for Windows x64](https://github.com/Dogup/Tunestill/releases/download/v0.1.9-preview.6/Tunestill-0.1.9-preview.6-Clean-Windows-x64.zip) · [Stable version](https://github.com/Dogup/Tunestill/releases/latest)

Extract the ZIP and run **Tunestill Preview 6 Clean.exe**. This preview has its own settings, sign-in and history. It loads no extensions and includes no ad blocker.

## In Preview 6

Click **…** or right-click the player for repeat, shuffle, a link to the current song and the widget. Choose a section to open the full settings view. Playback controls stay on the cover. **Apply** saves the design and window preferences. Use the back arrow to return one level or the × on the cover to discard edits. Playback actions and sleep timers take effect immediately.

| Quick menu | Pattern preview |
| --- | --- |
| ![Quick actions below the player](docs/quick-menu.png) | ![Ginkgo on the controls, with twelve illustrated pattern choices](docs/patterns.png) |
| ![Lyrics preview and timing](docs/lyrics.png) | ![Tray or quit, with a remembered choice](docs/close.png) |

These screenshots use the player interface with fictional artwork, wallpaper, track data and sample text.

- **Appearance → Patterns** has 12 new prints and the original basics. Select **Panel** or **Cover**, pick a motif, then adjust the strength of each layer. **Your PNG** accepts a local image. Hold the overlapping squares to compare with the saved design.
- Press **V** in the full player to open **Lyrics**. Enable **Automatic lyrics · LRCLIB** and click **Apply**. For supported public tracks, Tunestill looks for timed lyrics first. Try **Next match** if available or adjust **Timing**. The left side shows sample text when synced lines are unavailable.
- Press **D** to edit upcoming tracks. Pin a song to keep its place during **Shuffle**, drag it to move it or remove it from this queue. **Undo** brings back the last edit. Your YouTube playlist and listening history stay intact.
- Open **… → Keyboard** and enable **Windows media controls** for media keys and Windows playback controls. The player and widget remember their positions separately for different screen layouts.
- If YouTube cuts off a guest stream, the player tries to resume and no longer stops just because it was the third cut. Interruptions and slow seeks still occur. See the earlier Preview 4 [measurements and limitations](docs/recovery-measurements.md).

The older screenshots and resource measurements below are from the stable version.

![Tunestill playing a song, its open deck, the picture beside the panel, and two desktop widgets](docs/tunestill.png)

With frosted glass on, your desktop shines through the pictures:

![The player in two layouts and a widget with frosted glass, an orange sun on the desktop glowing through the pictures](docs/frosted-glass.png)

*Both pictures are put together from the real interface. The songs, the artwork and the desktop are made up, and the blur is drawn to look as Windows does it.*

Installation and administrator privileges are not required. The executable is unsigned and Windows may display a warning. Tunestill needs Windows 10 or 11 x64 with Microsoft Edge WebView2, which Windows 11 already has. It was tested on Windows 11 only.

## Lyrics in the horizontal player

With the picture on either side, press **V**. Tick **Automatic lyrics · LRCLIB** and select **Apply**. The player keeps the horizontal layout. Timed lyrics appear over the cover. Click a timed line to jump to it. Open **Lyrics source** for matching options or **Text & shading** for type size, colours and contrast.

If a match is missing, check the message after **Apply**. The player skips searches for private, unlisted and unverified videos. A public track can still lack a matching entry. You can select **Lyrics source → Open YouTube captions** to try the video's own captions separately.

## Why

Leaving a browser open all day just to hear music costs memory and processor time for a picture nobody watches. Measured on one computer with the same video:

| | Memory | Processor |
| --- | --- | --- |
| Tunestill, playing | 267 MB | 6% of one core |
| Tunestill, after a long pause | 87 MB | under 1% |
| The YouTube page open inside Tunestill | 435 MB | 15% of one core |

Tunestill keeps the YouTube page visible to the browser engine until playback starts, then hides it to reduce rendering work. WebView2 chooses the audio buffer size. WebView2 may still decode some video in the background.

## Using it

Press **Choose a song on YouTube** and click a video. The real YouTube page opens in the same window and Tunestill returns to the player. To use your own account, sign in on that page.

- Paste a YouTube link with Ctrl+V, or drop one on the window.
- The card right behind the picture is the next song. Click it to play it.
- Click the back card, press **D** or use **Ctrl+F** to open the deck. Type a few words to filter tracks, upcoming songs and history on this computer. Try `baris manco` for Barış Manço. Use ↓ and Enter to choose a result. Enter in the search field searches YouTube. Esc closes the deck.
- In a mix with chapters, the button beside the clock shows the track number. Click it to see the track list centred on the current song. Click a row to jump there. Paused music stays paused. **Up next & history** switches to the other cards.
- Click the clock to switch between the full mix and the current track. The picture and the seek bar always show the whole recording. Repeat and the end timer apply to the whole mix.
- For recordings of 15 minutes or more, the little play button with a time on a recent card continues from there. Click the rest of the card to play from the start. A visit shorter than 30 seconds into a recording keeps your old position. The last 30 seconds count as finished.

| Action | Result |
| --- | --- |
| Minimise, or double-click the picture | Switch to the desktop widget |
| Drag the picture | Move the window |
| **Appearance → Cover art** | Black and white progress, frosted glass, opacity and blur |
| The stack in the bar above the picture | Hide or show the cards of the next songs behind it |
| The half-filled frame in that bar | Move the picture to the right of the panel, to the left, or back above it |
| The pin in that bar | Keep Tunestill above all other windows |
| The arrow in that bar | Hide the picture and keep only the panel. Click the strip that stays beside the panel to bring it back |
| Point at Tunestill in the taskbar | Previous, play or pause, and next under the preview |
| Mouse wheel | Volume |
| Right-click | All options: repeat, shuffle, sleep timer, theme, picture, widget position |
| Space, ← →, ↑ ↓ | Play or pause, 10 seconds, volume |
| N, P, M, R, L, D | Next, previous, mute, repeat, like, deck |

Clicking × on the player or pressing Alt+F4 asks whether to keep playing in the tray or quit. Check **Don’t ask again** before choosing to remember it. To change it later, open **… → Window → Close button**, select **Ask every time**, **Keep playing in the tray** or **Quit Tunestill**, then click **Apply**. The tray menu still has a direct quit command.

## Privacy

This preview keeps its own YouTube session, settings and listening history in `%LOCALAPPDATA%\Tunestill Preview 6 Clean`. Clear under Recently played removes history entries and resume positions. Settings retain the current song. The local breaks.txt file records the time, position, interruption category and recovery duration. It omits video IDs.

Automatic lyrics are off by default. When enabled, the player sends the title and artist of verified public recordings or chapters to LRCLIB. A result stays in memory for the current recording. Timing adjustments and hidden matches are stored locally by recording and chapter. Use **Clear timing & hidden matches**, then **Apply** to remove them. To remove the entire preview profile, quit Preview 6 Clean from the tray first and delete only its own folder.

## Optional browser remote

The experimental Chrome remote is separate from the Windows download. Run `node companion/package.mjs ../Tunestill-Remote` to create an unpacked extension. It attaches when explicitly clicked on a YouTube watch tab. The tab handles playback and seeking. The remote has no native Windows controls, queue editing or lyric lookup.

## Good to know

Tunestill is an independent project and is not affiliated with YouTube or Google. It drives the normal YouTube page, so a change on YouTube's side can break it until Tunestill is updated.

If a seek stalls during playback, the player can reopen the recording at the last position you chose. Pausing cancels this recovery. If the stream is stuck for more than a second, Tunestill asks the player to resume at the same position, and after two seconds it reopens the recording. All of this happens up to three times in a row without music in between. A fresh page that fails at once is given two, then six seconds before the next try. It keeps the last playing position in memory so you hear as little of the previous passage as possible. A brief gap can still occur. You can press **Try again** to retry manually. Long recordings keep their saved position if the stream fails to start.

## Build

Build on Windows x64 with [Rust](https://rustup.rs) and the Visual Studio C++ build tools. For this edition use `cargo build --release --locked --features clean --target x86_64-pc-windows-msvc`. The separate `build.ps1` script rebuilds the **non-Clean** package, deletes the existing release directory and downloads uBlock Origin Lite.

```powershell
cargo test --locked --features clean
node --test test/*.test.mjs
node test/side-lyrics.mjs
node test/studio.mjs
node test/panel.mjs
node test/page.mjs
```

`test/page.mjs` clicks and types through the interface in an invisible Chrome using offline covers. The design decisions are in [DESIGN.md](DESIGN.md).

For an offline Windows smoke test, build with `cargo build --locked --features clean,probe` and run `node test/panel-native.mjs target/debug/tunestill.exe`. This test creates a disposable profile, opens the UI off-screen and verifies the remembered close choices across restarts without opening the media page.

The following scripts drive an invisible, muted copy built with `cargo build --features probe`. Use a separate test profile for each script.

- `node test/return.mjs <exe>` checks the first launch, loading an older history, seeking, quitting, reopening, using the resume button and clearing history. It creates its own temporary profile and blocks network lookups.
- `node test/recovery.mjs <exe> <empty folder>` breaks the stream in several ways on a fake watch page on this computer and measures how long the silence lasts. It needs `openssl`, no network, and about six minutes. `--measure` prints the numbers without judging them, to compare two builds. A busy processor adds seconds, so compare them in turns.
- `node test/offline.mjs <exe> <empty folder>` checks what Tunestill does without a connection.
- `node test/playback.mjs <exe> <empty folder>` checks live YouTube playback with a test tone and a spoken clip. It measures decoded audio and playback time across a pause, a seek, the widget, returning from history and hiding in the tray.
- `node test/seek.mjs <exe> <empty folder>` checks distant seeks in both directions, including three quick changes of mind. It waits for decoded audio at the final destination.
- `node test/continuity.mjs <exe> <empty folder>` follows a two-minute test tone, measuring media progress, page reloads and media-clock delays above 50 ms. It cannot measure speaker output. It distinguishes a recovery that held the position from an uninterrupted run.
- `node test/e2e.mjs <exe> <empty folder>` uses the real YouTube. Run it again on the same folder with `second` and then `third` at the end for the other parts. Do not repeat it many times in a row: YouTube slows down anonymous sessions that start often.

## License

[MIT](LICENSE). The licences of the libraries used are in `THIRD-PARTY.txt` inside the ZIP.
