// Keys the user can change:  node test/settings.test.js
const { KeyMap, ACTIONS } = require('./core.js'); let n = 0;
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
console.log(`settings passed (${n} checks)`);
