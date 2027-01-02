<p align="center">
  <img src="assets/tunestill.png" width="68" alt="">
</p>

<h1 align="center">Tunestill</h1>

<p align="center">
  <strong>Play music from YouTube on Windows.</strong><br>
  The cover stays still. The music plays on.
</p>

<p align="center">
  <a href="https://github.com/Dogup/Tunestill/releases/download/v0.1.8/Tunestill-0.1.8-Windows-x64.zip"><strong>Download 0.1.8</strong></a>
  &nbsp; · &nbsp;
  <a href="https://github.com/Dogup/Tunestill/releases/download/v0.1.9-preview.6/Tunestill-0.1.9-preview.6-Clean-Windows-x64.zip"><strong>Try Preview 6</strong></a>
</p>

![Tunestill Preview 6 on a moonlit desktop with a listener in red headphones, a horizontal player showing a vinyl record, a cable car widget and the Yörünge widget.](docs/desktop.png)

<p align="center">
  Windows 10 &amp; 11 x64 &nbsp; · &nbsp; Portable ZIP &nbsp; · &nbsp; MIT
</p>

## Start listening

Extract the ZIP, run the player and paste a YouTube link with <kbd>Ctrl</kbd> + <kbd>V</kbd>. You can also drop a link on the cover or choose a song on YouTube inside the app.

Drag the cover to move the player. Double-click it to switch between the full player and a desktop widget.

- **[Stable 0.1.8](https://github.com/Dogup/Tunestill/releases/tag/v0.1.8)** · Run `Tunestill.exe` for stacked covers, chapters, history and [frosted glass](docs/frosted-glass.png). Includes uBlock Origin Lite.
- **[0.1.9 Preview 6 Clean](https://github.com/Dogup/Tunestill/releases/tag/v0.1.9-preview.6)** · Run `Tunestill Preview 6 Clean.exe` for the version pictured here, with lyrics, queue editing and new ways to customise the player. It loads no extensions.

Extract the preview into its own folder. It keeps a separate YouTube sign-in, history and settings. Both editions need Microsoft Edge WebView2. The executables are unsigned, so Windows may show a warning. [Setup and checksums](docs/guide.md#installation)

## Find one song in a two-hour mix

Click the track number beside the clock to see the chapters around the current song. Pick a title to jump straight there. If you paused to look, the player stays paused. Click the clock to switch between song time and mix time.

![The deck shows upcoming songs and recent plays on the left. On the right, Attic Lights is highlighted as track five of twelve in a mix.](docs/deck.png)

**The queue lives behind the cover.** Click the next card to play it, or press <kbd>D</kbd> to search the deck. In Preview 6, drag a song into place, star it to hold its spot during **Shuffle**, or remove it and undo the edit. Changes stay in this queue. Your YouTube playlist and listening history stay intact.

**Pick up where you left off.** For recordings of 15 minutes or longer, click the time on a recent card to resume. Click the rest of the card to start over.

## Inside Preview 6

### Lyrics and artwork

<p align="center">
  <a href="docs/lyrics.png"><img src="docs/lyrics.png" width="386" alt="Kılıf lyrics over the cover, with four layouts and timing controls"></a>
  <a href="docs/patterns.png"><img src="docs/patterns.png" width="386" alt="Ginkgo leaves on the dark control panel and twelve illustrated patterns"></a>
</p>

**Follow the words.** Press <kbd>V</kbd> and choose **Işık**, **Kılıf**, **B yüzü** or **Ufuk**. Adjust the type, shading and timing. When synced lyrics are missing, the editor lets you try the layout with labelled sample text.

To fetch lyrics, enable **Automatic lyrics · LRCLIB** and click **Apply**. This is off by default. It sends the artist and title of eligible public tracks to LRCLIB.

**Give the cover and controls different textures.** Open **… → Appearance → Patterns**. Try a faint Ginkgo print on the panel, vinyl grooves on the cover or your own PNG. Set the strength of each layer separately. Hold the overlapping squares to compare with your saved design.

### Quick controls and the Yörünge widget

<p align="center">
  <a href="docs/quick-menu.png"><img src="docs/quick-menu.png" width="386" alt="Quick actions and settings below the horizontal player"></a>
  <a href="docs/close.png"><img src="docs/close.png" width="386" alt="The close prompt offers background playback, quit and a remembered choice"></a>
</p>

- **While you work** — Click **…** or right-click for repeat, shuffle, a sleep timer and the widget. The playback controls stay within reach while you edit settings.
- **In widget mode** — Turn on **Yörünge** under **Window** for a circular progress ring and vertical controls. The player and widget remember their positions for each monitor setup. Enable media keys under **Keyboard → Windows media controls**.
- **When you close the window** — Keep playing in the tray or quit. Tick **Don’t ask again** to remember your choice. To bring the prompt back, choose **Window → Close button → Ask every time → Apply**.

*These views were captured from the Preview 6 interface with fictional tracks, artwork, wallpaper and sample text.*

## Playback and privacy

Tunestill is written in Rust and uses YouTube’s own player in WebView2. Guest playback can still cut out around 44 seconds, and seeking can take longer than expected. The player tries to resume. [Playback notes](docs/guide.md#playback) · [Report a problem](https://github.com/Dogup/Tunestill/issues)

Tunestill has no server of its own. Your settings, recent plays and saved positions live on this PC. [Local data and extensions](docs/guide.md#local-data)

## Build and explore

The `main` branch builds the stable player. For the version in the screenshots, use the [Preview 6 source](https://github.com/Dogup/Tunestill/tree/v0.1.9-preview.6).

[Player guide and shortcuts](docs/guide.md) · [Build and tests](docs/guide.md#build-and-test) · [Design decisions](DESIGN.md) · [MIT licence](LICENSE)

Tunestill is an independent project with no affiliation to YouTube or Google.
