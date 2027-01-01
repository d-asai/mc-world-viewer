# MC World Viewer

Explore Minecraft Java Edition worlds in 3D or on a map, without starting the game. Open a save, a server world or a backup, from the first versions to the newest, with or without mods. World files are only ever read, and never leave your computer.

![An island shown in 3D in MC World Viewer](docs/island.jpg)

- **Old and new versions:** worlds from pre-Classic to 26.4, including modpacks.
- **Finds your worlds:** the Windows app searches your drives for saves, servers and backups by itself.
- **Real textures:** uses the Minecraft and mod files you already have.
- **Search everything:** items in chests, blocks, mobs, structures, Nether portals, player inventories, and the text on signs and in books.
- **Watch it change:** what Minecraft saves shows up by itself while you play.
- **Walk around** with gravity and solid blocks, or film a flight as a video.
- **See the history:** compare a world with its backup, colour the map by where players spent their time, or turn your backups into a timelapse.
- **Take it with you:** save the map as an image, a build as a 3D model or schematic, or the whole map as a small website.

| Measure a build and export it | Search and see the results on the map |
|---|---|
| ![A cottage selected with the measuring tool](docs/measure.jpg) | ![Flowers found by the block search, marked on the map](docs/search.jpg) |

The pictures show the sample island that comes with the viewer, in its built-in colours.

## Use it

**Windows app:** download `MC-World-Viewer.exe` from [Releases](https://github.com/d-asai/mc-world-viewer/releases/latest) and open it. It searches your hard drives and SSDs for Java Edition worlds each time it starts, including servers, modpacks and backups, and remembers what it found. "Hide" leaves a world out of the list without deleting it. "Add a folder" covers places the search skips: network drives, USB sticks, the temp folder and very old saves without a compressed `level.dat`. The app is not signed, so Windows may show an "unknown publisher" warning. It needs WebView2, which comes with Windows 11. Settings are kept in `%LOCALAPPDATA%\MC World Viewer`.

**Updates:** when the app starts, it asks GitHub whether there is a newer version. If there is, it tells you, and you choose to update, wait or skip that version. Nothing is downloaded before you agree, and each download is checked against the checksum GitHub lists. The Settings tab turns this off. Versions before 1.3.0 cannot update themselves, so download a newer one by hand once.

**In a browser:** open `MC World Viewer.html` in Chrome, Edge or Firefox. There is nothing to install.

- **Open:** a `.zip`, a world folder, or a whole `saves` or server folder. Drag and drop works too.
- **Versions:** pre-Classic and Classic `.dat`/`.mine`, Indev `.mclevel`, Infdev/Alpha chunk files, Beta `.mcr`, and every `.mca` layout from 1.2 through 26.4. Not supported: the "zone" files used only by the build Infdev 20100624, and Bedrock worlds.
- **Move:** WASD, E/Q up and down, Shift faster, drag to look, right-drag to pan, wheel to move forward, M for the map. The same keys move the map. Every key can be changed in the Settings tab.
- **Camera:** the Settings tab has sliders for fly speed, look speed, scroll wheel speed and field of view. Dragging can pull the world along or turn the camera like in the game. Up and down can be reversed, forward can follow where you look, and flying can glide. Click a block to see its state, biome, chest contents or sign text.
- **Textures:** the app finds the Minecraft version a world was made with among your launchers' files, and the mods in that world's modpack, so blocks look like they do in the game. Nothing is downloaded. Mods that draw their blocks with code of their own, such as some pipes and machines, show a plain cube instead. "Load .jar or pack" in the Settings tab puts resource packs on top. In a browser, load a client jar (1.13 or newer) there first.
- **Player names:** saves only store account IDs. The app fetches names and skins from Mojang when a world opens. In a browser, run `node serve.js` first and use the page it opens. Only the player IDs are sent, and "Show account names" turns it off.
- **Signs:** text is drawn on the boards within 64 blocks, with dye colours, glow and both sides. A loaded client jar also supplies Minecraft's own font.
- **Layout:** the view fills the window. The bar at the top switches worlds, dimensions and 3D or map. The inspector on the right (key `I`) shows the chunk and biome under the cursor, the layers, and lists of places, players, images and blocks. The pill at the bottom left shows the cursor's coordinates, with the zoom on the map and the distance in 3D.
- **Dropping files:** a world folder, a `region` folder, `.mca` files or a `.zip` open directly. The app can also open a `level.dat` dropped on its own when that world is in its list.
- **Search:** the Search tab finds items (in chests, barrels, shulker boxes, item frames, on the ground and carried by players, by name or enchantment), blocks, mobs and pets, structures, and Nether portals with where each one leads. Results are marked in 3D and on the map. Mobs are where they were at the last save. Only structures in explored land are saved in a world, so only those can be listed. "Text" finds words on signs and in books, wherever they are kept.
- **Plan a portal:** under Search, Portals, click where your portal will stand. You get the spot for the other side, and a warning if an existing portal is closer and would take over the link.
- **Live view:** in the Windows app, changes appear a few seconds after the game saves them, which it does every few minutes and when you open its menu. A switch in the layers turns this off.
- **Walk:** press `G` to stand on the ground. You walk, jump, swim and climb as in the game, and the mouse looks around. `Esc` frees the mouse, and pressing it again goes back to flying.
- **Videos:** press `V`, fly to a few places and add each view. The viewer makes a smooth flight through them as an `.mp4`, up to 4K and 60 pictures per second. "Timelapse" in the World tab shows several copies of one world one after another, in 3D or on the map.
- **Slime chunks:** this layer marks the chunks where slimes spawn underground, worked out from the seed.
- **Heaviest chunks:** the World tab lists the chunks with the most mobs, dropped items, hoppers and other things that can slow a world down.
- **Backups:** "Back up now" in the World tab of the Windows app saves the world as a `.zip` in a folder you choose, with the Nether and the End. Files that are already there are never replaced. For a perfect copy, close the world in the game first.
- **Share the map:** the World tab can save the map as a small website with all dimensions, bookmarks and waypoints. Unzip it and open `index.html`, or put it on any web space. Where players are is only included if you switch it on.
- **Time spent:** this layer colours the map by how long players were near each chunk, which makes old bases stand out. The Places tab lists the busiest spots. Worlds from before 1.6 did not record it.
- **Players:** the bag button beside a name shows the inventory, armour, off hand, ender chest and items in mod slots. The chart button shows statistics, from stats files of 1.7 and later.
- **Measure and export:** press `R` and click two corners to get the distance, size and volume. From there, save the area as an image, as a 3D model with textures (`.glb`) or as a solid for 3D printing (`.stl`, 1 mm per block, no colours). It also saves schematics for WorldEdit (`.schem`) and Litematica (`.litematic`), with what is inside chests for worlds from 1.13 on, and lists the materials you need to build it. If Blender is installed, "Open in Blender" in the Windows app starts it with the model, its textures and daylight. When you import the `.glb` yourself, Blender shows it in grey at first: press `Z` there and choose Material Preview. The World tab saves the whole map as one image.
- **Compare:** in the World tab, pick a backup or another copy to see what was built, destroyed and replaced in between, in 3D and on the map. Growing plants, flowing water and similar changes are left out. This covers worlds in region files.
- **Worlds in use:** a world can be open here while the game saves it. Chunks that moved in the meantime are looked up again, and any that cannot be read are counted at the bottom left.
- **Bookmarks:** press `B` to name and keep the place you are at. Each world also opens where you left it. Both are stored in the viewer, not in the world.
- **World list:** copies and backups of one world are folded under the newest one, and the star pins a world to the top.
- **Pictures:** maps in item frames and paintings are drawn on their walls (paintings need a client jar, and the mod's jar for modded ones). Andavin's Images plugin keeps its pictures outside the world, in `plugins/Images/images.db`: the app finds it by itself. In a browser, open the whole server folder, or open the world and add that file in the Images tab. That tab lists where every plugin image, framed map and painting is, and the map marks them. The world is searched in the background after it opens; over 1.5 GB, older chunks are only searched when you press the button. Pictures from other mods are not read.
- **Waypoints:** JourneyMap, Xaero's Minimap, GWarp homes, Essentials homes and warps, plus each player's last death and respawn point. Mods and plugins keep these beside the save. The app finds them by itself. In a browser, open the whole game or server folder, or use "Add waypoint files" in the Places tab.
- **Slow view:** check "Graphics" in the World tab. It should name your graphics card. If it says "None", turn on graphics acceleration in the browser's System settings and restart the browser. On slow graphics the picture gets coarser while it moves and sharpens when it stops.

## Developing

The app in `app/` is a small Rust program that shows the same page in a window and reads the files for it. To build it, run `node build.js`, then `cargo build --release` in `app/`; the result is `app/target/release/mc-world-viewer.exe`. `cargo test` checks how worlds are found and backed up.

`fonts/` holds the Inter and JetBrains Mono fonts (SIL Open Font License, see `fonts/OFL.txt`), trimmed with `node tools/font.js`. `src/` holds the source and `node build.js` bundles it into the single page. `node test/signs.test.js` checks sign text, `node test/extras.test.js` checks pictures, waypoints and statistics, and `node test/tools.test.js` checks search, comparing and exports. `node test/settings.test.js` checks the changeable keys, and `node test/live.test.js` checks worlds that are saved while they are open. `node test/more.test.js` checks schematics, walking, slime chunks, portals, videos and the web map. `node test/formats.test.js` encodes a known terrain in each save format and checks every one decodes back to it. `tools/gen_data.py` regenerates `src/data.js` (average colours, default states, biome tints) from a client jar.

## License

The code is under the [MIT License](LICENSE). The Inter and JetBrains Mono fonts in `fonts/` are under the SIL Open Font License, see [`fonts/OFL.txt`](fonts/OFL.txt).

This is not an official Minecraft product. It is not approved by or associated with Mojang or Microsoft.
