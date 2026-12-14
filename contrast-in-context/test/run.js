// Run with: node test/run.js   (no dependencies)
// 1) WCAG math and sampling logic from ui.html's core block.
// 2) Renders the widget tree with a mocked figma.widget, in every state.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const dir = path.join(__dirname, '..');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ' + name); };

const html = fs.readFileSync(path.join(dir, 'ui.html'), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const C = {}; vm.createContext(C); vm.runInContext(core + ';this.api={ratio,isLarge,evaluate,histogram,dilatedMask,floor2,hex,over};', C);
const { ratio, isLarge, evaluate, histogram, dilatedMask, floor2 } = C.api;
const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });

test('black on white is 21:1', () => assert.strictEqual(floor2(ratio(rgb('#000000'), rgb('#ffffff'))), 21));
test('#767676 on white just passes AA (4.54)', () => assert.strictEqual(floor2(ratio(rgb('#767676'), rgb('#ffffff'))), 4.54));
test('#777777 on white fails AA (4.47, truncated not rounded)', () => assert.strictEqual(floor2(ratio(rgb('#777777'), rgb('#ffffff'))), 4.47));
test('State-Complete text-on-accent on bg-accent (Light) passes AA at 6.28', () =>
  assert.strictEqual(floor2(ratio(rgb('#ffffff'), rgb('#4f46e5'))), 6.28));
test('large text: 24px regular, 18.66px bold; not 18px bold or 20px semibold', () => {
  assert.ok(isLarge(24, 400)); assert.ok(isLarge(18.66, 700));
  assert.ok(!isLarge(18, 700)); assert.ok(!isLarge(20, 600));
});

function hist(colors) { // [[hex, count]]
  const m = new Map(); colors.forEach(([h, n], i) => m.set(i, { color: rgb(h), count: n })); return m;
}
const white = { ...rgb('#ffffff'), a: 1 };

test('solid background reports method "solid"', () => {
  const r = evaluate([{ color: white, size: 14, weight: 400 }], hist([['#4f46e5', 1]]), 'aa');
  assert.strictEqual(r.method, 'solid'); assert.ok(r.pass); assert.strictEqual(r.need, 4.5);
});
test('gradient: worst stop decides, fail share is reported', () => {
  // white text over a light-to-dark ramp: 30% of the area is too light
  const r = evaluate([{ color: white, size: 14, weight: 400 }],
    hist([['#e0e7ff', 300], ['#818cf8', 200], ['#4f46e5', 500]]), 'aa');
  assert.ok(!r.pass); assert.strictEqual(r.method, 'sampled');
  assert.strictEqual(r.bgHex, '#e0e7ff');
  assert.ok(Math.abs(r.failShare - 0.5) < 1e-9, 'e0e7ff and 818cf8 both fail with white: ' + r.failShare);
});
test('specks under 0.5% do not decide the verdict but still count in the share', () => {
  const r = evaluate([{ color: white, size: 14, weight: 400 }], hist([['#18181b', 999], ['#ffffff', 1]]), 'aa');
  assert.ok(r.pass); assert.ok(r.failShare > 0); assert.strictEqual(r.absoluteMin, 1);
});
test('semi-transparent text is blended over each background pixel', () => {
  const half = { ...rgb('#000000'), a: 0.5 };
  const r = evaluate([{ color: half, size: 14, weight: 400 }], hist([['#ffffff', 1]]), 'aa');
  assert.strictEqual(r.fgHex, '#808080'); assert.ok(r.worst < 4.5 && r.worst > 3.9);
});
test('AAA target uses 7:1 for normal text', () => {
  const r = evaluate([{ color: { ...rgb('#52525b'), a: 1 }, size: 14, weight: 400 }], hist([['#ffffff', 1]]), 'aaa');
  assert.strictEqual(r.need, 7); assert.ok(r.pass, String(r.worst));
});
test('mixed segments: the smallest failing run decides', () => {
  const r = evaluate([{ color: { ...rgb('#71717a'), a: 1 }, size: 32, weight: 700 }, { color: { ...rgb('#71717a'), a: 1 }, size: 12, weight: 400 }],
    hist([['#eeeef0', 1]]), 'aa');
  assert.ok(!r.pass); assert.strictEqual(r.need, 4.5);
});
test('mask: glyph pixels and a 1px ring are excluded from sampling', () => {
  const w = 5, h = 3, alpha = new Uint8Array(w * h); alpha[1 * w + 2] = 255; // one glyph pixel in the middle
  const m = dilatedMask(alpha, w, h);
  assert.strictEqual([...m].filter(Boolean).length, 9);
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  const hm = histogram(px, m, { r: 1, g: 1, b: 1 });
  assert.strictEqual([...hm.values()][0].count, 6);
});

// ---- widget render smoke test ----
function renderWith(state) {
  let Component;
  const nodes = [];
  const figma = {
    mixed: Symbol('mixed'),
    widget: {
      AutoLayout: 'AutoLayout', Text: 'Text',
      h: (type, props, ...children) => { const n = { type, props: props || {}, children: children.flat() }; nodes.push(n); return n; },
      useSyncedState: (k, d) => [k in state ? state[k] : d, () => {}],
      usePropertyMenu: () => {}, useWidgetNodeId: () => '1:1',
      register: (c) => { Component = c; },
    },
  };
  const ctx = { figma, __html__: '', console }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'code.js'), 'utf8'), ctx);
  const tree = Component();
  const texts = nodes.filter((n) => n.type === 'Text').map((n) => n.children.join(''));
  nodes.filter((n) => n.type === 'Text').forEach((n) => n.children.forEach((c) => assert.strictEqual(typeof c, 'string', 'Text children must be strings')));
  return { tree, texts };
}
test('widget renders the empty state', () => assert.ok(renderWith({}).texts.includes('Check nearby text')));
test('widget renders "no text nearby"', () => assert.ok(renderWith({ results: [] }).texts.some((t) => t.startsWith('No text within'))));
test('widget renders results rows', () => {
  const rows = [
    { id: 'a', label: 'Hero title', status: 'fail', worst: 2.1, best: 8.3, need: 3, large: true, failShare: 0.42, colors: 312, samples: 18234, fgHex: '#ffffff', bgHex: '#e0e7ff', method: 'sampled' },
    { id: 'b', label: 'Sticky', status: 'pass', worst: 15.2, best: 15.2, need: 4.5, large: false, failShare: 0, colors: 1, samples: 1, fgHex: '#18181b', bgHex: '#fef3c7', method: 'solid' },
    { id: 'c', label: 'Gradient text', status: 'unmeasurable', reason: 'The text uses a linear fill.' },
  ];
  const { texts } = renderWith({ results: rows, checkedAt: 'Dec 14, 2026, 1:40 PM' });
  assert.ok(texts.includes('1 fail') && texts.includes('1 pass') && texts.includes('1 can’t measure'));
  assert.ok(texts.some((t) => t.includes('sampled 18,234 px')));
  assert.ok(texts.some((t) => t.includes('Fails AA behind 42% of the text')));
  assert.ok(texts.includes('2.10:1'));
});
console.log('\n' + passed + ' tests passed');
