//! Looks for a newer release on GitHub and, only when the user asks for it, puts it in place of this one.
use crate::net;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::Duration,
};

const LATEST: &str = "https://api.github.com/repos/d-asai/mc-world-viewer/releases/latest";
const FILES: &str = "https://github.com/d-asai/mc-world-viewer/releases/download/";
const NAME: &str = "MC-World-Viewer.exe";
pub const CURRENT: &str = env!("CARGO_PKG_VERSION");

#[derive(Clone, Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub notes: String,
    pub size: u64,
    url: String,
    sha256: String,
}

fn numbers(v: &str) -> Option<Vec<u64>> {
    v.split('.').map(|n| n.parse().ok()).collect()
}
fn newer(a: &str, than: &str) -> bool {
    matches!((numbers(a), numbers(than)), (Some(a), Some(b)) if a > b)
}

/// The release in GitHub's answer, if it is newer than `current` and comes with everything needed to check the download.
fn read(v: &Value, current: &str) -> Option<Release> {
    let version = v["tag_name"].as_str()?.trim_start_matches('v').to_string();
    let file = v["assets"].as_array()?.iter().find(|a| a["name"] == NAME)?;
    let (url, sha256) = (file["browser_download_url"].as_str()?.to_string(), file["digest"].as_str()?.strip_prefix("sha256:")?.to_lowercase());
    (newer(&version, current) && url.starts_with(FILES) && sha256.len() == 64).then(|| Release { version, notes: v["body"].as_str().unwrap_or("").into(), size: file["size"].as_u64().unwrap_or(0), url, sha256 })
}

pub fn look() -> Result<Option<Release>, String> {
    match net::get(LATEST, 10, 4 << 20) {
        Ok((200, body)) => Ok(read(&serde_json::from_slice(&body).map_err(|_| "GitHub gave an answer that could not be read.")?, CURRENT)),
        Ok((404, _)) => Ok(None),
        Ok((403 | 429, _)) => Err("GitHub is busy. Try again in an hour.".into()),
        _ => Err("GitHub could not be reached. Check the internet connection.".into()),
    }
}

fn beside(exe: &Path, end: &str) -> PathBuf {
    let mut n = exe.file_name().unwrap_or_default().to_os_string();
    n.push(end);
    exe.with_file_name(n)
}

/// Puts `new` where `exe` is. A running program can be renamed but not overwritten, so the old one steps aside.
fn swap(exe: &Path, new: &[u8]) -> io::Result<()> {
    let (fresh, old) = (beside(exe, ".new"), beside(exe, ".old"));
    let done = fs::write(&fresh, new).and_then(|()| {
        if old.exists() {
            fs::remove_file(&old)?;
        }
        fs::rename(exe, &old)?;
        fs::rename(&fresh, exe).inspect_err(|_| {
            let _ = fs::rename(&old, exe);
        })
    });
    if done.is_err() {
        let _ = fs::remove_file(&fresh);
    }
    done
}

/// Downloads and starts the new version. The caller then closes this one.
pub fn install(r: &Release) -> Result<(), String> {
    let (status, body) = net::get(&r.url, 300, 200 << 20).map_err(|_| "The download did not finish. Nothing was changed.")?;
    let sum: String = Sha256::digest(&body).iter().map(|b| format!("{b:02x}")).collect();
    if status != 200 || sum != r.sha256 {
        return Err("The download was not complete, so it was thrown away. Nothing was changed.".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    swap(&exe, &body).map_err(|e| format!("The new version could not be saved in the app's folder ({e}). Move the app to a folder of your own, or download it from GitHub."))?;
    Command::new(&exe).spawn().map(|_| ()).map_err(|e| {
        let _ = fs::remove_file(&exe).and_then(|()| fs::rename(beside(&exe, ".old"), &exe));
        format!("The new version did not start ({e}), so the old one was kept.")
    })
}

/// Removes the version that was replaced, once it has closed.
pub fn tidy() {
    let Ok(exe) = std::env::current_exe() else { return };
    let old = beside(&exe, ".old");
    for _ in 0..20 {
        if !old.exists() || fs::remove_file(&old).is_ok() {
            return;
        }
        thread::sleep(Duration::from_millis(500));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn versions() {
        assert!(newer("1.10.0", "1.9.9") && newer("2.0", "1.9.9") && newer("1.2.1", "1.2.0"));
        assert!(!newer("1.2.0", "1.2.0") && !newer("1.1.9", "1.2.0") && !newer("beta", "1.2.0") && !newer("1.3.0-rc1", "1.2.0"));
    }

    #[test]
    fn answers() {
        let good = |tag: &str, url: &str, digest: Value| json!({ "tag_name": tag, "body": "New things", "assets": [{ "name": "other.zip" }, { "name": NAME, "size": 5, "browser_download_url": url, "digest": digest }] });
        let (url, sum) = (format!("{FILES}v1.3.0/{NAME}"), json!(format!("sha256:{}", "ab".repeat(32))));
        let r = read(&good("v1.3.0", &url, sum.clone()), "1.2.0").unwrap();
        assert_eq!((r.version.as_str(), r.size, r.notes.as_str()), ("1.3.0", 5, "New things"));
        assert_eq!(read(&good("v1.2.0", &url, sum.clone()), "1.2.0"), None);
        assert_eq!(read(&good("v1.3.0", "https://example.com/x.exe", sum), "1.2.0"), None);
        assert_eq!(read(&good("v1.3.0", &url, Value::Null), "1.2.0"), None);
    }

    #[test]
    fn swapping() {
        let d = std::env::temp_dir().join(format!("mcwv-swap-{}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        let exe = d.join("App.exe");
        fs::write(&exe, "one").unwrap();
        swap(&exe, b"two").unwrap();
        swap(&exe, b"three").unwrap();
        let all = [fs::read(&exe).unwrap(), fs::read(beside(&exe, ".old")).unwrap()];
        let left = beside(&exe, ".new").exists();
        fs::remove_dir_all(&d).unwrap();
        assert_eq!((all, left), ([b"three".to_vec(), b"two".to_vec()], false));
    }
}
