// Keys and camera settings the user can change:  node test/settings.test.js
const { KeyMap, ACTIONS, cameraSettings, dragLook, flySpeed, glideTo } = require('./core.js'); let n = 0;
const is = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`); };
const k = new KeyMap(null); is([k.action('KeyW'), k.action('ArrowUp'), k.action('Space'), k.action('ShiftRight'), k.action('KeyP'), k.changed], ['forward', 'forward', 'up', 'fast', null, false], 'defaults');
is(k.set('forward', 'KeyZ'), null, 'free key'); is([k.action('KeyZ'), k.action('KeyW'), k.action('ArrowUp')], ['forward', null, 'forward'], 'old key is free, arrow still works');
is(k.set('up', 'KeyQ'), 'down', 'a used key swaps'); is([k.action('KeyQ'), k.action('KeyE')], ['up', 'down'], 'after the swap');
is(k.set('map', 'Space'), null, 'second keys can be taken'); is(k.action('Space'), 'map', 'and then do the new job');
is(['Escape', 'F5', 'ControlLeft', 'AltRight', 'Tab', ''].map((c) => k.set('fast', c)), [false, false, false, false, false, false], 'keys that are needed elsewhere'); is(k.set('fast', 'ShiftRight'), null, 'same key again');
is(new KeyMap(JSON.parse(JSON.stringify(k.saved()))).saved(), k.saved(), 'kept between visits'); is(k.saved(), { forward: 'KeyZ', up: 'KeyQ', down: 'KeyE', map: 'Space' }, 'only changes are kept');
for (const bad of [{ up: 'KeyW' }, { up: 5 }, { up: 'Escape' }, 'x', [1]]) is(new KeyMap(bad).changed, false, 'nonsense is ignored');
const az = new Map([['KeyW', 'z'], ['Semicolon', 'm'], ['Equal', '=']]), d = new KeyMap(); d.set('measure', 'Semicolon'); is([d.name('forward', az), d.name('measure', az), d.name('zoomin', az), d.name('fast', az), d.name('forward'), d.name('measure')], ['Z', 'M', '+', 'Shift', 'W', ';'], 'names on the keys');
k.reset(); is(k.changed, false, 'reset'); is(new Set(ACTIONS.flatMap((a) => a.slice(2))).size, ACTIONS.flatMap((a) => a.slice(2)).length, 'no key does two things');
// the camera. Pitch above 0 looks down, yaw 0 looks along +z with -x to the right
const c0 = cameraSettings(null), near = (a, b, m) => is(a.map((v) => +v.toFixed(3) + 0), b, m); is(c0, { look: 100, wheel: 100, fov: 70, turn: false, flip: false, follow: false, glide: false }, 'usual camera'); is(cameraSettings({ look: 999, fov: 'x', wheel: null, turn: 1, glide: true }), { ...c0, glide: true }, 'nonsense in the camera settings');
near(dragLook(0, 0, 100, 100, c0), [-0.42, -0.42], 'pulling the world'); near(dragLook(0, 0, 100, 100, { ...c0, turn: true }), [0.42, 0.42], 'turning like in the game'); near(dragLook(0, 0, 100, 100, { ...c0, flip: true, look: 50 }), [-0.21, 0.21], 'reversed and slower'); is(dragLook(0, 0, 0, -9999, c0)[1], 1.55, 'no looking over the top');
near(flySpeed(0, 1, 1, 0, 0, 10, c0), [0, 0, 10], 'level'); near(flySpeed(0, Math.PI / 6, 1, 0, 0, 10, { ...c0, follow: true }), [0, -5, 8.66], 'looking down goes down'); near(flySpeed(0, 1, 0, 1, 1, 10, { ...c0, follow: true }), [-10, 10, 0], 'sideways and up stay level');
let v = [0, 0, 0]; v = glideTo(v, [10, 0, 0], 0.1); is(v[0] > 3 && v[0] < 5, true, 'starts softly'); for (let i = 0; i < 60; i++) v = glideTo(v, [10, 0, 0], 0.05); near(v, [10, 0, 0], 'reaches full speed'); for (let i = 0; i < 40; i++) v = glideTo(v, [0, 0, 0], 0.05); is(v, [0, 0, 0], 'and stops');
console.log(`settings passed (${n} checks)`);
