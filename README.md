# MC World Viewer

Explore Minecraft Java Edition worlds in 3D or on a map: pictures, signs, waypoints and player statistics included. World files are only ever read, and never leave the computer.

## Use it

**Windows app:** download `MC-World-Viewer.exe` from Releases and open it. It lists the worlds of the Minecraft Launcher, Prism, PolyMC, CurseForge, Modrinth, ATLauncher, Technic, GDLauncher and FTB when they are in their usual places. "Add a folder" covers servers and anything stored elsewhere. The app is not signed, so Windows may show an "unknown publisher" warning. It needs WebView2, which comes with Windows 11. Settings are kept in `%LOCALAPPDATA%\MC World Viewer`.

**In a browser:** open `MC World Viewer.html` in Chrome, Edge or Firefox. There is nothing to install.

- **Open:** a `.zip`, a world folder, or a whole `saves` or server folder. Drag and drop works too.
- **Versions:** pre-Classic and Classic `.dat`/`.mine`, Indev `.mclevel`, Infdev/Alpha chunk files, Beta `.mcr`, and every `.mca` layout from 1.2 through 26.4. Not supported: the "zone" files used only by the build Infdev 20100624, and Bedrock worlds.
- **Move:** WASD, E/Q up and down, Shift faster, drag to look, right-drag to pan, wheel to move forward, M for the map. Click a block to see its state, biome, chest contents or sign text.
- **Textures:** built-in colours by default. "Load .jar or pack" uses a client jar (1.13 or newer, works for older worlds too), with resource packs or mod jars on top. The choice is remembered.
- **Player names:** saves only store account IDs. The app fetches names and skins from Mojang when a world opens. In a browser, run `node serve.js` first and use the page it opens. Only the player IDs are sent, and "Show account names" turns it off.
- **Signs:** text is drawn on the boards within 64 blocks, with dye colours, glow and both sides. A loaded client jar also supplies Minecraft's own font.
- **Pictures:** maps in item frames and paintings are drawn on their walls (paintings need a client jar, and the mod's jar for modded ones). Andavin's Images plugin keeps its pictures outside the world, in `plugins/Images/images.db`: the app finds it by itself. In a browser, open the whole server folder, or open the world and add that file in the Images tab. That tab lists where every plugin image, framed map and painting is, and the map marks them. The world is searched in the background after it opens; over 1.5 GB, older chunks are only searched when you press the button. Pictures from other mods are not read.
- **Statistics:** open the Players tab and press Statistics. Works with stats files from 1.7 on.
- **Waypoints:** JourneyMap, Xaero's Minimap, GWarp homes, Essentials homes and warps, plus each player's last death and respawn point. Mods and plugins keep these beside the save. The app finds them by itself. In a browser, open the whole game or server folder, or use "Add waypoint files" in the Places tab.
- **Slow view:** check "Graphics" in the World tab. It should name your graphics card. If it says "None", turn on graphics acceleration in the browser's System settings and restart the browser. On slow graphics the picture gets coarser while it moves and sharpens when it stops.

## Developing

The app in `app/` is a small Rust program that shows the same page in a window and reads the files for it. To build it, run `node build.js`, then `cargo build --release` in `app/`; the result is `app/target/release/mc-world-viewer.exe`. `cargo test` checks how worlds are found.

`src/` holds the source and `node build.js` bundles it into the single page. `node test/signs.test.js` checks sign text, `node test/extras.test.js` checks pictures, waypoints and statistics. `node test/formats.test.js` encodes a known terrain in each save format and checks every one decodes back to it. `tools/gen_data.py` regenerates `src/data.js` (average colours, default states, biome tints) from a client jar.
