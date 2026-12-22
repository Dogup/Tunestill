//! Window sizes and positions, kept on screen whatever happened to the monitors.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Player,
    Widget,
    Browse,
}

/// Transparent margin around the card: room for the shadow and the cards behind it.
pub const MARGIN: (f64, f64, f64) = (20.0, 34.0, 30.0); // sides, top, bottom

/// The cards behind the picture reach this far into the top margin.
const DECK: f64 = 25.0;
/// Free space between a widget that settled near an edge and that edge.
const GAP: f64 = 16.0;
const REACH: f64 = 30.0;

/// What can be seen of a window: everything but the empty margin, in real pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Inset {
    pub side: i32,
    pub top: i32,
    pub bottom: i32,
}

/// `zoom` is the monitor's scale times the user's own.
pub fn inset(mode: Mode, zoom: f64) -> Inset {
    let (side, top, bottom) = MARGIN;
    let px = |v: f64| (v * zoom).round() as i32;
    if mode == Mode::Browse { Inset::default() } else { Inset { side: px(side), top: px(top - DECK), bottom: px(bottom) } }
}

/// Logical window size, before the user's own scale is applied to the two small views.
pub fn size(mode: Mode, scale: f64) -> (f64, f64) {
    let (side, top, bottom) = MARGIN;
    let card = |w: f64, h: f64| ((w + 2.0 * side) * scale, (h + top + bottom) * scale);
    match mode {
        Mode::Player => card(380.0, 436.0),
        Mode::Widget => card(200.0, 206.0),
        Mode::Browse => (1180.0, 780.0),
    }
}

/// Moves a window so that all that can be seen of it is on the monitor it overlaps most, or on the first one.
pub fn keep_visible(at: Point, w: i32, h: i32, inset: Inset, monitors: &[Area]) -> Point {
    let (x, y, w, h) = (at.x + inset.side, at.y + inset.top, w - 2 * inset.side, h - inset.top - inset.bottom);
    let overlap = |m: &Area| {
        let ox = (x + w).min(m.x + m.w) - x.max(m.x);
        let oy = (y + h).min(m.y + m.h) - y.max(m.y);
        i64::from(ox.max(0)) * i64::from(oy.max(0))
    };
    let Some(first) = monitors.first() else { return at };
    let best = monitors.iter().max_by_key(|m| overlap(m)).filter(|m| overlap(m) > 0).unwrap_or(first);
    Point { x: x.min(best.x + best.w - w).max(best.x) - inset.side, y: y.min(best.y + best.h - h).max(best.y) - inset.top }
}

/// First-run places: the player in the middle, the widget in the lower right corner.
pub fn first_place(mode: Mode, w: i32, h: i32, inset: Inset, zoom: f64, screen: Area) -> Point {
    let gap = (GAP * zoom) as i32;
    match mode {
        Mode::Widget => Point { x: screen.x + screen.w - w + inset.side - gap, y: screen.y + screen.h - h + inset.bottom - gap },
        _ => Point { x: screen.x + (screen.w - w) / 2, y: screen.y + (screen.h - h) / 2 },
    }
}

/// A widget let go near an edge lines up with it; anywhere else it stays exactly where it was put.
pub fn settle(at: Point, w: i32, h: i32, inset: Inset, zoom: f64, free: Area) -> Point {
    let (gap, reach) = ((GAP * zoom) as i32, (REACH * zoom) as i32);
    let line_up = |start: i32, size: i32, from: i32, room: i32| {
        let (low, high) = (from + gap, from + room - gap - size);
        if (start - low).abs() <= reach { low } else if (start - high).abs() <= reach { high } else { start }
    };
    Point {
        x: line_up(at.x + inset.side, w - 2 * inset.side, free.x, free.w) - inset.side,
        y: line_up(at.y + inset.top, h - inset.top - inset.bottom, free.y, free.h) - inset.top,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const MAIN: Area = Area { x: 0, y: 0, w: 4096, h: 2160 };
    const LEFT: Area = Area { x: -1920, y: 100, w: 1920, h: 1080 };

    const FREE: Area = Area { x: 0, y: 0, w: 4096, h: 2112 };
    const IN: Inset = Inset { side: 20, top: 9, bottom: 30 };
    fn kept(x: i32, y: i32, monitors: &[Area]) -> (i32, i32) {
        let p = keep_visible(Point { x, y }, 240, 270, IN, monitors);
        (p.x, p.y)
    }
    fn settled(x: i32, y: i32) -> (i32, i32) {
        let p = settle(Point { x, y }, 240, 270, IN, 1.0, FREE);
        (p.x, p.y)
    }

    #[test]
    fn the_empty_margin_is_known_for_each_view() {
        assert_eq!(inset(Mode::Widget, 1.0), IN);
        assert_eq!(inset(Mode::Player, 2.0), Inset { side: 40, top: 18, bottom: 60 });
        assert_eq!(inset(Mode::Browse, 2.0), Inset::default());
    }

    #[test]
    fn a_visible_window_stays_where_it_is() {
        assert_eq!(kept(3000, 1500, &[MAIN, LEFT]), (3000, 1500));
        assert_eq!(kept(-1000, 400, &[MAIN, LEFT]), (-1000, 400));
    }

    #[test]
    fn a_card_placed_right_at_the_edge_does_not_creep_inwards() {
        assert_eq!(kept(-20, -9, &[MAIN]), (-20, -9), "only the empty margin is off the screen");
        assert_eq!(kept(4096 - 220, 2160 - 240, &[MAIN]), (3876, 1920));
    }

    #[test]
    fn a_window_from_an_unplugged_monitor_comes_back() {
        assert_eq!(kept(-1000, 400, &[MAIN]), (-20, 400));
        assert_eq!(kept(9000, 9000, &[MAIN]), (3876, 1920));
    }

    #[test]
    fn a_window_larger_than_the_screen_shows_its_top_left() {
        assert_eq!(keep_visible(Point { x: 50, y: 50 }, 5000, 3000, Inset::default(), &[MAIN]), Point { x: 0, y: 0 });
    }

    #[test]
    fn the_widget_starts_in_the_lower_right_already_settled() {
        let p = first_place(Mode::Widget, 240, 270, IN, 1.0, FREE);
        assert_eq!((p.x + 220, p.y + 240), (4096 - 16, 2112 - 16), "the corner of the card is 16 px from the edge");
        assert_eq!(settled(p.x, p.y), (p.x, p.y));
    }

    #[test]
    fn a_widget_let_go_near_an_edge_lines_up_and_elsewhere_it_stays() {
        assert_eq!(settled(10, 700), (-4, 700), "left edge, its height unchanged");
        assert_eq!(settled(-30, -20), (-4, 7), "a card over the corner is brought back in");
        assert_eq!(settled(3850, 1880), (3860, 1856));
        assert_eq!(settled(900, 700), (900, 700));
        assert_eq!(settled(40, 700), (40, 700), "kenardan uzaksa dokunulmaz");
    }
}
