//! Finds the game's own .jar and the mods that go with a world, so blocks can look the way they do in the game.
//! Everything here only reads.
use crate::worlds::{Listed, World};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
};

/// "1.20.1" as numbers that compare the right way. Snapshots count as the version they lead to, but only when they are asked for by name.
pub fn number(v: &str) -> Option<[u32; 3]> {
    let mut out = [0; 3];
    for (i, p) in v.split(['-', ' ']).next()?.split('.').enumerate() {
        *out.get_mut(i)? = p.parse().ok()?;
    }
    (out[0] > 0).then_some(out)
}

fn children(d: &Path) -> Vec<PathBuf> {
    fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).collect()
}
fn name(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Client jars under one launcher folder, with the version each belongs to.
fn jars_in(root: &Path, out: &mut Vec<(String, PathBuf)>) {
    for at in ["versions", "Install/versions", "meta/versions"] {
        for d in children(&root.join(at)) {
            let n = name(&d);
            out.push((n.clone(), d.join(format!("{n}.jar"))));
        }
    }
    for (at, file) in [("libraries/com/mojang/minecraft", "minecraft-{}-client.jar"), ("libraries/net/minecraft/client", "client-{}.jar")] {
        for d in children(&root.join(at)) {
            let n = name(&d);
            let f = d.join(file.replace("{}", &n));
            out.push((n, f));
        }
    }
}

/// Folders that may belong to a launcher: the usual places, and everything a few steps above a known world.
fn launchers(worlds: &[PathBuf]) -> Vec<PathBuf> {
    let var = |k: &str| std::env::var_os(k).map(PathBuf::from);
    let mut out = Vec::new();
    if let Some(a) = var("APPDATA") {
        out.extend([".minecraft", "PrismLauncher", "PolyMC", "ModrinthApp", "com.modrinth.theseus", "ATLauncher", ".technic", "gdlauncher_carbon/data"].map(|d| a.join(d)));
    }
    if let Some(u) = var("USERPROFILE") {
        out.push(u.join("curseforge/minecraft"));
    }
    out.extend(worlds.iter().flat_map(|w| w.ancestors().skip(1).take(6)).map(Path::to_path_buf));
    let mut seen = HashSet::new();
    out.retain(|d| seen.insert(d.to_string_lossy().to_lowercase()));
    out
}

/// The jar that suits a version best: the same one, else the closest newer one, else the newest there is.
/// Jars from before 1.13 are laid out differently, so worlds older than that borrow from the first version after it.
pub fn choose(want: &str, jars: Vec<(String, PathBuf)>) -> Option<(String, PathBuf)> {
    let first = [1, 13, 0];
    let usable = |p: &Path| fs::metadata(p).is_ok_and(|m| m.is_file() && m.len() > 4_000_000);
    let target = number(want).unwrap_or([1, 12, 2]);
    let plain = |v: &str| !v.contains("snapshot") && !v.contains("-pre") && !v.contains("-rc") && !v.contains("loader");
    if target >= first || number(want).is_none() {
        let same = |v: &str| v == want || v.strip_prefix(want).is_some_and(|r| r.starts_with('-') && plain(v));
        if let Some(j) = jars.iter().find(|(v, p)| !want.is_empty() && same(v) && usable(p)) {
            return Some(j.clone());
        }
    }
    let mut all: Vec<([u32; 3], &(String, PathBuf))> = jars.iter().filter(|(v, _)| plain(v)).filter_map(|j| Some((number(&j.0)?, j))).filter(|(n, _)| *n >= first).collect();
    all.sort_by_key(|(n, _)| *n);
    let newer = all.iter().filter(|(n, _)| *n >= target);
    let older = all.iter().rev().filter(|(n, _)| *n < target);
    newer.chain(older).find(|(_, j)| usable(&j.1)).map(|(_, j)| (*j).clone())
}

pub fn game_jar(want: &str, worlds: &[PathBuf]) -> Option<(String, PathBuf)> {
    let mut jars = Vec::new();
    for d in launchers(worlds) {
        jars_in(&d, &mut jars);
    }
    choose(want, jars)
}

/// The mods beside a world (in its game or server folder), and block looks a pack adds through KubeJS.
pub fn mods(w: &World) -> Vec<Listed> {
    let Some(base) = w.dir.ancestors().skip(1).take(3).find(|d| d.join("mods").is_dir()) else { return Vec::new() };
    let mut out: Vec<Listed> = children(&base.join("mods")).into_iter().filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("jar"))).filter_map(|p| Some(Listed { rel: format!("mods/{}", name(&p)), size: fs::metadata(&p).ok()?.len(), path: p })).collect();
    // 1.12 and older keep some mods in a folder named after the version.
    for d in children(&base.join("mods")).into_iter().filter(|d| d.is_dir() && number(&name(d)).is_some()) {
        out.extend(children(&d).into_iter().filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("jar"))).filter_map(|p| Some(Listed { rel: format!("mods/{}/{}", name(&d), name(&p)), size: fs::metadata(&p).ok()?.len(), path: p })));
    }
    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    crate::worlds::walk(&base.join("kubejs/assets"), "kubejs/assets", &|r| r.ends_with(".json") || r.ends_with(".png"), &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_closest_game_version_is_chosen() {
        let r = std::env::temp_dir().join(format!("mcwv-test-jars-{}", std::process::id()));
        for v in ["1.12.2", "1.16.5", "1.20.1", "1.21.1", "26.3", "26.3-snapshot-5", "fabric-loader-0.16-1.19"] {
            fs::create_dir_all(r.join("versions").join(v)).unwrap();
            fs::File::create(r.join("versions").join(v).join(format!("{v}.jar"))).unwrap().set_len(5_000_000).unwrap();
        }
        let pick = |v: &str| {
            let mut j = Vec::new();
            jars_in(&r, &mut j);
            choose(v, j).map(|j| j.0)
        };
        assert_eq!(pick("1.20.1").as_deref(), Some("1.20.1"));
        assert_eq!(pick("1.19.2").as_deref(), Some("1.20.1"));
        assert_eq!(pick("1.12.2").as_deref(), Some("1.16.5"));
        assert_eq!(pick("").as_deref(), Some("1.16.5"));
        assert_eq!(pick("26.3-snapshot-5").as_deref(), Some("26.3-snapshot-5"));
        assert_eq!(pick("26.4").as_deref(), Some("26.3"));
        assert!(number("1.21.10") > number("1.21.9") && number("26.1") > number("1.21.11"));
        fs::remove_dir_all(r).unwrap();
    }
}
