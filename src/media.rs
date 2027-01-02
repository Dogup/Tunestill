//! Optional Windows transport for hosts where WebView2 has no media session.
//! Never start a session for a saved cover, a failed load or an ad.
use windows::{
    Foundation::{TypedEventHandler,Uri},
    Media::{MediaPlaybackStatus as Status, MediaPlaybackType, SystemMediaTransportControls as Controls,
        SystemMediaTransportControlsButton as Button, SystemMediaTransportControlsButtonPressedEventArgs as Args},
    Storage::Streams::RandomAccessStreamReference,
    Win32::{Foundation::HWND,System::WinRT::ISystemMediaTransportControlsInterop},
    core::{self, HSTRING, Ref, Result}
};
use tunestill::protocol::Track;

pub struct Transport {
    controls: Controls,
    token: i64,
    metadata: (String,String,String),
    state: Option<Status>,
}

impl Transport {
    pub fn open(hwnd:isize, send:impl Fn(&'static str) + Send + Sync + 'static) -> Result<Self> {
        let factory=core::factory::<Controls,ISystemMediaTransportControlsInterop>()?;
        let controls:Controls=unsafe{factory.GetForWindow(HWND(hwnd as *mut _))?};
        controls.SetIsEnabled(false)?;
        controls.SetIsPlayEnabled(true)?;
        controls.SetIsPauseEnabled(true)?;
        controls.SetIsNextEnabled(true)?;
        controls.SetIsPreviousEnabled(true)?;
        let token=controls.ButtonPressed(&TypedEventHandler::new(move |_,args:Ref<'_,Args>| {
            if let Some(args)=args.as_ref() {
                match args.Button()? {
                    Button::Play=>send("media-play"),
                    Button::Pause=>send("media-pause"),
                    Button::Previous=>send("prev"),
                    Button::Next=>send("next"),
                    _=>{}
                }
            }
            Ok(())
        }))?;
        Ok(Self{controls,token,metadata:Default::default(),state:None})
    }

    pub fn show(&mut self,t:&Track) -> Result<()> {
        if !t.ad && !t.stuck && !t.error && !t.title.is_empty()
            && (&t.id,&t.title,&t.author)!=(&self.metadata.0,&self.metadata.1,&self.metadata.2) {
            let d=self.controls.DisplayUpdater()?;
            d.ClearAll()?;
            d.SetType(MediaPlaybackType::Music)?;
            let song=d.MusicProperties()?;
            song.SetTitle(&HSTRING::from(&t.title))?;
            song.SetArtist(&HSTRING::from(&t.author))?;
            if t.public && let Ok(uri)=Uri::CreateUri(&HSTRING::from(format!("https://i.ytimg.com/vi/{}/hqdefault.jpg",t.id)))
                && let Ok(image)=RandomAccessStreamReference::CreateFromUri(&uri) {
                let _=d.SetThumbnail(&image);
            }
            d.Update()?;
            self.metadata=(t.id.clone(),t.title.clone(),t.author.clone());
        }
        let status=if t.error || !t.playing {Status::Paused} else if t.stuck {Status::Changing} else {Status::Playing};
        if self.state!=Some(status) {
            self.controls.SetPlaybackStatus(status)?;
            if self.state.is_none(){self.controls.SetIsEnabled(true)?;}
            self.state=Some(status);
        }
        Ok(())
    }
}
impl Drop for Transport {
    fn drop(&mut self) {
        let _=self.controls.RemoveButtonPressed(self.token);
        let _=self.controls.SetIsEnabled(false);
    }
}