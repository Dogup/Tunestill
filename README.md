# Tunestill

Tunestill is a small Windows player for YouTube music. The cover stays on screen while you listen. Minimise it and it becomes a widget on your desktop.

[Download Tunestill for Windows](https://github.com/Dogup/Tunestill/releases/latest)

![Tunestill playing a song, its open deck, the picture beside the panel, and two desktop widgets](docs/tunestill.png)

With frosted glass on, your desktop shines through the pictures:

![The player in two layouts and a widget with frosted glass, an orange sun on the desktop glowing through the pictures](docs/frosted-glass.png)

*Both pictures are put together from the real interface. The songs, the artwork and the desktop are made up, and the blur is drawn to look as Windows does it.*

Extract the ZIP and run Tunestill.exe. Installation and administrator privileges are not required. The executable is unsigned and Windows may display a warning. Tunestill needs Windows 10 or 11 x64 with Microsoft Edge WebView2, which Windows 11 already has. It was tested on Windows 11 only.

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
| The two buttons beside the title | Progress in black and white, and frosted glass. The menu has the opacity and blur under **Picture** |
| The stack in the bar above the picture | Hide or show the cards of the next songs behind it |
| The half-filled frame in that bar | Move the picture to the right of the panel, to the left, or back above it |
| The pin in that bar | Keep Tunestill above all other windows |
| The arrow in that bar | Hide the picture and keep only the panel. Click the strip that stays beside the panel to bring it back |
| Point at Tunestill in the taskbar | Previous, play or pause, and next under the preview |
| Mouse wheel | Volume |
| Right-click | All options: repeat, shuffle, sleep timer, theme, picture, widget position |
| Space, ← →, ↑ ↓ | Play or pause, 10 seconds, volume |
| N, P, M, R, L, D | Next, previous, mute, repeat, like, deck |

Closing the window hides Tunestill in the tray and the music goes on. To quit, right-click and choose **Quit Tunestill**.

## Privacy

Tunestill has no server of its own and collects nothing. Your YouTube session, settings and the last 20 songs, including saved positions for long recordings, stay in `%LOCALAPPDATA%\Tunestill`. **Clear** under Recently played removes those entries and positions. The current song stays in settings so the player can open where you left it. When the music stops by itself, the time, the song and the reason are written to `breaks.txt` there; it is never sent anywhere. To remove everything, turn off start with Windows if you used it, quit Tunestill and delete that folder.

For comparison, build with `cargo build --release --features clean`. This edition is labelled **Tunestill Temiz**. It opens beside the regular player, uses `%LOCALAPPDATA%\Tunestill Temiz` for its own session, settings and history, and loads no browser extensions. It leaves the Windows startup entry alone. Pause the first player before comparing the same recording. YouTube can still interrupt playback in either edition.

## Ad blocking and extensions

The ZIP includes an unmodified copy of [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home), a separate program under GPL-3.0. It does not update itself inside Tunestill. A new version of Tunestill brings a newer copy along when there is one. When ads come back before that, replace the contents of `%LOCALAPPDATA%\Tunestill\extensions\ubol` with the latest `chromium.zip` and restart Tunestill. Other unpacked Chromium extensions go into their own folder next to it.

Blocking ads is against the YouTube Terms of Service. To run Tunestill without it, delete the `extensions` folder from the extracted ZIP before the first start.

## Good to know

Tunestill is an independent project and is not affiliated with YouTube or Google. It drives the normal YouTube page, so a change on YouTube's side can break it until Tunestill is updated.

If a seek stalls during playback, the player can reopen the recording once at the last position you chose. Pausing cancels this recovery. If the stream is stuck for more than two seconds, Tunestill asks the player to resume at the same position. If YouTube reports an error, Tunestill can reopen the recording up to three times in a row. It keeps the last playing position in memory so you hear as little of the previous passage as possible. A brief gap can still occur. You can press **Try again** to retry manually. Long recordings keep their saved position if the stream fails to start.

## Build

Build on Windows x64 with [Rust](https://rustup.rs) and the Visual Studio C++ build tools. Run `./build.ps1` to create the release ZIP in `release`.

```powershell
cargo test --lib
node --test test/ui.test.mjs test/youtube.test.mjs
node test/page.mjs
```

`test/page.mjs` clicks and types through the interface in an invisible Chrome using offline covers. The design decisions are in [DESIGN.md](DESIGN.md).

Six more scripts drive an invisible, muted copy built with `cargo build --features probe`. Use a separate test profile for each script.

- `node test/return.mjs <exe>` checks the first launch, loading an older history, seeking, quitting, reopening, using the resume button and clearing history. It creates its own temporary profile and blocks network lookups.
- `node test/offline.mjs <exe> <empty folder>` checks what Tunestill does without a connection.
- `node test/playback.mjs <exe> <empty folder>` checks live YouTube playback with a test tone and a spoken clip. It measures decoded audio and playback time across a pause, a seek, the widget, returning from history and hiding in the tray.
- `node test/seek.mjs <exe> <empty folder>` checks distant seeks in both directions, including three quick changes of mind. It waits for decoded audio at the final destination.
- `node test/continuity.mjs <exe> <empty folder>` follows a two-minute test tone, measuring media progress, page reloads and media-clock delays above 50 ms. It cannot measure speaker output. It distinguishes a recovery that held the position from an uninterrupted run.
- `node test/e2e.mjs <exe> <empty folder>` uses the real YouTube. Run it again on the same folder with `second` and then `third` at the end for the other parts. Do not repeat it many times in a row: YouTube slows down anonymous sessions that start often.

## License

[MIT](LICENSE). The licences of the libraries used are in `THIRD-PARTY.txt` inside the ZIP.
