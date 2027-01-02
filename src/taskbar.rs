//! Previous, play and next under the taskbar preview, as in other music players.
use std::sync::OnceLock;
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
        UI::{
            Shell::*,
            WindowsAndMessaging::{CreateIcon, DestroyIcon, HICON, RegisterWindowMessageW, WM_COMMAND},
        },
    },
    core::w,
};

pub enum Told {
    /// Windows made a new taskbar button for the window; it starts without these buttons.
    Ready,
    /// The same name the menu uses for it.
    Pressed(&'static str),
    Displays,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Main { Play, Pause, Retry }

const NAMES: [&str; 3] = ["prev", "toggle", "next"];
/// Menu entries have small numbers of their own.
const FIRST: u32 = 0xA100;

type Listener = Box<dyn Fn(Told)>;

pub struct Buttons {
    window: HWND,
    list: Option<ITaskbarList3>,
    icons: Vec<HICON>,
    shown: Option<(bool, Main)>,
}

impl Buttons {
    pub fn new(window: isize, listener: impl Fn(Told) + 'static) -> Self {
        let window = HWND(window as *mut _);
        // Lives as long as the window, which lives as long as the program.
        let listener: &'static Listener = Box::leak(Box::new(Box::new(listener) as Listener));
        let list = unsafe {
            let _ = SetWindowSubclass(window, Some(watch), 1, listener as *const Listener as usize);
            CoCreateInstance::<_, ITaskbarList3>(&TaskbarList, None, CLSCTX_INPROC_SERVER).ok().filter(|l| l.HrInit().is_ok())
        };
        Self { window, list, icons: Vec::new(), shown: None }
    }

    /// The taskbar button is new, or may be.
    pub fn renew(&mut self) {
        self.shown = None;
    }

    pub fn show(&mut self, song: bool, main: Main, size: usize) {
        let Some(list) = &self.list else { return };
        if self.shown == Some((song, main)) { return; }
        let ink = if light_taskbar() { 0x1b } else { 0xff };
        let (glyph, tip): (Glyph, _) = match main { Main::Play => (play, "Play"), Main::Pause => (pause, "Pause"), Main::Retry => (retry, "Try again") };
        let icons: Vec<HICON> = [previous as Glyph, glyph, next].iter().filter_map(|g| icon(*g, size, ink)).collect();
        if icons.len() < NAMES.len() { return; }
        let buttons: Vec<THUMBBUTTON> = ["Previous", tip, "Next"].iter().zip(&icons).zip(FIRST..).map(|((tip, icon), id)| {
            let mut b = THUMBBUTTON { dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS, iId: id, hIcon: *icon, dwFlags: if song { THBF_ENABLED } else { THBF_DISABLED }, ..Default::default() };
            for (to, from) in b.szTip.iter_mut().zip(tip.encode_utf16()) { *to = from; }
            b
        }).collect();
        unsafe {
            // Refused when they are there already; the update covers that case.
            if self.shown.is_none() { let _ = list.ThumbBarAddButtons(self.window, &buttons); }
            let _ = list.ThumbBarUpdateButtons(self.window, &buttons);
        }
        self.shown = Some((song, main));
        for old in std::mem::replace(&mut self.icons, icons) { let _ = unsafe { DestroyIcon(old) }; }
    }
}

unsafe extern "system" fn watch(window: HWND, message: u32, w: WPARAM, l: LPARAM, _: usize, listener: usize) -> LRESULT {
    static READY: OnceLock<u32> = OnceLock::new();
    let listener = unsafe { &*(listener as *const Listener) };
    if message == *READY.get_or_init(|| unsafe { RegisterWindowMessageW(w!("TaskbarButtonCreated")) }) {
        listener(Told::Ready);
    }
    if message == 0x007e { listener(Told::Displays); } // WM_DISPLAYCHANGE
    if message == WM_COMMAND && (w.0 >> 16) as u32 == THBN_CLICKED && let Some(name) = (w.0 as u32 & 0xffff).checked_sub(FIRST).and_then(|n| NAMES.get(n as usize)) {
        listener(Told::Pressed(name));
        return LRESULT(0);
    }
    unsafe { DefSubclassProc(window, message, w, l) }
}

/// Presses one of them the way the taskbar does.
#[cfg(feature = "probe")]
pub fn press(window: isize, n: u32) {
    use windows::Win32::UI::WindowsAndMessaging::SendMessageW;
    unsafe { SendMessageW(HWND(window as *mut _), WM_COMMAND, Some(WPARAM(((THBN_CLICKED << 16) | (FIRST + n)) as usize)), None) };
}

/// The taskbar follows the colour of Windows, not the one chosen in Tunestill.
fn light_taskbar() -> bool {
    windows_registry::CURRENT_USER.open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize").and_then(|k| k.get_u32("SystemUsesLightTheme")).is_ok_and(|v| v == 1)
}

/* ---------- the drawings: is this point, from 0 to 1, inside? Straight edges sit on whole pixels of a 32 px icon. ---------- */

type Glyph = fn(f32, f32) -> bool;

fn play(x: f32, y: f32) -> bool { x >= 0.25 && (y - 0.5).abs() <= 0.375 * (1.0 - (x - 0.25) / 0.625) }
fn pause(x: f32, y: f32) -> bool { (y - 0.5).abs() <= 0.34375 && ((0.25..=0.40625).contains(&x) || (0.59375..=0.75).contains(&x)) }
fn next(x: f32, y: f32) -> bool { (x >= 0.1875 && (y - 0.5).abs() <= 0.3125 * (1.0 - (x - 0.1875) / 0.53125)) || ((y - 0.5).abs() <= 0.3125 && (0.71875..=0.8125).contains(&x)) }
fn previous(x: f32, y: f32) -> bool { next(1.0 - x, y) }
/// An open ring that ends in an arrow head at its upper right.
fn retry(x: f32, y: f32) -> bool {
    let (dx, dy) = (x - 0.5, y - 0.52);
    let (far, turn) = (dx.hypot(dy), dy.atan2(dx).to_degrees());
    ((0.25..=0.34).contains(&far) && !(-62.0..=2.0).contains(&turn)) || ((0.6..=0.86).contains(&x) && y <= 0.42 && x - 0.6 >= 0.42 - y)
}

/// One colour, soft edges, as the pixels Windows wants: blue, green, red, how solid.
fn pixels(glyph: Glyph, size: usize, ink: u8) -> Vec<u8> {
    const FINE: usize = 4;
    let at = |p: usize, f: usize| (p as f32 + (f as f32 + 0.5) / FINE as f32) / size as f32;
    (0..size * size).flat_map(|i| {
        let hits = (0..FINE * FINE).filter(|f| glyph(at(i % size, f % FINE), at(i / size, f / FINE))).count();
        [ink, ink, ink, (hits * 255 / (FINE * FINE)) as u8]
    }).collect()
}

fn icon(glyph: Glyph, size: usize, ink: u8) -> Option<HICON> {
    let (mask, colour) = (vec![0u8; size.div_ceil(16) * 2 * size], pixels(glyph, size, ink));
    unsafe { CreateIcon(None, size as i32, size as i32, 1, 32, mask.as_ptr(), colour.as_ptr()) }.ok()
}

/// Shows the drawings as text, to look at them without a taskbar.
#[cfg(feature = "probe")]
pub fn sketch() -> serde_json::Value {
    let all: [(&str, Glyph); 5] = [("previous", previous), ("play", play), ("pause", pause), ("next", next), ("retry", retry)];
    all.iter().map(|(name, g)| (name.to_string(), pixels(*g, 32, 255).chunks(4).map(|p| p[3]).collect::<Vec<_>>().into())).collect::<serde_json::Map<_, _>>().into()
}
