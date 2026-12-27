//! The few things that are only possible by asking Windows directly.
use std::sync::OnceLock;
use windows::{
    Win32::{
        Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, HWND, POINT, RECT},
        Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow},
        System::Threading::{CreateEventW, INFINITE, OpenEventW, SYNCHRONIZATION_SYNCHRONIZE, SetEvent, WaitForSingleObject},
        UI::{
            Accessibility::{HWINEVENTHOOK, SetWinEventHook},
            Input::KeyboardAndMouse::GetDoubleClickTime,
            Shell::ShellExecuteW,
            WindowsAndMessaging::*,
        },
    },
    core::{BOOL, HSTRING, PCWSTR, w},
};

/// Second copies knock on the first one and leave. `patient`: the first one is just about to close, so wait for that.
pub fn first_copy(patient: bool, on_knock: impl Fn() + Send + 'static) -> bool {
    let name = if crate::CLEAN { w!("Local\\Tunestill.Clean.goster") } else { w!("Local\\Kare.goster") };
    for _ in 0..if patient { 100 } else { 0 } {
        let Ok(event) = (unsafe { OpenEventW(SYNCHRONIZATION_SYNCHRONIZE, false, name) }) else { break };
        let _ = unsafe { CloseHandle(event) };
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    unsafe {
        // Keeps the name it had in the first builds, so a new copy never runs beside an old one on the same data.
        let Ok(event) = CreateEventW(None, false, false, name) else { return true };
        if GetLastError() == ERROR_ALREADY_EXISTS {
            let _ = SetEvent(event);
            return false;
        }
        let raw = event.0 as isize;
        std::thread::spawn(move || {
            loop {
                WaitForSingleObject(HANDLE(raw as *mut _), INFINITE);
                on_knock();
            }
        });
        true
    }
}

/// Opens a web address in the person's own browser. Anything that is not http(s) is refused.
pub fn open_outside(address: &str) {
    if address.starts_with("https://") || address.starts_with("http://") {
        unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(address), None, None, SW_SHOWNORMAL) };
    }
}

pub fn open_folder(path: &std::path::Path) {
    unsafe { ShellExecuteW(None, w!("explore"), &HSTRING::from(path), None, None, SW_SHOWNORMAL) };
}

/// The part of the main screen the taskbar leaves free: x, y, width, height.
pub fn work_area() -> Option<(i32, i32, i32, i32)> {
    let mut r = RECT::default();
    unsafe { SystemParametersInfoW(SPI_GETWORKAREA, 0, Some(&mut r as *mut _ as *mut _), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)) }.ok()?;
    Some((r.left, r.top, r.right - r.left, r.bottom - r.top))
}

/// The same for the screen this window is on.
pub fn free_area(window: isize) -> Option<(i32, i32, i32, i32)> {
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let known = unsafe { GetMonitorInfoW(MonitorFromWindow(HWND(window as *mut _), MONITOR_DEFAULTTONEAREST), &mut info) }.as_bool();
    let r = info.rcWork;
    known.then_some((r.left, r.top, r.right - r.left, r.bottom - r.top))
}

/// Moves and resizes a window in one step, so nothing in between is ever seen.
/// (Cutting it with a window region instead makes Windows draw its old frame and a black ground behind everything.)
pub fn place(window: isize, x: i32, y: i32, w: i32, h: i32) {
    let _ = unsafe { SetWindowPos(HWND(window as *mut _), None, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER) };
}

/// Lifts a window above all others, unless it is there already.
pub fn lift(window: isize) {
    let window = HWND(window as *mut _);
    if unsafe { GetWindowLongPtrW(window, GWL_EXSTYLE) } as u32 & WS_EX_TOPMOST.0 != 0 { return; }
    let _ = unsafe { SetWindowPos(window, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER) };
}

/// The text size chosen in Windows, as a factor. WebView2 enlarges the whole page by it.
pub fn text_scale() -> f64 {
    let percent = windows_registry::CURRENT_USER.open(r"Software\Microsoft\Accessibility").and_then(|k| k.get_u32("TextScaleFactor")).unwrap_or(100);
    f64::from(percent.clamp(100, 225)) / 100.0
}

/// Whether the person lets Windows animate things.
pub fn animations() -> bool {
    let mut on = BOOL(1);
    let _ = unsafe { SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, Some(&mut on as *mut _ as *mut _), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)) };
    on.as_bool()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Front {
    /// The desktop itself is in front, for example after Win+D.
    Desktop,
    Ours,
    Other,
}

static ON_FRONT: OnceLock<Box<dyn Fn(Front) + Send + Sync>> = OnceLock::new();

/// Reports which kind of window comes to the front. Needs the message loop of this thread.
pub fn watch_front(report: impl Fn(Front) + Send + Sync + 'static) {
    if ON_FRONT.set(Box::new(report)).is_ok() {
        unsafe { SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(front_changed), 0, 0, WINEVENT_OUTOFCONTEXT) };
    }
}

extern "system" fn front_changed(_: HWINEVENTHOOK, _: u32, hwnd: HWND, _: i32, _: i32, _: u32, _: u32) {
    let Some(report) = ON_FRONT.get() else { return };
    let mut name = [0u16; 64];
    let n = unsafe { GetClassNameW(hwnd, &mut name) } as usize;
    let mut owner = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut owner)) };
    report(match String::from_utf16_lossy(&name[..n]).as_str() {
        "Progman" | "WorkerW" => Front::Desktop,
        _ if owner == std::process::id() => Front::Ours,
        _ => Front::Other,
    });
}

static ON_DROP: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

/// Reports when the person lets go of one of our windows after moving it.
pub fn watch_drop(report: impl Fn() + Send + Sync + 'static) {
    if ON_DROP.set(Box::new(report)).is_ok() {
        unsafe { SetWinEventHook(EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZEEND, None, Some(dropped), std::process::id(), 0, WINEVENT_OUTOFCONTEXT) };
    }
}

extern "system" fn dropped(_: HWINEVENTHOOK, _: u32, _: HWND, _: i32, _: i32, _: u32, _: u32) {
    if let Some(report) = ON_DROP.get() { report(); }
}

pub fn double_click() -> std::time::Duration {
    std::time::Duration::from_millis(unsafe { GetDoubleClickTime() } as u64)
}

/// Whether the person can see the window: it is open and nothing covers its panel.
pub fn in_sight(window: isize) -> bool {
    let window = HWND(window as *mut _);
    let mut r = RECT::default();
    unsafe {
        IsWindowVisible(window).as_bool() && !IsIconic(window).as_bool() && GetWindowRect(window, &mut r).is_ok()
            && GetAncestor(WindowFromPoint(POINT { x: (r.left + r.right) / 2, y: r.bottom - (r.bottom - r.top) / 4 }), GA_ROOT) == window
    }
}

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

fn start_line() -> Option<String> {
    Some(format!("\"{}\" --widget", std::env::current_exe().ok()?.display()))
}

/// False as well when the program was moved: Windows would look for it in the old place.
pub fn starts_with_windows() -> bool {
    windows_registry::CURRENT_USER.open(RUN).and_then(|k| k.get_string("Tunestill")).ok().is_some_and(|v| Some(v) == start_line())
}

pub fn start_with_windows(on: bool) -> bool {
    let Ok(key) = windows_registry::CURRENT_USER.create(RUN) else { return false };
    if !on {
        return key.remove_value("Tunestill").is_ok();
    }
    start_line().is_some_and(|line| key.set_string("Tunestill", line).is_ok())
}

/// The start entry of the time when the program was called Kare would open the old program. It becomes an entry for this one.
pub fn renew_start_entry() {
    let Ok(key) = windows_registry::CURRENT_USER.create(RUN) else { return };
    if key.get_string("Kare").is_ok_and(|line| line.ends_with(r#"\Kare.exe" --widget"#)) && start_with_windows(true) {
        let _ = key.remove_value("Kare");
    }
}

pub fn fatal(text: &str) {
    unsafe { MessageBoxW(None, &HSTRING::from(text), PCWSTR(w!("Tunestill").0), MB_ICONERROR) };
}
