//! Decides whether a song YouTube broke off is opened again without asking.
//!
//! YouTube sometimes stops sending a song halfway, again and again. As long as every fresh start
//! brings some more music, the app keeps going. A song that gets nowhere is left to the person.
use std::time::{Duration, Instant};

/// Fresh starts in a row that brought no music.
const TRIES: u8 = 3;
/// This much music after a fresh start means that it helped.
const HELPED: f64 = 10.0;
/// Until then an error can still come from the page that is being replaced.
const OLD_PAGE: Duration = Duration::from_secs(4);

#[derive(Debug, Default)]
pub struct Rescue {
    song: String,
    tries: u8,
    opened: Option<Instant>,
    /// Music heard since the last fresh start, and the report it was counted up to.
    played: f64,
    last: Option<(f64, Instant)>,
}

impl Rescue {
    pub fn from_old_page(&self, now: Instant) -> bool {
        self.opened.is_some_and(|t| now - t < OLD_PAGE)
    }

    /// The song broke off. Returns whether to open it again now, and counts that try.
    pub fn broke(&mut self, song: &str) -> bool {
        if self.song != song { (self.song, self.tries) = (song.to_owned(), 0); }
        if self.tries >= TRIES { return false; }
        self.tries += 1;
        true
    }

    /// The song is being opened afresh.
    pub fn opened(&mut self, now: Instant) {
        (self.opened, self.played, self.last) = (Some(now), 0.0, None);
    }

    /// The person asked for another go, so counting starts over.
    pub fn asked(&mut self) {
        *self = Self::default();
    }

    /// Called for every report. `t` is the position; jumps do not count as music.
    pub fn heard(&mut self, song: &str, sounding: bool, t: f64, now: Instant) {
        if self.tries == 0 || self.song != song { return; }
        if !sounding { self.last = None; return; }
        if let Some((before, at)) = self.last { self.played += (t - before).clamp(0.0, (now - at).as_secs_f64()); }
        self.last = Some((t, now));
        if self.played >= HELPED { self.tries = 0; }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(t0: Instant, s: f64) -> Instant { t0 + Duration::from_secs_f64(s) }

    #[test]
    fn a_song_that_moves_on_after_every_break_is_always_opened_again() {
        let (t0, mut r) = (Instant::now(), Rescue::default());
        for i in 0..20 {
            let start = f64::from(i) * 45.0;
            assert!(r.broke("a"), "break {i}");
            r.opened(at(t0, start));
            for s in 0..40 { r.heard("a", true, start + f64::from(s), at(t0, start + f64::from(s))); }
        }
    }

    #[test]
    fn a_song_that_gets_nowhere_is_left_to_the_person() {
        let (t0, mut r) = (Instant::now(), Rescue::default());
        for i in 0..3 {
            assert!(r.broke("a"));
            r.opened(at(t0, f64::from(i) * 6.0));
            r.heard("a", true, 78.0, at(t0, f64::from(i) * 6.0 + 1.0));
            r.heard("a", true, 80.0, at(t0, f64::from(i) * 6.0 + 3.0));
        }
        assert!(!r.broke("a"));
        assert!(!r.broke("a"), "stays stopped");
        r.asked();
        assert!(r.broke("a"), "pressing play gives it new tries");
    }

    #[test]
    fn a_jump_or_a_silent_stretch_is_not_music() {
        let (t0, mut r) = (Instant::now(), Rescue::default());
        for _ in 0..3 { assert!(r.broke("a")); }
        r.opened(t0);
        r.heard("a", true, 5.0, at(t0, 1.0));
        r.heard("a", true, 200.0, at(t0, 2.0));
        r.heard("a", false, 200.0, at(t0, 3.0));
        r.heard("a", true, 230.0, at(t0, 33.0));
        assert!(!r.broke("a"));
    }

    #[test]
    fn returning_to_a_recording_is_a_new_request() {
        let (now, mut r) = (Instant::now(), Rescue::default());
        for _ in 0..3 { assert!(r.broke("a")); }
        r.opened(now);
        r.heard("b", true, 1.0, at(now, 1.0));
        r.asked();
        assert!(!r.from_old_page(at(now, 2.0)));
        for _ in 0..3 { assert!(r.broke("a")); }
        assert!(!r.broke("a"));
    }

    #[test]
    fn another_song_has_its_own_tries() {
        let mut r = Rescue::default();
        for _ in 0..3 { assert!(r.broke("a")); }
        assert!(!r.broke("a") && r.broke("b"));
    }

    #[test]
    fn an_error_right_after_opening_belongs_to_the_old_page() {
        let (t0, mut r) = (Instant::now(), Rescue::default());
        assert!(!r.from_old_page(t0));
        r.opened(t0);
        assert!(r.from_old_page(at(t0, 1.0)) && !r.from_old_page(at(t0, 5.0)));
    }
}
