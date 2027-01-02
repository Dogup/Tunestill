#![cfg_attr(not(test), windows_subsystem = "windows")]

mod extensions;
mod glass;
mod menu;
mod media;
mod os;
mod panel;
mod taskbar;

use tunestill::{
    address::{self, Route},
    geometry::{self, Area, Cut, Mode, Place, Point},
    protocol::{self, List, Mark, PageCommand, PageEvent, Track, UiCommand},
    settings::{Last, Pin, Settings, Theme},
    sleep::Sleep,
    song::{History, Song},
    rescue::Rescue,
    stage::Stage,
    store,
};
use muda::MenuEvent;
use glass::{On, Pane};
use os::Front;
use std::{borrow::Cow, path::PathBuf, sync::{Arc, atomic::{AtomicU64, Ordering}}, time::{Duration, Instant}};
use tao::{
    dpi::{LogicalPosition, LogicalSize, PhysicalPosition},
    event::{Event, StartCause, WindowEvent},
    event_loop::{ControlFlow, EventLoop, EventLoopBuilder, EventLoopProxy},
    platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
    window::{Icon, Window, WindowBuilder},
};
use tray_icon::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use wry::{MemoryUsageLevel, NewWindowResponse, PageLoadEvent, Rect, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows, http::Response};

const CLEAN: bool = cfg!(feature = "clean");
const APP_NAME: &str = if CLEAN { "Tunestill Preview 6 Clean" } else { "Tunestill Preview 6" };

/// What a program that starts itself again tells the new one.
const AGAIN: &str = "--again";
const RESUME: &str = "--resume";
const HIDDEN: &str = "--hidden";
const BAR: f64 = 44.0;
const HOME: &str = "https://www.youtube.com/";
/// How often and how long a lost connection is looked for: every 15 seconds for an hour.
const RETRY: Duration = Duration::from_secs(15);
const RETRIES: u8 = 240;
/// More dead songs in a row than this are no accident.
const SKIPS: u8 = 5;
/// The page reports at least every ten seconds. Longer than this the time is not carried on by guessing:
/// the computer may have slept.
const GUESS: f64 = 20.0;
/// A stream that waits this long for data is asked for once more, and after the second time the page is opened afresh.
const NUDGE: Duration = Duration::from_millis(1200);
const REOPEN: Duration = Duration::from_millis(2200);
const GLIDE: Duration = Duration::from_millis(150);
/// How long the picture takes to slide behind the panel; the same as in style.css.
const FOLD: Duration = Duration::from_millis(280);
/// Same for both views: WebView2 refuses views that share data but differ in these.
/// SmartScreen stays on, music may start without a click, and a covered widget still counts as open.
/// Drawing without the graphics card saves about 150 MB here and costs no extra processor time.
const BROWSER_ARGS: &str = "--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,CalculateNativeWinOcclusion --disable-gpu";

enum Ev {
    Ui(UiCommand),
    Page(PageEvent),
    PageLoading,
    /// The page could not be fetched at all. Carries which visit that was: another song may have been chosen since.
    Unreachable(u64),
    /// The process that draws the YouTube page has died.
    PageDied,
    /// The same for our own interface.
    UiDied,
    /// The whole browser engine is gone, and with it both views.
    EngineDied,
    OpenHere(String),
    OpenOutside(String),
    Extensions(extensions::Outcome),
    Menu(String),
    TrayClick,
    TrayMiddle,
    TrayMenu,
    /// The person let go of the window after moving it.
    Dropped,
    Minimised,
    Rescaled,
    Front(Front),
    Taskbar(taskbar::Told),
    Knock,
    #[cfg(feature = "probe")]
    Probe(String),
}

struct PendingSeek {
    id: String,
    at: f64,
    deadline: Instant,
    // Do not start the short recovery countdown before the page reports waiting.
    grace: Duration,
}

impl PendingSeek {
    fn new(id: String, at: f64, grace: Duration) -> Self {
        Self { id, at, deadline: Instant::now() + Duration::from_secs(3), grace }
    }
}

/// Established music that stands still because no data comes.
#[derive(Clone, Copy)]
struct Stall {
    since: Instant,
    nudged: bool,
}

impl Stall {
    fn due(&self) -> Instant { self.since + if self.nudged { REOPEN } else { NUDGE } }
}

struct App {
    overlay: Option<panel::Overlay>,
    window: Window,
    ui: WebView,
    youtube: Option<WebView>,
    /// Where the page should go once the extensions are ready.
    waiting: Option<String>,
    leave_at: Option<Instant>,
    proxy: EventLoopProxy<Ev>,
    data: PathBuf,
    settings: Settings,
    ordered: Option<(String, Vec<Song>)>,
    screen_key: String,
    reset_display: Option<Instant>,
    mode: Mode,
    /// The small view to return to after browsing.
    small: Mode,
    stage: Stage,
    page_on: Option<bool>,
    page_low: Option<bool>,
    track: Option<Track>,
    /// When the time in `track` was true.
    heard_at: Instant,
    /// The song that was just left. Its last reports arrive late and must not bring it back.
    leaving: Vec<(String, Instant)>,
    /// The song the person wants again and again; other songs are not repeated.
    repeat: Option<String>,
    muted: bool,
    /// When the volume was last changed here.
    loud_at: Option<Instant>,
    /// Chapters of a long mix, and the video they belong to.
    marks: (String, Vec<Mark>),
    history: History,
    /// Do not silently add the same song back on the next playback report after Clear.
    forgotten: Option<String>,
    /// The idle cover restored from settings can predate the last history write.
    position_known: bool,
    sleep: Sleep,
    told_minutes: Option<u64>,
    told_title: String,
    rescue: Rescue,
    /// Counts the addresses opened, to tell a late failure from a new one.
    visits: Arc<AtomicU64>,
    /// The connection was lost in the middle of the music: when to look for it again, and how often that was done.
    retry_at: Option<Instant>,
    retries: u8,
    /// The song is being opened by the app itself, not because the person asked.
    by_itself: bool,
    /// The song the person chose by name. If it cannot be played they are told, instead of hearing another one.
    asked_for: Option<String>,
    /// What YouTube last offered after a song that played. A video that cannot be played brings nothing of its own.
    spare: Vec<Song>,
    /// Only an explicit seek during playback can trigger a fresh watch link.
    /// The deadline belongs to the last request, never an intermediate one.
    seeking: Option<PendingSeek>,
    /// Where a song that is being opened again has to go on. YouTube starts at 0 when the engine reloads a page by itself.
    resume_at: Option<(String, f64)>,
    /// The player was started over on a page the person is looking around on, and has not come back to this second yet.
    mending: Option<f64>,
    /// Songs in a row that could not be played.
    skipped: u8,
    /// Until then the sound is going down for the night.
    dozing_until: Option<Instant>,
    /// When the person last asked for another song.
    chose_at: Option<Instant>,
    /// Until then, anything that starts by itself is stopped again.
    quiet_until: Option<Instant>,
    tray_at: Option<Instant>,
    saved_at: Instant,
    /// When this program started.
    born: Instant,
    /// The next copy has been started; this one only has to go.
    leaving_for_good: bool,
    dirty: bool,
    raised: bool,
    /// The widget is on its way to a tidy place near the edge.
    glide: Option<(Point, Point, Instant)>,
    glass: Option<glass::Glass>,
    /// Real pixels a folded player leaves out at the edges of its window.
    cut: Cut,
    /// From where the window would be with the picture above the panel to where it is.
    off: Point,
    /// The open deck has the picture above the panel, though it belongs beside it.
    deck: bool,
    /// Cards behind the picture that have glass under them.
    cards: usize,
    /// Since when the music has stood still without being asked to.
    broken_at: Option<Instant>,
    stalled: Option<Stall>,
    /// When the window takes the shape of what is shown in it, after a movement.
    shape_at: Option<Instant>,
    tray: Option<TrayIcon>,
    taskbar: taskbar::Buttons,
    media: Option<media::Transport>,
}

/// A test copy may add its own, or use only its own after a "=", to compare them.
fn browser_args() -> String {
    let more = if probing() { std::env::var("TUNESTILL_ARGS").unwrap_or_default() } else { String::new() };
    match more.strip_prefix('=') { Some(all) => all.to_owned(), None => format!("{BROWSER_ARGS} {more}") }
}

fn data_folder() -> PathBuf {
    // Probes always get their own explicit test folder. The comparison
    // build never migrates a profile or shares files with a running player.
    if probing() && let Some(path) = std::env::var_os("TUNESTILL_DATA") {
        return PathBuf::from(path);
    }
    let local = PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default());
    local.join(APP_NAME)
}

fn probing() -> bool {
    cfg!(feature = "probe")
}

impl App {
    fn new(event_loop: &EventLoop<Ev>, proxy: EventLoopProxy<Ev>) -> Result<Self, Box<dyn std::error::Error>> {
        let data = data_folder();
        let browser = store::take_over(&data, "tarayici", "browser");
        if !CLEAN {
            let added = store::take_over(&data, "uzantilar", "extensions");
            let _ = std::fs::remove_file(data.join("uzantilar.json")); // belonged to the old place; they are installed again from the new one
            std::fs::create_dir_all(&added)?;
            if let Some(dir) = std::env::current_exe()?.parent() {
                extensions::provide(&dir.join("extensions"), &added);
            }
        }
        let settings = Settings::load(&store::take_over(&data, "ayarlar.json", "settings.json"));
        let mode = if std::env::args().any(|a| a == "--widget") { Mode::Widget } else { settings.mode };
        let (w, h) = geometry::size(mode, settings.scale);
        let window = WindowBuilder::new()
            .with_title(APP_NAME)
            .with_window_icon(Icon::from_resource(1, None).ok())
            .with_inner_size(LogicalSize::new(w, h))
            .with_decorations(false)
            .with_transparent(true)
            .with_resizable(false)
            .with_undecorated_shadow(false)
            .with_visible(false)
            .with_focusable(!probing())
            .build(event_loop)?;

        let p = proxy.clone();
        let mut context = WebContext::new(Some(browser));
        let ui = WebViewBuilder::new_with_web_context(&mut context)
            .with_id("ui")
            .with_additional_browser_args(browser_args())
            .with_browser_extensions_enabled(!CLEAN)
            .with_profile_name("ui")
            .with_transparent(true)
            .with_devtools(false)
            .with_hotkeys_zoom(false)
            .with_browser_accelerator_keys(false)
            .with_focused(!probing())
            .with_custom_protocol("tunestill".into(), |_, request| serve(request.uri().path()))
            .with_navigation_handler(|to| protocol::ui_origin(&to))
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_ipc_handler(move |r| {
                if protocol::ui_origin(&r.uri().to_string()) && let Some(cmd) = protocol::parse_ui(r.body()) {
                    let _ = p.send_event(Ev::Ui(cmd));
                }
            })
            .with_bounds(Rect { position: LogicalPosition::new(0.0, 0.0).into(), size: LogicalSize::new(w, h).into() })
            .with_url("tunestill://localhost/")
            .build_as_child(&window)?;

        let tray = tray_icon::Icon::from_rgba(include_bytes!("../assets/tray.rgba").to_vec(), 32, 32)
            .ok()
            .filter(|_| !probing())
            .and_then(|icon| TrayIconBuilder::new().with_icon(icon).with_tooltip(APP_NAME).build().ok());

        let p = proxy.clone();
        let taskbar = taskbar::Buttons::new(window.hwnd(), move |told| { let _ = p.send_event(Ev::Taskbar(told)); });

        // The last song is shown at once, but nothing is loaded until play is pressed.
        let track = settings.last.as_ref().map(|l| Track { id: l.id.clone(), title: l.title.clone(), author: l.author.clone(), t: l.t, d: l.d, volume: settings.volume, next: l.next.clone(), ..Track::default() });
        let history = store::load::<History>(&store::take_over(&data, "gecmis.json", "history.json")).cleaned();
        let mut app = Self {
            overlay: None, ordered: None, screen_key: String::new(), reset_display: None, window, ui, youtube: None, waiting: None, leave_at: None, proxy, data, mode, small: mode, stage: Stage::new(mode, false), page_on: None, page_low: None,
            track, heard_at: Instant::now(), leaving: Vec::new(), repeat: None, muted: false, loud_at: None, marks: Default::default(), history, forgotten: None, position_known: false,
            sleep: Sleep::Off, told_minutes: None, told_title: String::new(), rescue: Rescue::default(), visits: Arc::default(), retry_at: None, retries: 0, by_itself: false, asked_for: None, spare: Vec::new(), seeking: None, resume_at: None, mending: None, skipped: 0, dozing_until: None, chose_at: None, quiet_until: None, tray_at: None,
            saved_at: Instant::now(), born: Instant::now(), leaving_for_good: false, dirty: false, raised: false, glide: None, glass: None, cut: Cut::default(), off: Point { x: 0, y: 0 }, deck: false, cards: 0, broken_at: None, stalled: None, shape_at: None, settings, tray, taskbar, media: None,
        };
        let p = app.proxy.clone();
        watch_deaths(&app.ui, move |whole| { let _ = p.send_event(if whole { Ev::EngineDied } else { Ev::UiDied }); });
        app.enter(mode);
        if std::env::args().any(|a| a == HIDDEN) { let _ = app.ui.set_visible(false); } else { app.window.set_visible(true); }
        if std::env::args().any(|a| a == RESUME) && app.track.is_some() { app.toggle(); }
        Ok(app)
    }

    /* ---------- window ---------- */

    fn monitors(&self) -> Vec<Area> {
        self.window.available_monitors().map(|m| { let (p, s) = (m.position(), m.size()); Area { x: p.x, y: p.y, w: s.width as i32, h: s.height as i32 } }).collect()
    }

    fn screen_key(&self) -> String {
        let mut areas: Vec<_> = self.window.available_monitors().map(|m| {
            let (p,s)=(m.position(),m.size());
            (p.x,p.y,s.width,s.height,(m.scale_factor()*100.).round() as u32)
        }).collect();
        areas.sort();
        let layout = match self.mode {
            Mode::Widget if self.settings.orbit => "orbit",
            Mode::Widget => "widget",
            Mode::Player if self.settings.horizon => "horizon",
            _ => "player"
        };
        format!("{layout}:{areas:?}")
    }

    fn enter(&mut self, mode: Mode) {
        self.dismiss_panel();
        if mode == Mode::Browse { self.seeking = None; }
        if self.mode != mode {
            self.clear_away();
        }
        self.glide = None;
        self.mode = mode;
        if mode != Mode::Browse {
            self.small = mode;
            self.settings.mode = mode;
        }
        self.stage.set_mode(mode);
        if mode != Mode::Player { self.deck = false; }
        self.unshape();
        let geometry::Whole { w, h, dx, dy } = self.whole();
        let dpi = self.window.scale_factor();
        let (pw, ph) = ((w * dpi) as i32, (h * dpi) as i32);
        let zoom = dpi * self.settings.scale;
        let inset = geometry::inset(mode, self.place(), self.folded(), zoom, os::text_scale());
        let monitors = self.monitors();
        let screen = os::work_area().map(|(x, y, w, h)| Area { x, y, w, h }).or(monitors.first().copied()).unwrap_or(Area { x: 0, y: 0, w: 1920, h: 1080 });
        let known = match mode { Mode::Player => self.settings.player_at, Mode::Widget => self.settings.widget_at, Mode::Browse => None };
        self.screen_key = self.screen_key();
        let known = self.settings.positions.get(&self.screen_key).copied().or(known);
        let off = Point { x: (dx * dpi).round() as i32, y: (dy * dpi).round() as i32 };
        let at = known.map_or_else(|| geometry::first_place(mode, pw, ph, inset, zoom, screen), |p| geometry::keep_visible(Point { x: p.x + off.x, y: p.y + off.y }, pw, ph, inset, &monitors));
        self.off = off;

        // Off with the old rules first, so the window is not dragged along while it changes.
        self.window.set_always_on_top(false);
        self.window.set_always_on_bottom(false);
        self.raised = false;
        self.window.set_inner_size(LogicalSize::new(w, h));
        let at = if probing() { Point { x: off.x - 8000, y: off.y + 100 } } else { at };
        self.window.set_outer_position(PhysicalPosition::new(at.x, at.y));
        let _ = self.window.set_skip_taskbar(mode == Mode::Widget || probing());
        self.pin();
        self.lay_out();
        self.shape_at = Some(Instant::now() + Duration::from_millis(90)); // once the new view is there
        self.dirty = true;
        self.light();
        self.taskbar.renew(); // the widget has no taskbar button, the player gets a new one
        self.tell_ui(None);
    }

    fn pin(&mut self) {
        if self.mode == Mode::Widget {
            let top = self.settings.pin == Pin::Top;
            self.window.set_always_on_bottom(!top);
            if top { self.lift(); }
        } else if self.mode == Mode::Player && self.settings.above {
            self.lift();
        }
        self.raised = false;
    }

    /// Windows does not follow the first request of a window that has just been kept at the bottom, so it is asked again.
    fn lift(&self) {
        self.window.set_always_on_top(true);
        os::lift(self.window.hwnd());
    }

    fn pin_again(&mut self) {
        self.window.set_always_on_top(false);
        self.window.set_always_on_bottom(false);
        self.pin();
        self.tell_ui(None);
        self.save(true);
    }

    /// Win+D covers ordinary windows with the desktop, so a desktop widget is lifted while the desktop is in front.
    fn front(&mut self, front: Front) {
        if self.mode != Mode::Widget || self.settings.pin != Pin::Desktop {
            return;
        }
        match front {
            Front::Desktop if !self.raised => {
                self.window.set_always_on_bottom(false);
                self.lift();
                self.raised = true;
            }
            Front::Other if self.raised => {
                self.window.set_always_on_top(false);
                self.window.set_always_on_bottom(true);
                self.raised = false;
            }
            _ => {}
        }
    }

    /// A widget let go near an edge slides the last few pixels into line with it.
    fn settle(&mut self) {
        if self.mode != Mode::Widget || probing() || self.overlay.is_some() { return; }
        let (Ok(at), size, Some((x, y, w, h))) = (self.window.outer_position(), self.window.outer_size(), os::free_area(self.window.hwnd())) else { return };
        let zoom = self.window.scale_factor() * self.settings.scale;
        let at = Point { x: at.x, y: at.y };
        let to = geometry::settle(at, size.width as i32, size.height as i32, geometry::inset(self.mode, Place::Up, false, zoom, os::text_scale()), zoom, Area { x, y, w, h });
        if to != at { self.glide = Some((at, to, Instant::now() - if os::animations() { Duration::ZERO } else { GLIDE })); }
    }

    /// One step of that slide. Returns when the next one is due.
    fn slide(&mut self) -> Option<Instant> {
        let (from, to, since) = self.glide?;
        let part = (since.elapsed().as_secs_f64() / GLIDE.as_secs_f64()).min(1.0);
        let eased = 1.0 - (1.0 - part).powi(3);
        let step = |a: i32, b: i32| a + (f64::from(b - a) * eased).round() as i32;
        self.window.set_outer_position(PhysicalPosition::new(step(from.x, to.x), step(from.y, to.y)));
        if part >= 1.0 { self.glide = None; return None; }
        Some(Instant::now() + Duration::from_millis(8))
    }

    /// The glass goes and the whole window is there again, ready for a movement.
    fn unshape(&mut self) {
        if let Some(glass) = &mut self.glass { let _ = glass.hide(); }
        self.crop(Cut::default());
    }

    /// Makes the window smaller at its edges. The view keeps its size and hangs over them, so it has nothing to redraw.
    fn crop(&mut self, cut: Cut) {
        let old = self.cut;
        let Ok(at) = self.window.outer_position() else { return };
        if cut == old { return; }
        let size = self.window.outer_size();
        let (left, top, right) = (cut.left - old.left, cut.top - old.top, cut.right - old.right);
        self.cut = cut;
        os::place(self.window.hwnd(), at.x + left, at.y + top, size.width as i32 - left - right, size.height as i32 - top);
        self.lay_out();
    }

    /// The deck needs the room above the panel, so the picture stands there while it is open.
    fn place(&self) -> Place {
        if self.mode != Mode::Player || self.deck { Place::Up } else if self.settings.horizon { Place::Left } else { self.settings.place }
    }

    fn folded(&self) -> bool {
        self.settings.folded && self.mode == Mode::Player && !self.deck && !self.settings.horizon
    }

    fn whole(&self) -> geometry::Whole {
        let unit = self.settings.scale * os::text_scale();
        if self.mode == Mode::Widget && self.settings.orbit {
            return geometry::Whole { w: 398. * unit, h: 212. * unit, dx: 0., dy: 0. };
        }
        if self.mode == Mode::Player && self.settings.horizon && !self.deck {
            return geometry::Whole { w: 692. * unit, h: 330. * unit, dx: -262. * unit, dy: 170. * unit };
        }
        geometry::whole(self.mode, self.place(), self.settings.scale, os::text_scale())
    }

    /// The old view fades out before the window changes, so it is never seen squeezed into the new size.
    fn clear_away(&self) {
        let _ = self.ui.evaluate_script("window.tunestill?.swap()");
        std::thread::sleep(Duration::from_millis(35));
    }

    fn turn(&mut self, place: Place) {
        self.clear_away();
        (self.settings.place, self.settings.folded, self.deck) = (place, false, false);
        if self.mode == Mode::Player { self.enter(Mode::Player); } else { self.tell_ui(None); }
        self.save(true);
    }

    fn open_deck(&mut self, open: bool) {
        if self.mode != Mode::Player || (!self.settings.horizon && self.settings.place == Place::Up) || self.deck == open { return; }
        self.clear_away();
        self.deck = open;
        self.enter(Mode::Player);
    }

    /// Lays the glass behind the picture and cuts off what a folded player leaves empty.
    fn shape(&mut self) {
        self.shape_at = None;
        if self.overlay.is_some() { return; }
        let (zoom, text) = (self.window.scale_factor() * self.settings.scale, os::text_scale());
        let folded = self.folded();
        self.crop(geometry::cut(self.mode, self.place(), folded, zoom, text));
        let size = self.window.inner_size();
        let wanted = self.settings.glass && self.mode != Mode::Browse;
        if wanted && self.glass.is_none() {
            self.glass = glass::Glass::new(self.window.hwnd()).ok();
            if self.glass.is_none() {
                self.settings.glass = false;
                return self.tell_ui(Some("This Windows cannot show frosted glass"));
            }
        }
        let (side, top, bottom) = geometry::MARGIN;
        let px = |v: f64| (v * zoom * text) as f32;
        let widget = self.mode == Mode::Widget;
        // The cards behind, as in style.css: how far in, how far out, and how much of each is seen.
        let (step, near, far, round) = if widget { (9.0, 9.0, 19.0, 13.0) } else { (13.0, 13.0, 27.0, 16.0) };
        let place = self.place();
        let (front, near, far) = if place == Place::Up {
            let top = geometry::card_top(self.mode, folded, zoom, text).map_or(px(top), |y| y as f32 - self.cut.top as f32);
            let (x, w) = (px(side), size.width as f32 - px(2.0 * side));
            let behind = |inset: f64, up: f64, seen: f64| Pane { x: x + px(inset), y: top - px(up), w: w - px(2.0 * inset), h: px(seen), radius: px(round), on: On::Down };
            (Pane { x, y: top, w, h: size.height as f32 - top - px(bottom), radius: px(if widget && self.settings.orbit { 24.0 } else if widget { 15.0 } else { 18.0 }), on: On::No }, behind(near, step, step), behind(far, step * 1.92, step * 0.92))
        } else {
            let (left, right, above) = geometry::beside(place, folded);
            let (x, w, h) = (px(left), size.width as f32 - px(left + right), size.height as f32 - px(above + bottom));
            let behind = |inset: f64, from: f64, seen: f64| Pane {
                x: if place == Place::Left { x - px(from + seen) } else { x + w + px(from) }, y: px(above + inset), w: px(seen), h: h - px(2.0 * inset),
                radius: px(14.0), on: if place == Place::Left { On::Right } else { On::Left },
            };
            (Pane { x, y: px(above), w, h, radius: px(18.0), on: On::No }, behind(9.0, 0.0, step), behind(19.0, step, step * 0.92))
        };
        self.cards = self.cards_seen();
        let panes = [Some(front), (self.cards > 0).then_some(near), (self.cards > 1).then_some(far)];
        let blur = f32::from(self.settings.blur) / 100.0;
        if let Some(glass) = &mut self.glass { let _ = if wanted { glass.show(panes, blur) } else { glass.hide() }; }
    }

    /// How many cards lie behind the picture.
    fn cards_seen(&self) -> usize {
        let away = !self.settings.layers || self.folded() || (self.mode == Mode::Widget && self.settings.orbit);
        if away { 0 } else { self.track.as_ref().map_or(0, |t| t.next.len().min(2)) }
    }

    fn set_glass(&mut self, on: bool) {
        self.settings.glass = on;
        self.shape();
        self.tell_ui(None);
        self.save(true);
    }

    fn fold(&mut self, on: bool) {
        self.settings.folded = on;
        self.unshape();
        self.tell_ui(None);
        self.shape_at = Some(Instant::now() + FOLD);
        self.save(true);
    }

    fn lay_out(&self) {
        let geometry::Whole { w, h, .. } = self.whole();
        let place = |view: &WebView, x: f64, y: f64, w: f64, h: f64| {
            let _ = view.set_bounds(Rect { position: LogicalPosition::new(x, y).into(), size: LogicalSize::new(w, h).into() });
        };
        if let Some(p) = &self.overlay {
            let dpi = self.window.scale_factor();
            let (width,height) = (p.bounds.w as f64/dpi,p.bounds.h as f64/dpi);
            let _ = self.ui.zoom(p.zoom);
            place(&self.ui,0.,0.,width,height);
            if let Some(y) = &self.youtube {
                if self.mode == Mode::Browse { place(y,width+20.,BAR,w,h-BAR); }
                else { place(y,width+20.,0.,1180.,736.); }
            }
        } else if self.mode == Mode::Browse {
            let _ = self.ui.zoom(1.0);
            place(&self.ui, 0.0, 0.0, w, BAR);
            if let Some(y) = &self.youtube { place(y, 0.0, BAR, w, h - BAR); }
        } else {
            let _ = self.ui.zoom(self.settings.scale);
            let dpi = self.window.scale_factor();
            place(&self.ui, -f64::from(self.cut.left) / dpi, -f64::from(self.cut.top) / dpi, w, h);
            // Kept at full size but beyond the edge of the window: open for the engine, never seen.
            if let Some(y) = &self.youtube { place(y, w + 20.0, 0.0, 1180.0, 736.0); }
        }
    }

    fn show(&mut self) {
        let _ = self.ui.set_visible(true);
        self.window.set_visible(true);
        self.window.set_minimized(false);
        if !probing() { self.window.set_focus(); }
        self.focus_inside();
        self.front(Front::Desktop); // a widget on the desktop comes up until another window is chosen
        self.tell_ui(None);
    }

    /// The keyboard belongs to the view in use, not to the empty window around it.
    fn focus_inside(&self) {
        if probing() { return; }
        let _ = match &self.youtube { Some(y) if self.mode == Mode::Browse && self.overlay.is_none() => y.focus(), _ => self.ui.focus() };
    }

    /// Minimising turns the player into the desktop widget.
    fn minimised(&mut self) {
        if !self.window.is_minimized() { return; }
        self.window.set_minimized(false);
        if self.mode == Mode::Browse { self.small = Mode::Widget; self.leave_browse(None); } else { self.enter(Mode::Widget); }
    }

    fn hide(&mut self) {
        self.dismiss_panel();
        if self.mode == Mode::Browse { self.leave_browse(None); }
        self.window.set_visible(false);
        let _ = self.ui.set_visible(false);
        self.save(true);
    }

    /* ---------- the YouTube page ---------- */

    fn open(&mut self, address: String) {
        self.visits.fetch_add(1, Ordering::Relaxed);
        if let Some(view) = &self.youtube {
            if self.waiting.is_some() { self.waiting = Some(address); } else { let _ = view.load_url(&address); }
            return;
        }
        let (p1, p2, p3, p4) = (self.proxy.clone(), self.proxy.clone(), self.proxy.clone(), self.proxy.clone());
        let visits = self.visits.clone();
        let built = WebViewBuilder::new()
            .with_id("youtube")
            .with_environment(self.ui.environment())
            .with_additional_browser_args(browser_args())
            .with_browser_extensions_enabled(!CLEAN)
            .with_devtools(false)
            .with_focused(false)
            .with_initialization_script_for_main_only(format!("window.__tunestillStart={{volume:{},muted:{}}};\n{}", self.settings.volume, self.muted, include_str!("../ui/youtube.js")), true)
            .with_ipc_handler(move |r| {
                if let Some(event) = protocol::parse_page(&r.uri().to_string(), r.body()) {
                    let _ = p1.send_event(Ev::Page(event));
                }
            })
            .with_navigation_handler(move |to| match address::decide(&to) {
                // The page can also leave or refresh by itself.
                Route::Inside => { visits.fetch_add(1, Ordering::Relaxed); true }
                Route::Outside => { let _ = p2.send_event(Ev::OpenOutside(to)); false }
                Route::Blocked => false,
            })
            .with_new_window_req_handler(move |to, _| {
                let _ = match address::decide(&to) {
                    _ if to == "about:blank" => Ok(()),
                    Route::Inside => p3.send_event(Ev::OpenHere(to)),
                    Route::Outside => p3.send_event(Ev::OpenOutside(to)),
                    Route::Blocked => Ok(()),
                };
                NewWindowResponse::Deny
            })
            .with_on_page_load_handler(move |event, _| if matches!(event, PageLoadEvent::Started) { let _ = p4.send_event(Ev::PageLoading); })
            .build_as_child(&self.window);
        let Ok(view) = built else { self.tell_ui(Some("YouTube could not be opened")); return };
        if probing() && std::env::var_os("TUNESTILL_SOUND").is_none() { mute_output(&view); }
        let (p, visits) = (self.proxy.clone(), self.visits.clone());
        watch_failures(&view, move || {
            let visit = visits.load(Ordering::Relaxed);
            // Without a connection this fails within milliseconds; the pause lets the person see that it was tried.
            let p = p.clone();
            std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(600)); let _ = p.send_event(Ev::Unreachable(visit)); });
        });
        let p = self.proxy.clone();
        let ready = move |o| { let _ = p.send_event(Ev::Extensions(o)); };
        let started = if CLEAN {
            ready(extensions::Outcome { fresh: false, failed: Vec::new() });
            Ok(())
        } else {
            extensions::sync(&view.webview(), self.data.join("extensions"), self.data.join("extensions.json"), ready)
        };
        let p = self.proxy.clone();
        watch_deaths(&view, move |whole| { let _ = p.send_event(if whole { Ev::EngineDied } else { Ev::PageDied }); });
        self.youtube = Some(view);
        self.waiting = Some(address);
        self.page_on = None;
        if started.is_err() {
            let _ = self.proxy.send_event(Ev::Extensions(extensions::Outcome { fresh: false, failed: vec!["ad blocker".into()] }));
        }
        self.lay_out();
        self.light();
    }

    /// Turns the page on or off for the browser engine, as the stage asks.
    fn light(&mut self) {
        // A hidden WebView can be suspended before it reports seek completion.
        // Keep it active just for this transaction, still outside the window.
        let on = self.stage.on() || self.seeking.is_some();
        let low = !on && !self.track.as_ref().is_some_and(|t| t.playing);
        if let Some(view) = &self.youtube {
            // A hidden player is still decoding. Only trim the working set at rest.
            if self.page_on.is_none() || self.page_low != Some(low) {
                let level = if low { MemoryUsageLevel::Low } else { MemoryUsageLevel::Normal };
                let _ = view.set_memory_usage_level(level);
                self.page_low = Some(low);
            }
            if self.page_on != Some(on) {
                let _ = view.set_visible(on);
                self.page_on = Some(on);
            }
        }
    }

    fn page(&self, cmd: &PageCommand) {
        if let Some(view) = &self.youtube { let _ = view.evaluate_script(&protocol::page_script(cmd)); }
    }

    fn no_song_open(&self) -> bool {
        !self.stage.started() && self.waiting.is_none() && !self.youtube.as_ref().is_some_and(|v| v.url().is_ok_and(|u| address::video_id(&u).is_some()))
    }

    /// Where the song is now. The page reports only every few seconds.
    fn now_at(&self) -> f64 {
        let Some(t) = &self.track else { return 0.0 };
        let at = if t.playing && !t.ad && !t.stuck { t.t + self.heard_at.elapsed().as_secs_f64().min(GUESS) * if t.speed > 0.0 { t.speed } else { 1.0 } } else { t.t };
        if t.d > 0.0 { at.min(t.d) } else { at }
    }

    /// Writes the time down as it is now, before anything about the song is changed.
    fn hold(&mut self) -> Option<&mut Track> {
        let at = self.now_at();
        self.heard_at = Instant::now();
        let t = self.track.as_mut()?;
        t.t = at;
        Some(t)
    }

    /// The song on the screen, inside its list.
    fn shown_address(&self, at: f64) -> Option<String> {
        let t = self.track.as_ref()?;
        let list = t.list.as_ref().map(|l| l.id.as_str()).or_else(|| self.settings.last.as_ref().filter(|l| l.id == t.id)?.list.as_deref());
        Some(address::watch_url(&t.id, list, at))
    }

    fn toggle(&mut self) {
        let Some(track) = &self.track else { return self.browse() };
        if track.error { self.rescue.asked(); self.asked_for = Some(track.id.clone()); return self.again(false); }
        if self.no_song_open() {
            // On the home page, or with no page at all, the shown song has to be opened first.
            let at = self.now_at();
            let address = self.shown_address(at).unwrap_or_default();
            if at > 0.0 { self.resume_at = Some((track.id.clone(), at)); }
            self.rescue.asked();
            self.stage.picked();
            self.open(address);
        } else if self.stage.started() {
            // Shown at once; the page's own report follows and has the last word.
            let on = !track.playing;
            if let Some(t) = self.hold() { t.playing = on; }
            if on { self.stage.go(); } else { self.stage.halt(Instant::now()); }
            if !on {
                self.seeking = None;
                self.remember_position();
            } else {
                // A seek made while paused may still be waiting for its data.
                // Arm recovery only after an explicit request to play.
                self.rescue.sought();
                self.seek(self.now_at());
            }
            self.page(&if on { PageCommand::Resume } else { PageCommand::Pause });
        } else {
            let wake = self.stage.toggled();
            if wake { self.stage.go(); } else { self.stage.halt(Instant::now()); }
            if self.waiting.is_none() { self.page(&if wake { PageCommand::Resume } else { PageCommand::Pause }); }
        }
        self.light();
        self.tell_ui(None);
    }

    fn request_seek(&mut self, to: f64) {
        if self.track.as_ref().is_none_or(|t| t.live || t.ad) { return; }
        self.rescue.sought();
        self.seek(to);
        // One absolute destination for keyboard repeats, chapter and slider.
        // A relative seek on the page would race earlier key presses.
        if !self.no_song_open() && !self.stage.waking() && let Some(t) = &self.track {
            self.page(&PageCommand::Seek { t: t.t });
        }
    }

    fn seek(&mut self, to: f64) {
        self.stalled = None;
        self.position_known = true;
        let restarting = self.stage.waking() && self.mode != Mode::Browse;
        let playing = self.mode != Mode::Browse && self.stage.started() && !self.stage.halted();
        let Some(t) = self.hold() else { return };
        let distant = (t.t - to).abs() > 60.0;
        t.t = if t.d > 0.0 { to.clamp(0.0, t.d) } else { to.max(0.0) };
        let (id, at) = (t.id.clone(), t.t);
        let guard = playing && t.playing && !t.ad && !t.live && !t.error && (t.d <= 0.0 || at + 1.0 < t.d);
        // An unbuffered jump should not inherit the delay of the first stalled
        // request. Keep the direct path for quick or already buffered seeks.
        let wait = Duration::from_millis(if distant { 360 } else { 800 });
        self.seeking = guard.then(|| PendingSeek::new(id.clone(), at, wait));
        self.resume_at = restarting.then_some((id, at));
        self.light();
        self.tell_ui(None);
    }

    /// YouTube can leave a seek waiting for data for almost a minute.
    /// Reopen once at the requested time, only after a confirmed stall.
    fn finish_seek(&mut self) {
        let Some(PendingSeek { id, at, .. }) = self.seeking.take() else { return };
        if self.mode == Mode::Browse || self.stage.halted() || (!self.stage.started() && !self.stage.waking()) { return; }
        let Some(t) = self.track.as_mut() else { return };
        if t.id != id || !t.playing || !t.stuck || t.ad || t.live || t.error { return; }
        t.t = at;
        // Opening the page again and again brings nothing new. After some tries the page may go on waiting
        // for its data, until it plays, names an error or is given up.
        if !self.rescue.broke(&id) { return self.note_break("seek stalled, left waiting"); }
        self.resume_at = None;
        self.note_break("seek stalled, reopened at target");
        self.again(true);
    }

    fn next(&mut self) {
        let coming = self.track.as_ref().and_then(|t| match &self.ordered {
            Some((id, songs)) if id == &t.id => songs.first(),
            _ => t.next.first(),
        }).cloned();
        // A page that failed has never made a sound, so it cannot go on by itself while hidden.
        if self.no_song_open() || self.track.as_ref().is_some_and(|t| t.error) {
            return match coming { Some(song) => self.play(song, 0.0), None => self.toggle() };
        }
        self.page(&PageCommand::Next);
        // In a mix the page may only move on to the next chapter.
        if let Some(song) = coming.filter(|_| self.stage.started() && self.chapters().is_empty()) {
            self.sleep.follow(&song.id);
            self.show_ahead(&song, 0.0, true);
            self.tell_ui(None);
        }
    }

    fn prev(&mut self) {
        self.leaving.clear(); // it may well be the song just left that comes back
        if self.no_song_open() || self.track.as_ref().is_some_and(|t| t.error) {
            let now = self.track.as_ref().map(|t| t.id.clone()).unwrap_or_default();
            let last = self.history.songs().find(|s| s.id != now).cloned();
            return match last { Some(song) => self.play(song, 0.0), None => self.toggle() };
        }
        self.page(&PageCommand::Prev);
    }

    fn chapters(&self) -> &[Mark] {
        if self.track.as_ref().is_some_and(|t| t.id == self.marks.0) { &self.marks.1 } else { &[] }
    }

    /// Plays a song whose id is known: a card of the deck, or a link.
    fn play(&mut self, mut song: Song, from: f64) {
        (self.chose_at, self.quiet_until) = (Some(Instant::now()), None);
        self.stay_awake();
        self.sleep.follow(&song.id);
        if let Some(t) = self.track.as_ref().filter(|t| t.id == song.id && !t.error) {
            let playing = t.playing || self.stage.waking();
            if from > 0.0 { self.command(UiCommand::Seek { t: from }); }
            if !playing { self.toggle(); }
            return;
        }
        if song.title.is_empty() && let Some(known) = self.history.songs().find(|s| s.id == song.id) {
            (song.title, song.author) = (known.title.clone(), known.author.clone());
        }
        let open = self.stage.started() && self.waiting.is_none();
        let now = self.track.as_ref().filter(|_| open);
        let same_list = from == 0.0 && now.is_some_and(|t| song.list.is_some() && t.list.as_ref().map(|l| &l.id) == song.list.as_ref());
        let next_one = from == 0.0 && now.is_some_and(|t| t.list.is_none() && song.list.is_none() && t.next.first().is_some_and(|n| n.id == song.id));
        self.rescue.asked();
        self.stage.go();
        self.show_ahead(&song, from, same_list || next_one);
        if from > 0.0 { self.resume_at = Some((song.id.clone(), from)); }
        if same_list { self.page(&PageCommand::Jump { id: song.id }); }
        else if next_one { self.page(&PageCommand::Onward); }
        else if open && self.mode != Mode::Browse {
            // A new recording needs a visible page until it actually starts, even
            // when the previous recording had already played in this same tab.
            self.stage.picked();
            self.visits.fetch_add(1, Ordering::Relaxed);
            self.light();
            let url = address::watch_url(&song.id, song.list.as_deref(), from);
            self.page(&PageCommand::Go { id: song.id, list: song.list, t: from, url });
        }
        else {
            self.stage.picked();
            self.open(address::watch_url(&song.id, song.list.as_deref(), from));
        }
        self.light();
        self.tell_ui(None);
    }

    /// Puts the chosen song on the screen before YouTube has caught up with it.
    /// `soon`: the open page moves on by itself, so nothing has to be woken.
    fn show_ahead(&mut self, song: &Song, from: f64, soon: bool) {
        self.stalled = None;
        self.seeking = None;
        self.remember_position();
        self.position_known = false;
        let old = self.track.take().unwrap_or_default();
        let place = old.next.iter().position(|n| n.id == song.id);
        let same = old.list.as_ref().is_some_and(|l| Some(&l.id) == song.list.as_ref() || (soon && song.list.is_none()));
        let list = if same { old.list.map(|l| List { index: l.index + place.map_or(0, |p| p as u32 + 1), ..l }) }
            else { song.list.as_ref().map(|id| List { id: id.clone(), ..List::default() }) };
        self.leaving.retain(|(id, _)| *id != song.id);
        self.leaving.push((old.id, Instant::now()));
        self.heard_at = Instant::now();
        self.track = Some(Track {
            id: song.id.clone(), title: song.title.clone(), author: song.author.clone(), t: from, playing: soon, stuck: soon,
            volume: self.settings.volume, muted: self.muted, list, next: place.map_or_else(Vec::new, |p| old.next[p + 1..].to_vec()), ..Track::default()
        });
    }

    fn picked(&mut self, pick: address::Pick) {
        match pick {
            address::Pick::Video { id, list, seconds } => {
                self.asked_for = Some(id.clone());
                self.play(Song { id, list, ..Song::default() }, seconds);
                if self.mode == Mode::Browse { self.enter(self.small); }
            }
            address::Pick::List(id) => { self.enter(Mode::Browse); self.open(address::list_url(&id)); self.focus_inside(); }
        }
    }

    fn browse(&mut self) {
        self.enter(Mode::Browse);
        if self.youtube.is_none() { self.open(HOME.into()); } else if self.track.as_ref().is_some_and(|t| t.playing) { self.page(&PageCommand::Corner); }
        self.come_forward();
    }

    /// Shows YouTube's own results. A playing song goes on: then the page looks for itself instead of being reloaded.
    fn find(&mut self, words: String) {
        if words.is_empty() { return self.browse(); }
        if let Some(pick) = address::pick(&words) { return self.picked(pick); }
        let playing = self.stage.started() && self.track.as_ref().is_some_and(|t| t.playing);
        self.enter(Mode::Browse);
        if playing { self.page(&PageCommand::Search { text: words }); } else { self.open(address::search_url(&words)); }
        self.come_forward();
    }

    fn come_forward(&self) {
        if !probing() { self.window.set_focus(); }
        self.focus_inside();
    }

    /// `picked`: the person opened this video on the YouTube page. `None`: they only came back.
    fn leave_browse(&mut self, picked: Option<String>) {
        let by_themselves = picked.is_none();
        if let Some(id) = picked {
            (self.chose_at, self.quiet_until) = (Some(Instant::now()), None);
            self.asked_for = Some(id.clone());
            self.rescue.asked();
            self.sleep.follow(&id);
            self.stage.picked();
            if self.track.as_ref().is_none_or(|t| t.id != id) { self.show_ahead(&Song { id, ..Song::default() }, 0.0, false); }
        } else if !self.track.as_ref().is_some_and(|t| t.playing) {
            self.stage.nothing_to_play();
        }
        let mending = self.mending.take().filter(|_| by_themselves && self.active());
        self.enter(self.small);
        if let Some(at) = mending {
            if let Some(t) = self.hold() { t.t = at; }
            self.again(true);
        }
    }

    /// Opens the shown song afresh, from where it stopped.
    fn again(&mut self, by_itself: bool) {
        // Preserve the checkpoint even when a retry itself fails. A bare link
        // can play the intro before the page is ready to receive a seek.
        let at = self.now_at();
        // Watch links use whole seconds. Round a recovery to the nearest second
        // instead of always replaying the beginning of the interrupted second.
        let start = match by_itself {
            true if self.track.as_ref().is_some_and(|t| t.d > 0.0 && at.round() >= t.d) => at.floor(),
            true => at.round(),
            _ => at,
        };
        let Some(address) = self.shown_address(start) else { return };
        self.by_itself = by_itself;
        self.resume_at = self.track.as_ref().map(|t| (t.id.clone(), at));
        self.retry_at = None;
        if let Some(t) = &mut self.track { t.error = false; }
        self.rescue.opened(Instant::now());
        self.stage.picked();
        self.open(address);
        self.light();
        self.tell_ui(None);
    }

    /// YouTube gave up on the song. It is opened again as long as that brings more music; after that the person decides.
    fn failed(&mut self, mut new: Track) {
        if new.gone { self.seeking = None; return self.skip(new); }
        // The same error panel is reported every ten seconds, even after we gave up.
        if !self.stage.waking() && self.track.as_ref().is_some_and(|t| t.id == new.id && t.error && t.reason == new.reason) { return; }
        if self.seeking.is_none() && self.rescue.from_old_page(Instant::now()) { return; }
        // It broke off while the sound was going down for the night, so the night has begun.
        if self.dozing_until.take().is_some_and(|t| t > Instant::now()) { return self.rest(); }
        // While paused it is nobody's concern: the broken page goes, and play opens the song again where it was.
        let stopped = self.stage.stopped_by_person(Instant::now());
        if self.mode != Mode::Browse && stopped { return self.rest(); }
        // On failure the page may still have the exact media clock. The
        // periodic settings snapshot can lag by a full ten seconds.
        if let Some(l) = self.settings.last.as_ref().filter(|l| l.id == new.id) {
            new.d = l.d;
            if new.t <= 0.0 || (l.d > 0.0 && new.t > l.d) {
                new.t = self.track.as_ref().filter(|t| t.id == new.id && t.playing && !t.stuck && !t.ad)
                    .map_or(l.t, |_| self.now_at());
            }
        }
        // The page can fail before reporting its first second. Retrying must still use
        // the requested time and playlist, even if the error only carried a video id.
        if let Some((id, at)) = &self.resume_at && *id == new.id {
            new.t = *at;
        }
        // YouTube cuts some guest sessions off at regular intervals. The music goes on all the same, and the
        // person is told once what may help. First loads, pauses and manual seeks say nothing about that.
        let recurring = new.signed_in == Some(false) && !stopped && !new.ad && !new.live
            && self.mode != Mode::Browse && self.stage.started() && self.seeking.is_none()
            && self.resume_at.is_none() && self.rescue.repeated_cut(&new.id, Instant::now());
        // A failed seek has no audible checkpoint at its destination yet.
        if let Some(PendingSeek { id, at, .. }) = self.seeking.take() && id == new.id { new.t = at; }
        let again = !stopped && self.rescue.broke(&new.id);
        // A broken player may send an incomplete error report. Keep this
        // recording's context while the fresh page catches up.
        if let Some(old) = self.track.as_ref().filter(|t| t.id == new.id) {
            if new.list.is_none() { new.list = old.list.clone(); }
            if new.title.is_empty() { (new.title, new.author) = (old.title.clone(), old.author.clone()); }
            if new.next.is_empty() { new.next = old.next.clone(); }
            (new.volume, new.muted, new.repeat) = (old.volume, old.muted, old.repeat);
        }
        self.track = Some(new);
        self.note_break(if again { "YouTube broke it off, opened again" } else { "YouTube broke it off, left alone" });
        if again && self.mode == Mode::Browse {
            // The person is looking around on this page, so only the player in it starts over.
            self.rescue.restarted(Instant::now());
            let at = self.now_at();
            if let Some(t) = &mut self.track { (t.error, t.playing, t.stuck) = (false, true, true); }
            self.mending = Some(at);
            self.page(&PageCommand::Reload { t: at });
            return self.tell_ui(None);
        }
        if again {
            // A fresh page that fails at once would fail the same way right now, so it gets a moment first.
            if let Some(wait) = self.rescue.pause_first(Instant::now()) {
                self.by_itself = true;
                self.retry_at = Some(Instant::now() + wait);
                self.stage.nothing_to_play();
                self.light();
                return self.tell_ui(None);
            }
            self.again(true);
            if recurring { self.tell_ui(Some("YouTube keeps cutting off guests. Signing in under Open YouTube may help")); }
            return;
        }
        self.stage.nothing_to_play();
        self.light();
        self.tell_ui(None);
    }

    /// This video will never play. The music goes on with the next one, unless the person asked for exactly this one.
    fn skip(&mut self, mut new: Track) {
        let old = self.track.take().unwrap_or_default();
        if old.id == new.id {
            if new.title.is_empty() { (new.title, new.author) = (old.title, old.author); }
            if new.next.is_empty() { new.next = old.next; }
            new.list = old.list;
        }
        if new.next.is_empty() { new.next = self.spare.iter().filter(|s| s.id != new.id).cloned().collect(); }
        let told = old.id == new.id && old.error && !self.stage.waking();
        let next = new.next.first().cloned();
        (new.volume, new.muted) = (self.settings.volume, self.muted);
        let stay = self.mode == Mode::Browse || self.stage.stopped_by_person(Instant::now()) || self.asked_for.as_ref() == Some(&new.id) || self.skipped >= SKIPS;
        self.track = Some(new);
        self.stage.page_loading(); // nothing sounds on this page, and the next song needs a fresh one
        if told { return; }
        self.note_break("this video cannot be played");
        match next {
            Some(song) if !stay => {
                self.skipped += 1;
                self.play(song, 0.0);
                self.tell_ui(Some("A video that cannot be played was skipped"));
            }
            _ => { self.stage.nothing_to_play(); self.light(); self.tell_ui(None); }
        }
    }

    /// The page died, and the music with it. It is built anew, from the second where it stopped.
    fn page_died(&mut self) {
        if self.youtube.is_none() { return; }
        let going = self.active() && !self.stage.stopped_by_person(Instant::now());
        let id = self.track.as_ref().map(|t| t.id.clone()).unwrap_or_default();
        self.hold();
        self.save(true);
        (self.youtube, self.page_on, self.waiting, self.leave_at) = (None, None, None, None);
        self.stage.page_loading();
        if !going {
            self.rest();
            if self.mode == Mode::Browse { self.open(HOME.into()); }
            return;
        }
        let again = self.rescue.broke(&id);
        self.note_break(if again { "the page crashed, opened again" } else { "the page crashed, left alone" });
        if again { return self.again(true); }
        self.stage.nothing_to_play();
        if let Some(t) = &mut self.track { (t.error, t.playing, t.stuck, t.reason) = (true, false, false, "The YouTube page keeps crashing".into()); }
        self.tell_ui(None);
    }

    /// Without the engine neither view can be saved, so the program starts over and goes on where it was.
    /// Returns whether to leave.
    fn engine_died(&mut self) -> bool {
        if self.leaving_for_good { return true; }
        self.leaving_for_good = true;
        let going = self.active() && !self.stage.stopped_by_person(Instant::now());
        self.hold();
        if self.track.is_some() { self.note_break("the browser engine crashed, started again"); }
        self.save(true);
        // Again so soon means that starting over does not help.
        if std::env::args().any(|a| a == AGAIN) && self.born.elapsed() < Duration::from_secs(60) {
            if !probing() { os::fatal("The browser engine of Windows (WebView2) keeps crashing, so Tunestill has to close.\n\nRestarting Windows or updating Microsoft Edge may help."); }
            return true;
        }
        if let Ok(exe) = std::env::current_exe() {
            let mut next = std::process::Command::new(exe);
            next.arg(AGAIN);
            if going { next.arg(RESUME); }
            if !self.window.is_visible() { next.arg(HIDDEN); }
            let _ = next.spawn();
        }
        true
    }

    /// The person wants to hear something, so neither the night nor a lost connection has a say any more.
    fn stay_awake(&mut self) {
        self.seeking = None;
        (self.dozing_until, self.retry_at, self.retries, self.by_itself, self.resume_at, self.mending) = (None, None, 0, false, None, None);
    }

    /// Writes down why the music stopped by itself and how long that took. Only on this computer, to find the cause.
    fn note_break(&mut self, what: &str) {
        let since = self.broken_at.map_or(0.0, |t| t.elapsed().as_secs_f64());
        self.broken_at = if what == "goes on" { None } else { self.broken_at.or(Some(Instant::now())) };
        let time = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let song = self.track.as_ref().map_or(String::new(), |t| format!("at {:.0} s", t.t));
        store::note(&self.data.join("breaks.txt"), &format!("{time}\t{song}\t{what}\t{since:.1} s"));
    }

    /// The page itself never came. When the person asked for it they are told, and trying again would only hide that.
    /// When the connection was lost in the middle of the music, the app looks for it again now and then.
    fn unreachable(&mut self, reason: &str) {
        if self.mode == Mode::Browse || !self.stage.waking() { return; }
        if let Some(t) = self.hold() { (t.error, t.playing, t.stuck, t.reason) = (true, false, false, reason.into()); }
        if self.by_itself && self.retries < RETRIES {
            self.retries += 1;
            self.retry_at = Some(Instant::now() + RETRY);
            if let Some(t) = &mut self.track { t.reason = "The connection was lost. Trying again soon".into(); }
        }
        self.stage.nothing_to_play();
        self.light();
        self.tell_ui(None);
    }

    fn reported(&mut self, mut new: Track) {
        self.leaving.retain(|(_, since)| since.elapsed() < Duration::from_secs(8));
        if self.leaving.iter().any(|(old, _)| *old == new.id) { return; }
        self.leaving.clear();
        if new.playing && !new.stuck && !new.ad && self.ordered.as_ref().is_some_and(|(id,_)| *id != new.id) { self.ordered = None; }
        // The page that is being replaced has nothing more to say: its clock may already be back at 0.
        if self.rescue.from_replaced(new.page, Instant::now()) { return; }
        if new.hand { (self.chose_at, self.quiet_until) = (Some(Instant::now()), None); self.stage.go(); }
        if new.error || self.track.as_ref().is_some_and(|t| t.id != new.id) {
            self.remember_position();
            self.position_known = false;
        }
        if new.error { return self.failed(new); }
        // An ad can own the player between a seek and its first media frame.
        // Remember the song's target, without issuing commands against the ad.
        if new.ad && let Some(PendingSeek { id, at, .. }) = self.seeking.take() {
            self.resume_at = Some((id, at));
        }
        if let Some(PendingSeek { id, at, deadline, grace }) = &mut self.seeking {
            if new.id != *id || new.stop || new.live {
                self.seeking = None;
            } else if !new.playing && !self.stage.halted() {
                // A temporarily paused old frame cannot cancel the newest click.
                return;
            } else if new.stuck {
                *deadline = (*deadline).min(Instant::now() + *grace);
                new.t = *at;
            } else if (new.t - *at).abs() < 3.0 {
                self.seeking = None;
            } else {
                // A report from before a second click must not win the race.
                return;
            }
        }
        if new.stop && !new.playing && !self.stage.waking() && !self.stage.halted() { self.stage.halt(Instant::now()); }
        // The sound has gone down and stopped: from now on this silence is wanted.
        if !new.playing && self.dozing_until.take_if(|_| !self.stage.waking()).is_some() { self.stage.halt(Instant::now()); }
        if self.stage.unwelcome(new.playing) {
            self.page(&PageCommand::Pause);
            (new.playing, new.stuck) = (false, false);
        }
        if !new.ad && (new.stuck || !new.playing || new.t <= 0.0)
            && let Some((id, at)) = &self.resume_at && id == &new.id {
            new.t = *at;
            new.stuck = new.playing;
        }
        if new.playing && !new.ad && !new.stuck && new.t > 0.0 {
            self.position_known = true;
            if self.mending.is_some_and(|at| new.t + 1.0 >= at) { self.mending = None; }
            if let Some((id, at)) = self.resume_at.take() && id == new.id && (new.t - at).abs() > 1.5 {
                self.page(&PageCommand::Seek { t: at });
                self.seeking = Some(PendingSeek::new(id, at, Duration::from_millis(1250)));
                // A fresh page may have started at zero, or at the previous
                // seek. Keep the page awake until the latest position plays.
                new.t = at;
                new.stuck = true;
            }
            (self.skipped, self.retries, self.retry_at, self.by_itself) = (0, 0, None, false);
            if !new.next.is_empty() { self.spare = new.next.clone(); }
        }
        // A page that is still opening stands at 0. Where the song was must not be forgotten over that.
        if self.stage.waking() && !new.ad && (!new.playing || new.stuck) && new.t < 1.0 && let Some(t) = self.track.as_ref().filter(|t| t.id == new.id) { new.t = t.t; }

        // What was turned down or muted while the page was still on its way has not reached it yet.
        if !self.stage.started() && !new.ad && self.mode != Mode::Browse && (new.volume, new.muted) != (self.settings.volume, self.muted) {
            self.page(&if self.muted { PageCommand::Hush { on: true, v: self.settings.volume } } else { PageCommand::Volume { v: self.settings.volume } });
            (new.volume, new.muted) = (self.settings.volume, self.muted);
        }
        if !self.stage.started() && new.playing && !new.stuck && !new.ad && new.t > 0.0
            && let Some((id,next)) = &self.ordered && *id == new.id {
            self.page(&PageCommand::Lineup { id:id.clone(), next:next.clone(), edited:true });
        }
        self.stage.heard(new.playing, Instant::now());
        self.stage.reported(new.playing && !new.ad && !new.stuck, new.t);
        self.rescue.heard(&new.id, new.playing && !new.ad && !new.stuck, new.t, Instant::now());
        // The song is over when YouTube moves on. When the person moved on, the timer goes with them.
        if !new.ad && self.sleep.song_ended(&new.id) {
            if self.chose_at.is_some_and(|t| t.elapsed() < Duration::from_secs(10)) { self.sleep.follow(&new.id); } else { self.fall_asleep(false); }
        } else if new.playing && self.quiet_until.is_some_and(|t| t > Instant::now()) {
            self.page(&PageCommand::Pause);
        }
        // A report already on its way still carries the level from before the change.
        if self.loud_at.is_some_and(|t| t.elapsed() < Duration::from_millis(1500)) { (new.volume, new.muted) = (self.settings.volume, self.muted); }
        if !new.ad {
            self.keep_repeat(&mut new);
            self.muted = new.muted;
            if !new.muted { self.settings.volume = new.volume; }
            let list = new.list.as_ref().map(|l| l.id.clone());
            self.settings.last = Some(Last { id: new.id.clone(), list: list.clone(), t: new.t, d: new.d, title: new.title.clone(), author: new.author.clone(), next: new.next.clone() });
            self.dirty = true;
            if self.forgotten.as_ref().is_some_and(|id| *id != new.id) { self.forgotten = None; }
            if new.playing && new.t >= 15.0 && self.forgotten.is_none()
                && self.history.heard(Song { id: new.id.clone(), title: new.title.clone(), author: new.author.clone(), list }) {
                self.keep_history();
            }
        }
        if self.track.as_ref().is_none_or(|t| t.id != new.id) { self.broken_at = None; }
        let before = self.track.as_ref().is_some_and(|t| t.id == new.id && t.playing && !t.stuck && !t.ad);
        let paused = before && !new.playing && !new.ad;
        let over = new.d > 0.0 && new.t > new.d - 2.0;
        let what = if self.mode == Mode::Browse || new.ad || new.t < 1.0 || over { "" }
            else if before && new.stuck { "waiting for data" }
            else if before && !new.playing && !self.stage.stopped_by_person(Instant::now()) { "stopped by the page" }
            else if self.broken_at.is_some() && new.playing && !new.stuck { "goes on" } else { "" };
        // A network wait may precede the page's own error by nearly a minute.
        // Only watch an established stream, never a startup, ad, or explicit seek.
        if what == "waiting for data" && self.seeking.is_none() && !new.live && new.playing {
            let now = Instant::now();
            self.stalled = Some(Stall { since: now.checked_sub(Duration::from_millis(new.waited.into())).unwrap_or(now), nudged: false });
        } else if !new.stuck || !new.playing || new.ad || new.live {
            self.stalled = None;
        }
        self.track = Some(new);
        self.heard_at = Instant::now();
        if paused { self.remember_position(); }
        if !what.is_empty() { self.note_break(what); }
        self.light();
        self.tell_ui(None);
        self.save(false);
    }

    /// YouTube forgets the loop when the page is loaded again and keeps it when the song changes. Here it belongs to one song.
    fn keep_repeat(&mut self, new: &mut Track) {
        if self.mode == Mode::Browse {
            self.repeat = new.repeat.then(|| new.id.clone());
        } else if self.repeat.as_ref() == Some(&new.id) {
            if !new.repeat { self.page(&PageCommand::Loop { on: true }); }
            new.repeat = true;
        } else if self.repeat.take().is_some() && new.repeat {
            self.page(&PageCommand::Loop { on: false });
            new.repeat = false;
        }
    }

    fn set_repeat(&mut self, on: bool) {
        let Some(t) = self.hold() else { return };
        t.repeat = on;
        let id = t.id.clone();
        self.repeat = on.then_some(id);
        self.page(&PageCommand::Loop { on });
    }

    /// `gently`: the song is still going, so the sound goes down before it stops.
    fn fall_asleep(&mut self, gently: bool) {
        self.seeking = None;
        self.sleep = Sleep::Off;
        self.retry_at = None;
        if gently && self.track.as_ref().is_some_and(|t| t.playing) {
            self.page(&PageCommand::Fade { s: 8 });
            self.dozing_until = Some(Instant::now() + Duration::from_secs(12));
        } else {
            self.quiet_until = Some(Instant::now() + Duration::from_secs(6));
            self.stage.halt(Instant::now());
            self.page(&PageCommand::Pause);
        }
        self.tell_ui(Some("Time to sleep, stopping the music"));
    }

    /// Nothing has played for a long time: the YouTube page is closed and its memory given back.
    fn rest(&mut self) {
        self.seeking = None;
        self.save(true);
        (self.youtube, self.page_on) = (None, None);
        self.stage.rest();
        if let Some(t) = &mut self.track { (t.playing, t.stuck, t.liked) = (false, false, None); }
        self.tell_ui(None);
    }

    /* ---------- interface ---------- */

    fn dark(&self) -> bool {
        match self.settings.theme { Theme::Dark => true, Theme::Light => false, Theme::System => self.window.theme() == tao::window::Theme::Dark }
    }

    fn tell_ui(&mut self, note: Option<&str>) {
        self.hold();
        self.told_minutes = self.sleep.minutes(Instant::now());
        let sleep = if matches!(self.sleep, Sleep::AfterSong(_)) { serde_json::json!("song") } else { serde_json::json!(self.told_minutes) };
        let message = serde_json::json!({
            "settings": { "mode": self.mode, "prefs": protocol::Preferences::from(&self.settings),
                "systemTheme": if self.window.theme() == tao::window::Theme::Dark { "dark" } else { "light" },
                "tray": self.tray.is_some() || probing(), "sleepChoice": self.sleep.choice(), "theme": if self.dark() { "dark" } else { "light" }, "waking": self.stage.waking() && !self.stage.in_front(), "sleep": sleep,
                "fade": self.settings.fade, "glass": self.settings.glass, "opacity": self.settings.opacity, "folded": self.folded(), "layers": self.settings.layers,
                "place": self.place(), "beside": self.settings.horizon || self.settings.place != Place::Up, "horizon": self.settings.horizon && !self.deck, "orbit": self.settings.orbit,
                "pinned": if self.mode == Mode::Widget { self.settings.pin == Pin::Top } else { self.settings.above } },
            "track": self.track, "note": note,
        });
        self.apply(&message);
        if self.settings.glass && self.glass.is_some() && self.shape_at.is_none() && self.cards != self.cards_seen() { self.shape(); }
        self.name_window();
        if self.settings.windows_media && let Some(t) = &self.track {
            if self.media.is_none() && t.playing && !t.stuck && !t.error && !t.ad && t.t > 0.0 {
                let proxy=self.proxy.clone();
                self.media=media::Transport::open(self.window.hwnd(),move |name| {
                    let _=proxy.send_event(Ev::Menu(name.to_owned()));
                }).ok();
                if self.media.is_none(){self.settings.windows_media=false;}
            }
            if let Some(session)=&mut self.media && session.show(t).is_err(){
                self.media=None;
                self.settings.windows_media=false;
            }
        }
        self.show_buttons();
        #[cfg(feature = "probe")]
        println!("{}", serde_json::json!({ "mode": self.mode, "on": self.page_on, "waking": self.stage.waking(), "page": self.youtube.is_some(), "marks": self.chapters().len(), "past": self.history.songs().len(), "track": self.track, "note": note }));
    }

    fn apply(&self, message: &serde_json::Value) {
        let _ = self.ui.evaluate_script(&format!("window.tunestill?.apply({message})"));
    }

    /// What the big button means now: playing, or about to.
    fn active(&self) -> bool {
        self.stage.waking() || self.track.as_ref().is_some_and(|t| t.playing)
    }

    fn show_buttons(&mut self) {
        use taskbar::Main;
        let main = if self.track.as_ref().is_some_and(|t| t.error) { Main::Retry } else if self.active() { Main::Pause } else { Main::Play };
        self.taskbar.show(self.track.is_some(), main, (32.0 * self.window.scale_factor()) as usize);
    }

    /// The taskbar, Alt+Tab and the tray say what is playing.
    fn name_window(&mut self) {
        let title = self.track.as_ref().map_or("", |t| t.title.as_str());
        if self.told_title == title { return; }
        self.told_title = title.to_owned();
        let name = if title.is_empty() { APP_NAME.to_owned() } else { format!("{} - {APP_NAME}", tunestill::song::short(title, 100)) };
        self.window.set_title(&name);
        if let Some(tray) = &self.tray { let _ = tray.set_tooltip(Some(&name)); }
    }

    fn tell_history(&self) {
        self.apply(&serde_json::json!({ "past": self.history }));
    }

    /// Save on the normal settings cadence and before leaving a recording, not on every report.
    fn remember_position(&mut self) {
        let Some(t) = &self.track else { return };
        if !self.position_known || t.ad || t.live || t.error || t.stuck || self.resume_at.is_some() { return; }
        if self.history.position(&t.id, self.now_at(), t.d) { self.keep_history(); }
    }

    fn keep_history(&self) {
        let _ = store::save(&self.history, &self.data.join("history.json"));
        self.tell_history();
    }

    fn tell_marks(&self) {
        self.apply(&serde_json::json!({ "marks": { "id": self.marks.0, "list": self.marks.1 } }));
    }

    fn command(&mut self, cmd: UiCommand) -> bool {
        match cmd {
            UiCommand::Toggle => {
                self.quiet_until = None;
                // A pause while a new page is loading must not discard a later seek.
                let target = self.resume_at.take().filter(|(id, _)| !self.stage.started()
                    && self.track.as_ref().is_some_and(|t| t.id == *id));
                self.stay_awake();
                self.resume_at = target;
            }
            UiCommand::Next | UiCommand::Prev => { (self.chose_at, self.quiet_until) = (Some(Instant::now()), None); self.stay_awake(); self.stage.go(); }
            _ => {}
        }
        match cmd {
            UiCommand::Layout { horizon, orbit } => {
                self.settings.horizon = horizon;
                self.settings.orbit = orbit;
                self.settings.folded = false;
                self.deck = false;
                // Horizon temporarily overrides place(). Keep the listener's cover side.
                self.enter(self.mode);
                self.save(true);
            }
            UiCommand::Lineup { id, next, edited } => {
                if self.track.as_ref().is_some_and(|t| t.id == id) {
                    self.ordered = edited.then(|| (id.clone(),next.clone()));
                    self.page(&PageCommand::Lineup { id, next, edited });
                }
            }
            UiCommand::Ready => { self.dismiss_panel(); self.tell_ui(None); self.tell_history(); self.tell_marks(); }
            UiCommand::Toggle => self.toggle(),
            UiCommand::Next => self.next(),
            UiCommand::Prev => self.prev(),
            UiCommand::Captions => {
                if self.youtube.is_none() { self.tell_ui(Some("Open a video first")); }
                else {
                    self.enter(Mode::Browse);
                    self.page(&PageCommand::Captions);
                    self.come_forward();
                }
            }
            UiCommand::Browse => self.browse(),
            UiCommand::Player | UiCommand::Widget => {
                let to = if cmd == UiCommand::Widget { Mode::Widget } else { Mode::Player };
                if self.mode == Mode::Browse { self.small = if self.small == Mode::Widget { Mode::Widget } else { to }; self.leave_browse(None); } else { self.enter(to); }
            }
            UiCommand::Drag => { self.glide = None; let _ = self.window.drag_window(); }
            UiCommand::Menu => { let _ = self.ui.evaluate_script("window.studio?.menu()"); }
            UiCommand::Panel { view } => self.panel(view),
            UiCommand::Confirm { action, remember } => return self.confirm_close(action, remember),
            UiCommand::Preferences { value, horizon, orbit } => self.preferences(value,horizon,orbit),
            UiCommand::Quick { id } => return self.chosen(&id),
            UiCommand::Hide => return self.request_close(),
            UiCommand::Quit => return true,
            // Without an open song the line can still be moved: playing will start from there.
            UiCommand::Seek { t } => self.request_seek(t),
            UiCommand::Skip { by } => self.request_seek(self.now_at() + by),
            // Kept here as well: the page answers late while it is hidden, and the person may quit before that.
            UiCommand::Volume { v } => {
                let v = v as u8;
                (self.settings.volume, self.muted, self.dirty) = (v, false, true);
                self.loud_at = Some(Instant::now());
                if let Some(t) = &mut self.track { (t.volume, t.muted) = (v, false); }
                self.page(&PageCommand::Volume { v });
            }
            // At zero there is nothing to mute; the person wants to hear something again.
            UiCommand::Mute if self.settings.volume == 0 => { self.command(UiCommand::Volume { v: 30.0 }); self.tell_ui(None); }
            UiCommand::Mute => {
                self.muted = !self.muted;
                self.loud_at = Some(Instant::now());
                if let Some(t) = &mut self.track { t.muted = self.muted; }
                self.page(&PageCommand::Hush { on: self.muted, v: self.settings.volume });
                self.tell_ui(None);
            }
            UiCommand::Repeat => { self.set_repeat(self.repeat.is_none()); self.tell_ui(None); }
            UiCommand::Fade => { self.settings.fade = !self.settings.fade; self.tell_ui(None); self.save(true); }
            UiCommand::Layers => { self.settings.layers = !self.settings.layers; self.tell_ui(None); self.save(true); }
            UiCommand::Glass => self.set_glass(!self.settings.glass),
            UiCommand::Fold => if self.mode == Mode::Player { self.fold(!self.settings.folded); },
            UiCommand::Pin => {
                if self.mode == Mode::Widget { self.settings.pin = if self.settings.pin == Pin::Top { Pin::Desktop } else { Pin::Top }; } else { self.settings.above = !self.settings.above; }
                self.pin_again();
            }
            UiCommand::Turn => self.turn(match self.settings.place { Place::Up => Place::Right, Place::Right => Place::Left, Place::Left => Place::Up }),
            UiCommand::Deck { open } => self.open_deck(open),
            UiCommand::Like => self.page(&PageCommand::Like),
            UiCommand::Song(song) => { self.asked_for = Some(song.id.clone()); self.play(song, 0.0); }
            UiCommand::Resume { id } => {
                if let Some((song, at)) = self.history.resume(&id) {
                    self.asked_for = Some(id);
                    self.play(song, at);
                } else {
                    self.tell_ui(Some("No saved position for that recording"));
                }
            }
            UiCommand::Link { text } => match address::pick(&text) {
                Some(pick) => self.picked(pick),
                None => self.tell_ui(Some("That is not a YouTube link")),
            },
            UiCommand::Find { text } => self.find(text),
            UiCommand::Forget => {
                self.forgotten = self.track.as_ref().map(|t| t.id.clone());
                self.history.clear();
                self.keep_history();
            }
        }
        false
    }

    fn menu(&self, tray: bool) {
        menu::show(self.window.hwnd(), &menu::Facts {
            settings: &self.settings, mode: self.mode, track: self.track.as_ref(), sleep: self.sleep.choice(),
            tray, active: self.active(), mix: !self.chapters().is_empty(),
        });
    }

    fn sleep_in(&mut self, minutes: u64, choice: &'static str, note: &str) {
        self.sleep = Sleep::after(minutes, choice, Instant::now());
        self.tell_ui(Some(note));
    }

    fn chosen(&mut self, id: &str) -> bool {
        match id {
            "media" => {
                self.settings.windows_media = !self.settings.windows_media;
                if !self.settings.windows_media { self.media = None; }
                self.tell_ui(None);
                self.save(true);
            }
            "media-play" if self.media.is_some() && !self.active() => return self.command(UiCommand::Toggle),
            "media-pause" if self.media.is_some() && self.active() => return self.command(UiCommand::Toggle),
            "studio" => {
                if self.mode != Mode::Player || self.folded() {
                    self.settings.folded = false;
                    self.enter(Mode::Player);
                }
                self.show();
                let _ = self.ui.evaluate_script("window.studio?.open()");
            }
            "toggle" => return self.command(UiCommand::Toggle),
            "next" => return self.command(UiCommand::Next),
            "prev" => return self.command(UiCommand::Prev),
            "browse" => { self.browse(); self.show(); }
            "player" => { self.small = Mode::Player; if self.mode == Mode::Browse { self.leave_browse(None) } else { self.enter(Mode::Player) } self.show(); }
            "widget" => { self.enter(Mode::Widget); self.show(); }
            "skip:-10" => return self.command(UiCommand::Skip { by: -10.0 }),
            "skip:10" => return self.command(UiCommand::Skip { by: 10.0 }),
            "repeat" => return self.command(UiCommand::Repeat),
            "shuffle" => self.page(&PageCommand::Shuffle),
            "copy" => {
                let link = self.track.as_ref().map(|t| format!("https://youtu.be/{}", t.id));
                let done = link.is_some_and(|l| arboard::Clipboard::new().and_then(|mut c| c.set_text(l)).is_ok());
                self.tell_ui(Some(if done { "Link copied" } else { "The link could not be copied" }));
            }
            "sleep:off" => { self.sleep = Sleep::Off; self.tell_ui(Some("Sleep timer off")); }
            "sleep:15" => self.sleep_in(15, "sleep:15", "Music stops in 15 minutes"),
            "sleep:30" => self.sleep_in(30, "sleep:30", "Music stops in 30 minutes"),
            "sleep:60" => self.sleep_in(60, "sleep:60", "Music stops in 1 hour"),
            "sleep:song" => if let Some(id) = self.track.as_ref().map(|t| t.id.clone()) {
                if self.repeat.is_some() { self.set_repeat(false); }
                self.sleep = Sleep::AfterSong(id);
                self.tell_ui(Some(if self.chapters().is_empty() { "Music stops after this song" } else { "Music stops after this video" }));
            },
            "pin:desktop" | "pin:top" => {
                self.settings.pin = if id == "pin:top" { Pin::Top } else { Pin::Desktop };
                self.pin_again();
            }
            "above" => { self.settings.above = !self.settings.above; self.pin_again(); }
            "place:up" => self.turn(Place::Up),
            "place:right" => self.turn(Place::Right),
            "place:left" => self.turn(Place::Left),
            "theme:light" | "theme:dark" | "theme:system" => {
                self.settings.theme = match id { "theme:light" => Theme::Light, "theme:dark" => Theme::Dark, _ => Theme::System };
                self.tell_ui(None);
                self.save(true);
            }
            "scale:100" | "scale:125" | "scale:150" => {
                self.settings.scale = match id { "scale:100" => 1.0, "scale:125" => 1.25, _ => 1.5 };
                if self.mode != Mode::Browse { self.enter(self.mode); }
                self.save(true);
            }
            "fade" => return self.command(UiCommand::Fade),
            "layers" => return self.command(UiCommand::Layers),
            "glass" => return self.command(UiCommand::Glass),
            "fold" => return self.command(UiCommand::Fold),
            // Choosing how clear the glass is means wanting glass.
            _ if id.starts_with("blur:") => if let Ok(percent) = id[5..].parse() { self.settings.blur = percent; self.set_glass(true); },
            _ if id.starts_with("opacity:") => if let Ok(percent) = id[8..].parse() { self.settings.opacity = percent; self.set_glass(true); },
            "extensions" if !CLEAN => os::open_folder(&self.data.join("extensions")),
            "quit" => return true,
            _ => {}
        }
        false
    }

    fn save(&mut self, now: bool) {
        if now || (self.dirty && self.saved_at.elapsed() > Duration::from_secs(20)) {
            self.remember_position();
            let at = self.now_at();
            if let (Some(l), Some(t)) = (&mut self.settings.last, &self.track) && l.id == t.id && !t.ad { l.t = at; }
            let _ = self.settings.save(&self.data.join("settings.json"));
            self.saved_at = Instant::now();
            self.dirty = false;
        }
    }

    /// Does what is due by now and returns the next moment something has to happen by itself.
    fn alarm(&mut self) -> Option<Instant> {
        let now = Instant::now();
        let due = |t: Option<Instant>| t.is_some_and(|t| t <= now);
        if due(self.reset_display) {
            self.reset_display = None;
            if self.mode != Mode::Browse { self.enter(self.mode); }
        }
        if due(self.leave_at) {
            self.leave_at = None;
            if let (Some(view), Some(to)) = (&self.youtube, self.waiting.take()) { let _ = view.load_url(&to); }
        }
        if self.seeking.as_ref().is_some_and(|s| s.deadline <= now) {
            self.finish_seek();
            self.light();
        }
        if let Some(stall) = self.stalled.take_if(|s| s.due() <= now)
            && self.stage.started() && !self.stage.halted() && self.mode != Mode::Browse
                && self.seeking.is_none() && self.resume_at.is_none() && self.dozing_until.is_none()
                && let Some(id) = self.track.as_ref().filter(|t| t.playing && t.stuck && !t.error && !t.ad && !t.live).map(|t| t.id.clone()) {
            if !stall.nudged {
                // Far cheaper than a new page, and often enough.
                self.page(&PageCommand::Nudge);
                self.stalled = Some(Stall { nudged: true, ..stall });
            } else if self.rescue.broke(&id) {
                self.note_break("stream stalled, restored at checkpoint");
                self.again(true);
            }
        }
        if due(self.retry_at) {
            self.retry_at = None;
            if self.mode != Mode::Browse && self.track.as_ref().is_some_and(|t| t.error) { self.again(true); }
        }
        if due(self.shape_at) { self.shape(); }
        if due(self.sleep.alarm()) { self.fall_asleep(true); }
        if self.sleep.minutes(now) != self.told_minutes { self.tell_ui(None); }
        self.stage.watch(self.track.as_ref().is_some_and(|t| t.playing), now);
        if due(self.stage.give_up_at()) { self.unreachable("YouTube did not answer"); self.stage.watch(false, now); }
        let mut rest = self.stage.rest_at().filter(|_| self.youtube.is_some() && self.waiting.is_none());
        if due(rest) { self.rest(); rest = None; }
        let minute = self.sleep.alarm().map(|at| at.min(now + Duration::from_secs(20)));
        [self.stalled.as_ref().map(Stall::due), self.reset_display, self.leave_at, self.retry_at, self.seeking.as_ref().map(|s| s.deadline), self.shape_at, minute, self.stage.give_up_at(), rest, self.slide()].into_iter().flatten().min()
    }

    fn handle(&mut self, ev: Ev) -> bool {
        match ev {
            Ev::Ui(cmd) => return self.command(cmd),
            Ev::Menu(id) => return self.chosen(&id),
            Ev::Page(PageEvent::State(track)) => self.reported(*track),
            Ev::Page(PageEvent::Picked { id }) => if self.mode == Mode::Browse { self.leave_browse(Some(id)) },
            Ev::Page(PageEvent::Marks { id, marks }) => { self.marks = (id, marks); self.tell_marks(); }
            // An address left behind in the meantime says nothing about the one that is opening now.
            Ev::Unreachable(visit) if visit != self.visits.load(Ordering::Relaxed) => {}
            Ev::Unreachable(_) => self.unreachable("Cannot reach YouTube. Are you online?"),
            Ev::PageDied => self.page_died(),
            Ev::UiDied => { let _ = self.ui.reload(); } // it asks for everything it shows once it is ready
            Ev::EngineDied => return self.engine_died(),
            Ev::PageLoading => {
                self.stalled = None;
                // Discard a refresh while paused. Play will reopen at the
                // saved position, including a seek made during the pause.
                if self.mode != Mode::Browse && self.stage.started() && self.stage.halted() {
                    self.rest();
                    return false;
                }
                if let Some(PendingSeek { id, at, .. }) = self.seeking.take()
                    && self.track.as_ref().is_some_and(|t| t.id == id) {
                    self.resume_at = Some((id,at));
                }
                // YouTube can reload the watch page without a media error.
                if self.resume_at.is_none() && self.mode != Mode::Browse && self.stage.started()
                    && let Some(t) = self.track.as_ref().filter(|t| t.playing && !t.live && !t.ad && !t.error && t.t > 1.0) {
                    self.resume_at = Some((t.id.clone(),self.now_at()));
                }
                self.stage.page_loading();
                if let Some(t) = self.hold() { (t.playing, t.stuck) = (false, false); }
                self.light();
                self.tell_ui(None);
            }
            // As below: a hidden page has no business leaving the song.
            Ev::OpenHere(_) if self.mode != Mode::Browse => {}
            Ev::OpenHere(to) => {
                let song = address::video_id(&to);
                self.open(to);
                if song.is_some() { self.leave_browse(song); }
            }
            // Only while the person is looking at the page; a hidden page may not open windows.
            Ev::OpenOutside(to) => if self.mode == Mode::Browse { os::open_outside(&to) },
            Ev::Extensions(o) => {
                // Freshly installed rules need a moment before they apply to the first page.
                self.leave_at = Some(Instant::now() + if o.fresh { Duration::from_secs(4) } else { Duration::ZERO });
                if !o.failed.is_empty() { self.tell_ui(Some(&format!("Extension not loaded: {}", o.failed.join(", ")))); }
                else if o.fresh { self.tell_ui(Some("Getting the ad blocker ready")); }
            }
            Ev::TrayClick => {
                // A double click arrives as two clicks.
                let second = self.tray_at.replace(Instant::now()).is_some_and(|t| t.elapsed() < os::double_click());
                if !second { if os::in_sight(self.window.hwnd()) { self.hide() } else { self.show() } }
            }
            Ev::Minimised => self.minimised(),
            Ev::Rescaled => {
                if let Some(p) = &self.overlay { self.panel(p.view); }
                else { self.lay_out(); self.shape(); }
            }
            Ev::TrayMiddle => { if self.track.is_none() { self.show(); } return self.command(UiCommand::Toggle); }
            Ev::TrayMenu => self.menu(true),
            Ev::Dropped => self.settle(),
            Ev::Front(f) => self.front(f),
            Ev::Taskbar(taskbar::Told::Pressed(name)) => return self.chosen(name),
            Ev::Taskbar(taskbar::Told::Displays) => self.reset_display = Some(Instant::now() + Duration::from_millis(650)),
            Ev::Taskbar(taskbar::Told::Ready) => { self.taskbar.renew(); self.show_buttons(); }
            Ev::Knock => self.show(),
            #[cfg(feature = "probe")]
            Ev::Probe(line) => match line.split_once(' ') {
                Some(("menu", id)) => return self.chosen(id),
                Some(("open", url)) => { self.stage.picked(); self.open(url.to_owned()); self.light(); }
                Some(("js", code)) => if let Some(v) = &self.youtube { let _ = v.evaluate_script(code); },
                // Prints what a piece of script finds on the page, to learn how YouTube looks today.
                Some(("state", json)) => if let Some(PageEvent::State(t)) = protocol::parse_page(HOME, json) { self.reported(*t); },
                Some(("readui", code)) => { let _ = self.ui.evaluate_script_with_callback(code, |found| println!("{}", serde_json::json!({ "read": found }))); },
                Some(("read", code)) => if let Some(v) = &self.youtube { let _ = v.evaluate_script_with_callback(code, |found| println!("{}", serde_json::json!({ "read": found }))); },
                None if line == "rest" => self.rest(),
                Some(("front", who)) => self.front(match who { "desktop" => Front::Desktop, _ => Front::Other }),
                None if line == "minimise" => self.window.set_minimized(true),
                Some(("thumb", n)) => taskbar::press(self.window.hwnd(), n.parse().unwrap_or(9)),
                None if line == "refresh" => return self.handle(Ev::PageLoading),
                None if line == "sketch" => println!("{}", serde_json::json!({ "read": taskbar::sketch().to_string() })),
                None if line == "tray" => return self.handle(Ev::TrayClick),
                _ => if let Some(cmd) = protocol::parse_ui(&line) { return self.command(cmd) },
            },
        }
        false
    }
}

fn mute_output(view: &WebView) {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_8;
    use windows::core::Interface;
    if let Ok(v) = view.webview().cast::<ICoreWebView2_8>() { let _ = unsafe { v.SetIsMuted(true) }; }
}

/// Calls back when a page could not be fetched because the network or YouTube is out of reach.
fn watch_failures(view: &WebView, report: impl Fn() + 'static) {
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, NavigationCompletedEventHandler};
    let handler = NavigationCompletedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let mut why = COREWEBVIEW2_WEB_ERROR_STATUS::default();
        unsafe { args.WebErrorStatus(&mut why)? };
        // A page left on purpose also counts as "failed" for WebView2, so only real reasons are named.
        let lost = [
            COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE, COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT, COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET,
            COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED, COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT, COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED,
        ];
        if lost.contains(&why) { report(); }
        Ok(())
    }));
    let _ = unsafe { view.webview().add_NavigationCompleted(&handler, &mut 0) };
}

/// Calls back when a process behind this view has died. `true`: the whole engine.
fn watch_deaths(view: &WebView, report: impl Fn(bool) + 'static) {
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, ProcessFailedEventHandler};
    let handler = ProcessFailedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
        unsafe { args.ProcessFailedKind(&mut kind)? };
        // The others are started again by the engine itself.
        if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED { report(true); }
        if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED { report(false); }
        Ok(())
    }));
    let _ = unsafe { view.webview().add_ProcessFailed(&handler, &mut 0) };
}

fn serve(path: &str) -> Response<Cow<'static, [u8]>> {
    let (kind, body): (&str, &'static [u8]) = match path {
        "/" => ("text/html; charset=utf-8", include_bytes!("../ui/index.html")),
        "/style.css" => ("text/css; charset=utf-8", include_bytes!("../ui/style.css")),
        "/app.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/app.js")),
        "/frame.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/frame.js")),
        "/deck.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/deck.js")),
        "/panel.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/panel.js")),
        "/panel-view.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/panel-view.js")),
        "/panel.css" => ("text/css; charset=utf-8", include_bytes!("../ui/panel.css")),
        "/prints.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/prints.js")),
        "/studio.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/studio.js")),
        "/studio.css" => ("text/css; charset=utf-8", include_bytes!("../ui/studio.css")),
        "/lyrics.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/lyrics.js")),
        "/patterns.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/patterns.js")),
        "/lineup.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/lineup.js")),
        "/format.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/format.js")),
        _ => return Response::builder().status(404).body(Cow::Borrowed(&b""[..])).unwrap(),
    };
    Response::builder().header("Content-Type", kind).body(Cow::Borrowed(body)).unwrap()
}

fn main() {
    let event_loop = EventLoopBuilder::<Ev>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    if !probing() {
        let p = proxy.clone();
        if !os::first_copy(std::env::args().any(|a| a == AGAIN), move || { let _ = p.send_event(Ev::Knock); }) { return; }

    }
    let p = proxy.clone();
    let p = std::sync::Mutex::new(p);
    MenuEvent::set_event_handler(Some(std::sync::Arc::new(move |e: MenuEvent| { let _ = p.lock().unwrap().send_event(Ev::Menu(e.id.0)); })));
    let p = std::sync::Mutex::new(proxy.clone());
    TrayIconEvent::set_event_handler(Some(move |e| {
        if let TrayIconEvent::Click { button, button_state: MouseButtonState::Up, .. } = e {
            let _ = p.lock().unwrap().send_event(match button { MouseButton::Right => Ev::TrayMenu, MouseButton::Middle => Ev::TrayMiddle, MouseButton::Left => Ev::TrayClick });
        }
    }));
    let p = std::sync::Mutex::new(proxy.clone());
    os::watch_front(move |f| { let _ = p.lock().unwrap().send_event(Ev::Front(f)); });
    let p = std::sync::Mutex::new(proxy.clone());
    os::watch_drop(move || { let _ = p.lock().unwrap().send_event(Ev::Dropped); });
    #[cfg(feature = "probe")]
    {
        let p = proxy.clone();
        std::thread::spawn(move || for line in std::io::stdin().lines().map_while(Result::ok) { if p.send_event(Ev::Probe(line)).is_err() { break } });
    }

    let mut app = match App::new(&event_loop, proxy) {
        Ok(app) => app,
        Err(e) => return os::fatal(&format!("Tunestill could not start.\n\n{e}\n\nIs Microsoft Edge WebView2 installed and up to date?")),
    };
    event_loop.run(move |event, _, flow| {
        let leave = match event {
            Event::UserEvent(ev) => app.handle(ev),
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => app.request_close(),
            Event::WindowEvent { event: WindowEvent::ThemeChanged(_), .. } => { app.taskbar.renew(); app.tell_ui(None); false }
            Event::WindowEvent { event: WindowEvent::Focused(true), .. } => { app.focus_inside(); false }
            Event::WindowEvent { event: WindowEvent::ScaleFactorChanged { .. }, .. } => { let _ = app.proxy.send_event(Ev::Rescaled); false }
            Event::WindowEvent { event: WindowEvent::Moved(_), .. } if app.window.is_minimized() => { let _ = app.proxy.send_event(Ev::Minimised); false }
            Event::WindowEvent { event: WindowEvent::Moved(_), .. } if !probing() => {
                // Where the whole window would be with the picture above. Asked anew: the message may be older than the last change.
                let at = app.window.outer_position().ok().map(|at| Point { x: at.x - app.cut.left - app.off.x, y: at.y - app.cut.top - app.off.y });
                let remember = app.overlay.is_none() && app.mode != Mode::Browse && app.reset_display.is_none() && app.screen_key == app.screen_key();
                if remember && let Some(point) = at {
                    if app.settings.positions.len() >= 32 && !app.settings.positions.contains_key(&app.screen_key) { app.settings.positions.pop_first(); }
                    app.settings.positions.insert(app.screen_key.clone(), point);
                }
                if remember {
                    match app.mode { Mode::Player => app.settings.player_at = at, Mode::Widget => app.settings.widget_at = at, Mode::Browse => {} }
                }
                app.dirty = true;
                false
            }
            Event::NewEvents(StartCause::ResumeTimeReached { .. }) | Event::MainEventsCleared => false,
            Event::LoopDestroyed => { app.save(true); return; }
            _ => return,
        };
        let next = app.alarm();
        *flow = if leave { app.save(true); ControlFlow::Exit } else { next.map_or(ControlFlow::Wait, ControlFlow::WaitUntil) };
    });
}
