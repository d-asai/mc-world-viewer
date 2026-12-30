//! Finds Minecraft worlds on this computer and lists the files that belong to each one.
//! Everything here only reads.
use std::{
    collections::{hash_map::DefaultHasher, HashSet},
    fs,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

#[derive(Clone, Debug)]
pub struct World {
    pub id: String,
    pub dir: PathBuf,
    pub source: String,
    /// Milliseconds since 1970, from level.dat.
    pub modified: u64,
}

pub struct Listed {
    pub rel: String,
    pub path: PathBuf,
    pub size: u64,
}

fn name_of(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

fn dirs(p: &Path) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = fs::read_dir(p).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
    v.sort();
    v
}

fn world(dir: &Path, source: &str) -> Option<World> {
    let dir = PathBuf::from(dir.to_string_lossy().replace('/', "\\")); // one spelling per folder
    let meta = fs::metadata(dir.join("level.dat")).ok().filter(|m| m.is_file())?;
    let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    let mut h = DefaultHasher::new();
    dir.to_string_lossy().to_lowercase().hash(&mut h);
    Some(World { id: format!("{:016x}", h.finish()), dir, source: source.into(), modified })
}

/// Game folders of the usual launchers, with a name to show for each.
fn game_dirs() -> Vec<(String, PathBuf)> {
    let var = |k: &str| std::env::var_os(k).map(PathBuf::from);
    let mut out = Vec::new();
    if let Some(a) = var("APPDATA") {
        out.push(("Minecraft Launcher".into(), a.join(".minecraft")));
        for (label, at) in [("Prism", "PrismLauncher/instances"), ("PolyMC", "PolyMC/instances")] {
            for d in dirs(&a.join(at)) {
                for g in ["minecraft", ".minecraft"] {
                    out.push((format!("{label}: {}", name_of(&d)), d.join(g)));
                }
            }
        }
        for (label, at) in [("Modrinth", "ModrinthApp/profiles"), ("Modrinth", "com.modrinth.theseus/profiles"), ("ATLauncher", "ATLauncher/instances"), ("Technic", ".technic/modpacks")] {
            out.extend(dirs(&a.join(at)).into_iter().map(|d| (format!("{label}: {}", name_of(&d)), d)));
        }
        out.extend(dirs(&a.join("gdlauncher_carbon/data/instances")).into_iter().map(|d| (format!("GDLauncher: {}", name_of(&d)), d.join("instance"))));
    }
    if let Some(u) = var("USERPROFILE") {
        out.extend(dirs(&u.join("curseforge/minecraft/Instances")).into_iter().map(|d| (format!("CurseForge: {}", name_of(&d)), d)));
    }
    if let Some(l) = var("LOCALAPPDATA") {
        out.extend(dirs(&l.join(".ftba/instances")).into_iter().map(|d| (format!("FTB: {}", name_of(&d)), d)));
    }
    out
}

/// Servers keep the Nether and End in sibling folders, which open together with the main world.
fn is_side_dimension(d: &Path) -> bool {
    let n = name_of(d);
    ["_nether", "_the_end"].iter().any(|s| n.strip_suffix(s).is_some_and(|main| d.with_file_name(main).join("level.dat").is_file()))
}

/// The game, modpack or server a world belongs to: the nearest folder above it with a telling name.
fn origin(d: &Path) -> String {
    const PLAIN: [&str; 12] = ["saves", "minecraft", ".minecraft", "config", "yosbr", "world", "worlds", "world_nether", "world_the_end", "backup", "backups", "instance"];
    d.ancestors().skip(1).map(name_of).find(|n| !n.is_empty() && !PLAIN.contains(&n.to_lowercase().as_str())).unwrap_or_default()
}

/// Worlds inside a folder the user picked: the folder itself, a saves folder, a server, or anything above those.
pub fn inside(root: &Path) -> Vec<PathBuf> {
    const SKIP: [&str; 12] = ["assets", "libraries", "versions", "mods", "logs", "cache", "journeymap", "node_modules", "region", "playerdata", "$RECYCLE.BIN", "System Volume Information"];
    let (mut found, mut queue, mut seen) = (Vec::new(), vec![(root.to_path_buf(), 0)], 0);
    while let Some((d, depth)) = queue.pop() {
        seen += 1;
        if d.join("level.dat").is_file() {
            found.push(d);
        } else if depth < 7 && seen < 20_000 {
            queue.extend(dirs(&d).into_iter().filter(|c| !SKIP.contains(&name_of(c).as_str())).map(|c| (c, depth + 1)));
        }
    }
    found.retain(|d| !is_side_dimension(d));
    found.sort();
    found
}

/// Every world from the known launchers and the given folders, newest first.
pub fn find(known: &[PathBuf]) -> Vec<World> {
    let mut out: Vec<World> = game_dirs().iter().flat_map(|(label, g)| dirs(&g.join("saves")).into_iter().filter_map(move |d| world(&d, label))).collect();
    out.extend(known.iter().filter(|d| !is_side_dimension(d)).filter_map(|d| world(d, &origin(d))));
    let mut ids = HashSet::new();
    out.retain(|w| ids.insert(w.id.clone()));
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out
}

pub fn walk(dir: &Path, rel: &str, keep: &dyn Fn(&str) -> bool, out: &mut Vec<Listed>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let (Ok(kind), name) = (e.file_type(), e.file_name().to_string_lossy().into_owned()) else { continue };
        let rel = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        if kind.is_dir() {
            if name != "poi" {
                walk(&e.path(), &rel, keep, out);
            }
        } else if kind.is_file() && keep(&rel) && out.len() < 400_000 {
            if let Ok(m) = e.metadata() {
                out.push(Listed { rel, path: e.path(), size: m.len() });
            }
        }
    }
}

/// All files of a folder, for old saves that have no level.dat.
pub fn everything(dir: &Path) -> Vec<Listed> {
    let mut out = Vec::new();
    walk(dir, &name_of(dir), &|_| true, &mut out);
    out
}

/// A world's own files, plus what mods and server plugins keep beside it: other dimensions, waypoints, homes and pictures.
pub fn files(w: &World) -> Vec<Listed> {
    let (mut out, name) = (Vec::new(), name_of(&w.dir));
    let Some(parent) = w.dir.parent() else {
        walk(&w.dir, "", &|_| true, &mut out);
        return out;
    };
    let in_saves = name_of(parent) == "saves" && parent.parent().is_some();
    let (base, prefix) = if in_saves { (parent.parent().unwrap(), "saves/") } else { (parent, "") };
    for n in [name.clone(), format!("{name}_nether"), format!("{name}_the_end")] {
        walk(&parent.join(&n), &format!("{prefix}{n}"), &|_| true, &mut out);
    }
    let mut beside = |at: &str, keep: &dyn Fn(&str) -> bool| walk(&base.join(at), at, keep, &mut out);
    beside("journeymap/data", &|r| r.contains("/waypoints/"));
    beside("xaero/minimap", &|r| r.ends_with(".txt"));
    beside("XaeroWaypoints", &|r| r.ends_with(".txt"));
    beside("plugins/Images", &|r| r == "plugins/Images/images.db");
    beside("plugins/GWarp", &|r| r == "plugins/GWarp/Homes.data");
    beside("plugins/Essentials/userdata", &|r| r.ends_with(".yml"));
    beside("plugins/Essentials/warps", &|r| r.ends_with(".yml"));
    if let Ok(m) = fs::metadata(base.join("usercache.json")) {
        out.push(Listed { rel: "usercache.json".into(), path: base.join("usercache.json"), size: m.len() });
    }
    out
}

pub fn display_name(w: &World) -> String {
    name_of(&w.dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tree(tag: &str, files: &[&str]) -> PathBuf {
        let root = std::env::temp_dir().join(format!("mcwv-test-{tag}-{}", std::process::id()));
        for f in files {
            let p = root.join(f);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, b"x").unwrap();
        }
        root
    }
    fn rels(w: &World) -> Vec<String> {
        let mut v: Vec<String> = files(w).into_iter().map(|f| f.rel).collect();
        v.sort();
        v
    }

    #[test]
    fn server_worlds_open_together_with_their_plugins() {
        let r = tree("server", &["world/level.dat", "world/region/r.0.0.mca", "world/poi/r.0.0.mca", "world_nether/level.dat", "world_nether/DIM-1/region/r.0.0.mca", "world_the_end/level.dat", "plugins/Images/images.db", "plugins/Images/cat.png", "plugins/GWarp/Homes.data", "plugins/Essentials/userdata/a.yml", "plugins/Secret/keys.yml", "usercache.json", "server.properties"]);
        let all: Vec<PathBuf> = ["world", "world_nether", "world_the_end"].iter().map(|d| r.join(d)).collect();
        let found = find(&[inside(&r), all].concat()); // added by hand and found by the search: still one entry
        let mine: Vec<&World> = found.iter().filter(|w| w.dir.starts_with(&r)).collect();
        assert_eq!(mine.len(), 1);
        assert_eq!(mine[0].source, name_of(&r));
        assert_eq!(rels(mine[0]), ["plugins/Essentials/userdata/a.yml", "plugins/GWarp/Homes.data", "plugins/Images/images.db", "usercache.json", "world/level.dat", "world/region/r.0.0.mca", "world_nether/DIM-1/region/r.0.0.mca", "world_nether/level.dat", "world_the_end/level.dat"]);
        fs::remove_dir_all(r).unwrap();
    }

    #[test]
    fn a_save_brings_its_waypoints_but_not_its_neighbours() {
        let r = tree("client", &["saves/One/level.dat", "saves/Two/level.dat", "journeymap/data/sp/One/waypoints/WaypointData.dat", "journeymap/data/sp/One/DIM0/cache/r.0.0.mca", "xaero/minimap/One/dim%0/mw.txt", "options.txt"]);
        assert_eq!(inside(&r).len(), 2);
        assert_eq!(inside(&r.join("saves/One")), [r.join("saves/One")]);
        let w = world(&r.join("saves/One"), "x").unwrap();
        assert_eq!(origin(Path::new("D:/Packs/My Pack/minecraft/config/yosbr/saves/One")), "My Pack");
        assert_eq!(rels(&w), ["journeymap/data/sp/One/waypoints/WaypointData.dat", "saves/One/level.dat", "xaero/minimap/One/dim%0/mw.txt"]);
        fs::remove_dir_all(r).unwrap();
    }
}
