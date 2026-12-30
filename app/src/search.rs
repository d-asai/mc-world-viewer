//! Looks through every fixed drive for Minecraft worlds, in the background and without opening anything but folders
//! and the first bytes of each level.dat.
use std::{
    collections::HashSet,
    ffi::OsStr,
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed},
        Condvar, Mutex,
    },
    thread,
};

#[link(name = "kernel32")]
extern "system" {
    fn GetDriveTypeW(root: *const u16) -> u32;
    fn GetCurrentThread() -> isize;
    fn SetThreadPriority(thread: isize, priority: i32) -> i32;
}

#[derive(Default)]
pub struct Progress {
    pub on: AtomicBool,
    pub folders: AtomicUsize,
    pub found: Mutex<Vec<PathBuf>>,
}

/// Internal and external hard drives and SSDs. Network, optical and small removable drives are left alone.
pub fn drives() -> Vec<PathBuf> {
    ('A'..='Z')
        .map(|c| format!("{c}:\\"))
        .filter(|d| {
            let w: Vec<u16> = d.encode_utf16().chain([0]).collect();
            // SAFETY: w is a valid, NUL-terminated string for the whole call.
            unsafe { GetDriveTypeW(w.as_ptr()) == 3 }
        })
        .map(PathBuf::from)
        .collect()
}

/// A Java world. Bedrock ones also have a level.dat, but keep their terrain in a db folder and do not compress the file.
pub fn is_java_world(dir: &Path) -> bool {
    let mut magic = [0u8; 2];
    let gzip = fs::File::open(dir.join("level.dat")).and_then(|mut f| f.read_exact(&mut magic)).is_ok() && magic == [0x1f, 0x8b];
    gzip || (dir.join("region").is_dir() && !dir.join("db").is_dir())
}

fn skip(name: &OsStr, top: bool) -> bool {
    let n = name.to_string_lossy().to_lowercase();
    matches!(n.as_str(), "$recycle.bin" | "system volume information" | "node_modules" | ".git" | "journeymap" | "winsxs") || (top && matches!(n.as_str(), "windows" | "recovery" | "$winreagent" | "windows.old"))
}

/// Searches below `roots`, each with its own few threads so that a slow drive does not hold up a fast one.
pub fn run(roots: &[PathBuf], avoid: &[PathBuf], p: &Progress) {
    let avoid: HashSet<String> = avoid.iter().map(|a| a.to_string_lossy().trim_end_matches('\\').to_lowercase()).collect();
    thread::scope(|s| {
        for root in roots {
            let avoid = &avoid;
            s.spawn(move || {
                // Folders still to visit, and how many threads are visiting one that may add more.
                let (work, wake) = (Mutex::new((vec![(root.clone(), true)], 0usize)), Condvar::new());
                thread::scope(|s| {
                    for _ in 0..4 {
                        s.spawn(|| {
                            // SAFETY: applies to this thread only. Below normal, so the viewer itself stays smooth.
                            unsafe { SetThreadPriority(GetCurrentThread(), -1) };
                            loop {
                                let mut w = work.lock().unwrap();
                                let (dir, top) = loop {
                                    if let Some(d) = w.0.pop() {
                                        w.1 += 1;
                                        break d;
                                    }
                                    if w.1 == 0 {
                                        wake.notify_all();
                                        return;
                                    }
                                    w = wake.wait(w).unwrap();
                                };
                                drop(w);
                                let next = visit(&dir, top, avoid, p);
                                let mut w = work.lock().unwrap();
                                w.0.extend(next.into_iter().map(|d| (d, false)));
                                w.1 -= 1;
                                drop(w);
                                wake.notify_all();
                            }
                        });
                    }
                });
            });
        }
    });
}

fn visit(dir: &Path, top: bool, avoid: &HashSet<String>, p: &Progress) -> Vec<PathBuf> {
    p.folders.fetch_add(1, Relaxed);
    let (mut next, mut level) = (Vec::new(), false);
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(kind) = e.file_type() else { continue };
        if kind.is_dir() {
            // Links are not followed: is_dir is false for them.
            if !skip(&e.file_name(), top) {
                let (d, low) = (e.path(), e.path().to_string_lossy().to_lowercase());
                if !avoid.contains(&low) && !low.ends_with("\\appdata\\local\\temp") {
                    next.push(d);
                }
            }
        } else if e.file_name().eq_ignore_ascii_case("level.dat") {
            level = true;
        }
    }
    if level && is_java_world(dir) {
        p.found.lock().unwrap().push(dir.to_path_buf());
        return Vec::new(); // nothing to look for inside a world
    }
    next
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_java_worlds_only() {
        let r = std::env::temp_dir().join(format!("mcwv-search-{}", std::process::id()));
        for (f, b) in [("a/b/c/saves/One/level.dat", &[0x1f, 0x8b, 8][..]), ("a/b/c/saves/One/nested/level.dat", &[0x1f, 0x8b]), ("server/world/level.dat", &[0x1f, 0x8b]), ("bedrock/w/level.dat", &[10, 0, 0, 0]), ("bedrock/w/db/x", &[0]), ("node_modules/w/level.dat", &[0x1f, 0x8b]), ("avoid/w/level.dat", &[0x1f, 0x8b])] {
            fs::create_dir_all(r.join(f).parent().unwrap()).unwrap();
            fs::write(r.join(f), b).unwrap();
        }
        let p = Progress::default();
        run(&[r.clone()], &[r.join("avoid\\")], &p);
        let mut got = p.found.into_inner().unwrap();
        got.sort();
        assert_eq!(got, [r.join("a").join("b").join("c").join("saves").join("One"), r.join("server").join("world")]);
        fs::remove_dir_all(r).unwrap();
    }

    /// Times a search of this computer: cargo test --release -- --ignored --nocapture
    #[test]
    #[ignore]
    fn whole_computer() {
        for d in drives() {
            let (p, t) = (Progress::default(), std::time::Instant::now());
            run(&[d.clone()], &[std::env::temp_dir()], &p);
            println!("{} {:?} {} folders", d.display(), t.elapsed(), p.folders.load(Relaxed));
            for w in p.found.into_inner().unwrap() {
                println!("  {}", w.display());
            }
        }
    }
}
