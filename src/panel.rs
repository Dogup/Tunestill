//! Transient UI on the existing WebView. The player's remembered coordinates,
//! playlist and playback stage are independent of this temporary window.
use super::*;
use protocol::{Panel, Preferences};
use tunestill::settings::CloseChoice;

pub(super) struct Overlay {
    original: Area,
    pub view: Panel,
    pub bounds: Area,
    pub zoom: f64,
}

fn fit(view: Panel, anchor: Area, screen: Area, dpi: f64, scale: f64, text: f64) -> (Area, f64) {
    let (w, h) = match view {
        Panel::Detail => (700., 544.),
        Panel::Quick => (656., 600.),
        _ => (656., 474.),
    };
    let factor = (dpi * scale * text)
        .min(screen.w.max(1) as f64 / w)
        .min(screen.h.max(1) as f64 / h);
    let (w, h) = ((w * factor).round() as i32, (h * factor).round() as i32);
    let x = anchor.x + (anchor.w - w) / 2;
    let y = anchor.y + if anchor.h > h { (anchor.h - h) / 2 } else { 0 };
    let bounds = Area {
        x: x.clamp(screen.x, screen.x + screen.w - w),
        y: y.clamp(screen.y, screen.y + screen.h - h),
        w,
        h,
    };
    // Windows applies the accessibility text factor on top of WebView2 zoom.
    (bounds, factor / (dpi * text))
}

impl App {
    pub(super) fn panel(&mut self, view: Panel) {
        if view == Panel::Off {
            let Some(state) = self.overlay.take() else {
                return;
            };
            let r = state.original;
            os::place(self.window.hwnd(), r.x, r.y, r.w, r.h);
            self.lay_out();
            self.shape();
            self.focus_inside();
            return;
        }
        let Some(original) = self.overlay.as_ref().map(|s| s.original).or_else(|| {
            let at = self.window.outer_position().ok()?;
            let size = self.window.outer_size();
            Some(Area {
                x: at.x,
                y: at.y,
                w: size.width as i32,
                h: size.height as i32,
            })
        }) else {
            return;
        };
        self.glide = None;
        self.shape_at = None;
        if let Some(glass) = &mut self.glass {
            let _ = glass.hide();
        }
        let (x, y, w, h) = os::free_area(self.window.hwnd())
            .or_else(os::work_area)
            .unwrap_or((0, 0, 1920, 1080));
        let (mut bounds, zoom) = fit(
            view,
            original,
            Area { x, y, w, h },
            self.window.scale_factor(),
            self.settings.scale,
            os::text_scale(),
        );
        if probing() {
            bounds.x = -8000;
            bounds.y = 100;
        }
        self.overlay = Some(Overlay {
            original,
            view,
            bounds,
            zoom,
        });
        os::place(self.window.hwnd(), bounds.x, bounds.y, bounds.w, bounds.h);
        self.lay_out();
        if !probing() {
            let _ = self.ui.focus();
        }
    }

    pub(super) fn dismiss_panel(&mut self) {
        if self.overlay.is_some() {
            let _ = self.ui.evaluate_script("window.studio?.reset()");
            self.panel(Panel::Off);
        }
    }

    pub(super) fn request_close(&mut self) -> bool {
        match self.settings.close {
            CloseChoice::Tray if self.tray.is_some() || probing() => self.hide(),
            CloseChoice::Quit => return true,
            _ => {
                let _ = self.ui.evaluate_script("window.studio?.ask()");
            }
        }
        false
    }

    pub(super) fn confirm_close(&mut self, action: CloseChoice, remember: bool) -> bool {
        if !self
            .overlay
            .as_ref()
            .is_some_and(|p| p.view == Panel::Close)
            || action == CloseChoice::Ask
        {
            return false;
        }
        if action == CloseChoice::Tray && self.tray.is_none() && !probing() {
            return false;
        }
        if remember {
            self.settings.close = action;
        }
        if action == CloseChoice::Quit {
            return true;
        }
        self.hide();
        false
    }

    pub(super) fn preferences(&mut self, value: Preferences, horizon: bool, orbit: bool) {
        if !self
            .overlay
            .as_ref()
            .is_some_and(|p| p.view == Panel::Detail)
        {
            return;
        }
        self.panel(Panel::Off);
        let s = &mut self.settings;
        let resize = s.horizon != horizon
            || s.orbit != orbit
            || s.place != value.place
            || s.folded != value.folded
            || (s.scale * 100.).round() as u16 != value.scale;
        s.theme = value.theme;
        s.place = value.place;
        s.scale = f64::from(value.scale) / 100.;
        s.pin = value.pin;
        s.close = value.close;
        s.above = value.above;
        s.fade = value.fade;
        s.layers = value.layers;
        s.horizon = horizon;
        s.orbit = orbit;
        s.folded = value.folded && !horizon;
        s.glass = value.glass;
        s.opacity = value.opacity;
        s.blur = value.blur;
        s.windows_media = value.media;
        if !value.media {
            self.media = None;
        }
        if resize {
            self.deck = false;
            self.enter(self.mode);
        } else {
            self.shape();
            self.pin_again();
        }
        self.save(true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn text_size_is_applied_only_once() {
        let screen = Area {
            x: 0,
            y: 0,
            w: 1920,
            h: 1080,
        };
        for text in [1., 1.11, 1.5, 2.25] {
            let (p, zoom) = fit(Panel::Detail, screen, screen, 1.25, 1., text);
            assert!((p.w as f64 / (1.25 * zoom * text) - 700.).abs() < 1.);
            assert!((p.h as f64 / (1.25 * zoom * text) - 544.).abs() < 1.);
        }
    }

    #[test]
    fn fits_secondary_monitor_at_all_player_sizes() {
        let screen = Area {
            x: -1280,
            y: 40,
            w: 1280,
            h: 680,
        };
        let from = Area {
            x: -330,
            y: 543,
            w: 314,
            h: 155,
        };
        for kind in [Panel::Quick, Panel::Close, Panel::Detail] {
            for scale in [1., 1.25, 1.5, 2.25] {
                let (p, zoom) = fit(kind, from, screen, 1.5, scale, 1.11);
                assert!(p.x >= screen.x && p.y >= screen.y && p.x + p.w <= 0 && p.y + p.h <= 720);
                assert!(zoom > 0. && zoom <= scale);
            }
        }
    }
}
