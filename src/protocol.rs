//! Messages between the YouTube page (untrusted), our own interface and the app.
use crate::{address::{is_token, is_video_id}, song::{Song, short}};
use serde::{Deserialize, Serialize};

const MAX_SECONDS: f64 = 7.0 * 24.0 * 3600.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct List {
    pub id: String,
    pub title: String,
    pub index: u32,
    pub count: u32,
}

/// What is playing right now, as reported by the page and already cleaned.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub author: String,
    pub t: f64,
    pub d: f64,
    pub playing: bool,
    pub ad: bool,
    pub live: bool,
    pub muted: bool,
    /// Playing, but the sound is waiting for the network.
    pub stuck: bool,
    /// The person has just chosen something on the page or with a media key.
    #[serde(skip_serializing)]
    pub hand: bool,
    pub error: bool,
    /// Why it cannot be played, in YouTube's own words or ours.
    pub reason: String,
    pub volume: u8,
    pub repeat: bool,
    pub shuffle: bool,
    pub liked: Option<bool>,
    pub list: Option<List>,
    pub next: Vec<Song>,
}

/// A chapter of a long mix.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Mark {
    pub t: f64,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq)]
pub enum PageEvent {
    State(Box<Track>),
    /// Sent once for a long video that has chapters.
    Marks { id: String, marks: Vec<Mark> },
    /// What the video shows now; an empty picture stands for the still.
    Scene { id: String, picture: String },
    /// This video was opened from the real YouTube page while browsing.
    Picked { id: String },
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum RawEvent {
    State(RawTrack),
    Marks { id: String, marks: Vec<Mark> },
    Scene { id: String, picture: String },
    Picked { id: String },
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct RawTrack {
    id: String,
    title: String,
    author: String,
    t: f64,
    d: f64,
    playing: bool,
    ad: bool,
    live: bool,
    muted: bool,
    stuck: bool,
    hand: bool,
    error: bool,
    reason: String,
    volume: f64,
    repeat: bool,
    shuffle: bool,
    liked: Option<bool>,
    list: Option<List>,
    next: Vec<Song>,
}

fn seconds(v: f64) -> f64 {
    if v.is_finite() { v.clamp(0.0, MAX_SECONDS) } else { 0.0 }
}

/// Empty, or a JPEG written into the address itself. Nothing that could be loaded from elsewhere.
fn is_picture(p: &str) -> bool {
    p.is_empty() || p.strip_prefix("data:image/jpeg;base64,").is_some_and(|d| !d.is_empty() && d.bytes().all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b)))
}

pub fn parse_page(from: &str, body: &str) -> Option<PageEvent> {
    let url = url::Url::parse(from).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("www.youtube.com") || body.len() > 64 * 1024 {
        return None;
    }
    let raw = match serde_json::from_str(body).ok()? {
        RawEvent::Picked { id } => return is_video_id(&id).then_some(PageEvent::Picked { id }),
        RawEvent::Marks { id, marks } => {
            let marks = marks.into_iter().take(200).map(|m| Mark { t: seconds(m.t), title: short(&m.title, 120) }).collect::<Vec<_>>();
            let ordered = marks.windows(2).all(|m| m[0].t < m[1].t);
            return (is_video_id(&id) && ordered).then_some(PageEvent::Marks { id, marks });
        }
        RawEvent::Scene { id, picture } => return (is_video_id(&id) && is_picture(&picture)).then_some(PageEvent::Scene { id, picture }),
        RawEvent::State(raw) => raw,
    };
    if !is_video_id(&raw.id) {
        return None;
    }
    Some(PageEvent::State(Box::new(Track {
        id: raw.id,
        title: short(&raw.title, 200),
        author: short(&raw.author, 120),
        t: seconds(raw.t),
        d: seconds(raw.d),
        playing: raw.playing,
        ad: raw.ad,
        live: raw.live,
        muted: raw.muted,
        stuck: raw.stuck,
        hand: raw.hand,
        error: raw.error,
        reason: short(&raw.reason, 160),
        volume: raw.volume.clamp(0.0, 100.0) as u8,
        repeat: raw.repeat,
        shuffle: raw.shuffle,
        liked: raw.liked,
        list: raw.list.filter(|l| is_token(&l.id)).map(|l| List { title: short(&l.title, 120), ..l }),
        next: raw.next.into_iter().filter_map(Song::cleaned).take(4).collect(),
    })))
}

/// What our own interface asks for.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
pub enum UiCommand {
    Toggle,
    Prev,
    Next,
    Seek { t: f64 },
    Skip { by: f64 },
    Volume { v: f64 },
    Mute,
    Repeat,
    Like,
    /// A card of the deck.
    Song(Song),
    /// Something pasted or dropped on the player.
    Link { text: String },
    /// Words or a link typed into the field of the deck.
    Find { text: String },
    /// Clears the list of last songs.
    Forget,
    Ready,
    Browse,
    Player,
    Widget,
    Menu,
    Drag,
    Hide,
    Quit,
}

pub fn parse_ui(body: &str) -> Option<UiCommand> {
    let cmd: UiCommand = serde_json::from_str(body).ok()?;
    Some(match cmd {
        UiCommand::Seek { t } => UiCommand::Seek { t: seconds(t) },
        UiCommand::Skip { by } => UiCommand::Skip { by: by.clamp(-600.0, 600.0) },
        UiCommand::Volume { v } => UiCommand::Volume { v: v.clamp(0.0, 100.0).round() },
        UiCommand::Song(song) => UiCommand::Song(song.cleaned()?),
        UiCommand::Link { text } => UiCommand::Link { text: short(&text.replace(char::is_control, " "), 4000) },
        UiCommand::Find { text } => UiCommand::Find { text: short(text.trim(), 200) },
        other => other,
    })
}

/// What the app asks of the YouTube page. The wanted state is named, so a late answer cannot turn it around.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
pub enum PageCommand {
    Resume,
    Pause,
    Next,
    Prev,
    /// The next video, even in the middle of a mix.
    Onward,
    /// Any other song, without loading the page again. `url` is the way out when YouTube does not follow.
    Go { id: String, list: Option<String>, t: f64, url: String },
    /// Another song of the open list.
    Jump { id: String },
    Seek { t: f64 },
    Skip { by: f64 },
    Volume { v: u8 },
    Hush { on: bool, v: u8 },
    Loop { on: bool },
    Shuffle,
    Like,
    /// Turns the sound down over some seconds, then pauses.
    Fade { s: u8 },
    /// Keeps the music going in YouTube's own corner player.
    Corner,
    Search { text: String },
}

/// The script that carries a command into the page.
pub fn page_script(cmd: &PageCommand) -> String {
    format!("window.__tunestill?.run({})", serde_json::to_string(cmd).unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;
    const YT: &str = "https://www.youtube.com/watch?v=iHzGIVI81H4";

    fn state(extra: &str) -> String {
        format!(r#"{{"type":"state","id":"iHzGIVI81H4","title":"Time (You And I)","author":"Khruangbin","t":151.2,"d":370,"playing":true,"volume":62{extra}}}"#)
    }

    #[test]
    fn a_scene_is_only_ever_a_picture_written_out_in_full() {
        let read = |picture: &str| parse_page(YT, &format!(r#"{{"type":"scene","id":"iHzGIVI81H4","picture":"{picture}"}}"#)).is_some();
        assert!(read("") && read("data:image/jpeg;base64,/9j/4AAQ+w=="));
        for bad in ["https://evil.example/a.jpg", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64,", "data:image/jpeg;base64,AA') url(x"] { assert!(!read(bad), "{bad}"); }
    }

    #[test]
    fn a_normal_state_message_is_understood() {
        let Some(PageEvent::State(s)) = parse_page(YT, &state(r#","next":[{"id":"FyQ_5uLyFMo","title":"Goca Dünya","author":"Altın Gün"},{"id":"5qChxU4BHVE"}],"list":{"id":"PLx","title":"Evening list","index":3,"count":18}"#)) else { panic!() };
        assert_eq!((s.id.as_str(), s.title.as_str(), s.t, s.d, s.playing, s.volume), ("iHzGIVI81H4", "Time (You And I)", 151.2, 370.0, true, 62));
        assert_eq!((s.next.len(), s.next[0].title.as_str(), s.next[1].id.as_str()), (2, "Goca Dünya", "5qChxU4BHVE"));
        assert_eq!(s.list.unwrap().index, 3);
        assert!(!s.ad && !s.live && !s.muted && !s.stuck);
    }

    #[test]
    fn messages_from_other_pages_are_ignored() {
        for from in ["https://accounts.google.com/", "http://www.youtube.com/", "https://www.youtube.com.evil.test/", "about:blank", ""] {
            assert!(parse_page(from, &state("")).is_none(), "{from}");
        }
    }

    #[test]
    fn hostile_values_are_dropped_or_clamped() {
        assert!(parse_page(YT, r#"{"type":"state","id":"../../x","title":"a","t":0,"d":1}"#).is_none());
        assert!(parse_page(YT, r#"{"type":"run","cmd":"calc"}"#).is_none());
        assert!(parse_page(YT, "rubbish").is_none());
        let long = "ş".repeat(5000);
        let m = format!(r#"{{"type":"state","id":"iHzGIVI81H4","title":"{long}","author":"","t":-5,"d":1e12,"volume":900,"next":[{{"id":"bäd"}},{{"id":"FyQ_5uLyFMo"}},{{"id":"FyQ_5uLyFMo"}},{{"id":"FyQ_5uLyFMo"}},{{"id":"FyQ_5uLyFMo"}},{{"id":"FyQ_5uLyFMo"}}]}}"#);
        let Some(PageEvent::State(s)) = parse_page(YT, &m) else { panic!() };
        assert_eq!(s.title.chars().count(), 200);
        assert_eq!((s.t, s.volume), (0.0, 100));
        assert!(s.d <= 7.0 * 24.0 * 3600.0);
        assert_eq!(s.next.len(), 4);
    }

    #[test]
    fn chapters_are_taken_only_in_order_and_for_a_real_video() {
        let read = |id: &str, second: f64| parse_page(YT, &format!(r#"{{"type":"marks","id":"{id}","marks":[{{"t":0,"title":"Intro"}},{{"t":{second},"title":"WYS - Snow\nman"}}]}}"#));
        let Some(PageEvent::Marks { marks, .. }) = read("iHzGIVI81H4", 15.0) else { panic!() };
        assert_eq!((marks.len(), marks[1].t, marks[1].title.as_str()), (2, 15.0, "WYS - Snowman"));
        assert!(read("iHzGIVI81H4", 0.0).is_none());
        assert!(read("../x", 15.0).is_none());
    }

    #[test]
    fn commands_reach_the_page_as_safe_json() {
        assert_eq!(page_script(&PageCommand::Resume), r#"window.__tunestill?.run({"cmd":"resume"})"#);
        assert_eq!(page_script(&PageCommand::Seek { t: 12.5 }), r#"window.__tunestill?.run({"cmd":"seek","t":12.5})"#);
        assert_eq!(page_script(&PageCommand::Hush { on: true, v: 40 }), r#"window.__tunestill?.run({"cmd":"hush","on":true,"v":40})"#);
        assert_eq!(page_script(&PageCommand::Search { text: r#"a"});alert(1)//"#.into() }), r#"window.__tunestill?.run({"cmd":"search","text":"a\"});alert(1)//"})"#);
    }

    #[test]
    fn requests_of_the_interface_are_checked_too() {
        assert_eq!(parse_ui(r#"{"cmd":"volume","v":250}"#), Some(UiCommand::Volume { v: 100.0 }));
        assert_eq!(parse_ui(r#"{"cmd":"seek","t":-3}"#), Some(UiCommand::Seek { t: 0.0 }));
        assert!(parse_ui(r#"{"cmd":"seek","t":"alert(1)"}"#).is_none());
        assert!(parse_ui(r#"{"cmd":"bilinmeyen"}"#).is_none());
        assert_eq!(parse_ui(r#"{"cmd":"find","text":"  barış manço \n"}"#), Some(UiCommand::Find { text: "barış manço".into() }));
        let Some(UiCommand::Link { text }) = parse_ui(r#"{"cmd":"link","text":"Song name\nhttps://youtu.be/iHzGIVI81H4\r\nenjoy"}"#) else { panic!() };
        assert!(crate::address::pick(&text).is_some(), "a link on its own line must be found too: {text}");
        let Some(UiCommand::Song(s)) = parse_ui(r#"{"cmd":"song","id":"FyQ_5uLyFMo","title":"Goca Dünya","list":"PLx"}"#) else { panic!() };
        assert_eq!((s.title.as_str(), s.list.as_deref()), ("Goca Dünya", Some("PLx")));
        assert!(parse_ui(r#"{"cmd":"song","id":"../x"}"#).is_none());
    }
}
