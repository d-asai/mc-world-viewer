//! MC World Viewer as a Windows app: a window showing the bundled page, plus the few things a page cannot do itself
//! (find worlds, read them from disk, ask Mojang for names and GitHub for a newer version, start Blender). Nothing listens on the network and world files are never written.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod blender;
mod net;
mod players;
mod search;
mod textures;
mod update;
mod worlds;

use percent_encoding::percent_decode_str;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::PathBuf,
    sync::{atomic::Ordering::Relaxed, mpsc, Arc, Mutex},
    thread,
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop, EventLoopBuilder, EventLoopProxy},
    platform::windows::{IconExtWindows, WindowExtWindows},
    window::{Icon, Theme, WindowBuilder},
};
use worlds::{Listed, World};
use wry::{
    http::{Request, Response},
    raw_window_handle::{DisplayHandle, HandleError, HasDisplayHandle, HasWindowHandle, RawWindowHandle, Win32WindowHandle, WindowHandle},
    NewWindowResponse, RequestAsyncResponder, WebContext, WebViewBuilder,
};

const PAGE: &[u8] = include_bytes!("../../MC World Viewer.html");
type Reply = Response<Vec<u8>>;

/// Parent for the folder dialog, so it opens on top of the window.
struct Parent(isize);
impl HasWindowHandle for Parent {
    fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
        let h = Win32WindowHandle::new(self.0.try_into().map_err(|_| HandleError::Unavailable)?);
        // SAFETY: the window lives until the process exits.
        Ok(unsafe { WindowHandle::borrow_raw(RawWindowHandle::Win32(h)) })
    }
}
impl HasDisplayHandle for Parent {
    fn display_handle(&self) -> Result<DisplayHandle<'_>, HandleError> {
        Ok(DisplayHandle::windows())
    }
}

#[derive(Default)]
struct State {
    /// Folders the user added, kept in settings.json.
    folders: Vec<PathBuf>,
    /// Worlds the last search of all drives found, and the ones the user hid.
    found: Vec<PathBuf>,
    hidden: HashSet<String>,
    /// Worlds inside each added folder, looked up once per run.
    inside: HashMap<PathBuf, Vec<PathBuf>>,
    worlds: HashMap<String, World>,
    /// Files the page may read, by listing number and path. Nothing outside these can be requested.
    open: HashMap<String, HashMap<String, PathBuf>>,
    players: HashMap<String, Value>,
    /// The model being handed to Blender, and how many there were.
    model: Option<PathBuf>,
    models: usize,
    /// The update the user was shown.
    update: Option<update::Release>,
}

struct App {
    data: PathBuf,
    window: isize,
    state: Mutex<State>,
    search: search::Progress,
    /// Closes the window.
    close: Mutex<EventLoopProxy<()>>,
}

fn reply(status: u16, kind: &str, body: Vec<u8>) -> Reply {
    Response::builder().status(status).header("content-type", kind).header("cache-control", "no-store").body(body).unwrap()
}
fn ok(v: Value) -> Reply {
    reply(200, "application/json", v.to_string().into_bytes())
}
fn fail(status: u16, why: &str) -> Reply {
    reply(status, "application/json", json!({ "error": why }).to_string().into_bytes())
}

impl App {
    fn load(data: PathBuf, window: isize, close: EventLoopProxy<()>) -> Self {
        let saved: Value = fs::read(data.join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let texts = |k: &str| saved[k].as_array().into_iter().flatten().filter_map(|f| f.as_str().map(String::from)).collect::<Vec<_>>();
        let paths = |k: &str| texts(k).into_iter().map(PathBuf::from).collect();
        let state = State { folders: paths("folders"), found: paths("found"), hidden: texts("hidden").into_iter().collect(), ..Default::default() };
        App { data, window, state: Mutex::new(state), search: Default::default(), close: Mutex::new(close) }
    }

    fn save(&self, s: &State) {
        let texts = |l: &[PathBuf]| l.iter().map(|f| f.to_string_lossy().into_owned()).collect::<Vec<_>>();
        let v = json!({ "folders": texts(&s.folders), "found": texts(&s.found), "hidden": s.hidden });
        let _ = fs::write(self.data.join("settings.json"), v.to_string());
    }

    /// Searches every drive. What was found last time stays listed until the new search is complete.
    fn search(&self) {
        self.search.on.store(true, Relaxed);
        search::run(&search::drives(), &[std::env::temp_dir(), self.data.clone()], &self.search);
        let mut s = self.state.lock().unwrap();
        s.found = self.search.found.lock().unwrap().clone();
        s.found.sort();
        self.save(&s);
        self.search.on.store(false, Relaxed);
    }

    fn list(&self) -> Reply {
        let on = self.search.on.load(Relaxed); // read first, so the last answer that says "on" is never the final list
        let (folders, mut known, hidden) = {
            let s = self.state.lock().unwrap();
            (s.folders.clone(), s.found.clone(), s.hidden.clone())
        };
        for f in folders {
            let seen = self.state.lock().unwrap().inside.get(&f).cloned();
            known.extend(seen.unwrap_or_else(|| {
                let v = worlds::inside(&f);
                self.state.lock().unwrap().inside.insert(f, v.clone());
                v
            }));
        }
        known.extend(self.search.found.lock().unwrap().iter().cloned());
        let found = worlds::find(&known);
        let out: Vec<Value> = found.iter().map(|w| json!({ "id": w.id, "name": worlds::display_name(w), "source": w.source, "modified": w.modified, "path": w.dir.to_string_lossy(), "icon": w.dir.join("icon.png").is_file(), "hidden": hidden.contains(&w.id) })).collect();
        self.state.lock().unwrap().worlds = found.into_iter().map(|w| (w.id.clone(), w)).collect();
        ok(json!({ "worlds": out, "searching": on, "checked": self.search.folders.load(Relaxed) }))
    }

    fn listing(&self, files: Vec<Listed>) -> Value {
        let mut s = self.state.lock().unwrap();
        let key = s.open.len().to_string();
        let entries: Vec<Value> = files.iter().map(|f| json!([f.rel, f.size])).collect();
        s.open.insert(key.clone(), files.into_iter().map(|f| (f.rel, f.path)).collect());
        json!({ "key": key, "entries": entries })
    }

    fn pick(&self) -> Reply {
        let Some(dir) = rfd::FileDialog::new().set_title("Choose a world, a saves folder or a server folder").set_parent(&Parent(self.window)).pick_folder() else { return ok(json!({ "cancelled": true })) };
        self.add(dir)
    }

    fn add(&self, dir: PathBuf) -> Reply {
        let found = worlds::inside(&dir);
        if found.is_empty() {
            return ok(self.listing(worlds::everything(&dir))); // perhaps a save from before level.dat existed
        }
        let mut s = self.state.lock().unwrap();
        s.inside.insert(dir.clone(), found.clone());
        if !s.folders.contains(&dir) {
            s.folders.push(dir);
            self.save(&s);
        }
        ok(json!({ "found": found.iter().map(|d| d.to_string_lossy()).collect::<Vec<_>>() }))
    }

    /// Hides a world from the list, or shows it again. The world itself is not touched.
    fn hide(&self, id: &str, hide: bool) -> Reply {
        let mut s = self.state.lock().unwrap();
        if hide {
            s.hidden.insert(id.into());
        } else {
            s.hidden.remove(id);
        }
        self.save(&s);
        ok(json!({}))
    }

    fn file(&self, rest: &str, query: &str) -> Reply {
        let (key, path) = rest.split_once('/').unwrap_or((rest, ""));
        let path = percent_decode_str(path).decode_utf8_lossy();
        let Some(p) = self.state.lock().unwrap().open.get(key).and_then(|m| m.get(path.as_ref())).cloned() else { return fail(404, "Unknown file") };
        let num = |k: &str| query.split('&').find_map(|q| q.strip_prefix(k)?.strip_prefix('=')?.parse::<u64>().ok());
        let read = || -> std::io::Result<Vec<u8>> {
            let mut f = fs::File::open(&p)?;
            f.seek(SeekFrom::Start(num("at").unwrap_or(0)))?;
            let mut out = Vec::new();
            f.take(num("n").unwrap_or(u64::MAX)).read_to_end(&mut out)?;
            Ok(out)
        };
        read().map_or_else(|e| fail(500, &e.to_string()), |b| reply(200, "application/octet-stream", b))
    }

    /// level.dat or icon.png of a listed world, for the start screen.
    fn part(&self, id: &str, name: &str, kind: &str) -> Reply {
        let dir = self.state.lock().unwrap().worlds.get(id).map(|w| w.dir.clone());
        dir.and_then(|d| fs::read(d.join(name)).ok()).map_or_else(|| fail(404, "Not found"), |b| reply(200, kind, b))
    }

    fn player(&self, id: &str) -> Reply {
        if id.len() != 32 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
            return fail(400, "Not a player ID");
        }
        if let Some(v) = self.state.lock().unwrap().players.get(id) {
            return ok(v.clone());
        }
        match players::look_up(id) {
            Ok(v) => {
                self.state.lock().unwrap().players.insert(id.into(), v.clone());
                ok(v)
            }
            Err(s) => fail(s, "Mojang did not answer"),
        }
    }

    /// The game's .jar and the mods for a world. query: v=<version of the world>
    fn textures(&self, id: &str, query: &str) -> Reply {
        let (w, known) = {
            let s = self.state.lock().unwrap();
            (s.worlds.get(id).cloned(), s.worlds.values().map(|w| w.dir.clone()).collect::<Vec<_>>())
        };
        let want = query.split('&').find_map(|q| q.strip_prefix("v=")).map(|v| percent_decode_str(v).decode_utf8_lossy().into_owned()).unwrap_or_default();
        let game = textures::game_jar(&want, &known);
        let mut files = w.as_ref().map(textures::mods).unwrap_or_default(); // a dropped .zip has no folder to look beside
        if let Some((_, p)) = &game {
            files.push(Listed { rel: "game.jar".into(), size: fs::metadata(p).map_or(0, |m| m.len()), path: p.clone() });
        }
        let mut v = self.listing(files);
        v["game"] = json!(game.map(|g| g.0));
        ok(v)
    }

    /// Takes a model in pieces and then starts Blender with it.
    fn blender(&self, step: &str, piece: &[u8]) -> Reply {
        let mut s = self.state.lock().unwrap();
        let done = match step {
            "new" => {
                s.models += 1;
                blender::new_file(&self.data.join("blender"), s.models).and_then(|p| {
                    fs::write(&p, piece)?;
                    s.model = Some(p);
                    Ok(())
                })
            }
            "more" => s.model.as_ref().map_or(Err(std::io::ErrorKind::NotFound.into()), |p| fs::OpenOptions::new().append(true).open(p)?.write_all(piece)),
            _ => s.model.take().map_or(Err(std::io::ErrorKind::NotFound.into()), |p| blender::open(&p)),
        };
        done.map_or_else(|e| fail(500, &format!("Blender could not be started: {e}")), |()| ok(json!({})))
    }

    fn look_for_update(&self) -> Reply {
        match update::look() {
            Ok(r) => {
                let v = r.as_ref().map_or(json!({}), |r| json!({ "version": r.version, "notes": r.notes, "size": r.size }));
                self.state.lock().unwrap().update = r;
                ok(v)
            }
            Err(e) => fail(502, &e),
        }
    }

    /// Installs the update the user was shown and said yes to.
    fn update(&self) -> Reply {
        let Some(r) = self.state.lock().unwrap().update.clone() else { return fail(404, "Look for updates first") };
        if let Err(e) = update::install(&r) {
            return fail(500, &e);
        }
        let _ = self.close.lock().unwrap().send_event(());
        ok(json!({}))
    }

    fn answer(&self, path: &str, query: &str, body: &[u8]) -> Reply {
        if path == "/" {
            return reply(200, "text/html; charset=utf-8", PAGE.to_vec());
        }
        let Some((op, rest)) = path.strip_prefix("/api/").map(|p| p.split_once('/').unwrap_or((p, ""))) else { return fail(404, "Not found") };
        match op {
            "worlds" => self.list(),
            "pick" => self.pick(),
            "about" => ok(json!({ "version": update::CURRENT, "blender": blender::find().is_some() })),
            "blender" => self.blender(rest, body),
            "update" if rest == "install" => self.update(),
            "update" => self.look_for_update(),
            "hide" => self.hide(rest, true),
            "show" => self.hide(rest, false),
            "file" => self.file(rest, query),
            "level" => self.part(rest, "level.dat", "application/octet-stream"),
            "seed" => self.part(rest, "data/minecraft/world_gen_settings.dat", "application/octet-stream"),
            "textures" => self.textures(rest, query),
            "icon" => self.part(rest, "icon.png", "image/png"),
            "player" => self.player(rest),
            "open" => {
                let w = self.state.lock().unwrap().worlds.get(rest).cloned();
                w.map_or_else(|| fail(404, "That world is no longer there"), |w| ok(self.listing(worlds::files(&w))))
            }
            _ => fail(404, "Not found"),
        }
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let data = std::env::var_os("MCWV_DATA").map(PathBuf::from).or_else(|| Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("MC World Viewer"))).ok_or("LOCALAPPDATA is not set")?;
    fs::create_dir_all(&data)?;
    let events: EventLoop<()> = EventLoopBuilder::with_user_event().build();
    let window = WindowBuilder::new().with_title("MC World Viewer").with_theme(Some(Theme::Dark)).with_inner_size(LogicalSize::new(1400.0, 880.0)).with_min_inner_size(LogicalSize::new(420.0, 480.0)).with_window_icon(Icon::from_resource(1, None).ok()).build(&events)?;
    let app = Arc::new(App::load(data.clone(), window.hwnd() as isize, events.create_proxy()));

    let searching = app.clone();
    thread::spawn(move || searching.search());
    thread::spawn(update::tidy);

    // File reads share a few threads. Anything that waits for a person or the internet gets its own.
    let (send, jobs) = mpsc::channel::<(Request<Vec<u8>>, RequestAsyncResponder)>();
    let jobs = Arc::new(Mutex::new(jobs));
    for _ in 0..8 {
        let (app, jobs) = (app.clone(), jobs.clone());
        thread::spawn(move || loop {
            let Ok((req, out)) = jobs.lock().unwrap().recv() else { return };
            out.respond(app.answer(req.uri().path(), req.uri().query().unwrap_or(""), req.body()));
        });
    }
    let mut context = WebContext::new(Some(data.join("webview")));
    let ours = |url: &str| ["http://mcwv.localhost/", "mcwv://localhost/", "blob:http://mcwv.localhost/", "about:blank"].iter().any(|p| url.starts_with(p));
    let _view = WebViewBuilder::new_with_web_context(&mut context)
        .with_asynchronous_custom_protocol("mcwv".into(), move |_, req, out| {
            let path = req.uri().path().to_string();
            if ["/api/pick", "/api/player/", "/api/update"].iter().any(|p| path.starts_with(p)) {
                let app = app.clone();
                thread::spawn(move || out.respond(app.answer(&path, "", &[])));
            } else {
                let _ = send.send((req, out));
            }
        })
        .with_background_color((13, 15, 18, 255))
        .with_navigation_handler(move |url| ours(&url))
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_url("mcwv://localhost/")
        .build(&window)?;
    events.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        let _keep = &window;
        if matches!(event, Event::UserEvent(()) | Event::WindowEvent { event: WindowEvent::CloseRequested, .. }) {
            *flow = ControlFlow::Exit;
        }
    });
}

fn main() {
    if let Err(e) = run() {
        rfd::MessageDialog::new().set_level(rfd::MessageLevel::Error).set_title("MC World Viewer").set_description(format!("The viewer could not start: {e}\n\nIt needs Microsoft Edge WebView2, which comes with Windows 11 and most copies of Windows 10.")).show();
    }
}
