# MC World Viewer

Explore Minecraft Java Edition worlds in 3D or on a map: pictures, signs, waypoints and player statistics included. World files are only ever read, and never leave the computer.

## Use it

**Windows app:** download `MC-World-Viewer.exe` from Releases and open it. It searches your hard drives and SSDs for Java Edition worlds each time it starts, including servers, modpacks and backups, and remembers what it found. "Hide" leaves a world out of the list without deleting it. "Add a folder" covers places the search skips: network drives, USB sticks, the temp folder and very old saves without a compressed `level.dat`. The app is not signed, so Windows may show an "unknown publisher" warning. It needs WebView2, which comes with Windows 11. Settings are kept in `%LOCALAPPDATA%\MC World Viewer`.

**In a browser:** open `MC World Viewer.html` in Chrome, Edge or Firefox. There is nothing to install.

- **Open:** a `.zip`, a world folder, or a whole `saves` or server folder. Drag and drop works too.
- **Versions:** pre-Classic and Classic `.dat`/`.mine`, Indev `.mclevel`, Infdev/Alpha chunk files, Beta `.mcr`, and every `.mca` layout from 1.2 through 26.4. Not supported: the "zone" files used only by the build Infdev 20100624, and Bedrock worlds.
- **Move:** WASD, E/Q up and down, Shift faster, drag to look, right-drag to pan, wheel to move forward, M for the map. Click a block to see its state, biome, chest contents or sign text.
- **Textures:** built-in colours by default. "Load .jar or pack" uses a client jar (1.13 or newer, works for older worlds too), with resource packs or mod jars on top. The choice is remembered.
- **Player names:** saves only store account IDs. The app fetches names and skins from Mojang when a world opens. In a browser, run `node serve.js` first and use the page it opens. Only the player IDs are sent, and "Show account names" turns it off.
- **Signs:** text is drawn on the boards within 64 blocks, with dye colours, glow and both sides. A loaded client jar also supplies Minecraft's own font.
- **Layout:** the view fills the window. The bar at the top switches worlds, dimensions and 3D or map. The inspector on the right (key `I`) shows the chunk and biome under the cursor, the layers, and lists of places, players, images and blocks. The pill at the bottom left shows the cursor's coordinates, with the zoom on the map and the distance in 3D.
- **Dropping files:** a world folder, a `region` folder, `.mca` files or a `.zip` open directly. The app can also open a `level.dat` dropped on its own when that world is in its list.
- **Pictures:** maps in item frames and paintings are drawn on their walls (paintings need a client jar, and the mod's jar for modded ones). Andavin's Images plugin keeps its pictures outside the world, in `plugins/Images/images.db`: the app finds it by itself. In a browser, open the whole server folder, or open the world and add that file in the Images tab. That tab lists where every plugin image, framed map and painting is, and the map marks them. The world is searched in the background after it opens; over 1.5 GB, older chunks are only searched when you press the button. Pictures from other mods are not read.
- **Statistics:** open the Players tab and press the chart button beside a name. Works with stats files from 1.7 on.
- **Waypoints:** JourneyMap, Xaero's Minimap, GWarp homes, Essentials homes and warps, plus each player's last death and respawn point. Mods and plugins keep these beside the save. The app finds them by itself. In a browser, open the whole game or server folder, or use "Add waypoint files" in the Places tab.
- **Slow view:** check "Graphics" in the World tab. It should name your graphics card. If it says "None", turn on graphics acceleration in the browser's System settings and restart the browser. On slow graphics the picture gets coarser while it moves and sharpens when it stops.

## Developing

The app in `app/` is a small Rust program that shows the same page in a window and reads the files for it. To build it, run `node build.js`, then `cargo build --release` in `app/`; the result is `app/target/release/mc-world-viewer.exe`. `cargo test` checks how worlds are found.

`fonts/` holds the Inter and JetBrains Mono fonts (SIL Open Font License, see `fonts/OFL.txt`), trimmed with `node tools/font.js`. `src/` holds the source and `node build.js` bundles it into the single page. `node test/signs.test.js` checks sign text, `node test/extras.test.js` checks pictures, waypoints and statistics. `node test/formats.test.js` encodes a known terrain in each save format and checks every one decodes back to it. `tools/gen_data.py` regenerates `src/data.js` (average colours, default states, biome tints) from a client jar.
