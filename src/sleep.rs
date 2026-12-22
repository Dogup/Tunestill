//! The sleep timer: after some minutes, or when the song that is playing ends.
use std::time::{Duration, Instant};

#[derive(Debug, Clone, PartialEq, Default)]
pub enum Sleep {
    #[default]
    Off,
    /// When, and which choice of the menu it was.
    At(Instant, &'static str),
    AfterSong(String),
}

impl Sleep {
    pub fn after(minutes: u64, choice: &'static str, now: Instant) -> Self {
        Self::At(now + Duration::from_secs(minutes * 60), choice)
    }

    /// The person moved on to another song, so "when this song ends" now means that one.
    pub fn follow(&mut self, id: &str) {
        if let Self::AfterSong(song) = self {
            *song = id.to_owned();
        }
    }

    /// Another song is playing. True when the one we waited for has ended by itself.
    pub fn song_ended(&self, playing: &str) -> bool {
        matches!(self, Self::AfterSong(song) if song != playing)
    }

    pub fn alarm(&self) -> Option<Instant> {
        match self { Self::At(at, _) => Some(*at), _ => None }
    }

    /// Whole minutes left, rounded up: "1" until the very end.
    pub fn minutes(&self, now: Instant) -> Option<u64> {
        self.alarm().map(|at| at.saturating_duration_since(now).as_secs().div_ceil(60))
    }

    pub fn choice(&self) -> &'static str {
        match self { Self::Off => "sleep:off", Self::At(_, choice) => choice, Self::AfterSong(_) => "sleep:song" }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_end_of_the_song_is_noticed_but_the_persons_own_choice_is_not_an_end() {
        let mut s = Sleep::AfterSong("a".into());
        assert!(!s.song_ended("a"));
        assert!(s.song_ended("b"), "YouTube moved on to the next one");
        s.follow("c");
        assert!(!s.song_ended("c"), "the person chose another song");
        assert!(s.song_ended("d"));
    }

    #[test]
    fn a_timer_counts_down_in_whole_minutes_and_ignores_songs() {
        let now = Instant::now();
        let mut s = Sleep::after(15, "sleep:15", now);
        assert_eq!(s.minutes(now), Some(15));
        assert_eq!(s.minutes(now + Duration::from_secs(61)), Some(14));
        assert_eq!(s.minutes(now + Duration::from_secs(899)), Some(1));
        assert_eq!(s.minutes(now + Duration::from_secs(2000)), Some(0));
        s.follow("x");
        assert_eq!((s.choice(), s.song_ended("y")), ("sleep:15", false));
        assert_eq!(Sleep::Off.minutes(now), None);
    }
}
