//! Decides whether a song YouTube broke off is opened again without asking.
//!
//! YouTube sometimes stops sending a song halfway, again and again. As long as every fresh start
//! brings some more music, the app keeps going. A song that gets nowhere is left to the person.
use std::time::{Duration, Instant};

/// Fresh starts in a row that brought no music.
const TRIES: u8 = 3;
/// This much music after a fresh start means that it helped.
const HELPED: f64 = 10.0;
/// Until then an error can still come from before the fresh start.
const OLD_PAGE: Duration = Duration::from_secs(4);
/// A page that still speaks after this long was never replaced, so it is listened to again.
const REPLACED: Duration = Duration::from_secs(20);
/// How long the second and the third try wait when the fresh page failed at once.
const PAUSES: [Duration; 2] = [Duration::from_secs(2), Duration::from_secs(6)];

#[derive(Debug, Default)]
pub struct Rescue {
    /// A stream that is cut at regular intervals plays well in between, so the tries above never add up.
    /// That rhythm is counted on its own, to tell the person once.
    interruptions: Option<(String, Instant, u8)>,
    song: String,
    tries: u8,
    opened: Option<Instant>,
    /// The load of the page that reported last, and the one that is being replaced by a fresh start.
    page: f64,
    replaced: Option<(f64, Instant)>,
    /// The fresh start happened inside the same page, so its number cannot tell old from new.
    in_place: bool,
    /// Music heard since the last fresh start, and the report it was counted up to.
    played: f64,
    last: Option<(f64, Instant)>,
}

impl Rescue {
    /// Counts cuts of established playback. True at the third one in the same rhythm, once.
    pub fn repeated_cut(&mut self, song: &str, now: Instant) -> bool {
        let count = match &self.interruptions {
            Some((id, last, count)) if id == song
                && (35..=80).contains(&now.duration_since(*last).as_secs()) => count.saturating_add(1),
            _ => 1,
        };
        self.interruptions = Some((song.to_owned(), now, count));
        count == 3
    }

    /// Whether a report comes from the page that is being replaced. The first word of the new one ends that.
    pub fn from_replaced(&mut self, page: f64, now: Instant) -> bool {
        if page == 0.0 { return false; }
        if self.replaced.is_some_and(|(old, since)| old == page && now - since < REPLACED) { return true; }
        (self.page, self.replaced) = (page, None);
        false
    }

    /// The same for an error that `from_replaced` cannot judge: only the time speaks then.
    pub fn from_old_page(&self, now: Instant) -> bool {
        (self.in_place || self.page == 0.0) && self.opened.is_some_and(|t| now - t < OLD_PAGE)
    }

    /// How long to wait before the try that `broke` has just allowed. A page that failed right after
    /// it was opened gets time to recover; music that was going on is brought back at once.
    pub fn pause_first(&self, now: Instant) -> Option<Duration> {
        if !self.opened.is_some_and(|t| now - t < OLD_PAGE) { return None; }
        PAUSES.get(usize::from(self.tries).checked_sub(2)?).copied()
    }

    /// The song broke off. Returns whether to open it again now, and counts that try.
    pub fn broke(&mut self, song: &str) -> bool {
        if self.song != song { (self.song, self.tries) = (song.to_owned(), 0); }
        if self.tries >= TRIES { return false; }
        self.tries += 1;
        true
    }

    /// The song is being opened afresh, on a new page.
    pub fn opened(&mut self, now: Instant) {
        self.restarted(now);
        self.in_place = false;
        if self.page != 0.0 { self.replaced = Some((self.page, now)); }
    }

    /// The player starts over on the page it is on.
    pub fn restarted(&mut self, now: Instant) {
        (self.opened, self.played, self.last, self.in_place) = (Some(now), 0.0, None, true);
    }

    /// The person asked for another go, so counting starts over.
    pub fn asked(&mut self) {
        *self = Self { page: self.page, replaced: self.replaced, ..Self::default() };
    }

    /// The person chose another second of the same song: new tries, and the rhythm of the cuts is lost.
    pub fn sought(&mut self) {
        (self.tries, self.interruptions) = (0, None);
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
    fn a_page_that_is_being_replaced_has_no_say() {
        let (now, mut r) = (Instant::now(), Rescue::default());
        assert!(!r.from_replaced(100.0, now));
        r.opened(now);
        assert!(r.from_replaced(100.0, now), "its clock may already be back at 0");
        // The new page may fail within the first second, and that has to be heard.
        assert!(!r.from_replaced(200.0, now) && !r.from_old_page(at(now, 0.5)));
        assert!(!r.from_replaced(100.0, now), "a page that comes back later is welcome");
        r.opened(now);
        r.asked();
        assert!(r.from_replaced(100.0, now), "a new choice does not bring the old page back");
        assert!(!r.from_replaced(100.0, at(now, 21.0)), "nothing came in its place");
        // Started over in the same page, or a page that gives no number: only the time can tell.
        assert!(!r.from_replaced(200.0, now));
        r.restarted(now);
        assert!(!r.from_replaced(200.0, now) && r.from_old_page(at(now, 1.0)) && !r.from_old_page(at(now, 5.0)));
    }

    #[test]
    fn a_fresh_page_that_fails_at_once_gets_a_moment() {
        let (now, mut r) = (Instant::now(), Rescue::default());
        assert!(r.broke("a"));
        assert_eq!(r.pause_first(now), None, "the first cut is mended at once");
        r.opened(now);
        assert!(r.broke("a"));
        assert_eq!(r.pause_first(at(now, 1.0)), Some(PAUSES[0]));
        assert_eq!(r.pause_first(at(now, 9.0)), None);
        r.opened(at(now, 3.0));
        assert!(r.broke("a"));
        assert_eq!(r.pause_first(at(now, 4.0)), Some(PAUSES[1]));
        assert!(!r.broke("a"));
        r.sought();
        assert!(r.broke("a"), "another second chosen by the person has its own tries");
    }

    #[test]
    fn recurring_cuts_are_told_once_and_never_end_the_music() {
        let (t, mut r) = (Instant::now(), Rescue::default());
        for (n, s) in [44., 98., 145., 190., 236.].into_iter().enumerate() {
            assert_eq!(r.repeated_cut("mix", at(t, s)), n == 2);
            assert!(r.broke("mix"));
            r.opened(at(t, s));
            r.heard("mix", true, s, at(t, s + 1.));
            r.heard("mix", true, s + 20., at(t, s + 21.));
        }
        r.asked();
        for (song, s) in [("mix", 280.), ("mix", 325.), ("new", 370.), ("new", 415.), ("new", 530.)] {
            assert!(!r.repeated_cut(song, at(t, s)));
        }
    }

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
