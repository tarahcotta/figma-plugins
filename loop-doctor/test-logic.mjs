// Unit tests for src/logic.ts. Run: node plugins/figma/loop-doctor/test-logic.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const out = await build({ entryPoints: [join(here, 'src/logic.ts')], bundle: true, format: 'esm', write: false, platform: 'node' });
const L = await import('data:text/javascript,' + encodeURIComponent(out.outputFiles[0].text));
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'ok   ' : 'FAIL ') + m + (ok ? '' : `\n     got ${JSON.stringify(a)}\n     want ${JSON.stringify(b)}`)); if (!ok) fails++; };
const F = v => ({ type: 'FLOAT', value: v });
const tr = (...pairs) => ({ id: 'T', baseValue: F(0), keyframes: pairs.map(([t, v], i) => ({ id: 'k' + i, timelinePosition: t, value: typeof v === 'number' ? F(v) : v })) });
const X = { kind: 'prop', name: 'TRANSLATION_X' }, R = { kind: 'prop', name: 'ROTATION' }, O = { kind: 'prop', name: 'OPACITY' };
const vals = t => t.keyframes.map(k => [k.timelinePosition, Math.round(k.value.value * 1000) / 1000]);

// walking every kind of track
const walked = L.walkTracks({
  TRANSLATION_X: tr([0, 0]), fills: { 0: tr([0, 0]), 1: { properties: { p1: tr([0, 0]) } } },
  effects: { 0: { RADIUS: tr([0, 0]), properties: { p2: tr([0, 0]) } } },
});
eq(walked.map(w => L.pathKey(w.path)), ['TRANSLATION_X', 'fills[0]', 'fills[1].p1', 'effects[0].RADIUS', 'effects[0].p2'], 'walks props, paints, shader props and effects');
const replaced = L.setTrack({ effects: { 0: { RADIUS: tr([0, 1]) } } }, { kind: 'effect', index: 0, field: 'RADIUS' }, tr([0, 9]));
eq(replaced.effects[0].RADIUS.keyframes[0].value.value, 9, 'setTrack replaces a nested effect track');

// seams
eq(L.analyseSeam(tr([0, 0], [1, 100], [2, 0]), X, 2).ok, true, 'there and back is seamless');
eq(L.analyseSeam(tr([0, 0], [2, 100]), X, 2).ok, false, 'ending elsewhere is not');
eq(L.analyseSeam(tr([0.5, 0], [1.5, 100]), X, 2).ok, false, 'held values count: 0 at start, 100 held to the end');
eq(L.analyseSeam(tr([0, 0], [2, 0.2]), X, 2).ok, true, 'a 0.2 px difference is invisible');
eq(L.analyseSeam(tr([0, 1], [2, 0.99]), O, 2).ok, false, 'opacity 1 → 0.99 is caught');
const c = (r, g, b) => ({ type: 'COLOR', value: { r, g, b, a: 1 } });
eq(L.analyseSeam(tr([0, c(1, 0, 0)], [2, c(0, 0, 1)]), { kind: 'paint', collection: 'fills', index: 0 }, 2).ok, false, 'colour seam');
const late = L.analyseSeam(tr([0, 0], [2, 50], [4, 100]), X, 2);
eq([late.late, late.end.value], [1, 50], 'keyframes after the loop end: counted, end value interpolated');

// rotation
eq(L.analyseSeam(tr([0, 0], [20, 360]), R, 20).ok, true, 'one full turn loops');
eq(L.analyseSeam(tr([0, 0], [20, -720]), R, 20).ok, true, 'two turns clockwise loop');
const k = L.analyseSeam(tr([0, 0], [20, 60.000001669652114]), R, 20);
eq([k.ok, k.rotation.folds], [false, 6], 'kaleidoscope 60°: flagged as 6-fold, not seamless by default');
eq(L.analyseSeam(tr([0, 0], [20, 60.000001669652114]), R, 20, 60).ok, true, 'confirmed 60° symmetry makes it seamless');
eq(L.analyseSeam(tr([0, 0], [29, -180.00000500895632]), R, 29).rotation.folds, 2, 'half a turn counts as 2-fold (float noise from Figma)');
const Y = { kind: 'prop', name: 'TRANSLATION_X' };
const tile = L.analyseSeam(tr([0, 0], [8, -320]), Y, 8, 0, { w: 640, h: 296 });
eq([tile.ok, tile.shift.tiles], [false, 2], 'a 640 px star field moving 320 px is a 2-tile pattern');
eq(L.analyseSeam(tr([0, 0], [8, -320]), Y, 8, 320).ok, true, 'confirmed 320 px repeat makes it seamless');
eq(L.analyseSeam(tr([0, 0], [8, -333]), Y, 8, 0, { w: 640, h: 296 }).shift.tiles, null, '333 px is not a whole tile');
const ring = (o, r, sc) => [{ path: O, track: tr([0, o[0]], [29, o[1]]) }, { path: R, track: tr([0, r[0]], [29, r[1]]) }, { path: { kind: 'prop', name: 'SCALE_XY' }, track: tr([0, { type: 'VECTOR', value: { x: sc[0], y: sc[0] } }], [29, { type: 'VECTOR', value: { x: sc[1], y: sc[1] } }]) }];
const r1 = ring([0.95, 0.5], [-3.5, -66.5], [0.936, 0.1]), r6 = ring([0.63, 0.95], [-38.5, -3.5], [0.27, 0.936]);
eq([L.handsOff(r6, r1, 29), L.handsOff(r1, r6, 29)], [true, false], 'hand-off: ring 06 ends where ring 01 starts');
eq(L.handsOff(r6, r1.slice(0, 2), 29), false, 'hand-off needs the same tracks');
eq(L.analyseSeam(tr([0, 0], [20, 120]), R, 20, 60).ok, true, '120° on a 60° symmetric layer loops');
const odd = L.analyseSeam(tr([0, 0], [10, 350]), R, 10);
eq([odd.ok, odd.rotation.folds, odd.rotation.nearestTurns], [false, null, 1], '350°: not symmetric, nearest is one turn');

// fixes
eq(vals(L.closeLoop(tr([0, 0], [2, 100]), 2)), [[0, 0], [2, 0]], 'close loop edits a keyframe at the end');
eq(vals(L.closeLoop(tr([0, 0], [1, 100]), 2)), [[0, 0], [1, 100], [2, 0]], 'close loop adds a keyframe at the end');
eq(L.closeLoop(tr([0, 0], [2, 100]), 2).keyframes.map(k => k.id), ['k0', 'k1'], 'keyframe ids are kept');
eq(vals(L.trimmed(tr([0, 0], [2, 50], [4, 100]), 3)), [[0, 0], [2, 50], [3, 75]], 'trim drops late keyframes and keeps the cut value');
eq(vals(L.snapRotation(tr([0, 0], [5, 175], [10, 350]), 10, 360)), [[0, 0], [5, 180], [10, 360]], 'snap stretches evenly to a full turn');
eq(vals(L.snapRotation(tr([0, 30], [10, -300]), 10, -360)), [[0, 30], [10, -330]], 'snap keeps a non-zero start');
eq(vals(L.retimeTrack(tr([0, 0], [15, 1], [30, 0]), 29 / 30)), [[0, 0], [14.5, 1], [29, 0]], 'retime 30 → 29 s');

// frame, length, export
const S = L.DEFAULT_SETTINGS;
eq([L.durationIssue(30, S), L.durationIssue(29.5, S), L.durationIssue(72, S)], [true, false, true], 'exactly 30 s is flagged, under 30 passes');
eq(L.exportWidthIssue(240, 3840), { maxWidth: 2400, scale: 16 }, '240 px card can\'t reach 3840 (10× cap)');
eq(L.exportWidthIssue(1080, 2160), null, '1080 frame exports at 2160');
eq(L.formatValue(F(60.000001669652114), R), '60°', 'rotation formatting');
eq(L.formatValue(c(1, 0.5, 0)), '#FF8000', 'colour formatting');
const issue = (check, severity) => ({ key: check, check, severity, frameId: 'f', nodeIds: [], title: check, detail: 'd', fixes: [] });
eq(L.sortIssues([issue('clip', 'error'), issue('seam', 'info'), issue('seam', 'error'), issue('duration', 'error')]).map(i => i.check + ':' + i.severity),
  ['duration:error', 'seam:error', 'seam:info', 'clip:error'], 'sorted by group, then severity');
eq(L.reportText('Riff', []), 'Riff: no problems found.', 'report with nothing found');
eq(L.reportText('Riff', [issue('duration', 'error')]).split('\n'), ['Riff: 1 problem', '', 'Length', '- [Breaks the loop] duration. d'], 'report lines');
console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
