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

Segoe UI Variable Display, which comes with Windows 11; Segoe UI on Windows 10. The song is 22 px / 650; when it does not fit it is not cut but set in two lines of 17 px. The artist is 14 px / 400, the time 13 px with figures of equal width. On the widget: 15 px and 12.5 px.

## Size

Player 380 x 436, widget 200 x 206. The window is larger by 20 px at the sides, 34 above and 30 below, for the shadow and the cards behind. Corners get smaller from the outside in: 18, 14, 9.

## Movement

Things move only when something changes hands, and they follow the deck. Next: the old still slides behind the sheet in one piece and the new one lights up from below it. Previous: the same still comes back the same way. The cards behind take a step forward. The stills of two songs never blend into each other, and the sheet and its buttons never move (320 and 360 ms). Apart from the waiting line nothing moves all the time, and the clock is drawn once a second.

When animations are off in Windows nothing changes place; one still softly turns into the other in 180 ms.

## The panel

126 px high, so that most of the player is picture. The buttons are 48 px. Beside them and as high together lie the time and, under it, the volume, which reaches the right edge.

## The scene of the moment

The first 20 seconds belong to the still. After that the picture shows, every 20 seconds and after a jump, what the video shows at that moment. It comes from the small previews YouTube uses while seeking (at most 320 x 180), so nothing more of the video is loaded. A black moment is passed over. When the scene is the same picture as the still, the sharper still stays. The scene takes over softly in 0.9 s, because the song did not change hands, and the accent stays that of the song.

## The still

The largest still YouTube made from the middle of the video (`maxres2`, `sd2`, `hq2`, `mq2`, in that order). A live stream has none, so it uses its ordinary cover. Black bars are cropped when both sides have them equally; `sd2` and `hq2` are 4:3, so their own bars are cropped as well.
