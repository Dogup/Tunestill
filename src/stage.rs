//! Decides when the YouTube page has to be "on stage" (visible to the browser engine).
//!
//! Hiding the page saves rendering work. A new recording can stay silent while
//! hidden, so keep it on behind our interface until the first sound.
use crate::geometry::Mode;
use std::time::{Duration, Instant};

/// A first start installs the ad blocker as well, so this has to be generous.
const PATIENCE: Duration = Duration::from_secs(35);
/// A paused song keeps its page this long, so that the play key of the keyboard goes on working.
const REST_PAUSED: Duration = Duration::from_secs(2 * 3600);
/// A page with nothing to play is only a cost.
const REST_EMPTY: Duration = Duration::from_secs(5 * 60);
/// A report of the page can still speak of the time before the person pressed pause.
const LATE: Duration = Duration::from_millis(1500);
/// A player that breaks down stops first and names the reason later, at worst with one of its regular reports.
/// The buttons and the media keys are told apart from that; this is for a stop nobody has explained.
const BREAKDOWN: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Stage {
    mode: Mode,
    started: bool,
    wanted: bool,
    /// Since when we have been waiting for the first sound.
    waking_since: Option<Instant>,
    /// Since when nothing has been playing.
    idle_since: Option<Instant>,
    /// When the person stopped the music. What they stopped never comes back by itself.
    halted_at: Option<Instant>,
    /// Since when the page itself says that nothing plays.
    still_since: Option<Instant>,
}

impl Stage {
    /// `wanted`: whether music should start by itself.
    pub fn new(mode: Mode, wanted: bool) -> Self {
        Self { mode, started: false, wanted, waking_since: None, idle_since: None, halted_at: None, still_since: None }
    }

    pub fn page_loading(&mut self) {
        self.started = false;
    }

    pub fn reported(&mut self, playing: bool, seconds: f64) {
        if playing && seconds > 0.0 {
            self.started = true;
            self.wanted = true;
        }
    }

    pub fn halt(&mut self, now: Instant) {
        self.halted_at = Some(now);
    }

    pub fn halted(&self) -> bool {
        self.halted_at.is_some()
    }

    pub fn go(&mut self) {
        self.halted_at = None;
    }

    /// What the page says about playing, in every report that is not an error.
    pub fn heard(&mut self, playing: bool, now: Instant) {
        if playing {
            self.still_since = None;
            // Started again with a media key or on the page itself.
            if self.started && self.halted_at.is_some_and(|t| now - t > LATE) { self.go(); }
        } else {
            self.still_since.get_or_insert(now);
        }
    }

    /// The page began to play although the person pressed pause while it was loading.
    pub fn unwelcome(&self, playing: bool) -> bool {
        playing && self.halted_at.is_some() && !self.started && !self.in_front()
    }

    /// Whether the silence is the person's own choice, so that an error needs no rescue.
    pub fn stopped_by_person(&self, now: Instant) -> bool {
        !self.waking() && (self.halted_at.is_some() || self.still_since.is_some_and(|t| now - t >= BREAKDOWN))
    }

    /// The user pressed play or pause. Returns true when the page must be woken before it can play.
    pub fn toggled(&mut self) -> bool {
        if self.started {
            return false;
        }
        self.wanted = !self.wanted;
        self.wanted
    }

    /// The person opened a video themselves, so it should play.
    pub fn picked(&mut self) {
        self.wanted = true;
        self.started = false;
        self.waking_since = None;
        self.still_since = None;
        self.go();
    }

    /// Nothing on this page is going to play, so there is no reason to keep it on.
    pub fn nothing_to_play(&mut self) {
        self.wanted = false;
    }

    /// The page is gone; the next play has to open it again.
    pub fn rest(&mut self) {
        *self = Self::new(self.mode, false);
    }

    /// Looks at the clock. Called whenever something changed.
    pub fn watch(&mut self, playing: bool, now: Instant) {
        let waiting = self.waking() && !self.in_front();
        self.waking_since = if waiting { self.waking_since.or(Some(now)) } else { None };
        self.idle_since = if playing || self.on() { None } else { self.idle_since.or(Some(now)) };
    }

    /// When to stop hoping for a first sound.
    pub fn give_up_at(&self) -> Option<Instant> {
        self.waking_since.map(|t| t + PATIENCE)
    }

    /// When an unused page may be closed.
    pub fn rest_at(&self) -> Option<Instant> {
        self.idle_since.map(|t| t + if self.started { REST_PAUSED } else { REST_EMPTY })
    }

    pub fn started(&self) -> bool {
        self.started
    }

    pub fn waking(&self) -> bool {
        self.wanted && !self.started
    }

    pub fn set_mode(&mut self, mode: Mode) {
        self.mode = mode;
    }

    pub fn in_front(&self) -> bool {
        self.mode == Mode::Browse
    }

    pub fn on(&self) -> bool {
        self.in_front() || self.waking()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_stays_on_until_the_first_sound_then_goes_dark() {
        let mut s = Stage::new(Mode::Widget, true);
        assert!(s.on() && !s.in_front());
        s.reported(true, 0.0);
        assert!(s.on(), "must not close before there is sound");
        s.reported(true, 0.4);
        assert!(!s.on());
    }

    #[test]
    fn music_the_person_stopped_does_not_come_back_by_itself() {
        let (t0, s) = (Instant::now(), Duration::from_secs);
        // Paused, and later the page breaks down.
        let mut a = Stage::new(Mode::Widget, true);
        a.reported(true, 5.0);
        a.heard(true, t0);
        assert!(!a.stopped_by_person(t0 + s(1)), "an error while playing must be recovered from");
        a.halt(t0 + s(2));
        a.heard(true, t0 + s(2)); // a report from just before
        assert!(a.stopped_by_person(t0 + s(2)));
        // Stopped in a way the app only hears of as silence.
        let mut b = Stage::new(Mode::Widget, true);
        b.reported(true, 5.0);
        b.heard(false, t0);
        assert!(!b.stopped_by_person(t0 + s(1)), "a broken player goes quiet first too");
        assert!(!b.stopped_by_person(t0 + s(12)), "and may name the reason only with its next report");
        assert!(b.stopped_by_person(t0 + s(60)));
        // Paused while the page was still loading.
        let mut c = Stage::new(Mode::Widget, true);
        assert!(!c.unwelcome(true));
        c.toggled();
        c.halt(t0);
        assert!(c.unwelcome(true) && c.stopped_by_person(t0));
        c.picked();
        assert!(!c.unwelcome(true) && !c.stopped_by_person(t0 + s(20)));
        // Started again with a media key, then broken: rescued as usual.
        a.heard(true, t0 + s(9));
        assert!(!a.stopped_by_person(t0 + s(9)));
    }

    #[test]
    fn switching_after_a_long_pause_does_not_pass_the_silence_to_the_next_song() {
        let now = Instant::now();
        let mut s = Stage::new(Mode::Player, true);
        s.reported(true, 12.0);
        s.halt(now);
        s.heard(false, now);
        s.picked();
        assert!(s.waking() && s.on());
        s.nothing_to_play();
        assert!(!s.stopped_by_person(now + BREAKDOWN));
    }

    #[test]
    fn a_reload_while_hidden_wakes_the_page_again() {
        let mut s = Stage::new(Mode::Player, true);
        s.reported(true, 5.0);
        s.page_loading();
        assert!(s.on());
        s.reported(true, 0.2);
        assert!(!s.on());
    }

    #[test]
    fn starting_paused_costs_nothing_until_play_is_pressed() {
        let mut s = Stage::new(Mode::Widget, false);
        assert!(!s.on());
        assert!(s.toggled(), "the first play must wake the page");
        assert!(s.on());
        s.reported(true, 1.0);
        assert!(!s.on());
        assert!(!s.toggled(), "the next pause goes to the page");
    }

    #[test]
    fn leaving_the_home_page_without_a_choice_goes_dark() {
        let mut s = Stage::new(Mode::Browse, false);
        s.page_loading();
        s.set_mode(Mode::Player);
        assert!(!s.on());
        s.set_mode(Mode::Browse);
        s.picked();
        s.set_mode(Mode::Player);
        assert!(s.on(), "must stay on until the chosen video plays");
        s.nothing_to_play();
        assert!(!s.on());
    }

    #[test]
    fn browsing_always_shows_the_page() {
        let mut s = Stage::new(Mode::Player, true);
        s.reported(true, 5.0);
        s.set_mode(Mode::Browse);
        assert!(s.on() && s.in_front());
        s.set_mode(Mode::Widget);
        assert!(!s.on());
    }

    #[test]
    fn waiting_for_the_first_sound_has_an_end() {
        let t = Instant::now();
        let after = |s| t + Duration::from_secs(s);
        let mut s = Stage::new(Mode::Player, false);
        s.watch(false, t);
        assert_eq!(s.give_up_at(), None);
        s.picked();
        s.watch(false, t);
        s.page_loading();
        s.watch(false, after(20));
        assert_eq!(s.give_up_at(), Some(after(35)), "a reload does not extend the time");
        s.picked();
        s.watch(false, after(30));
        assert_eq!(s.give_up_at(), Some(after(65)), "a new choice means new time");
        s.reported(true, 0.5);
        s.watch(true, after(31));
        assert_eq!(s.give_up_at(), None);
    }

    #[test]
    fn nobody_is_hurried_while_looking_at_the_page() {
        let mut s = Stage::new(Mode::Browse, true);
        s.watch(false, Instant::now());
        assert_eq!((s.give_up_at(), s.rest_at()), (None, None));
    }

    #[test]
    fn a_long_unused_page_is_closed_and_play_opens_it_again() {
        let t = Instant::now();
        let after = |s| t + Duration::from_secs(s);
        let mut s = Stage::new(Mode::Widget, true);
        s.reported(true, 5.0);
        s.watch(true, t);
        assert_eq!(s.rest_at(), None, "never while playing");
        s.watch(false, after(10));
        s.watch(false, after(500));
        assert_eq!(s.rest_at(), Some(after(7210)));
        s.rest();
        assert!(!s.on() && !s.started());
        assert!(s.toggled(), "the next play must open the page again");
        let mut home = Stage::new(Mode::Player, false);
        home.watch(false, t);
        assert_eq!(home.rest_at(), Some(after(300)), "sooner when there is nothing to play");
    }
}
