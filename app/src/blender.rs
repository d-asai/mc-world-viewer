//! Hands a model to Blender, if it is installed. Blender shows textured files in flat grey until its view is switched,
//! and a file cannot ask for that, so a small script does it.
use std::{
    fs, io,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

#[link(name = "advapi32")]
extern "system" {
    fn RegGetValueW(root: isize, key: *const u16, name: *const u16, flags: u32, kind: *mut u32, data: *mut u16, size: *mut u32) -> i32;
}

/// A text value below HKEY_LOCAL_MACHINE.
fn registry(key: &str, name: &str) -> Option<String> {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (key, name, mut buf) = (wide(key), wide(name), [0u16; 1024]);
    let mut size = std::mem::size_of_val(&buf) as u32;
    // SAFETY: both names are NUL-terminated and size is the length of buf in bytes. 2 asks for plain text only.
    let r = unsafe { RegGetValueW(0x8000_0002u32 as i32 as isize, key.as_ptr(), name.as_ptr(), 2, std::ptr::null_mut(), buf.as_mut_ptr(), &mut size) };
    (r == 0).then(|| String::from_utf16_lossy(&buf[..(size as usize / 2).saturating_sub(1)]))
}

/// "Blender 4.10" is newer than "Blender 4.9".
fn version(p: &Path) -> Vec<u32> {
    p.file_name().unwrap_or_default().to_string_lossy().split(|c: char| !c.is_ascii_digit()).filter_map(|n| n.parse().ok()).collect()
}

/// The newest installed Blender, or the one from Steam.
pub fn find() -> Option<PathBuf> {
    let mut own: Vec<PathBuf> = std::env::var_os("ProgramFiles").and_then(|p| fs::read_dir(Path::new(&p).join("Blender Foundation")).ok()).into_iter().flatten().flatten().map(|d| d.path()).collect();
    own.sort_by_key(|p| std::cmp::Reverse(version(p)));
    let steam = registry(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Steam App 365670", "InstallLocation").map(PathBuf::from);
    own.into_iter().chain(steam).map(|d| d.join("blender.exe")).find(|p| p.is_file())
}

/// Starts an empty file for a model. Ones that were never opened are cleared away.
pub fn new_file(dir: &Path, n: usize) -> io::Result<PathBuf> {
    fs::create_dir_all(dir)?;
    for f in fs::read_dir(dir)?.flatten() {
        let old = f.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|t| t > Duration::from_secs(3600));
        if old && f.path().extension().is_some_and(|e| e == "glb") {
            let _ = fs::remove_file(f.path());
        }
    }
    let p = dir.join(format!("{}-{n}.glb", std::process::id()));
    fs::File::create(&p)?;
    Ok(p)
}

pub fn open(model: &Path) -> io::Result<()> {
    let exe = find().ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "Blender was not found on this computer"))?;
    let script = model.with_file_name("open.py");
    fs::write(&script, include_str!("blender.py"))?;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000; // only the text console is hidden
    Command::new(exe).arg("--python").arg(script).arg("--").arg(model).creation_flags(CREATE_NO_WINDOW).spawn().map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn newest_first() {
        assert!(version(Path::new("C:/x/Blender 4.10")) > version(Path::new("C:/x/Blender 4.9")));
        assert!(version(Path::new("C:/x/Blender 5.0")) > version(Path::new("C:/x/Blender 4.10")));
    }
}
