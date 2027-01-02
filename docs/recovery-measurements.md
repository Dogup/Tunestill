# Recovery, Preview 3 against Preview 4

Measured on 2 January 2027 with `test/recovery.mjs` on a fake watch page on this computer: no network, no
sound, no YouTube. The numbers show what the app does after a break. They say nothing about how often YouTube
breaks off, and nothing about what can be heard.

Silence in milliseconds, three rounds of each build in turns. Another program kept the processor at 100 %,
which explains the single slow rounds.

| Scenario | Preview 3 | Preview 4 |
| --- | --- | --- |
| Stream cut, next page works | 835, 1014, 913 | 1583, 1009, 887 |
| Stream cut, next page fails at once | 11545, 10913, 10972 | 3929, 3966, 3958 |
| Data stops, asking again helps | 3142, 2808, 3720 | 3672, 1370, 1384 |
| Data stops for good | 3193, 2895, 3359 | 5597, 2749, 2726 |
| Seek that lands | 164, 152, 167 | 154, 155, 161 |

| Scenario, one round | Preview 3 | Preview 4 |
| --- | --- | --- |
| Seek that never lands, 45 s | 27 page loads, no end, no message | 4 page loads, then an error with Try again |
| Cut every 40 s, 220 s | music stops at the third cut | 5 cuts, 837 to 925 ms each, the music goes on |

In an earlier round under the same load, Preview 4 needed 3.0, 5.0 and 8.1 s for three of the 40 s cuts.
Preview 3 then also took 3.1 and 3.2 s for the same cut.

## On YouTube itself, as a guest

Measured on the same day on www.youtube.com with probe builds: muted, not signed in, a fresh profile for every
run, a one-hour test tone. Builds ran side by side. Nobody listened; a gap is time without an advancing media
clock. The processor was 87 to 99 % busy before the runs.

YouTube broke the stream off at 44 s in all four playback runs and in a fifth, traced run. The page then says
"Something went wrong. Refresh or try again later."

| Playback, 200 s | Preview 3 | Preview 4, run 1 | run 2 | run 3 |
| --- | --- | --- | --- | --- |
| Cuts | 3 | 1 | 4 | 1 |
| Silence after each cut, s | 16.9, 1.8, then stopped | 10.2 | 5.1, 2.2, 1.0, 1.2 | 18.0 |
| Music played, s | 122.6 | 188.4 | 189.4 | 180.9 |

The long silence after the first cut is not the reopening. In the traced run the page was back after 0.6 s,
YouTube showed two adverts for about 2 s, and then sent no data for the song for 7.5 s.

| Ten distant seeks | Landed within 15 s | Median | Slowest landing | Page reopened |
| --- | --- | --- | --- | --- |
| Preview 3 | 8 | 186 ms | 1885 ms | 1 |
| Preview 4 | 9 | 1394 ms | 2259 ms | 6 |
| Preview 4, 360 ms patience for every seek | 9 | 248 ms | 3037 ms | 2 |
| Preview 4, 900 ms patience | 10 | 2161 ms | 7044 ms | 8 |
| Preview 4, 6000 ms patience | 9 | 3968 ms | 7310 ms | 9 |

One run each. Some pages answer every seek in about 0.2 s and others none until they are opened again, so these
runs do not show that either build seeks faster. Waiting longer did not help the pages that do not answer, so the
patience stays as it was. Every seek that missed ran into an advert. Loading the song again inside the same page,
as an experiment, took 2.4 to 3.9 s and missed once in five tries, so it was not adopted.

The last of three quick seeks won, and a pause during a seek held, in all five runs.

Not measured: playback while signed in, and what can be heard.
