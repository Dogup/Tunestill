//! A song that is not playing right now: one that comes next, or one that was heard before.
use crate::address::{is_token, is_video_id};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Song {
    pub id: String,
    pub title: String,
    pub author: String,
    /// The YouTube list it was played from, so that the list goes on after it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub list: Option<String>,
}

impl Song {
    pub fn cleaned(mut self) -> Option<Self> {
        self.title = short(&self.title, 200);
        self.author = short(&self.author, 120);
        self.list = self.list.filter(|l| is_token(l));
        is_video_id(&self.id).then_some(self)
    }
}

/// Without control characters, and never longer than `max` letters.
pub fn short(s: &str, max: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(max).collect()
}

const KEEP: usize = 20;

/// Only local history holds a listening position. A suggestion cannot supply one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Recent {
    #[serde(flatten)]
    song: Song,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    resume: Option<u32>,
}

/// The last songs, newest first. Short on purpose: it is a way back, not a diary.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(transparent)]
pub struct History(Vec<Recent>);

impl History {
    pub fn songs(&self) -> impl ExactSizeIterator<Item = &Song> {
        self.0.iter().map(|entry| &entry.song)
    }

    /// Returns true when something changed and is worth saving.
    pub fn heard(&mut self, song: Song) -> bool {
        if self.songs().next() == Some(&song) {
            return false;
        }
        let resume = self.0.iter().find(|s| s.song.id == song.id).and_then(|s| s.resume);
        self.0.retain(|s| s.song.id != song.id);
        self.0.insert(0, Recent { song, resume });
        self.0.truncate(KEEP);
        true
    }

    /// A short visit should not wipe an earlier position. The last half minute counts as finished.
    pub fn position(&mut self, id: &str, at: f64, duration: f64) -> bool {
        if !(900.0..=604800.0).contains(&duration) || !at.is_finite() || at < 30.0 {
            return false;
        }
        let Some(entry) = self.0.iter_mut().find(|s| s.song.id == id) else { return false };
        let next = (at < duration - 30.0).then_some(at as u32);
        if entry.resume == next { return false; }
        entry.resume = next;
        true
    }

    pub fn resume(&self, id: &str) -> Option<(Song, f64)> {
        let entry = self.0.iter().find(|s| s.song.id == id)?;
        Some((entry.song.clone(), f64::from(entry.resume?)))
    }

    pub fn clear(&mut self) {
        self.0.clear();
    }

    pub fn cleaned(self) -> Self {
        Self(self.0.into_iter().filter_map(|entry| Some(Recent {
            song: entry.song.cleaned()?,
            resume: entry.resume.filter(|t| (30..604800).contains(t)),
        })).take(KEEP).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song(n: usize) -> Song {
        Song { id: format!("video{n:06}"), title: format!("Song {n}"), ..Song::default() }
    }
    fn order(h: &History) -> Vec<&str> {
        h.songs().map(|s| s.title.as_str()).collect()
    }

    #[test]
    fn a_song_heard_again_moves_to_the_top_instead_of_repeating() {
        let mut h = History::default();
        for n in [1, 2, 3, 1] { assert!(h.heard(song(n))); }
        assert_eq!(order(&h), ["Song 1", "Song 3", "Song 2"]);
        assert!(!h.heard(song(1)), "another report of the same song must not cause a write");
    }

    #[test]
    fn only_the_last_twenty_are_kept() {
        let mut h = History::default();
        for n in 0..50 { h.heard(song(n)); }
        assert_eq!((h.songs().len(), h.songs().next().unwrap().title.as_str(), h.songs().last().unwrap().title.as_str()), (20, "Song 49", "Song 30"));
    }

    #[test]
    fn old_history_gets_optional_positions_without_changing_the_song_or_its_order() {
        let raw = r#"[{"id":"iHzGIVI81H4","title":"Time"},{"id":"FyQ_5uLyFMo","title":"Mix","list":"PLx"}]"#;
        let mut history = serde_json::from_str::<History>(raw).unwrap().cleaned();
        let id = "FyQ_5uLyFMo";
        assert!(history.resume(id).is_none());
        assert!(!history.position(id, 325.0, 899.0));
        assert!(history.position(id, 325.8, 900.0));
        assert!(!history.position(id, 325.9, 900.0));
        let saved = serde_json::to_string(&history).unwrap();
        let old_reader: Vec<Song> = serde_json::from_str(&saved).unwrap();
        assert_eq!(old_reader[1].id, id);
        let mut read = serde_json::from_str::<History>(&saved).unwrap().cleaned();
        let (song, at) = read.resume(id).unwrap();
        assert_eq!((song.list.as_deref(), at), (Some("PLx"), 325.0));
        assert!(read.heard(old_reader[1].clone()));
        assert_eq!(read.resume(id).unwrap().1, 325.0);
        assert!(read.position(id, 875.0, 900.0));
        assert!(read.resume(id).is_none(), "the recording is over");
        read.clear();
        assert!(!read.position(id, 500.0, 1200.0));
        assert_eq!(serde_json::to_string(&read).unwrap(), "[]");
    }

    #[test]
    fn a_file_changed_by_hand_cannot_bring_in_bad_ids() {
        let raw = r#"[{"id":"../../x","title":"bad"},{"id":"iHzGIVI81H4","title":"Time\u0007","list":"a b"},{"other":1}]"#;
        let h = serde_json::from_str::<History>(raw).unwrap().cleaned();
        assert_eq!(h.songs().cloned().collect::<Vec<_>>(), [Song { id: "iHzGIVI81H4".into(), title: "Time".into(), ..Song::default() }]);
    }
}
