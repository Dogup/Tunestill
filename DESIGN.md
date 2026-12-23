# Tunestill: design decisions

**Idea.** Tunestill is a deck of cards. On top lies one still from the song that plays, behind it the stills of the next two songs. A flat sheet covers the lower part of the still, and time runs along the edge of that sheet.

Direction: the full picture on top; modern, flat and minimal, with depth coming from the layers alone.

The name joins *tune* and *still*: the tune goes on, the picture stands still. In 0.1.0 it was called Kare, which is Turkish for "square" and "frame".

## Layers, from back to front

1. The song after next: 27 px in, 25 px up, 40% darker. A click opens the deck.
2. The next song: 13 px in, 13 px up, 20% darker. A click plays it.
3. The still: fills the card up to its upper edge.
4. The sheet: 18 px corners, a soft shadow upwards. Words and buttons live here.

Only these four layers show depth. Buttons, words and bars have no shadow, border or gradient.

## The open deck

It takes the place of the still. The sheet and the controls stay, so the music can be controlled while the deck is open. The cards overlap like sleeves in a record crate; each sleeve wears a dark tone of its own still (`frame.js`, `sleeveColour`), with the still on its left. The ground is dark in both themes, because this is where the stills are. The deck does not fit the widget, so asking for it there opens the player first.

## States

A state shows only when there is something to say. Otherwise the still is left alone.

- **Top left:** a small label while repeat or the sleep timer is on. With the pointer over the card, the place in the list or in the recording. On the widget it steps aside for the buttons.
- **Waiting:** "Starting" or "Waiting for the internet" in place of the artist. The time stops and a short piece travels along the line.
- **Error:** the still loses its colour, YouTube's own explanation shows, and the main button becomes "try again". On the widget, next stays visible too.
- **Empty:** the card in the middle is a button that opens YouTube.
- **Volume:** the widget has no slider; the level shows only while it changes.

## Recordings with chapters

In a long mix a chapter is a song: its name is the title and the name of the recording goes on the second line. The cuts in the line are where chapters begin.

## Taskbar

The preview of the player has previous, play or pause, and next under it. Their icons follow the colour of the Windows taskbar, not the theme chosen in Tunestill. The widget has no taskbar button.

## Colour

| | Light | Dark |
|---|---|---|
| Sheet | `#fbfbfa` | `#1b1e20` |
| Words | `#15181a` | `#f1f3f3` |
| Secondary words | `#5d656a` | `#a3abaf` |

There is one accent, picked from the still for every song (`frame.js`, `pickAccent`). It is used only for the time line and the heart of a liked song. A still without colour gets `rgb(211 64 47)`.

A faint rail runs along the whole edge under the time line. It shows what is left and, in the dark theme, separates the sheet from dark stills.

## Type

Segoe UI Variable Display, which comes with Windows 11; Segoe UI on Windows 10. The song is 22 px / 650 and gets smaller with its length, down to 16 px; a longer name is set in two lines of 15 to 13 px. Name and artist share a space of fixed height, so they never come close to the buttons. The artist is 14 px / 400, the time 13 px with figures of equal width. On the widget the song is 15 to 13 px, in two lines 12.5 to 11.5 px, and the artist 12.5 px.

## Size

Player 380 x 436, widget 200 x 206. The window is larger by 20 px at the sides, 34 above and 30 below, for the shadow and the cards behind. Corners get smaller from the outside in: 18, 14, 9.

## Movement

Things move only when something changes hands, and they follow the deck. Next: the old still slides behind the sheet in one piece and the new one lights up from below it. Previous: the same still comes back the same way. The cards behind take a step forward. The stills of two songs never blend into each other, and the sheet and its buttons never move (320 and 360 ms). Apart from the waiting line nothing moves all the time, and the clock is drawn once a second.

When animations are off in Windows nothing changes place; one still softly turns into the other in 180 ms.

## The panel

126 px high, so that most of the player is picture. The buttons are 48 px. Beside them and as high together lie the time and, under it, the volume, which reaches the right edge. The time starts where the volume line starts. In the upper right corner lie the like and the two looks of the picture; a look that is on has a faint ground.

## The two looks of the picture

A button in the dark bar, which shows under the pointer, takes the two cards behind away and brings them back.

- **Progress in black and white** (on at first): the picture loses its colour from the left, as far as the song has come, with a hairline at the edge so it can be read on a picture without colour as well. The time line steps aside and comes back under the pointer. Switched off, the ordinary line shows the time. 
- **Frosted glass** (off at first): Windows blurs what lies behind the window (`glass.rs`) and the picture lets it through, 65% opaque. Half of it is frost and half is clear, so shapes behind can still be made out. Both can be chosen in the menu under Picture. The cards behind are glass as well, just as clear. The panel stays solid, so words stay readable. A fine grain and a lit edge make it a sheet of glass. Windows has only one, strong blur, so a weaker one is made by letting the sharp view through it. Where Windows cannot do it, Tunestill says so and leaves it off.

## Beside the panel

The picture can also lie to the right or the left of the panel. It is then as high as the panel, 126 px, and 224 px wide, so a 16:9 cover is seen whole and its middle is the middle of the picture. The cards behind look out at its far side. The panel keeps its place and size on the screen whichever side the picture is on. The buttons lie on the picture in two rows. The deck needs more room: while it is open, the picture goes back above the panel.

## Always on top

A pin in the dark bar keeps what is shown now above all other windows; it is filled while it does. The player and the widget remember it separately, because the widget belongs on the desktop.

## Folded

The picture slides down behind the panel in 260 ms and takes the cards along. A strip of it, 26 px high, always stays above the panel with a small arrow: a click anywhere on it brings the picture back. What is left empty is cut off the window, so clicks go to what lies behind. The panel does not move. Beside the panel it folds the same way, to its own side.

## The still

The cover of the video, as it is seen on YouTube, in the largest size there is (`maxresdefault`, `sddefault`, `hqdefault`, `mqdefault`, in that order). It is fetched once and stays for the whole song. Black bars are cropped when both sides have them equally; `sddefault` and `hqdefault` are 4:3, so their own bars are cropped as well.
