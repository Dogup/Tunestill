//! Installs the unpacked extensions found in the data folder, once each.
use std::{collections::BTreeMap, fs, path::{Path, PathBuf}, sync::mpsc};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, ProfileAddBrowserExtensionCompletedHandler, ProfileGetBrowserExtensionsCompletedHandler};
use windows::core::{HSTRING, Interface, PWSTR, Result};

/// Folder name -> what was installed from it.
type Record = BTreeMap<String, (String, String)>; // id, version

/// Copies the extensions shipped next to the program into the data folder on first use.
pub fn provide(shipped: &Path, folder: &Path) {
    let Ok(entries) = fs::read_dir(shipped) else { return };
    for e in entries.flatten().filter(|e| e.path().join("manifest.json").is_file()) {
        let to = folder.join(e.file_name());
        if !to.exists() {
            let draft = folder.join(format!("{}.new", e.file_name().to_string_lossy()));
            let _ = fs::remove_dir_all(&draft);
            if copy(&e.path(), &draft).is_ok() {
                let _ = fs::rename(&draft, &to);
            }
        }
    }
}

fn copy(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        if e.file_type()?.is_dir() { copy(&e.path(), &to.join(e.file_name()))? } else { fs::copy(e.path(), to.join(e.file_name())).map(|_| ())? }
    }
    Ok(())
}

fn version(dir: &Path) -> Option<String> {
    let text = fs::read_to_string(dir.join("manifest.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    Some(v.get("version")?.as_str()?.to_owned())
}

pub struct Outcome {
    /// Something new was installed, so its rules need a moment before the first page.
    pub fresh: bool,
    pub failed: Vec<String>,
}

/// Compares the folder with the profile and installs what is missing or newer.
/// `done` runs on the interface thread once everything has been answered.
pub fn sync(view: &ICoreWebView2, folder: PathBuf, record_file: PathBuf, done: impl FnOnce(Outcome) + 'static) -> Result<()> {
    let profile: ICoreWebView2Profile7 = unsafe { view.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
    let p2 = profile.clone();
    let mut done = Some(done);
    unsafe {
        profile.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |_, list| {
            let mut present = Vec::new();
            if let Some(list) = list {
                let mut n = 0;
                list.Count(&mut n)?;
                for i in 0..n {
                    let mut id = PWSTR::null();
                    list.GetValueAtIndex(i)?.Id(&mut id)?;
                    present.push(webview2_com::take_pwstr(id));
                }
            }
            let mut record: Record = fs::read_to_string(&record_file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            let wanted: Vec<(String, PathBuf, String)> = fs::read_dir(&folder)
                .into_iter()
                .flatten()
                .flatten()
                .filter_map(|e| Some((e.file_name().to_string_lossy().into_owned(), e.path(), version(&e.path())?)))
                .filter(|(name, _, v)| !name.ends_with(".new") && !record.get(name).is_some_and(|(id, had)| had == v && present.contains(id)))
                .collect();
            let Some(done) = done.take() else { return Ok(()) };
            if wanted.is_empty() {
                done(Outcome { fresh: false, failed: Vec::new() });
                return Ok(());
            }
            // Each answer arrives on this same thread; the last one reports the result.
            let (tx, rx) = mpsc::channel::<(String, String, Option<String>)>();
            let total = wanted.len();
            let finish = std::rc::Rc::new(std::cell::RefCell::new(Some((done, rx))));
            let left = std::rc::Rc::new(std::cell::Cell::new(total));
            for (name, path, v) in wanted {
                let (tx, finish, left, record_file) = (tx.clone(), finish.clone(), left.clone(), record_file.clone());
                let before = record.clone();
                let answer = move |id: Option<String>| {
                    let _ = tx.send((name.clone(), v.clone(), id));
                    left.set(left.get() - 1);
                    if left.get() > 0 {
                        return;
                    }
                    if let Some((done, rx)) = finish.borrow_mut().take() {
                        let (mut record, mut failed) = (before.clone(), Vec::new());
                        for (name, v, id) in rx.try_iter() {
                            match id {
                                Some(id) => { record.insert(name, (id, v)); }
                                None => failed.push(name),
                            }
                        }
                        let _ = fs::write(&record_file, serde_json::to_string_pretty(&record).unwrap_or_default());
                        done(Outcome { fresh: true, failed });
                    }
                };
                let answer = std::rc::Rc::new(answer);
                let a2 = answer.clone();
                let asked = p2.AddBrowserExtension(
                    &HSTRING::from(path.as_path()),
                    &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, x| {
                        let id = hr.ok().and(x).and_then(|x| {
                            let mut id = PWSTR::null();
                            x.Id(&mut id).ok()?;
                            Some(webview2_com::take_pwstr(id))
                        });
                        a2(id);
                        Ok(())
                    })),
                );
                if asked.is_err() {
                    answer(None);
                }
            }
            record.clear();
            Ok(())
        })))
    }
}
