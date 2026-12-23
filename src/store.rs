//! Small JSON files that survive crashes and damage.
use serde::{Serialize, de::DeserializeOwned};
use std::{fs, io, path::{Path, PathBuf}};

/// Reads the file. A damaged one is set aside as `.broken` and the defaults are used.
pub fn load<T: DeserializeOwned + Default>(path: &Path) -> T {
    let Ok(text) = fs::read_to_string(path) else { return T::default() };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(path, path.with_extension("broken"));
        T::default()
    })
}

/// The first builds gave their files Turkish names. Such a file or folder is taken over under its new name,
/// so the sign-in and the last song stay. While Windows will not let go of it, it is used where it is.
pub fn take_over(data: &Path, old: &str, new: &str) -> PathBuf {
    let (old, new) = (data.join(old), data.join(new));
    if !new.exists() && old.exists() && fs::rename(&old, &new).is_err() { old } else { new }
}

/// Writes next to the file first, so a crash cannot leave half a file behind.
pub fn save<T: Serialize>(value: &T, path: &Path) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let draft = path.with_extension("new");
    fs::write(&draft, serde_json::to_string_pretty(value)?)?;
    fs::rename(draft, path)
}

/// Adds a line to a small text file. It starts over when it has grown, so it never becomes large.
pub fn note(path: &Path, line: &str) {
    use std::io::Write;
    let full = std::fs::metadata(path).is_ok_and(|m| m.len() > 64 * 1024);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).write(true).append(!full).truncate(full).open(path) {
        let _ = writeln!(f, "{line}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_names_are_taken_over_once_with_what_is_in_them() {
        let data = std::env::temp_dir().join(format!("tunestill-store-{}", std::process::id()));
        fs::create_dir_all(data.join("tarayici")).unwrap();
        fs::write(data.join("tarayici/cookies"), "signed in").unwrap();
        assert_eq!(take_over(&data, "tarayici", "browser"), data.join("browser"));
        assert_eq!(fs::read_to_string(data.join("browser/cookies")).unwrap(), "signed in");

        fs::create_dir_all(data.join("tarayici")).unwrap();
        assert_eq!(take_over(&data, "tarayici", "browser"), data.join("browser"));
        assert!(data.join("browser/cookies").exists(), "a newer folder must never be replaced by an old one");
        assert_eq!(take_over(&data, "ayarlar.json", "settings.json"), data.join("settings.json"), "a first start has nothing to take over");
        fs::remove_dir_all(data).unwrap();
    }
}
