//! Frosted glass behind the pictures. Windows blurs what lies behind the window and draws it itself,
//! so it follows every move at once and Tunestill has nothing to repaint.
use windows::{
    Foundation::TimeSpan,
    System::DispatcherQueueController,
    UI::Composition::{CompositionBrush, CompositionRoundedRectangleGeometry, Compositor, ContainerVisual, Desktop::DesktopWindowTarget, SpriteVisual},
    Win32::{
        Foundation::HWND,
        Graphics::Dwm::{DWMWA_USE_HOSTBACKDROPBRUSH, DwmSetWindowAttribute},
        System::WinRT::{Composition::ICompositorDesktopInterop, CreateDispatcherQueueController, DQTAT_COM_NONE, DQTYPE_THREAD_CURRENT, DispatcherQueueOptions},
    },
    core::{BOOL, Interface, Result},
};
use windows_numerics::{Vector2, Vector3};

/// The picture and the two cards behind it.
pub const PANES: usize = 3;

/// Where a piece of glass lies in the window, in real pixels.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pane {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub radius: f32,
    pub on: On,
}

/// Only a part of a card behind can be seen. It goes on under the one in front, so its corners there are not round.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum On {
    No,
    Down,
    Left,
    Right,
}

struct Piece {
    /// Cuts off what lies behind the card in front.
    frame: ContainerVisual,
    sheet: SpriteVisual,
    shape: CompositionRoundedRectangleGeometry,
}

impl Piece {
    fn new(with: &Compositor, brush: &CompositionBrush) -> Result<Self> {
        let (frame, sheet, shape) = (with.CreateContainerVisual()?, with.CreateSpriteVisual()?, with.CreateRoundedRectangleGeometry()?);
        frame.SetClip(&with.CreateInsetClip()?)?;
        sheet.SetBrush(brush)?;
        sheet.SetClip(&with.CreateGeometricClipWithGeometry(&shape)?)?;
        frame.Children()?.InsertAtTop(&sheet)?;
        Ok(Self { frame, sheet, shape })
    }

    fn lay(&self, at: Option<Pane>) -> Result<()> {
        self.frame.SetIsVisible(at.is_some())?;
        let Some(p) = at else { return Ok(()) };
        self.frame.SetOffset(Vector3 { X: p.x, Y: p.y, Z: 0.0 })?;
        self.frame.SetSize(Vector2 { X: p.w, Y: p.h })?;
        let more = 2.0 * p.radius;
        let size = Vector2 { X: if matches!(p.on, On::Left | On::Right) { p.w + more } else { p.w }, Y: if p.on == On::Down { p.h + more } else { p.h } };
        self.sheet.SetOffset(Vector3 { X: if p.on == On::Left { -more } else { 0.0 }, Y: 0.0, Z: 0.0 })?;
        self.sheet.SetSize(size)?;
        self.shape.SetSize(size)?;
        self.shape.SetCornerRadius(Vector2 { X: p.radius, Y: p.radius })
    }
}

pub struct Glass {
    compositor: Compositor,
    all: ContainerVisual,
    pieces: Vec<Piece>,
    /// How much of the blur is there now.
    level: f32,
    _target: DesktopWindowTarget,
    _queue: DispatcherQueueController,
}

impl Glass {
    /// Fails where Windows cannot do this, for example before Windows 11.
    pub fn new(window: isize) -> Result<Self> {
        let window = HWND(window as *mut _);
        let on = BOOL(1);
        let options = DispatcherQueueOptions { dwSize: size_of::<DispatcherQueueOptions>() as u32, threadType: DQTYPE_THREAD_CURRENT, apartmentType: DQTAT_COM_NONE };
        unsafe {
            DwmSetWindowAttribute(window, DWMWA_USE_HOSTBACKDROPBRUSH, &on as *const _ as *const _, size_of::<BOOL>() as u32)?;
            let queue = CreateDispatcherQueueController(options)?;
            let compositor = Compositor::new()?;
            let target = compositor.cast::<ICompositorDesktopInterop>()?.CreateDesktopWindowTarget(window, false)?; // below the interface
            let (all, brush) = (compositor.CreateContainerVisual()?, compositor.CreateHostBackdropBrush()?.cast::<CompositionBrush>()?);
            let pieces = (0..PANES).map(|_| Piece::new(&compositor, &brush)).collect::<Result<Vec<_>>>()?;
            for p in &pieces { all.Children()?.InsertAtTop(&p.frame)?; }
            all.SetOpacity(0.0)?;
            target.SetRoot(&all)?;
            Ok(Self { compositor, all, pieces, level: 0.0, _target: target, _queue: queue })
        }
    }

    /// Lays the glass here and lets it appear. `blur` goes from 0, clear glass, to 1, where nothing behind
    /// can be made out. Windows has only one strong blur; in between, what lies behind shows through it.
    pub fn show(&mut self, panes: [Option<Pane>; PANES], blur: f32) -> Result<()> {
        for (piece, at) in self.pieces.iter().zip(panes) { piece.lay(at)?; }
        self.fade(blur)
    }

    pub fn hide(&mut self) -> Result<()> {
        self.fade(0.0)
    }

    fn fade(&mut self, level: f32) -> Result<()> {
        if self.level == level { return Ok(()); }
        let more = level > self.level;
        self.level = level;
        let fade = self.compositor.CreateScalarKeyFrameAnimation()?;
        fade.InsertKeyFrame(1.0, level)?;
        fade.SetDuration(TimeSpan { Duration: if more { 1_800_000 } else { 600_000 } })?; // in tenths of a microsecond
        self.all.StartAnimation(&"Opacity".into(), &fade)
    }
}
