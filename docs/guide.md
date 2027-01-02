# Tunestill player guide

[Back to Tunestill](../README.md) · [Shortcuts](#shortcuts) · [Local data](#local-data) · [Playback](#playback) · [Build and test](#build-and-test)

## Installation

Use Windows 10 or 11 x64 with Microsoft Edge WebView2. Testing has been on Windows 11. Extract the whole ZIP into a folder you can write to. Tunestill needs no installer or administrator privileges. The executables are unsigned and Windows may display a warning.

| Edition | Download | Open |
| --- | --- | --- |
| Stable | [0.1.8 ZIP](https://github.com/Dogup/Tunestill/releases/download/v0.1.8/Tunestill-0.1.8-Windows-x64.zip) · [SHA-256](https://github.com/Dogup/Tunestill/releases/download/v0.1.8/Tunestill-0.1.8-Windows-x64.zip.sha256) | `Tunestill.exe` |
| Preview | [0.1.9 Preview 6 Clean ZIP](https://github.com/Dogup/Tunestill/releases/download/v0.1.9-preview.6/Tunestill-0.1.9-preview.6-Clean-Windows-x64.zip) · [SHA-256](https://github.com/Dogup/Tunestill/releases/download/v0.1.9-preview.6/Tunestill-0.1.9-preview.6-Clean-Windows-x64.zip.sha256) | `Tunestill Preview 6 Clean.exe` |

To verify a download, run `Get-FileHash -Algorithm SHA256 .\Tunestill-0.1.8-Windows-x64.zip` in PowerShell from the download folder, substituting the filename you downloaded. Compare the hash with the matching SHA-256 file.

Keep the two editions in different folders. Each has its own WebView2 profile. Signing in to YouTube inside one edition leaves the other session alone.

## The player

Click **Choose a song on YouTube** to open YouTube inside Tunestill. Select a video to return to the player. You can also paste a link with **Ctrl+V** or drop it on the player.

![Stable player, deck, horizontal layout and widgets](tunestill.png)

*The stable interface with fictional songs and artwork. The [frosted glass illustration](frosted-glass.png) simulates the Windows blur.*

- **Up next.** Click the card immediately behind the cover to play it. Click the back card or press **D** to open the deck. In Preview 6, use the grip to drag a track, or focus the grip and press **Alt+↑** or **Alt+↓**. Click the grip to play that track next. Star a track to pin it during shuffle. Use **×** to remove a track, **↶** to undo or **Reset** to restore the original order.
- **Search.** Type a few words to filter tracks, upcoming songs and history. For example, `baris manco` finds Barış Manço. Press **↓** and **Enter** to play a result. **Enter** in the search box searches YouTube. **Esc** closes the deck.
- **Chapters.** Click the track number next to the clock to see the track list. Choose a chapter to jump there. **Up next & history** takes you back to the other cards. Click the clock to change the time display. The progress bar, repeat and end timer always refer to the full mix.
- **Resume.** For recordings at least 15 minutes long, a recent card shows a play button with a time. Click it to resume, or click the rest of the card to start over. A visit shorter than 30 seconds preserves the saved position. The last 30 seconds count as finished.

## Shortcuts

| Control | Action |
| --- | --- |
| Space | Play or pause |
| ← / → | Go back or forward 10 seconds |
| ↑ / ↓ or mouse wheel | Adjust volume |
| N / P | Next or previous |
| M / R / L | Mute, repeat or like |
| D or Ctrl+F | Open the deck and search |
| V in Preview 6 | Open lyrics settings in the full player |
| Drag the cover | Move the window |
| Double-click the cover | Switch between player and widget |
| Right-click | Open the menu |
| Hover over the taskbar icon | Show previous, play or pause, and next |

In **stable**, the buttons beside the title toggle monochrome progress and frosted glass. Find opacity and blur under **Picture**. The toolbar on the cover lets you show the stack, move the picture above or beside the controls, pin the window or hide the picture. Click the remaining strip to bring the picture back.

Closing **stable** hides it in the tray and keeps playback running. Right-click and choose **Quit Tunestill** to exit. **Preview 6** asks what to do. Change a saved answer under **… → Window → Close button** and click **Apply**.

## Preview 6 settings

Click **…** to open the quick menu. Playback actions and timers take effect immediately. For design or window changes, **Apply** saves the changes, the back arrow goes up one level and the **×** on the settings cover discards edits.

- **Lyrics.** Press **V**, enable **Automatic lyrics · LRCLIB**, then **Apply**. This optional lookup sends the artist and title to LRCLIB for eligible public tracks. It favours timed results. If the words look wrong, try **Lyrics source → Next match** when available, hide the result or open YouTube captions. The timing buttons move synced lines in 0.1-second steps. A preview labelled **sample text** shows the design only.
- **Appearance.** Choose **Patterns → Panel** or **Cover**. Each can have its own print and strength. With **Your PNG**, use **Centre** to align the image. Keep combinations of colours and patterns under **Saved styles**.
- **Window.** Choose **Apply & open Yörünge** to switch to the compact widget. Use the arrow on its round cover to return to the full player.
- **Keyboard.** Enable **Windows media controls** to use media keys and Windows playback controls.

## Local data

The player stores its settings, WebView2 profile, recent tracks and resume positions locally.

| Edition | Data folder |
| --- | --- |
| Stable | `%LOCALAPPDATA%\Tunestill` |
| Preview 6 Clean | `%LOCALAPPDATA%\Tunestill Preview 6 Clean` |

**Clear** under **Recently played** removes the recent entries and saved positions. The current song stays in settings so the player can reopen it. The stable history holds up to 20 songs. When playback stops unexpectedly, `breaks.txt` can contain the time, song and reason. Review it for personal information before sharing any excerpt in a public issue.

To remove an edition’s local data, turn off **Start with Windows** if you enabled it, quit that edition and delete only its data folder. This also removes its YouTube sign-in.

### Extensions in stable

The stable ZIP contains an unmodified copy of [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home), a separate GPL-3.0 program. See [YouTube’s guidance on ad blockers](https://support.google.com/youtube/answer/14129599). To start without the bundled extension, remove the `extensions` folder from the extracted ZIP before the first launch. Preview 6 Clean loads no extensions.

The bundled copy has no automatic updater inside Tunestill. For a manual update, quit the player, replace the contents of `%LOCALAPPDATA%\Tunestill\extensions\ubol` with the unpacked Chromium release from the extension project and restart. Other unpacked Chromium extensions go in separate folders next to `ubol`.

## Playback

Tunestill keeps the YouTube page visible to WebView2 until playback starts, then hides it to reduce rendering work. WebView2 controls the audio buffer and may still decode video. YouTube changes can affect playback.

Guest sessions may cut out around 44 seconds. A seek can also take longer than expected. In stable, a stalled seek can trigger one reopen at the most recent position you selected. Pausing cancels that recovery. If the stream stalls for more than two seconds, Tunestill asks the player to resume. A reported player error can trigger up to three consecutive reopens.

Preview 6 can keep trying after repeated interruptions. A recovery can still leave an audible gap. [Earlier recovery measurements and limitations](https://github.com/Dogup/Tunestill/blob/v0.1.9-preview.6/docs/recovery-measurements.md) explain what was measured.

Use **Try again** to retry manually. A failed start preserves a long recording’s saved position. When [reporting an issue](https://github.com/Dogup/Tunestill/issues), include the edition, Windows version, guest or signed-in playback and roughly when the problem happened. Keep account details and private links out of the report.

<details>
<summary>Resource use in an earlier stable build</summary>

These measurements used the same video on one computer. They describe that run only.

| State | Memory | CPU, share of one core |
| --- | --- | --- |
| Playing | 267 MB | 6% |
| After a long pause | 87 MB | Under 1% |
| YouTube page open inside Tunestill | 435 MB | 15% |

</details>

## Build and test

On Windows x64, install [Rust](https://rustup.rs), the Visual Studio C++ build tools and a recent Node.js for the interface tests. From `main`, run `.\build.ps1` to create the stable ZIP in `release`. Use the [Preview 6 tag](https://github.com/Dogup/Tunestill/tree/v0.1.9-preview.6) for the preview code.

```powershell
cargo test --lib
node --test test/ui.test.mjs test/youtube.test.mjs
node test/page.mjs
```

`test/page.mjs` drives the interface in headless Chrome with offline covers. See [design decisions](../DESIGN.md) for the thinking behind the deck.

For a local comparison on `main`, `cargo build --release --features clean` builds **Tunestill Temiz**. It uses `%LOCALAPPDATA%\Tunestill Temiz`, skips extensions and leaves the Windows startup entry alone. Pause one player before comparing it with another.

<details>
<summary>Offline and live playback probes for stable</summary>

Build with `cargo build --features probe`. Use a fresh, empty test profile for each script. The last four scripts contact YouTube.

| Command | What it checks |
| --- | --- |
| `node test/return.mjs <exe>` | Creates its own offline profile. Checks first launch, old history, seeking, restart, resume and clearing history. |
| `node test/offline.mjs <exe> <empty folder>` | No connection |
| `node test/playback.mjs <exe> <empty folder>` | Decoded audio and time across pause, seek, widget, history and tray |
| `node test/seek.mjs <exe> <empty folder>` | Distant seeks and three rapid changes of target |
| `node test/continuity.mjs <exe> <empty folder>` | Two-minute tone, media progress, page reloads and clock delays above 50 ms. This cannot measure speaker output. |
| `node test/e2e.mjs <exe> <empty folder>` | Live YouTube. Repeat with the same profile and append `second`, then `third`, for the other parts. Frequent runs can trigger guest throttling. |

</details>

Tunestill uses the [MIT licence](../LICENSE). The release ZIP contains `THIRD-PARTY.txt` with library licences.
