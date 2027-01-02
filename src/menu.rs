//! The right-click menu, built fresh each time so its ticks always match reality.
use tunestill::{geometry::{Mode, Place}, protocol::Track, settings::{Pin, Settings, Theme}};
use muda::{CheckMenuItem, ContextMenu, Menu, MenuItem, PredefinedMenuItem, Submenu};

const OPACITIES: [u8; 6] = [90, 80, 75, 65, 50, 35];
const BLURS: [u8; 5] = [100, 75, 50, 25, 0];

pub struct Facts<'a> {
    pub settings: &'a Settings,
    pub mode: Mode,
    pub track: Option<&'a Track>,
    pub sleep: &'a str,
    /// Opened from the tray, where there are no buttons to press.
    pub tray: bool,
    pub active: bool,
    pub mix: bool,
}

pub fn show(hwnd: isize, f: &Facts) {
    if let Ok(menu) = build(f) {
        unsafe { menu.show_context_menu_for_hwnd(hwnd, None) };
    }
}

fn build(f: &Facts) -> muda::Result<Menu> {
    let item = |id: &str, text: &str, on: bool| MenuItem::with_id(id, text, on, None);
    let tick = |id: &str, text: &str, on: bool, ticked: bool| CheckMenuItem::with_id(id, text, on, ticked, None);
    let line = PredefinedMenuItem::separator;
    let song = f.track.is_some();
    let in_list = f.track.is_some_and(|t| t.list.is_some());

    let sleep = Submenu::new("Sleep timer", song);
    for (id, text) in [("sleep:off", "Off"), ("sleep:15", "15 minutes"), ("sleep:30", "30 minutes"), ("sleep:60", "1 hour"), ("sleep:song", if f.mix { "When this video ends" } else { "When this song ends" })] {
        sleep.append(&tick(id, text, true, f.sleep == id))?;
    }
    let place = Submenu::new("Widget position", true);
    place.append(&tick("pin:desktop", "On the desktop", true, f.settings.pin == Pin::Desktop))?;
    place.append(&tick("pin:top", "Always on top", true, f.settings.pin == Pin::Top))?;
    let look = Submenu::new("Appearance", true);
    for (id, text, theme) in [("theme:light", "Light", Theme::Light), ("theme:dark", "Dark", Theme::Dark), ("theme:system", "Match Windows", Theme::System)] {
        look.append(&tick(id, text, true, f.settings.theme == theme))?;
    }
    let picture = Submenu::new("Picture", true);
    for (id, text, place) in [("place:up", "Above the panel", Place::Up), ("place:right", "Right of the panel", Place::Right), ("place:left", "Left of the panel", Place::Left)] {
        picture.append(&tick(id, text, true, f.settings.place == place))?;
    }
    picture.append(&line())?;
    picture.append(&tick("fade", "Show progress in black and white", true, f.settings.fade))?;
    picture.append(&tick("layers", "Show the next songs behind it", true, f.settings.layers))?;
    picture.append(&tick("fold", "Hide the picture", f.mode == Mode::Player, f.settings.folded))?;
    picture.append(&line())?;
    picture.append(&tick("glass", "Frosted glass", true, f.settings.glass))?;
    for percent in OPACITIES {
        picture.append(&tick(&format!("opacity:{percent}"), &format!("Picture opacity {percent}%"), true, f.settings.opacity == percent))?;
    }
    picture.append(&line())?;
    for percent in BLURS {
        picture.append(&tick(&format!("blur:{percent}"), &if percent == 0 { "No blur".to_owned() } else { format!("Blur {percent}%") }, true, f.settings.blur == percent))?;
    }
    let size = Submenu::new("Size", true);
    for (id, text, scale) in [("scale:100", "Normal", 1.0), ("scale:125", "Large", 1.25), ("scale:150", "Larger", 1.5)] {
        size.append(&tick(id, text, true, (f.settings.scale - scale).abs() < 0.01))?;
    }

    let menu = Menu::new();
    if f.tray && song {
        menu.append(&item("toggle", if f.active { "Pause" } else { "Play" }, true))?;
        menu.append(&item("next", "Next", true))?;
        menu.append(&item("prev", "Previous", true))?;
        menu.append(&line())?;
    }
    let browse = match f.track.and_then(|t| t.signed_in) {
        Some(false) => "Open YouTube · Guest · Sign in…",
        Some(true) => "Open YouTube · Signed in",
        None => "Open YouTube · Choose a song…",
    };
    menu.append(&item("browse", browse, f.mode != Mode::Browse))?;
    if f.mode == Mode::Player {
        menu.append(&item("widget", "Shrink to widget", true))?;
    } else {
        menu.append(&item("player", "Open player", true))?;
    }
    menu.append(&line())?;
    menu.append(&item("skip:-10", "Back 10 seconds\t\u{2190}", song))?;
    menu.append(&item("skip:10", "Forward 10 seconds\t\u{2192}", song))?;
    menu.append(&tick("repeat", if f.mix { "Repeat this mix\tR" } else { "Repeat this song\tR" }, song, f.track.is_some_and(|t| t.repeat)))?;
    menu.append(&tick("shuffle", "Shuffle the list", in_list, f.track.is_some_and(|t| t.shuffle)))?;
    menu.append(&item("copy", "Copy song link", song))?;
    menu.append(&sleep)?;
    menu.append(&line())?;
    menu.append(&tick("above", "Keep the player on top", true, f.settings.above))?;
    menu.append(&place)?;
    menu.append(&item("studio", "Lyrics & design…    V", f.mode != Mode::Browse))?;
    menu.append(&tick("media", "Windows media controls", true, f.settings.windows_media))?;
    menu.append(&look)?;
    menu.append(&picture)?;
    menu.append(&size)?;
    if !crate::CLEAN {

        menu.append(&item("extensions", "Open extensions folder", true))?;
    }
    menu.append(&line())?;
    menu.append(&item("quit", "Quit Tunestill Preview 5", true))?;
    Ok(menu)
}
