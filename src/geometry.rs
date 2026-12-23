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

/// What a folded player keeps, from the bottom of the window: the margin, the panel and a strip of the picture.
const FOLDED: f64 = MARGIN.2 + 126.0 + 26.0;

/// Where the picture of the player lies, seen from its panel.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Place {
    #[default]
    Up,
    Right,
    Left,
}

/// A picture beside the panel: as high as the panel, and wide enough to show the whole of a 16:9 cover.
const WING: f64 = 224.0;
const PANEL: f64 = 126.0;
/// The margin above such a player, and the one beside its picture, where the cards look out.
const ABOVE: f64 = 14.0;
const OUTER: f64 = 30.0;
/// What stays of it when the picture is put away.
const STRIP: f64 = 26.0;

/// What can be seen of a window: everything but the empty margin, in real pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Inset {
    pub left: i32,
    pub right: i32,
    pub top: i32,
    pub bottom: i32,
}

/// What a folded player leaves out of its window at each edge, in real pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Cut {
    pub left: i32,
    pub right: i32,
    pub top: i32,
}

/// The whole window in logical pixels, and how far its corner lies from where it would be with the picture above.
/// With that the panel stays where it is, whichever side the picture is on.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Whole {
    pub w: f64,
    pub h: f64,
    pub dx: f64,
    pub dy: f64,
}

pub fn whole(mode: Mode, place: Place, scale: f64, text: f64) -> Whole {
    let (w, h) = size(mode, scale);
    if mode != Mode::Player || place == Place::Up { return Whole { w, h, dx: 0.0, dy: 0.0 }; }
    let u = scale * text;
    let (more, high) = ((WING + OUTER - MARGIN.0) * u, (ABOVE + PANEL + MARGIN.2) * u);
    Whole { w: w + more, h: high, dx: if place == Place::Left { -more } else { 0.0 }, dy: h - high }
}

/// `zoom` is the monitor's scale times the user's own. `text` is the text size set in Windows: it makes
/// all that is drawn larger, but not the window. A folded player shows only a strip of the picture beside its panel.
pub fn inset(mode: Mode, place: Place, folded: bool, zoom: f64, text: f64) -> Inset {
    let (side, top, bottom) = MARGIN;
    let px = |v: f64| (v * zoom * text).round() as i32;
    if mode == Mode::Browse { return Inset::default(); }
    if mode == Mode::Player && place != Place::Up {
        let gone = cut(mode, place, folded, zoom, text);
        let outer = if folded { gone.left + gone.right + px(side) } else { px(OUTER - DECK) };
        let (left, right) = if place == Place::Left { (outer, px(side)) } else { (px(side), outer) };
        return Inset { left, right, top: px(ABOVE), bottom: px(bottom) };
    }
    let top = card_top(mode, folded, zoom, text).map_or(px(top - DECK), |y| y.round() as i32);
    Inset { left: px(side), right: px(side), top, bottom: px(bottom) }
}

/// Where the card of a player folded downwards begins, in real pixels. Everything in it hangs on the bottom of the window.
pub fn card_top(mode: Mode, folded: bool, zoom: f64, text: f64) -> Option<f64> {
    (folded && mode == Mode::Player).then(|| (size(mode, 1.0).1 - FOLDED * text) * zoom)
}

/// The part of the window a folded player leaves empty. A little stays for the shadow.
pub fn cut(mode: Mode, place: Place, folded: bool, zoom: f64, text: f64) -> Cut {
    if !folded || mode != Mode::Player { return Cut::default(); }
    let beside = ((WING - STRIP + OUTER - MARGIN.0) * zoom * text).floor() as i32;
    match place {
        Place::Up => Cut { top: card_top(mode, folded, zoom, text).map_or(0, |y| (y - 6.0 * zoom).floor() as i32), ..Cut::default() },
        Place::Right => Cut { right: beside, ..Cut::default() },
        Place::Left => Cut { left: beside, ..Cut::default() },
    }
}

/// The card in its window: margins at the left, the right and the top, in page pixels, for a picture beside the panel.
pub fn beside(place: Place, folded: bool) -> (f64, f64, f64) {
    let outer = if folded { MARGIN.0 } else { OUTER };
    if place == Place::Left { (outer, MARGIN.0, ABOVE) } else { (MARGIN.0, outer, ABOVE) }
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
    let (x, y, w, h) = (at.x + inset.left, at.y + inset.top, w - inset.left - inset.right, h - inset.top - inset.bottom);
    let overlap = |m: &Area| {
        let ox = (x + w).min(m.x + m.w) - x.max(m.x);
        let oy = (y + h).min(m.y + m.h) - y.max(m.y);
        i64::from(ox.max(0)) * i64::from(oy.max(0))
    };
    let Some(first) = monitors.first() else { return at };
    let best = monitors.iter().max_by_key(|m| overlap(m)).filter(|m| overlap(m) > 0).unwrap_or(first);
    Point { x: x.min(best.x + best.w - w).max(best.x) - inset.left, y: y.min(best.y + best.h - h).max(best.y) - inset.top }
}

/// First-run places: the player in the middle, the widget in the lower right corner.
pub fn first_place(mode: Mode, w: i32, h: i32, inset: Inset, zoom: f64, screen: Area) -> Point {
    let gap = (GAP * zoom) as i32;
    match mode {
        Mode::Widget => Point { x: screen.x + screen.w - w + inset.right - gap, y: screen.y + screen.h - h + inset.bottom - gap },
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
        x: line_up(at.x + inset.left, w - inset.left - inset.right, free.x, free.w) - inset.left,
        y: line_up(at.y + inset.top, h - inset.top - inset.bottom, free.y, free.h) - inset.top,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const MAIN: Area = Area { x: 0, y: 0, w: 4096, h: 2160 };
    const LEFT: Area = Area { x: -1920, y: 100, w: 1920, h: 1080 };

    const FREE: Area = Area { x: 0, y: 0, w: 4096, h: 2112 };
    const IN: Inset = Inset { left: 20, right: 20, top: 9, bottom: 30 };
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
        assert_eq!(inset(Mode::Widget, Place::Up, false, 1.0, 1.0), IN);
        assert_eq!(inset(Mode::Player, Place::Up, false, 2.0, 1.0), Inset { left: 40, right: 40, top: 18, bottom: 60 });
        // Folded, only the panel and the strip above it count; the widget has nothing to fold.
        assert_eq!(inset(Mode::Player, Place::Up, true, 1.0, 1.0).top, 318);
        assert_eq!(inset(Mode::Widget, Place::Up, true, 1.0, 1.0), IN);
        assert_eq!((cut(Mode::Player, Place::Up, true, 1.0, 1.0).top, cut(Mode::Player, Place::Up, false, 1.0, 1.0), cut(Mode::Widget, Place::Up, true, 1.0, 1.0)), (312, Cut::default(), Cut::default()));
        // Larger text in Windows makes the panel higher, so less may be cut off.
        assert_eq!(cut(Mode::Player, Place::Up, true, 1.0, 1.5).top, 221);
        assert_eq!(inset(Mode::Browse, Place::Up, true, 2.0, 1.0), Inset::default());
    }

    #[test]
    fn the_panel_stays_where_it_is_when_the_picture_changes_sides() {
        // Upper left corner and width of the panel on the screen, for a window remembered at 0, 0.
        let panel = |place: Place, text: f64| {
            let w = whole(Mode::Player, place, 1.0, text);
            let (left, right) = match place { Place::Up => (20.0, 20.0), Place::Right => (20.0, 254.0), Place::Left => (254.0, 20.0) };
            (w.dx + left * text, w.dy + w.h - (30.0 + 126.0) * text, w.w - (left + right) * text)
        };
        assert_eq!(panel(Place::Up, 1.0), (20.0, 344.0, 380.0));
        for text in [1.0, 1.5] { for place in [Place::Right, Place::Left] {
            let (a, b) = (panel(Place::Up, text), panel(place, text));
            assert!((a.0 - b.0).abs() < 1e-6 && (a.1 - b.1).abs() < 1e-6 && (a.2 - b.2).abs() < 1e-6, "{place:?} {text}: {a:?} {b:?}");
        } }
    }

    #[test]
    fn a_picture_beside_the_panel_folds_to_its_own_side() {
        let w = whole(Mode::Player, Place::Right, 1.0, 1.0);
        assert_eq!((w.w, w.h), (654.0, 170.0));
        assert_eq!(cut(Mode::Player, Place::Right, true, 1.0, 1.0), Cut { right: 208, ..Cut::default() });
        assert_eq!(cut(Mode::Player, Place::Left, true, 1.0, 1.0), Cut { left: 208, ..Cut::default() });
        assert_eq!(inset(Mode::Player, Place::Left, false, 1.0, 1.0), Inset { left: 5, right: 20, top: 14, bottom: 30 });
        assert_eq!(inset(Mode::Player, Place::Right, true, 1.0, 1.0).right, 228);
        assert_eq!(whole(Mode::Widget, Place::Right, 1.0, 1.0), whole(Mode::Widget, Place::Up, 1.0, 1.0), "the widget keeps its form");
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
