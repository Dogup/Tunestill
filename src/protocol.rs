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
    pub public: bool,
    /// Local menu hint only. Unknown on pages without an explicit status.
    #[serde(skip_serializing)]
    pub signed_in: Option<bool>,
    /// Which load of the page this comes from. 0 when it does not say.
    #[serde(skip_serializing)]
    pub page: f64,
    /// How many milliseconds it had been waiting for data when this was sent. Timers of a hidden page come late.
    #[serde(skip_serializing)]
    pub waited: u16,
    pub speed: f64,
    /// The person stopped it with a key of the keyboard or the headphones.
    #[serde(skip_serializing)]
    pub stop: bool,
    pub error: bool,
    /// It will never play: taken down, private or not for this country.
    #[serde(skip_serializing)]
    pub gone: bool,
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
    /// This video was opened from the real YouTube page while browsing.
    Picked { id: String },
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum RawEvent {
    State(RawTrack),
    Marks { id: String, marks: Vec<Mark> },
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
    public: bool,
    signed_in: Option<bool>,
    page: f64,
    waited: f64,
    speed: f64,
    stop: bool,
    error: bool,
    gone: bool,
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

pub fn parse_page(from: &str, body: &str) -> Option<PageEvent> {
    let url = url::Url::parse(from).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("www.youtube.com") || url.port().is_some() || !url.username().is_empty() || url.password().is_some() || body.len() > 64 * 1024 {
        return None;
    }
    let raw = match serde_json::from_str(body).ok()? {
        RawEvent::Picked { id } => return is_video_id(&id).then_some(PageEvent::Picked { id }),
        RawEvent::Marks { id, marks } => {
            // Reject an oversized list as a whole. Cutting its tail would disagree with Next.
            if marks.len() > 1024 { return None; }
            let marks = marks.into_iter().map(|m| Mark { t: seconds(m.t), title: short(&m.title, 120) }).collect::<Vec<_>>();
            let ordered = marks.windows(2).all(|m| m[0].t < m[1].t);
            return (is_video_id(&id) && ordered).then_some(PageEvent::Marks { id, marks });
        }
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
        public: raw.public,
        signed_in: raw.signed_in,
        waited: raw.waited.clamp(0.0, 2000.0) as u16,
        page: if raw.page.is_finite() { raw.page } else { 0.0 },
        speed: if (0.1..=8.0).contains(&raw.speed) { raw.speed } else { 1.0 },
        stop: raw.stop,
        error: raw.error,
        gone: raw.error && raw.gone,
        reason: short(&raw.reason, 160),
        volume: raw.volume.clamp(0.0, 100.0) as u8,
        repeat: raw.repeat,
        shuffle: raw.shuffle,
        liked: raw.liked,
        list: raw.list.filter(|l| is_token(&l.id)).map(|l| List { title: short(&l.title, 120), ..l }),
        next: raw.next.into_iter().filter_map(Song::cleaned).take(4).collect(),
    })))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Panel { Quick, Detail, Close, Off }

/// Only presentation preferences can be applied by the studio. Playback and
/// account data stay in the host. Keep this separate from the persisted file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Preferences {
    pub theme: crate::settings::Theme,
    pub place: crate::geometry::Place,
    pub pin: crate::settings::Pin,
    pub close: crate::settings::CloseChoice,
    pub scale: u16,
    pub above: bool,
    pub fade: bool,
    pub layers: bool,
    pub folded: bool,
    pub glass: bool,
    pub opacity: u8,
    pub blur: u8,
    pub media: bool,
}

impl From<&crate::settings::Settings> for Preferences {
    fn from(s: &crate::settings::Settings) -> Self {
        Self {
            theme:s.theme, place:s.place, pin:s.pin, close:s.close,
            scale:(s.scale*100.).round() as u16, above:s.above, fade:s.fade,
            layers:s.layers, folded:s.folded, glass:s.glass, opacity:s.opacity,
            blur:s.blur, media:s.windows_media,
        }
    }
}

/// What our own interface asks for.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
pub enum UiCommand {
    Layout { horizon: bool, orbit: bool },
    Lineup { id: String, next: Vec<Song>, edited: bool },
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
    /// The position comes from our own history, never the page.
    Resume { id: String },
    /// Something pasted or dropped on the player.
    Link { text: String },
    /// Words or a link typed into the field of the deck.
    Find { text: String },
    /// Clears the list of last songs.
    Forget,
    /// Progress shown by the picture losing its colour.
    Fade,
    Glass,
    /// Shows or hides the cards behind the picture.
    Layers,
    /// Puts the picture away or brings it back.
    Fold,
    /// Keeps what is shown now above all other windows, or no longer.
    Pin,
    /// Takes the picture to the next side of the panel.
    Turn,
    /// The deck needs the room above the panel, also when the picture lies beside it.
    Deck { open: bool },
    Ready,
    Captions,
    Browse,
    Player,
    Widget,
    Menu,
    Panel { view: Panel },
    Confirm { action: crate::settings::CloseChoice, remember: bool },
    Preferences { value: Preferences, horizon: bool, orbit: bool },
    Quick { id: String },
    Drag,
    Hide,
    Quit,
}

pub fn ui_origin(from: &str) -> bool {
    matches!(from, "http://tunestill.localhost/" | "tunestill://localhost/")
}

pub fn parse_ui(body: &str) -> Option<UiCommand> {
    if body.len() > 64 * 1024 { return None; }
    let cmd: UiCommand = serde_json::from_str(body).ok()?;
    Some(match cmd {
        UiCommand::Quick { ref id } if !matches!(id.as_str(),
            "shuffle"|"copy"|"sleep:off"|"sleep:15"|"sleep:30"|"sleep:60"|"sleep:song") => return None,
        UiCommand::Preferences { ref value, .. } if !(80..=200).contains(&value.scale) ||
            !(30..=95).contains(&value.opacity) || value.blur > 100 => return None,
        UiCommand::Seek { t } => UiCommand::Seek { t: seconds(t) },
        UiCommand::Skip { by } => UiCommand::Skip { by: by.clamp(-600.0, 600.0) },
        UiCommand::Volume { v } => UiCommand::Volume { v: v.clamp(0.0, 100.0).round() },
        UiCommand::Song(song) => UiCommand::Song(song.cleaned()?),
        UiCommand::Lineup {id, next, edited} => {
            if !is_video_id(&id) || next.len() > 4 || (!edited && !next.is_empty()) { return None; }
            UiCommand::Lineup { id, next: next.into_iter().map(Song::cleaned).collect::<Option<Vec<_>>>()?, edited }
        }
        UiCommand::Resume { id } if !is_video_id(&id) => return None,
        UiCommand::Link { text } => UiCommand::Link { text: short(&text.replace(char::is_control, " "), 4000) },
        UiCommand::Find { text } => UiCommand::Find { text: short(text.trim(), 200) },
        other => other,
    })
}

/// What the app asks of the YouTube page. The wanted state is named, so a late answer cannot turn it around.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
pub enum PageCommand {
    Lineup { id: String, next: Vec<Song>, edited: bool },
    /// Asks the player once more for the second it is waiting at.
    Nudge,
    Resume,
    Pause,
    Next,
    Prev,
    /// The next video, even in the middle of a mix.
    Onward,
    /// Any other song, without loading the page again. `url` is the way out when YouTube does not follow.
    Go { id: String, list: Option<String>, t: f64, url: String },
    /// The same song again from the same second, without leaving the page it is on.
    Reload { t: f64 },
    /// Another song of the open list.
    Jump { id: String },
    Seek { t: f64 },
    Volume { v: u8 },
    Hush { on: bool, v: u8 },
    Loop { on: bool },
    Shuffle,
    Like,
    /// Turns the sound down over some seconds, then pauses.
    Fade { s: u8 },
    /// Keeps the music going in YouTube's own corner player.
    Corner,
    Captions,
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
    fn studio_commands_are_bounded() {
        assert!(parse_ui(r#"{"cmd":"quick","id":"quit"}"#).is_none());
        assert!(parse_ui(r#"{"cmd":"quick","id":"extensions"}"#).is_none());
        assert!(parse_ui(r#"{"cmd":"quick","id":"sleep:15"}"#).is_some());
        assert!(parse_ui(r#"{"cmd":"confirm","action":"tray","remember":true}"#).is_some());
        assert!(parse_ui(r#"{"cmd":"confirm","action":"quit","remember":"yes"}"#).is_none());
        let mut p = Preferences::from(&crate::settings::Settings::default());
        for (scale, valid) in [(100,true),(150,true),(24,false),(300,false)] {
            p.scale = scale;
            let json = serde_json::json!({"cmd":"preferences","value":p,"horizon":false,"orbit":false});
            assert_eq!(parse_ui(&json.to_string()).is_some(),valid);
        }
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
    fn the_last_chapter_and_next_use_the_same_list() {
        let read = |count: usize| {
            let marks = (0..count).map(|n| Mark { t: n as f64 * 20.0, title: n.to_string() }).collect::<Vec<_>>();
            parse_page(YT, &serde_json::json!({"type":"marks", "id":"iHzGIVI81H4", "marks":marks}).to_string())
        };
        let Some(PageEvent::Marks { marks, .. }) = read(201) else { panic!() };
        assert_eq!((marks.len(), marks[200].t), (201, 4000.0));
        assert!(read(1025).is_none());
    }

    #[test]
    fn commands_reach_the_page_as_safe_json() {
        assert_eq!(page_script(&PageCommand::Resume), r#"window.__tunestill?.run({"cmd":"resume"})"#);
        assert_eq!(page_script(&PageCommand::Seek { t: 12.5 }), r#"window.__tunestill?.run({"cmd":"seek","t":12.5})"#);
        assert_eq!(page_script(&PageCommand::Hush { on: true, v: 40 }), r#"window.__tunestill?.run({"cmd":"hush","on":true,"v":40})"#);
        assert_eq!(page_script(&PageCommand::Search { text: r#"a"});alert(1)//"#.into() }), r#"window.__tunestill?.run({"cmd":"search","text":"a\"});alert(1)//"})"#);
    }

    #[test]
    fn only_local_card_messages_and_bounded_edits_are_accepted() {
        assert!(ui_origin("http://tunestill.localhost/"));
        assert!(ui_origin("tunestill://localhost/"));
        assert!(!ui_origin(YT));
        assert!(parse_page("https://www.youtube.com:8000/", &state("")).is_none());
        assert!(parse_ui(&" ".repeat(65537)).is_none());
        let song=serde_json::json!({"id":"FyQ_5uLyFMo","title":"a","author":"b"});
        let msg=|count| serde_json::json!({"cmd":"lineup","id":"iHzGIVI81H4","edited":true,"next":vec![song.clone();count]}).to_string();
        assert!(parse_ui(&msg(4)).is_some());
        assert!(parse_ui(&msg(5)).is_none());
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
        assert!(parse_ui(r#"{"cmd":"resume","id":"../x"}"#).is_none());
        assert_eq!(parse_ui(r#"{"cmd":"resume","id":"FyQ_5uLyFMo","t":999}"#), Some(UiCommand::Resume { id: "FyQ_5uLyFMo".into() }));
    }
}
