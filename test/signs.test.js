// Sign text in every form saves have used:  node test/signs.test.js
const C = require('./core.js'); let n = 0;
const is = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, '\n got', JSON.stringify(a), '\n want', JSON.stringify(b)); process.exit(1); } };
const t = (s) => C.textRuns(s).map((r) => r.t).join('');
is(t('Hello [1]'), 'Hello [1]', 'plain'); is(t('[Shop]'), '[Shop]', 'plain with brackets'); is(t('"Quoted"'), 'Quoted', '1.8 string'); is(t('null'), '', '1.8 null'); is(t('""'), '', 'empty'); is(t(undefined), '', 'missing'); is(t('42'), '42', 'number');
is(C.textRuns('{"text":"A","color":"red","extra":[{"text":"B","bold":true},"C"]}'), [{ t: 'A', c: '#ff5555' }, { t: 'B', c: '#ff5555', b: 1 }, { t: 'C', c: '#ff5555' }], 'component styles inherit');
is(C.textRuns('§4Old§lbold§rplain'), [{ t: 'Old', c: '#aa0000' }, { t: 'bold', c: '#aa0000', b: 1 }, { t: 'plain' }], 'section codes');
is(C.textRuns({ text: 'New', color: '#12abef' }), [{ t: 'New', c: '#12abef' }], '1.21.5 component'); is(t(['a', { '': 'b' }, { text: 'c' }]), 'abc', '1.21.5 mixed list');
const wall = C.stateId('oak_wall_sign', { facing: 'west' }), be = { x: 10, y: 64, z: 20, Text1: 'Hi' }, f = C.signFaces(wall, be);
is([f.length, f[0].nx, +f[0].nz.toFixed(6), f[0].color, f[0].glow], [1, -1, 0, 0, false], 'old wall sign has one side, facing west'); is(f[0].x > 10.85 && f[0].x < 10.9, true, 'text sits on the board');
const two = { x: 0, y: 0, z: 0, front_text: { messages: ['"a"', '""', '""', '""'], color: 'red' }, back_text: { messages: ['"b"', '""', '""', '""'], has_glowing_text: 1 } };
is(C.signFaces(C.stateId('oak_sign', { rotation: '0' }), two).map((s) => [Math.round(s.nz), s.color, s.glow]), [[1, 0xff0000, false], [-1, 0, true]], 'both sides'); is(C.signFaces(wall, two).length, 1, 'the back of a wall sign is hidden'); is(C.signFaces(C.stateId('oak_wall_hanging_sign', { facing: 'north' }), two).length, 2, 'wall hanging signs have two sides'); is(C.signFaces(C.stateId('oak_sign', { rotation: '0' }), { x: 0, y: 0, z: 0, Text1: '""' }).length, 0, 'blank signs are skipped');
console.log(`signs passed (${n} checks)`);
