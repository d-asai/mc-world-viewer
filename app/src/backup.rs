//! Copies a world into a .zip in a folder the user chose. The world itself is only read.
use flate2::{write::DeflateEncoder, Compression, Crc};
use std::{
    fs::{self, File},
    io::{self, BufWriter, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed},
    time::UNIX_EPOCH,
};

#[derive(Default)]
pub struct Progress {
    pub on: AtomicBool,
    pub stop: AtomicBool,
    pub done: AtomicU64,
    pub total: AtomicU64,
}

pub struct Done {
    pub path: PathBuf,
    pub size: u64,
    pub files: usize,
    /// Files that could not be read.
    pub missed: Vec<String>,
}

/// The game keeps session.lock locked for as long as it has a world open.
pub fn in_use(world: &Path) -> bool {
    let read = || File::open(world.join("session.lock"))?.read(&mut [0; 8]);
    matches!(read().map_err(|e| e.raw_os_error()), Err(Some(32 | 33)))
}

/// Every file of a folder except the lock, which cannot be read while the game runs and means nothing in a copy.
fn files(dir: &Path, rel: &str, out: &mut Vec<(String, PathBuf, u64)>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let (Ok(kind), name) = (e.file_type(), e.file_name().to_string_lossy().into_owned()) else { continue };
        let rel = format!("{rel}/{name}");
        if kind.is_dir() {
            files(&e.path(), &rel, out);
        } else if kind.is_file() && name != "session.lock" {
            out.push((rel, e.path(), e.metadata().map_or(0, |m| m.len())));
        }
    }
}

/// Date and time as .zip files store them.
fn dos_time(p: &Path) -> (u16, u16) {
    let s = fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs() as i64);
    let (days, t) = (s.div_euclid(86400) + 719_468, s.rem_euclid(86400));
    let era = days.div_euclid(146_097);
    let doe = days.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = (yoe + era * 400 + i64::from(m <= 2)).clamp(1980, 2107);
    (((t / 3600) << 11 | (t / 60 % 60) << 5 | (t % 60) / 2) as u16, ((y - 1980) << 9 | m << 5 | d) as u16)
}

const FULL: u32 = u32::MAX;
struct Entry {
    name: String,
    time: (u16, u16),
    crc: u32,
    packed: u64,
    size: u64,
    at: u64,
}

/// The fields local and central headers share. Sizes that do not fit go into an extra field.
fn head(out: &mut Vec<u8>, e: &Entry, big: bool) {
    for v in [if big { 45u16 } else { 20 }, 0x800, 8, e.time.0, e.time.1] {
        out.extend(v.to_le_bytes());
    }
    let fit = |v: u64| if big { FULL } else { v as u32 };
    for v in [e.crc, fit(e.packed), fit(e.size)] {
        out.extend(v.to_le_bytes());
    }
    out.extend((e.name.len() as u16).to_le_bytes());
}

fn local(e: &Entry, big: bool) -> Vec<u8> {
    let mut h = 0x0403_4b50u32.to_le_bytes().to_vec();
    head(&mut h, e, big);
    h.extend(if big { 20u16 } else { 0 }.to_le_bytes());
    h.extend(e.name.as_bytes());
    if big {
        h.extend([1, 0, 16, 0]);
        h.extend(e.size.to_le_bytes());
        h.extend(e.packed.to_le_bytes());
    }
    h
}

fn central(e: &Entry) -> Vec<u8> {
    let (big, far) = (e.size >= FULL.into() || e.packed >= FULL.into(), e.at >= FULL.into());
    let mut extra = Vec::new();
    if big {
        extra.extend(e.size.to_le_bytes());
        extra.extend(e.packed.to_le_bytes());
    }
    if far {
        extra.extend(e.at.to_le_bytes());
    }
    let mut h = 0x0201_4b50u32.to_le_bytes().to_vec();
    h.extend(45u16.to_le_bytes());
    head(&mut h, e, big);
    h.extend(if extra.is_empty() { 0 } else { extra.len() as u16 + 4 }.to_le_bytes());
    h.extend([0; 10]);
    h.extend(if far { FULL } else { e.at as u32 }.to_le_bytes());
    h.extend(e.name.as_bytes());
    if !extra.is_empty() {
        h.extend(1u16.to_le_bytes());
        h.extend((extra.len() as u16).to_le_bytes());
        h.extend(extra);
    }
    h
}

/// Packs one file at the end of the archive. Errors from the file itself come back as Ok(None), with the archive put back as it was.
fn pack(out: &mut File, from: &Path, name: String, size: u64, p: &Progress) -> io::Result<Option<Entry>> {
    let at = out.stream_position()?;
    let Ok(mut src) = File::open(from) else { return Ok(None) };
    let big = size >= 0xF000_0000;
    let mut e = Entry { name, time: dos_time(from), crc: 0, packed: 0, size: 0, at };
    out.write_all(&local(&e, big))?;
    let start = out.stream_position()?;
    let (mut zip, mut crc, mut buf) = (DeflateEncoder::new(BufWriter::with_capacity(1 << 18, &mut *out), Compression::fast()), Crc::new(), vec![0; 1 << 18]);
    loop {
        if p.stop.load(Relaxed) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        match src.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                crc.update(&buf[..n]);
                zip.write_all(&buf[..n])?;
                e.size += n as u64;
                p.done.fetch_add(n as u64, Relaxed);
            }
            Err(_) => {
                drop(zip);
                out.set_len(at)?;
                out.seek(SeekFrom::Start(at))?;
                return Ok(None);
            }
        }
    }
    zip.finish()?.flush()?;
    let end = out.stream_position()?;
    e.packed = end - start;
    e.crc = crc.sum();
    if !big && e.size.max(e.packed) >= FULL.into() {
        return Err(io::Error::other("a file grew too large while it was copied"));
    }
    out.seek(SeekFrom::Start(at))?;
    out.write_all(&local(&e, big))?;
    out.seek(SeekFrom::Start(end))?;
    Ok(Some(e))
}

fn finish(out: &mut File, list: &[Entry]) -> io::Result<()> {
    let at = out.stream_position()?;
    let mut w = BufWriter::new(&mut *out);
    for e in list {
        w.write_all(&central(e))?;
    }
    w.flush()?;
    drop(w);
    let (end, n) = (out.stream_position()?, list.len() as u64);
    let size = end - at;
    let mut t = Vec::new();
    if n >= 0xFFFF || end >= FULL.into() {
        t.extend(0x0606_4b50u32.to_le_bytes());
        t.extend(44u64.to_le_bytes());
        t.extend([45, 0, 45, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        for v in [n, n, size, at] {
            t.extend(v.to_le_bytes());
        }
        t.extend(0x0706_4b50u32.to_le_bytes());
        t.extend(0u32.to_le_bytes());
        t.extend(end.to_le_bytes());
        t.extend(1u32.to_le_bytes());
    }
    let count = n.min(0xFFFF) as u16;
    t.extend(0x0605_4b50u32.to_le_bytes());
    t.extend([0; 4]);
    t.extend(count.to_le_bytes());
    t.extend(count.to_le_bytes());
    for v in [size, at] {
        t.extend((v.min(FULL.into()) as u32).to_le_bytes());
    }
    t.extend([0; 2]);
    out.write_all(&t)?;
    out.sync_all()
}

/// Writes "<world> <stamp>.zip" into `to`. Servers keep the Nether and the End in folders beside the world; those come along.
pub fn make(world: &Path, to: &Path, stamp: &str, p: &Progress) -> io::Result<Done> {
    let name = world.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "world".into());
    let folders: Vec<(String, PathBuf)> = [name.clone(), format!("{name}_nether"), format!("{name}_the_end")].into_iter().map(|n| (n.clone(), world.with_file_name(n))).filter(|(_, d)| d.is_dir()).collect();
    let whole = fs::canonicalize(to)?;
    if folders.iter().filter_map(|(_, d)| fs::canonicalize(d).ok()).any(|d| whole.starts_with(d)) {
        return Err(io::Error::other("that folder is inside the world. Choose another one"));
    }
    let mut list = Vec::new();
    for (n, d) in &folders {
        files(d, n, &mut list);
    }
    if list.is_empty() {
        return Err(io::Error::other("the world has no files"));
    }
    p.done.store(0, Relaxed);
    p.total.store(list.iter().map(|f| f.2).sum(), Relaxed);
    let stamp: String = stamp.chars().filter(|c| c.is_ascii_digit() || " -".contains(*c)).collect();
    let free = |n: &str| (1..).map(|i| to.join(if i == 1 { format!("{n}.zip") } else { format!("{n} ({i}).zip") })).find(|f| !f.exists()).unwrap();
    let path = free(format!("{name} {stamp}").trim());
    let part = path.with_extension("zip.part");
    let write = || -> io::Result<(usize, Vec<String>)> {
        let (mut out, mut done, mut missed) = (File::create(&part)?, Vec::new(), Vec::new());
        for (rel, from, size) in list {
            match pack(&mut out, &from, rel.clone(), size, p)? {
                Some(e) => done.push(e),
                None => missed.push(rel),
            }
        }
        finish(&mut out, &done)?;
        Ok((done.len(), missed))
    };
    let r = write().and_then(|r| fs::rename(&part, &path).map(|()| r));
    if r.is_err() {
        let _ = fs::remove_file(&part);
    }
    r.map(|(files, missed)| Done { size: fs::metadata(&path).map_or(0, |m| m.len()), path, files, missed })
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::read::DeflateDecoder;

    fn root(tag: &str) -> PathBuf {
        let r = std::env::temp_dir().join(format!("mcwv-backup-{tag}-{}", std::process::id()));
        for (f, b) in [("srv/world/level.dat", vec![1; 10]), ("srv/world/session.lock", vec![2; 3]), ("srv/world/region/r.0.0.mca", (0..300_000u64).map(|i| (i * i >> 7) as u8).collect()), ("srv/world/poi/r.0.0.mca", vec![0; 5000]), ("srv/world_nether/DIM-1/a.mca", vec![7; 9]), ("srv/other/level.dat", vec![1])] {
            let p = r.join(f);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, b).unwrap();
        }
        fs::create_dir_all(r.join("out")).unwrap();
        r
    }
    /// Reads the archive back by its own directory: name -> contents.
    fn read(z: &[u8]) -> Vec<(String, Vec<u8>)> {
        let (n2, n4) = (|i: usize| u16::from_le_bytes([z[i], z[i + 1]]) as usize, |i: usize| u32::from_le_bytes([z[i], z[i + 1], z[i + 2], z[i + 3]]) as usize);
        let end = z.len() - 22;
        let (mut out, mut at) = (Vec::new(), n4(end + 16));
        for _ in 0..n2(end + 10) {
            let (len, from) = (n2(at + 28), n4(at + 42));
            let (start, mut b) = (from + 30 + n2(from + 26) + n2(from + 28), Vec::new());
            DeflateDecoder::new(&z[start..start + n4(at + 20)]).read_to_end(&mut b).unwrap();
            let mut c = Crc::new();
            c.update(&b);
            assert_eq!((c.sum() as usize, b.len()), (n4(at + 16), n4(at + 24)));
            assert_eq!(&z[from + 14..from + 26], &z[at + 16..at + 28]);
            out.push((String::from_utf8(z[at + 46..at + 46 + len].to_vec()).unwrap(), b));
            at += 46 + len + n2(at + 30);
        }
        out.sort();
        out
    }

    #[test]
    fn a_backup_holds_the_whole_world_and_its_side_dimensions() {
        let r = root("whole");
        let (w, out, p) = (r.join("srv/world"), r.join("out"), Progress::default());
        let d = make(&w, &out, "2027-01-02 03-04/..", &p).unwrap();
        assert_eq!(d.path, out.join("world 2027-01-02 03-04.zip"));
        let got = read(&fs::read(&d.path).unwrap());
        assert_eq!(got.iter().map(|g| g.0.as_str()).collect::<Vec<_>>(), ["world/level.dat", "world/poi/r.0.0.mca", "world/region/r.0.0.mca", "world_nether/DIM-1/a.mca"]);
        assert_eq!(got[2].1, fs::read(w.join("region/r.0.0.mca")).unwrap());
        assert_eq!((d.files, d.missed.len(), p.done.load(Relaxed)), (4, 0, p.total.load(Relaxed)));
        assert_eq!(make(&w, &out, "2027-01-02 03-04", &p).unwrap().path, out.join("world 2027-01-02 03-04 (2).zip")); // never over an older one
        assert!(make(&w, &w.join("region"), "1", &p).is_err());
        p.stop.store(true, Relaxed);
        assert!(make(&w, &out, "3", &p).is_err());
        assert_eq!(fs::read_dir(&out).unwrap().count(), 2); // nothing half-finished stays
        fs::remove_dir_all(r).unwrap();
    }

    #[test]
    fn large_files_and_late_ones_use_the_wide_fields() {
        let e = Entry { name: "a".into(), time: (0, 33), crc: 1, packed: 5 << 30, size: 6 << 30, at: 7 << 30 };
        let c = central(&e);
        assert_eq!(&c[20..28], &[255; 8]);
        assert_eq!(c[30], 28);
        assert_eq!(&c[42..46], &[255; 4]);
        assert_eq!(c[51..75], [(6u64 << 30).to_le_bytes(), (5u64 << 30).to_le_bytes(), (7u64 << 30).to_le_bytes()].concat()[..]);
        assert_eq!(local(&e, true).len(), 30 + 1 + 20);
    }
}
