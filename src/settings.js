// ---------- keys the user can change ----------
// [what, label, key, a second key that works as long as it has no other job]
const ACTIONS = [
  ['forward', 'Forward', 'KeyW', 'ArrowUp'], ['back', 'Back', 'KeyS', 'ArrowDown'], ['left', 'Left', 'KeyA', 'ArrowLeft'], ['right', 'Right', 'KeyD', 'ArrowRight'], ['up', 'Up', 'KeyE', 'Space'], ['down', 'Down', 'KeyQ', 'KeyC'], ['fast', 'Faster', 'ShiftLeft'],
  ['map', '3D or map', 'KeyM'], ['measure', 'Measure', 'KeyR'], ['bookmark', 'Bookmark this place', 'KeyB'], ['panel', 'Show or hide inspector', 'KeyI'], ['walk', 'Walk around', 'KeyG'], ['film', 'Make a video', 'KeyV'], ['zoomin', 'Zoom in', 'Equal', 'NumpadAdd'], ['zoomout', 'Zoom out', 'Minus', 'NumpadSubtract'],
];
const MOVES = new Set(['forward', 'back', 'left', 'right', 'up', 'down', 'fast']);
/** Keys the browser, Windows or the page itself needs. */
const TAKEN_KEYS = /^(Escape|Tab|Enter|NumpadEnter|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|ContextMenu|Control\w+|Alt\w+|Meta\w+|F\d+|)$/;
const KEY_NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Shift', Equal: '+', Minus: '−', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', Backspace: 'Backspace', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<' };
class KeyMap {
  /** saved: { action: key } as from saved(). Anything that makes no sense is ignored. */
  constructor(saved) { this.reset(); if (!saved || typeof saved !== 'object') return; const all = ACTIONS.map(([a]) => saved[a] || this.main.get(a)); if (all.every((k) => typeof k === 'string' && !TAKEN_KEYS.test(k)) && new Set(all).size === all.length) ACTIONS.forEach(([a], i) => this.main.set(a, all[i])); }
  reset() { this.main = new Map(ACTIONS.map(([a, , k]) => [a, k])); }
  /** Both Shift keys count as one. */
  static of(code) { return code === 'ShiftRight' ? 'ShiftLeft' : code; }
  action(code) { const k = KeyMap.of(code); for (const [a, m] of this.main) if (m === k) return a; const s = ACTIONS.find((a) => a[3] === k); return s ? s[0] : null; }
  /** Gives an action a key. Another action that had it gets the old key instead, so none is left without one. Returns that action, or false when the key cannot be used. */
  set(action, code) { const k = KeyMap.of(code), was = this.main.get(action); if (TAKEN_KEYS.test(k)) return false; const other = [...this.main].find(([a, m]) => m === k && a !== action); this.main.set(action, k); if (!other) return null; this.main.set(other[0], was); return other[0]; }
  get changed() { return ACTIONS.some(([a, , k]) => this.main.get(a) !== k); }
  saved() { return Object.fromEntries(ACTIONS.filter(([a, , k]) => this.main.get(a) !== k).map(([a]) => [a, this.main.get(a)])); }
  /** What is printed on the key. layout: letters of the user's own keyboard, if the browser knows them. */
  name(action, layout) { const k = this.main.get(action), print = /^(Key|Digit|Bracket|Semicolon|Quote|Backquote|Backslash|Comma|Period|Slash|Intl|Equal|Minus)/.test(k) && layout && layout.get(k); return print ? { '=': '+', '-': '−' }[print] || print.toUpperCase() : KEY_NAMES[k] || k.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '); }
}

// ---------- how the camera moves ----------
// Sliders: [usual, least, most]. The rest are switches: turn (dragging turns the camera like in the game, instead of pulling the world along), flip, follow (fly where you look) and glide.
const CAMERA_SLIDERS = { look: [100, 20, 300], wheel: [100, 20, 500], fov: [70, 40, 110] }, CAMERA_SWITCHES = ['turn', 'flip', 'follow', 'glide'];
/** saved: as stored earlier. Anything that makes no sense becomes the usual value. */
const cameraSettings = (saved) => { const s = saved && typeof saved === 'object' ? saved : {}, o = {}; for (const [k, [usual, min, max]] of Object.entries(CAMERA_SLIDERS)) o[k] = s[k] >= min && s[k] <= max ? +s[k] : usual; for (const k of CAMERA_SWITCHES) o[k] = s[k] === true; return o; };
/** New [yaw, pitch] after dragging by dx, dy pixels. */
const dragLook = (yaw, pitch, dx, dy, c) => { const k = 0.0042 * (c.look / 100) * (c.turn ? -1 : 1); return [yaw - dx * k, Math.max(-1.55, Math.min(1.55, pitch - dy * k * (c.flip ? -1 : 1)))]; };
/** Speed along x, y and z for the held keys: f forward, r right, u up, each -1 to 1. */
const flySpeed = (yaw, pitch, f, r, u, v, c) => { const s = Math.sin(yaw), q = Math.cos(yaw), flat = c.follow ? Math.cos(pitch) : 1; return [(-s * f * flat - q * r) * v, (u - (c.follow ? Math.sin(pitch) * f : 0)) * v, (q * f * flat - s * r) * v]; };
/** Lets the speed follow what is wanted a little later, so flying starts and stops softly. */
const glideTo = (now, want, dt) => { const k = 1 - Math.exp(-dt * 5), o = now.map((v, i) => v + (want[i] - v) * k); return want.some(Boolean) || o.some((v) => Math.abs(v) > 0.05) ? o : [0, 0, 0]; };

// ---------- the Settings tab: camera, keys and updates ----------
function startSettings(A) {
  const { $, el, toast, inApp, api, store } = A, K = new KeyMap(store.get('mcwv-keys', null)); let layout = null, waiting = null;
  const label = (a) => ACTIONS.find((x) => x[0] === a)[1], name = (a) => K.name(a, layout);
  if (navigator.keyboard && navigator.keyboard.getLayoutMap) navigator.keyboard.getLayoutMap().then((m) => { layout = m; draw(); }, () => {});

  // ---- keys ----
  const buttons = new Map(ACTIONS.map(([a, t]) => { const b = el('button', { className: 'key', on: { click: () => listen(waiting === a ? null : a) } }); $(MOVES.has(a) ? 'keysMove' : 'keysDo').append(el('div', { className: 'bind' }, el('span', { textContent: t }), b)); return [a, b]; }));
  function draw() {
    for (const [a, b] of buttons) { b.textContent = waiting === a ? 'Press a key' : name(a); b.setAttribute('aria-label', waiting === a ? `Press the new key for ${label(a)}` : `${label(a)}: ${name(a)}. Change`); b.classList.toggle('on', waiting === a); }
    for (const b of document.querySelectorAll('[data-act]')) b.dataset.key = name(b.dataset.act); $('keysReset').hidden = !K.changed; A.keysChanged();
  }
  function listen(a) { waiting = a; draw(); }
  const say = (t) => { $('keysMsg').textContent = t || 'Click a key to change it. The arrow keys, Space and C also work for flying unless you give them another job.'; };
  addEventListener('keydown', (e) => {
    if (!waiting) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (e.code === 'Escape') { say(); return listen(null); } const a = waiting, other = K.set(a, e.code);
    if (other === false) return say('That key is needed by Windows or the viewer itself. Press another one, or Esc to cancel.'); store.set('mcwv-keys', K.saved()); listen(null); say(other ? `${label(a)} is now ${name(a)}. ${label(other)} used that key, so it moved to ${name(other)}.` : `${label(a)} is now ${name(a)}.`);
  }, true);
  addEventListener('pointerdown', (e) => { if (waiting && !e.target.closest('.key')) listen(null); }, true);
  addEventListener('blur', () => { if (waiting) listen(null); });
  $('keysReset').onclick = () => { K.reset(); store.set('mcwv-keys', K.saved()); say('All keys are back to how they were.'); listen(null); };

  // ---- fly speed: the slider gives fine steps when slow and large ones when fast ----
  const NORMAL = 22, toSpeed = (v) => 4 * 75 ** (v / 100), toSlider = (s) => Math.round((Math.log(s / 4) / Math.log(75)) * 100); let speed = store.get('mcwv-speed', NORMAL); if (!(speed >= 4 && speed <= 300)) speed = NORMAL;
  const speedUI = () => { $('speed').value = toSlider(speed); $('oSpeed').textContent = `${Math.round(speed)} blocks/s`; $('speed').style.setProperty('--p', $('speed').value + '%'); cameraUI(); };
  $('speed').oninput = (e) => { speed = toSlider(NORMAL) === +e.target.value ? NORMAL : toSpeed(+e.target.value); store.set('mcwv-speed', speed); speedUI(); };

  // ---- camera ----
  let C = cameraSettings(store.get('mcwv-camera', null)); const SHOW = { look: '%', wheel: '%', fov: '°' };
  function cameraUI() {
    for (const [k, [, min, max]] of Object.entries(CAMERA_SLIDERS)) { const e = $('cam-' + k); e.min = min; e.max = max; e.value = C[k]; e.style.setProperty('--p', ((C[k] - min) / (max - min)) * 100 + '%'); $('oCam-' + k).textContent = C[k] + SHOW[k]; }
    for (const k of CAMERA_SWITCHES) if (k !== 'turn') $('cam-' + k).checked = C[k]; for (const b of $('camDrag').children) b.setAttribute('aria-pressed', (b.dataset.turn === 'yes') === C.turn);
    $('camReset').hidden = speed === NORMAL && JSON.stringify(C) === JSON.stringify(cameraSettings(null)); A.cam.fov = C.fov; A.touch();
  }
  const setCam = (k, v) => { C = cameraSettings({ ...C, [k]: v }); store.set('mcwv-camera', C); cameraUI(); };
  for (const k in CAMERA_SLIDERS) $('cam-' + k).oninput = (e) => setCam(k, +e.target.value); for (const k of CAMERA_SWITCHES) if (k !== 'turn') $('cam-' + k).onchange = (e) => setCam(k, e.target.checked);
  $('camDrag').onclick = (e) => { const b = e.target.closest('button'); if (b) setCam('turn', b.dataset.turn === 'yes'); }; $('camReset').onclick = () => { C = cameraSettings(null); store.set('mcwv-camera', C); speed = NORMAL; store.set('mcwv-speed', speed); speedUI(); };

  // ---- updates, in the Windows app only ----
  let found = null, auto = store.get('mcwv-updates', true) !== false, version = '';
  const status = (t) => { $('upMsg').textContent = (version ? `You have version ${version}. ` : '') + (t || ''); };
  const plain = (t) => t.replace(/\r/g, '').replace(/^#+ */gm, '').replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*[*-] +/gm, '• ').trim();
  function offer() { $('upTitle').textContent = `Version ${found.version} is available`; $('upText').textContent = `You have ${version}. Updating downloads ${(found.size / 1048576).toFixed(1)} MB and restarts the app. Your worlds and settings stay as they are.`; $('upNotes').textContent = plain(found.notes || ''); $('upMore').hidden = !found.notes; $('update').hidden = false; }
  async function check(byHand) {
    if (byHand) { $('upCheck').disabled = true; status('Looking for a newer one…'); }
    try { const r = await api('update'); found = r.version ? r : null; status(found ? `Version ${found.version} is available.` : 'It is the newest one.'); if (found && (byHand || store.get('mcwv-skip', '') !== found.version)) offer(); } catch (e) { status(byHand ? e.message : ''); } finally { $('upCheck').disabled = false; }
  }
  $('upNot').onclick = () => { $('update').hidden = true; }; $('upSkip').onclick = () => { store.set('mcwv-skip', found.version); $('update').hidden = true; status(`Version ${found.version} is skipped.`); };
  $('upGo').onclick = async () => { for (const b of ['upGo', 'upNot', 'upSkip']) $(b).disabled = true; $('upText').textContent = 'Downloading. The app restarts by itself in a moment.'; try { await api('update/install'); } catch (e) { $('upText').textContent = e.message; for (const b of ['upGo', 'upNot', 'upSkip']) $(b).disabled = false; } };
  $('upCheck').onclick = () => check(true); $('upAuto').checked = auto; $('upAuto').onchange = (e) => { auto = e.target.checked; store.set('mcwv-updates', auto); };
  if (inApp) api('about').then((r) => { version = r.version; $('updates').hidden = false; $('msBlend').hidden = !r.blender; status(); if (auto) check(false); }).catch(() => {});

  say(); speedUI(); setTimeout(draw);
  return { K, name, get speed() { return speed; }, get camera() { return C; }, get waiting() { return waiting; } };
}
