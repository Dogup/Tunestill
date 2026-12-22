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

/// The last songs, newest first. Short on purpose: it is a way back, not a diary.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(transparent)]
pub struct History(Vec<Song>);

impl History {
    pub fn songs(&self) -> &[Song] {
        &self.0
    }

    /// Returns true when something changed and is worth saving.
    pub fn heard(&mut self, song: Song) -> bool {
        if self.0.first() == Some(&song) {
            return false;
        }
        self.0.retain(|s| s.id != song.id);
        self.0.insert(0, song);
        self.0.truncate(KEEP);
        true
    }

    pub fn clear(&mut self) {
        self.0.clear();
    }

    pub fn cleaned(self) -> Self {
        Self(self.0.into_iter().filter_map(Song::cleaned).take(KEEP).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song(n: usize) -> Song {
        Song { id: format!("video{n:06}"), title: format!("Song {n}"), ..Song::default() }
    }
    fn order(h: &History) -> Vec<&str> {
        h.songs().iter().map(|s| s.title.as_str()).collect()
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
        assert_eq!((h.songs().len(), h.songs()[0].title.as_str(), h.songs()[19].title.as_str()), (20, "Song 49", "Song 30"));
    }

    #[test]
    fn a_file_changed_by_hand_cannot_bring_in_bad_ids() {
        let raw = r#"[{"id":"../../x","title":"bad"},{"id":"iHzGIVI81H4","title":"Time\u0007","list":"a b"},{"other":1}]"#;
        let h = serde_json::from_str::<History>(raw).unwrap().cleaned();
        assert_eq!(h.songs(), [Song { id: "iHzGIVI81H4".into(), title: "Time".into(), ..Song::default() }]);
    }
}
