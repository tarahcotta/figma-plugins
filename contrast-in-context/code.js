// Contrast in Context — a FigJam (and Figma) widget.
// Drop it next to text. "Check nearby text" finds every text layer, sticky and
// shape-with-text within the chosen distance and reports WCAG 2.x contrast,
// sampling the real pixels behind text on gradients and images.
//
// Plain JavaScript, no build step (same setup as the State-Complete plugins).
// figma.widget.h() stands in for JSX.

const { widget } = figma;
const { AutoLayout, Text, h, useSyncedState, usePropertyMenu, useWidgetNodeId } = widget;

// ---- State-Complete tokens (Light) ----
const T = {
  canvas: '#ffffff', surface: '#f7f7f8', subtle: '#eeeef0',
  borderSubtle: '#e1e1e5', borderDefault: '#71717a',
  text: '#18181b', text2: '#52525b',
  accent: '#4f46e5', onAccent: '#ffffff', accentSubtle: '#e0e7ff',
  danger: '#b91c1c', dangerSubtle: '#fee2e2',
  success: '#15803d', successSubtle: '#dcfce7',
  warning: '#92400e', warningSubtle: '#fef3c7',
  xs: 4, sm: 8, md: 12, lg: 16, xl: 24,
  rSm: 4, rMd: 8, rLg: 12,
  sans: 'Inter', mono: 'Roboto Mono',
};

const MAX_ROWS = 40;
const MAX_EXPORT_PX = 4096;   // longest side of any exported backdrop
const MAX_SCALE = 2;

// ---------------------------------------------------------------- helpers

function boxesIntersect(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
function distance(a, b) { // gap between two boxes, 0 if they overlap
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height));
  return Math.sqrt(dx * dx + dy * dy);
}
function visibleChain(node) {
  for (let n = node; n && n.type !== 'PAGE'; n = n.parent) {
    if ('visible' in n && n.visible === false) return false;
    if ('opacity' in n && n.opacity === 0) return false;
  }
  return true;
}
// Ancestors from the page down to the node: [outer section, …, node].
function ancestry(node) {
  const chain = [];
  for (let n = node; n && n.type !== 'PAGE'; n = n.parent) chain.unshift(n);
  return chain;
}
// The highest ancestor that isn't a section. FigJam boards keep most content in
// sections, which act as backgrounds, so we stop below them.
function renderRoot(node) {
  return ancestry(node).find((n) => n.type !== 'SECTION') || node;
}
function opacityChain(node, stopAt) { // product of opacities from node up to (not incl.) stopAt
  let o = 1;
  for (let n = node; n && n !== stopAt && n.type !== 'PAGE'; n = n.parent) if ('opacity' in n) o *= n.opacity;
  return o;
}
function weightFromStyle(style) {
  const s = String(style || '').toLowerCase().replace(/\s|-/g, '');
  if (/black|heavy/.test(s)) return 900;
  if (/extrabold|ultrabold/.test(s)) return 800;
  if (/semibold|demibold/.test(s)) return 600;
  if (/bold/.test(s)) return 700;
  if (/medium/.test(s)) return 500;
  if (/extralight|ultralight/.test(s)) return 200;
  if (/thin|hairline/.test(s)) return 100;
  if (/light/.test(s)) return 300;
  return 400;
}
const NORMAL_BLENDS = ['NORMAL', 'PASS_THROUGH'];

// Stack visible fills (bottom to top) into one color with alpha.
// Returns { color } or { reason } when the paint can't be measured.
function flattenPaints(paints, extraOpacity) {
  const visible = (paints || []).filter((p) => p.visible !== false && (p.opacity == null || p.opacity > 0));
  if (!visible.length) return { color: null };
  let acc = null; // {r,g,b,a}
  for (const p of visible) {
    if (p.type !== 'SOLID') return { reason: 'Uses a ' + p.type.replace('GRADIENT_', '').toLowerCase() + ' fill. WCAG 2.x has no defined way to measure gradient or image text.' };
    if (p.blendMode && !NORMAL_BLENDS.includes(p.blendMode)) return { reason: 'Uses the ' + p.blendMode.toLowerCase().replace('_', ' ') + ' blend mode, so its final color depends on the renderer.' };
    const a = p.opacity == null ? 1 : p.opacity;
    const c = { r: p.color.r, g: p.color.g, b: p.color.b, a };
    if (!acc) acc = c;
    else {
      const outA = c.a + acc.a * (1 - c.a);
      acc = {
        r: (c.r * c.a + acc.r * acc.a * (1 - c.a)) / outA,
        g: (c.g * c.a + acc.g * acc.a * (1 - c.a)) / outA,
        b: (c.b * c.a + acc.b * acc.a * (1 - c.a)) / outA,
        a: outA,
      };
    }
  }
  acc.a *= extraOpacity;
  return { color: acc };
}

// Text segments with their color, size and weight.
function segmentsOf(textLike, opacity) {
  let raw;
  if (typeof textLike.getStyledTextSegments === 'function') {
    raw = textLike.getStyledTextSegments(['fills', 'fontSize', 'fontName']);
  } else {
    raw = [{ fills: textLike.fills, fontSize: textLike.fontSize, fontName: textLike.fontName }];
  }
  const out = [];
  for (const s of raw) {
    if (s.fills === figma.mixed || s.fontSize === figma.mixed || s.fontName === figma.mixed) {
      return { reason: 'Mixed text styles that this check can’t split apart.' };
    }
    const f = flattenPaints(s.fills, opacity);
    if (f.reason) return { reason: 'The text ' + f.reason.charAt(0).toLowerCase() + f.reason.slice(1) };
    if (!f.color) continue; // invisible run
    out.push({ color: f.color, size: s.fontSize, weight: weightFromStyle(s.fontName && s.fontName.style) });
  }
  if (!out.length) return { reason: 'The text has no visible fill.' };
  return { segments: out };
}

function pageBackground() {
  const bgs = (figma.currentPage.backgrounds || []).filter((p) => p.visible !== false && p.type === 'SOLID');
  if (!bgs.length) return { r: 1, g: 1, b: 1 };
  const c = bgs[bgs.length - 1].color;
  return { r: c.r, g: c.g, b: c.b };
}

function scaleFor(box) {
  const longest = Math.max(box.width, box.height, 1);
  return Math.min(MAX_SCALE, MAX_EXPORT_PX / longest);
}

function labelOf(node) {
  const chars = node.type === 'TEXT' ? node.characters : (node.text && node.text.characters) || '';
  const oneLine = chars.replace(/\s+/g, ' ').trim();
  return oneLine.length > 40 ? oneLine.slice(0, 39) + '…' : oneLine;
}

// ---------------------------------------------------------------- scanning

async function findNearby(widgetId, radius) {
  const self = await figma.getNodeByIdAsync(widgetId);
  if (!self || !self.absoluteBoundingBox) return [];
  const wb = self.absoluteBoundingBox;
  const area = { x: wb.x - radius, y: wb.y - radius, width: wb.width + radius * 2, height: wb.height + radius * 2 };
  const found = figma.currentPage.findAllWithCriteria({ types: ['TEXT', 'STICKY', 'SHAPE_WITH_TEXT'] });
  return found
    .filter((n) => n.absoluteBoundingBox && boxesIntersect(n.absoluteBoundingBox, area))
    .filter((n) => labelOf(n).length > 0 && visibleChain(n))
    .map((n) => ({ node: n, d: distance(n.absoluteBoundingBox, wb) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_ROWS)
    .map((x) => x.node);
}

// Build one analysis job per text node, exporting each backdrop layer once.
async function buildJobs(nodes, target) {
  const images = {};   // key -> Uint8Array (PNG)
  const scales = {};   // key -> scale used
  const pageKids = figma.currentPage.children;

  async function exportOnce(node) {
    const key = 'n:' + node.id;
    if (!(key in images)) {
      const box = node.absoluteBoundingBox;
      const s = scaleFor(box);
      scales[key] = s;
      images[key] = await node.exportAsync({ format: 'PNG', useAbsoluteBounds: true, constraint: { type: 'SCALE', value: s } });
    }
    return key;
  }

  const jobs = [];
  for (const node of nodes) {
    const box = node.absoluteBoundingBox;
    const base = { id: node.id, label: labelOf(node), kind: node.type, target, box };
    try {
      if ('blendMode' in node && !NORMAL_BLENDS.includes(node.blendMode)) {
        jobs.push(Object.assign(base, { unmeasurable: 'The layer uses a blend mode, so its final color depends on the renderer.' }));
        continue;
      }

      if (node.type === 'STICKY' || node.type === 'SHAPE_WITH_TEXT') {
        // FigJam objects: text sits directly on the object's own fill.
        const seg = segmentsOf(node.text, 1);
        if (seg.reason) { jobs.push(Object.assign(base, { unmeasurable: seg.reason })); continue; }
        const fill = flattenPaints(node.fills, 1);
        if (fill.reason) { jobs.push(Object.assign(base, { unmeasurable: 'The shape ' + fill.reason.charAt(0).toLowerCase() + fill.reason.slice(1) })); continue; }
        if (!fill.color || fill.color.a < 1) {
          jobs.push(Object.assign(base, { unmeasurable: 'The shape has a see-through fill, so its text sits on whatever is behind it. Give it a solid fill to check it.' }));
          continue;
        }
        jobs.push(Object.assign(base, { segments: seg.segments, solidBg: { r: fill.color.r, g: fill.color.g, b: fill.color.b } }));
        continue;
      }

      // TEXT layers: composite everything under the text, then mask out the glyphs.
      const top = renderRoot(node);
      const seg = segmentsOf(node, opacityChain(node, top === node ? null : top.parent));
      if (seg.reason) { jobs.push(Object.assign(base, { unmeasurable: seg.reason })); continue; }

      // Walk down from the page: at each level, everything below this branch that
      // overlaps the text is part of the backdrop. Sections contribute their fill.
      const layers = [];
      let container = figma.currentPage;
      for (const level of ancestry(top)) {
        const kids = container.children;
        const idx = kids.indexOf(level);
        for (let i = 0; i < idx; i++) {
          const k = kids[i];
          if (k.type === 'WIDGET' || k.type === 'SECTION' || !('exportAsync' in k) || !k.absoluteBoundingBox) continue;
          if (!visibleChain(k) || !boxesIntersect(k.absoluteBoundingBox, box)) continue;
          layers.push({ key: await exportOnce(k), box: k.absoluteBoundingBox });
        }
        if (level.type === 'SECTION') {
          const f = flattenPaints(level.fills, 1);
          if (f.color) layers.push({ solid: f.color });
        }
        container = level;
      }
      if (top !== node) layers.push({ key: await exportOnce(top), box: top.absoluteBoundingBox });
      for (const l of layers) if (l.key) l.scale = scales[l.key];

      const scale = Math.min(MAX_SCALE, ...layers.filter((l) => l.key).map((l) => l.scale));
      const maskKey = 'm:' + node.id;
      images[maskKey] = await node.exportAsync({ format: 'PNG', useAbsoluteBounds: true, constraint: { type: 'SCALE', value: scale } });
      jobs.push(Object.assign(base, { segments: seg.segments, layers, scale, maskKey }));
    } catch (e) {
      jobs.push(Object.assign(base, { unmeasurable: 'Figma couldn’t render the background for this layer.' }));
    }
  }
  return { jobs, images };
}

// The hidden UI does the pixel maths. It must always settle: with results, with an error it reports,
// or with a timeout, so the widget can never stay busy forever if the UI throws or never answers.
const ANALYSIS_TIMEOUT_MS = 20000;
function runAnalysis(jobs, images) {
  return new Promise((resolve, reject) => {
    const ms = Math.min(60000, ANALYSIS_TIMEOUT_MS + jobs.length * 1000);
    const timer = setTimeout(() => reject(new Error(`no answer after ${Math.round(ms / 1000)} s`)), ms);
    figma.showUI(__html__, { visible: false });
    figma.ui.onmessage = (msg) => {
      if (msg && msg.type === 'results') { clearTimeout(timer); resolve(msg); }
      if (msg && msg.type === 'error') { clearTimeout(timer); reject(new Error(msg.message || 'the sampler failed')); }
    };
    figma.ui.postMessage({ type: 'analyze', jobs, images, pageBg: pageBackground() });
  });
}

// ---------------------------------------------------------------- UI pieces

function badge(label, tone) {
  const tones = {
    pass: [T.successSubtle, T.success], fail: [T.dangerSubtle, T.danger],
    unmeasurable: [T.warningSubtle, T.warning], neutral: [T.subtle, T.text2],
  };
  const [bg, fg] = tones[tone];
  return h(AutoLayout, { fill: bg, cornerRadius: T.rSm, padding: { horizontal: T.sm, vertical: 2 } },
    h(Text, { fontFamily: T.sans, fontSize: 12, lineHeight: 16, fontWeight: 600, fill: fg }, label));
}

function swatch(fgHex, bgHex) {
  return h(AutoLayout, {
    width: 32, height: 32, cornerRadius: T.rSm, fill: bgHex || T.subtle,
    stroke: T.borderSubtle, horizontalAlignItems: 'center', verticalAlignItems: 'center',
  }, h(Text, { fontFamily: T.sans, fontSize: 16, fontWeight: 700, fill: fgHex || T.text2 }, fgHex ? 'Aa' : '?'));
}

function fmtInt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function pct(x) { return x < 0.01 && x > 0 ? '<1%' : Math.round(x * 100) + '%'; }

function row(r, target) {
  const select = async () => {
    const n = await figma.getNodeByIdAsync(r.id);
    if (!n) { figma.notify('That layer no longer exists. Re-check to refresh.'); return; }
    figma.currentPage.selection = [n];
    figma.viewport.scrollAndZoomIntoView([n]);
  };
  const lines = [];
  lines.push(h(Text, { fontFamily: T.sans, fontSize: 14, lineHeight: 20, fontWeight: 500, fill: T.text, width: 'fill-parent', truncate: 1 }, r.label || '(empty)'));
  if (r.status === 'unmeasurable') {
    lines.push(h(Text, { fontFamily: T.sans, fontSize: 12, lineHeight: 16, fill: T.text2, width: 'fill-parent' }, r.reason));
  } else {
    const size = r.large ? 'Large text' : 'Normal text';
    const how = r.method === 'solid' ? 'solid background' : 'sampled ' + fmtInt(r.samples) + ' px, ' + r.colors + ' colors';
    lines.push(h(Text, { fontFamily: T.sans, fontSize: 12, lineHeight: 16, fill: T.text2, width: 'fill-parent' },
      size + ' · needs ' + r.need + ':1 · ' + how));
    if (r.method === 'sampled') {
      const spread = r.worst === r.best ? '' : 'Ranges ' + r.worst + '–' + r.best + ':1. ';
      const share = r.failShare > 0 ? 'Fails ' + target + ' behind ' + pct(r.failShare) + ' of the text.' : 'Passes everywhere it was sampled.';
      lines.push(h(Text, { fontFamily: T.sans, fontSize: 12, lineHeight: 16, fill: r.failShare > 0 ? T.danger : T.text2, width: 'fill-parent' }, spread + share));
    }
  }
  const right = r.status === 'unmeasurable'
    ? badge('Can’t measure', 'unmeasurable')
    : h(AutoLayout, { direction: 'vertical', horizontalAlignItems: 'end', spacing: T.xs },
        h(Text, { fontFamily: T.mono, fontSize: 14, lineHeight: 20, fontWeight: 500, fill: T.text }, r.worst.toFixed(2) + ':1'),
        badge(r.status === 'pass' ? 'Pass' : 'Fail', r.status));
  return h(AutoLayout, {
    key: r.id, width: 'fill-parent', spacing: T.md, padding: { vertical: T.sm, horizontal: T.sm },
    cornerRadius: T.rMd, verticalAlignItems: 'start', onClick: select,
    hoverStyle: { fill: T.surface }, tooltip: 'Select this layer',
  },
    swatch(r.fgHex, r.bgHex),
    h(AutoLayout, { direction: 'vertical', spacing: 2, width: 'fill-parent' }, ...lines),
    right);
}

function button(label, onClick, primary) {
  return h(AutoLayout, {
    fill: primary ? T.accent : T.canvas, stroke: primary ? undefined : T.borderDefault,
    cornerRadius: T.rMd, padding: { horizontal: T.md, vertical: T.sm }, onClick,
    hoverStyle: { fill: primary ? '#4338ca' : T.subtle },
  }, h(Text, { fontFamily: T.sans, fontSize: 14, lineHeight: 20, fontWeight: 600, fill: primary ? T.onAccent : T.text }, label));
}

// ---------------------------------------------------------------- widget

function ContrastInContext() {
  const widgetId = useWidgetNodeId();
  const [results, setResults] = useSyncedState('results', null);
  const [checkedAt, setCheckedAt] = useSyncedState('checkedAt', null);
  const [radius, setRadius] = useSyncedState('radius', '400');
  const [target, setTarget] = useSyncedState('target', 'aa');

  const check = async () => {
    const nodes = await findNearby(widgetId, Number(radius));
    if (!nodes.length) {
      setResults([]);
      setCheckedAt(null);
      return;
    }
    let jobs, images, msg;
    try {
      ({ jobs, images } = await buildJobs(nodes, target));
      msg = await runAnalysis(jobs, images);
    } catch (e) {
      figma.closePlugin();
      figma.notify(`The contrast check didn't finish (${e && e.message || e}). Nothing changed. Try again with a smaller search distance.`, { error: true });
      return;
    }
    const byId = {};
    for (const j of jobs) byId[j.id] = j;
    const rows = msg.results.map((r) => Object.assign({ label: byId[r.id].label }, r));
    const order = { fail: 0, unmeasurable: 1, pass: 2 };
    rows.sort((a, b) => order[a.status] - order[b.status] || (a.worst || 0) - (b.worst || 0));
    setResults(rows);
    setCheckedAt(msg.checkedAt);
    figma.closePlugin();
  };

  usePropertyMenu([
    { itemType: 'dropdown', propertyName: 'radius', tooltip: 'Search distance', selectedOption: radius,
      options: [{ option: '200', label: 'Within 200 px' }, { option: '400', label: 'Within 400 px' },
                { option: '800', label: 'Within 800 px' }, { option: '1600', label: 'Within 1600 px' }] },
    { itemType: 'dropdown', propertyName: 'target', tooltip: 'Target level', selectedOption: target,
      options: [{ option: 'aa', label: 'WCAG AA' }, { option: 'aaa', label: 'WCAG AAA' }] },
    { itemType: 'action', propertyName: 'check', tooltip: 'Re-check' },
  ], ({ propertyName, propertyValue }) => {
    if (propertyName === 'radius') setRadius(propertyValue);
    else if (propertyName === 'target') setTarget(propertyValue);
    else if (propertyName === 'check') return check();
  });

  const level = target === 'aaa' ? 'AAA' : 'AA';
  const header = h(AutoLayout, { direction: 'vertical', spacing: 2, width: 'fill-parent' },
    h(Text, { fontFamily: T.sans, fontSize: 16, lineHeight: 24, fontWeight: 600, fill: T.text }, 'Contrast in context'),
    h(Text, { fontFamily: T.sans, fontSize: 12, lineHeight: 16, fill: T.text2 }, 'WCAG 2.x ' + level + ' · text within ' + radius + ' px of this widget'));

  let body;
  if (results === null) {
    body = h(AutoLayout, { direction: 'vertical', spacing: T.md, width: 'fill-parent', padding: { vertical: T.lg } },
      h(Text, { fontFamily: T.sans, fontSize: 14, lineHeight: 20, fill: T.text2, width: 'fill-parent' },
        'Place me next to the text you want to review, including text on gradients and photos. I’ll check every text layer, sticky and shape nearby.'),
      button('Check nearby text', check, true));
  } else if (results.length === 0) {
    body = h(AutoLayout, { direction: 'vertical', spacing: T.md, width: 'fill-parent', padding: { vertical: T.lg } },
      h(Text, { fontFamily: T.sans, fontSize: 14, lineHeight: 20, fill: T.text2, width: 'fill-parent' },
        'No text within ' + radius + ' px. Move me closer, or widen the distance in the toolbar above me.'),
      button('Check again', check, true));
  } else {
    const n = (s) => results.filter((r) => r.status === s).length;
    const summary = h(AutoLayout, { spacing: T.sm, wrap: true, width: 'fill-parent' },
      badge(n('fail') + ' fail', n('fail') ? 'fail' : 'neutral'),
      badge(n('pass') + ' pass', n('pass') ? 'pass' : 'neutral'),
      badge(n('unmeasurable') + ' can’t measure', n('unmeasurable') ? 'unmeasurable' : 'neutral'));
    body = h(AutoLayout, { direction: 'vertical', spacing: T.sm, width: 'fill-parent' },
      summary,
      h(AutoLayout, { direction: 'vertical', spacing: 0, width: 'fill-parent' }, ...results.map((r) => row(r, level))),
      h(AutoLayout, { width: 'fill-parent', verticalAlignItems: 'center', spacing: T.md, padding: { top: T.sm } },
        h(Text, { fontFamily: T.sans, fontSize: 12, lineHeight: 16, fill: T.text2, width: 'fill-parent' },
          'Checked ' + (checkedAt || '') + '. Results don’t update on their own: re-check after edits.'),
        button('Re-check', check, false)));
  }

  return h(AutoLayout, {
    direction: 'vertical', width: 400, spacing: T.md, padding: T.lg,
    fill: T.canvas, stroke: T.borderSubtle, cornerRadius: T.rLg,
    effect: { type: 'drop-shadow', color: { r: 0, g: 0, b: 0, a: 0.08 }, offset: { x: 0, y: 2 }, blur: 8 },
  }, header, body);
}

widget.register(ContrastInContext);
