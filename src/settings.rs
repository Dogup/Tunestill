//! What the player remembers between runs.
use crate::{
    address::{is_token, is_video_id},
    geometry::{Mode, Place, Point},
    song::Song,
    store,
};
use serde::{Deserialize, Serialize};
use std::{io, path::Path};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CloseChoice {
    #[default]
    Ask,
    Tray,
    Quit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pin {
    #[default]
    Desktop,
    Top,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    Light,
    Dark,
    System,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Last {
    pub id: String,
    pub list: Option<String>,
    pub t: f64,
    pub d: f64,
    pub title: String,
    pub author: String,
    /// What came after it, so the deck is not empty at the next start.
    pub next: Vec<Song>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub mode: Mode,
    pub pin: Pin,
    pub close: CloseChoice,
    /// The player stays above all other windows. The widget has its own choice, `pin`.
    pub above: bool,
    /// Where the picture of the player lies.
    pub place: Place,
    pub theme: Theme,
    pub scale: f64,
    pub volume: u8,
    /// The picture loses its colour as the song goes on, in place of the time line.
    pub fade: bool,
    pub glass: bool,
    /// The next songs lie behind the picture.
    pub layers: bool,
    /// How much of the picture is left when it is glass, in percent.
    pub opacity: u8,
    /// How much of the glass is frost, in percent. At 0 what lies behind stays sharp.
    pub blur: u8,
    /// Only the panel is shown, with a strip of the picture above it.
    pub folded: bool,
    pub player_at: Option<Point>,
    pub widget_at: Option<Point>,
    pub horizon: bool,
    pub orbit: bool,
    pub windows_media: bool,
    pub positions: std::collections::BTreeMap<String, Point>,
    pub last: Option<Last>,
}

impl Default for Settings {
    fn default() -> Self {
        Self { mode: Mode::Player, pin: Pin::Desktop, close: CloseChoice::Ask, above: false, place: Place::Up, theme: Theme::Light, scale: 1.0, volume: 60, fade: true, glass: false, layers: true, opacity: 65, blur: 50, folded: false, player_at: None, widget_at: None, horizon: false, orbit: false, windows_media: false, positions: Default::default(), last: None }
    }
}

impl Settings {
    pub fn load(path: &Path) -> Self {
        store::load::<Self>(path).cleaned()
    }

    pub fn save(&self, path: &Path) -> io::Result<()> {
        store::save(self, path)
    }

    fn cleaned(mut self) -> Self {
        self.scale = if self.scale.is_finite() { self.scale.clamp(0.8, 2.0) } else { 1.0 };
        self.volume = self.volume.min(100);
        self.opacity = self.opacity.clamp(30, 95);
        self.blur = self.blur.min(100);
        if self.mode == Mode::Browse {
            self.mode = Mode::Player;
        }
        self.last = self.last.filter(|l| is_video_id(&l.id)).map(|mut l| {
            l.list = l.list.filter(|x| is_token(x));
            l.t = if l.t.is_finite() { l.t.max(0.0) } else { 0.0 };
            l.next = l.next.into_iter().filter_map(Song::cleaned).collect();
            l
        });
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    fn file(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("tunestill-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir.join("settings.json")
    }

    #[test]
    fn settings_survive_a_restart() {
        let f = file("restart");
        let s = Settings {
            mode: Mode::Widget,
            pin: Pin::Top,
            volume: 35,
            close: CloseChoice::Tray,
            widget_at: Some(Point { x: -40, y: 12 }),
            last: Some(Last { id: "iHzGIVI81H4".into(), list: Some("PLx".into()), t: 151.0, title: "Dönence".into(), next: vec![Song { id: "FyQ_5uLyFMo".into(), title: "Goca Dünya".into(), ..Song::default() }], ..Last::default() }),
            ..Settings::default()
        };
        s.save(&f).unwrap();
        s.save(&f).unwrap();
        assert_eq!(Settings::load(&f), s);
    }

    #[test]
    fn a_missing_file_gives_the_agreed_defaults() {
        let s = Settings::load(&file("missing"));
        assert_eq!(s.close, CloseChoice::Ask);
        assert_eq!((s.mode, s.pin, s.theme, s.volume), (Mode::Player, Pin::Desktop, Theme::Light, 60));
        assert_eq!((s.fade, s.glass, s.layers, s.folded), (true, false, true, false));
    }

    #[test]
    fn a_damaged_file_is_set_aside() {
        let f = file("damaged");
        fs::create_dir_all(f.parent().unwrap()).unwrap();
        fs::write(&f, "{\"mode\": \"widg").unwrap();
        assert_eq!(Settings::load(&f), Settings::default());
        assert!(f.with_extension("broken").exists() && !f.exists());
    }

    #[test]
    fn unknown_and_silly_values_do_not_break_the_start() {
        let f = file("silly");
        fs::create_dir_all(f.parent().unwrap()).unwrap();
        fs::write(&f, r#"{"mode":"browse","scale":50,"volume":200,"opacity":0,"eski":1,"last":{"id":"../x"}}"#).unwrap();
        let s = Settings::load(&f);
        assert_eq!((s.mode, s.scale, s.volume, s.opacity, s.last), (Mode::Player, 2.0, 100, 30, None));
    }
}
