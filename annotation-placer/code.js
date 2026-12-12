// A11y Annotation Placer — places A11y Annotations Kit pins, heading tags, landmark
// regions and spec cards on an overlay layer, linked to the layers they describe.
// Plain JavaScript (no build step). documentAccess: dynamic-page → async node APIs only.

const OVERLAY_NAME = 'A11y annotations';
const NS = 'a11y.placer'; // shared plugin data namespace (readable by other tools, works on every host)

const KINDS = {
  focus:  { label: 'Focus stop',      prefix: '',       color: '#a21caf', radius: 12, kit: 'Focus stop',      card: 'FOCUS ORDER',         cardKit: 'Focus stop',      wcag: '2.4.3, 2.4.7' },
  skip:   { label: 'Skip link',       prefix: 'Skip',   color: '#a21caf', radius: 12, kit: 'Skip link',       card: 'SKIP LINK',           cardKit: 'Skip link',       wcag: '2.4.1' },
  trap:   { label: 'Focus trap',      prefix: 'Trap',   color: '#a21caf', radius: 2,  kit: 'Focus trap',      card: 'FOCUS TRAP',          cardKit: 'Focus trap',      wcag: '2.1.2, 2.4.3' },
  nrs:    { label: 'Name/role/state', prefix: 'N',      color: '#1d4ed8', radius: 4,  kit: 'Name-role-state', card: 'NAME · ROLE · STATE', cardKit: 'Name-role-state', wcag: '4.1.2, 2.5.3' },
  image:  { label: 'Image / alt',     prefix: 'Alt',    color: '#c2410c', radius: 4,  kit: 'Image',           card: 'IMAGE / ALT TEXT',    cardKit: 'Image',           wcag: '1.1.1' },
  live:   { label: 'Live region',     prefix: 'Live',   color: '#15803d', radius: 4,  kit: 'Live region',     card: 'LIVE REGION',         cardKit: 'Live region',     wcag: '4.1.3' },
  motion: { label: 'Motion',          prefix: 'Motion', color: '#92400e', radius: 4,  kit: 'Motion',          card: 'MOTION',              cardKit: 'Motion',          wcag: '2.2.2, 2.3.1' }
};
const STRUCTURE = '#0f766e';
const INK = '#18181b';
const WHITE = '#ffffff';

// ---------- helpers ----------
const rgb = h => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
const solid = (h, opacity) => [Object.assign({ type: 'SOLID', color: rgb(h) }, opacity !== undefined ? { opacity } : {})];

let fontsReady = false;
async function fonts() {
  if (fontsReady) return;
  for (const style of ['Regular', 'Medium', 'Semi Bold', 'Bold']) await figma.loadFontAsync({ family: 'Inter', style });
  fontsReady = true;
}
function text(chars, size, style, color, lineHeight) {
  const t = figma.createText();
  t.fontName = { family: 'Inter', style };
  t.fontSize = size;
  t.characters = chars;
  t.fills = solid(color);
  if (lineHeight) t.lineHeight = { unit: 'PIXELS', value: lineHeight };
  return t;
}
function tag(node, values) { for (const [k, v] of Object.entries(values)) node.setSharedPluginData(NS, k, String(v)); }
function data(node, k) { return node.getSharedPluginData(NS, k); }
function bounds(node) { return node.absoluteBoundingBox || { x: node.absoluteTransform[0][2], y: node.absoluteTransform[1][2], width: node.width, height: node.height }; }
function topFrame(node) { let n = node; while (n.parent && n.parent.type !== 'PAGE') n = n.parent; return n; }

// Kit components, when the A11y Annotations Kit is in this file (copied in or local).
let kitCache = null;
async function kit() {
  if (kitCache) return kitCache;
  kitCache = {};
  // Current page first (cheap), then the rest, page by page.
  const pages = [figma.currentPage, ...figma.root.children.filter(p => p !== figma.currentPage)];
  for (const page of pages) {
    await page.loadAsync();
    for (const node of page.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) {
      if (node.type === 'COMPONENT' && node.parent && node.parent.type === 'COMPONENT_SET') continue;
      if (['Pin', 'Spec card', 'Heading tag', 'Landmark region'].includes(node.name) && !kitCache[node.name]) kitCache[node.name] = node;
    }
    if (Object.keys(kitCache).length === 4) break;
  }
  return kitCache;
}
function propKey(owner, name) { return Object.keys(owner.componentPropertyDefinitions).find(k => k.split('#')[0] === name); }

function overlay() {
  let o = figma.currentPage.children.find(n => n.type === 'FRAME' && data(n, 'overlay') === '1');
  if (!o) {
    o = figma.createFrame();
    o.name = OVERLAY_NAME; o.fills = []; o.clipsContent = false; o.resize(1, 1); o.x = 0; o.y = 0;
    tag(o, { overlay: 1 });
    figma.currentPage.appendChild(o);
  } else {
    figma.currentPage.appendChild(o); // keep on top
  }
  return o;
}
function annotations(kind) { const o = overlay(); return o.children.filter(n => !kind || data(n, 'kind') === kind); }
function nextNumber(kind) {
  let max = 0;
  for (const n of annotations(kind)) { const v = parseInt(data(n, 'num'), 10); if (v > max) max = v; }
  return max + 1;
}
function refFor(kind, num) { const k = KINDS[kind]; return k.prefix ? (k.prefix === 'N' ? 'N' + num : k.prefix + ' ' + num) : '#' + num; }

// ---------- role inference (for name/role/state card templates) ----------
const ROLES = [
  [/toggle|switch/i, 'switch', 'aria-checked="true|false"'],
  [/checkbox|check box/i, 'checkbox', 'checked | indeterminate'],
  [/radio/i, 'radio (in radiogroup)', 'aria-checked'],
  [/\btab(s)?\b/i, 'tab (in tablist)', 'aria-selected'],
  [/combo|select|dropdown|picker/i, 'combobox', 'aria-expanded, aria-activedescendant'],
  [/menu/i, 'button (aria-haspopup="menu")', 'aria-expanded'],
  [/dialog|modal|drawer|sheet/i, 'dialog', 'aria-modal="true"'],
  [/link|nav item|breadcrumb/i, 'link', 'aria-current="page" when current'],
  [/input|field|search|textarea/i, 'textbox', 'aria-invalid, aria-describedby → helper/error'],
  [/button|btn|cta|close|dismiss/i, 'button', 'none (aria-pressed / aria-expanded if it toggles)'],
  [/slider|range/i, 'slider', 'aria-valuenow, aria-valuemin, aria-valuemax'],
  [/progress/i, 'progressbar', 'aria-valuenow or indeterminate']
];
function inferRole(name) { for (const [re, role, state] of ROLES) if (re.test(name)) return { role, state }; return { role: 'TBD', state: 'TBD' }; }
function cleanName(n) { return n.name.replace(/^(Icon|Button|Btn)\s*\/\s*/i, '').replace(/=/g, ': '); }

function details(kind, node, num) {
  const name = cleanName(node);
  if (kind === 'focus') return `Element: ${name}\nTab stop: ${num}\nFocus style: 2px ring with 2px gap`;
  if (kind === 'skip') return 'First focusable element\nHidden until focused\nTarget: <main id="main" tabindex="-1">';
  if (kind === 'trap') return `Container: ${name}\nInitial focus: \nTab / Shift+Tab cycle inside; page behind is inert\nEsc closes\nOn close, focus returns to: `;
  if (kind === 'nrs') { const r = inferRole(node.name); return `Role: ${r.role}\nName: "${name}"\nState: ${r.state}`; }
  if (kind === 'image') return `Type: informative | decorative | complex\nalt="${name}"`;
  if (kind === 'live') return 'role="status" (polite) | role="alert" (assertive)\nAnnounces: ""\nRegion is in the DOM before the message';
  if (kind === 'motion') return 'Duration / easing: \nReduced motion: \nNo more than 3 flashes per second';
  return '';
}

// ---------- builders ----------
async function buildPin(kind, num) {
  const k = KINDS[kind];
  const K = await kit();
  if (K['Pin']) {
    const v = K['Pin'].children.find(c => c.name === 'Kind=' + k.kit);
    if (v) { const i = v.createInstance(); const key = propKey(K['Pin'], 'Number'); if (key) i.setProperties({ [key]: String(num) }); return i; }
  }
  await fonts();
  const f = figma.createFrame();
  f.layoutMode = 'HORIZONTAL'; f.primaryAxisAlignItems = 'CENTER'; f.counterAxisAlignItems = 'CENTER';
  f.resize(24, 24); f.primaryAxisSizingMode = 'AUTO'; f.counterAxisSizingMode = 'FIXED';
  f.paddingLeft = f.paddingRight = 7; f.itemSpacing = 3; f.minWidth = 24;
  f.cornerRadius = k.radius; f.fills = solid(k.color); f.strokes = solid(WHITE); f.strokeWeight = 2; f.strokeAlign = 'OUTSIDE';
  if (k.prefix) f.appendChild(text(k.prefix, 12, 'Semi Bold', WHITE));
  f.appendChild(text(String(num), 12, 'Bold', WHITE));
  return f;
}
async function buildCard(kind, ref, title, body, category) {
  const k = KINDS[kind];
  const K = await kit();
  if (K['Spec card']) {
    const v = K['Spec card'].children.find(c => c.name === 'Category=' + (category || k.cardKit));
    if (v) {
      const i = v.createInstance(); const S = K['Spec card'];
      const props = {}; const r = propKey(S, 'Ref'), t = propKey(S, 'Title'), d = propKey(S, 'Details');
      if (r) props[r] = ref; if (t) props[t] = title; if (d) props[d] = body;
      i.setProperties(props); return i;
    }
  }
  await fonts();
  const color = kind ? k.color : STRUCTURE;
  const c = figma.createFrame();
  c.layoutMode = 'VERTICAL'; c.resize(296, 100); c.primaryAxisSizingMode = 'AUTO'; c.counterAxisSizingMode = 'FIXED';
  c.fills = solid(WHITE); c.strokes = solid(color); c.strokeWeight = 1.5; c.cornerRadius = 8; c.clipsContent = true; c.itemSpacing = 0;
  const head = figma.createFrame(); c.appendChild(head);
  head.layoutMode = 'HORIZONTAL'; head.primaryAxisAlignItems = 'SPACE_BETWEEN'; head.counterAxisAlignItems = 'CENTER';
  head.layoutSizingHorizontal = 'FILL'; head.layoutSizingVertical = 'HUG'; head.paddingLeft = head.paddingRight = 12; head.paddingTop = head.paddingBottom = 6; head.fills = solid(color);
  const lab = text(category ? category.toUpperCase() : k.card, 11, 'Semi Bold', WHITE, 16); lab.letterSpacing = { unit: 'PIXELS', value: 0.6 }; head.appendChild(lab);
  head.appendChild(text(ref, 11, 'Bold', WHITE, 16));
  const b = figma.createFrame(); c.appendChild(b);
  b.layoutMode = 'VERTICAL'; b.itemSpacing = 4; b.layoutSizingHorizontal = 'FILL'; b.layoutSizingVertical = 'HUG';
  b.paddingLeft = b.paddingRight = 12; b.paddingTop = 10; b.paddingBottom = 12; b.fills = [];
  const tt = text(title, 14, 'Semi Bold', INK, 20); b.appendChild(tt); tt.layoutSizingHorizontal = 'FILL'; tt.textAutoResize = 'HEIGHT';
  const bd = text(body, 12, 'Regular', INK, 18); b.appendChild(bd); bd.layoutSizingHorizontal = 'FILL'; bd.textAutoResize = 'HEIGHT';
  return c;
}
async function buildHeadingTag(level, label) {
  const K = await kit();
  if (K['Heading tag']) {
    const i = K['Heading tag'].createInstance(); const H = K['Heading tag'];
    const props = {}; const l = propKey(H, 'Level'), t = propKey(H, 'Heading text'), s = propKey(H, 'Show text');
    if (l) props[l] = level; if (t) props[t] = label; if (s) props[s] = false;
    i.setProperties(props); return i;
  }
  await fonts();
  const f = figma.createFrame();
  f.layoutMode = 'HORIZONTAL'; f.primaryAxisAlignItems = 'CENTER'; f.counterAxisAlignItems = 'CENTER';
  f.resize(32, 24); f.primaryAxisSizingMode = 'AUTO'; f.counterAxisSizingMode = 'FIXED'; f.paddingLeft = f.paddingRight = 7;
  f.cornerRadius = 4; f.fills = solid(STRUCTURE); f.strokes = solid(WHITE); f.strokeWeight = 2; f.strokeAlign = 'OUTSIDE';
  f.appendChild(text(level, 12, 'Bold', WHITE));
  return f;
}
async function buildLandmark(tagName, name, w, h) {
  const K = await kit();
  if (K['Landmark region']) {
    const i = K['Landmark region'].createInstance(); const L = K['Landmark region'];
    i.resize(Math.max(w, 80), Math.max(h, 40));
    const props = {}; const t = propKey(L, 'Landmark'), n = propKey(L, 'Name'), s = propKey(L, 'Show name');
    if (t) props[t] = tagName; if (n) props[n] = name || ''; if (s) props[s] = !!name;
    i.setProperties(props); return i;
  }
  await fonts();
  const f = figma.createFrame(); f.resize(Math.max(w, 80), Math.max(h, 40)); f.clipsContent = false;
  f.fills = solid(STRUCTURE, 0.06); f.strokes = solid(STRUCTURE); f.strokeWeight = 2; f.dashPattern = [8, 6]; f.cornerRadius = 8;
  const chip = figma.createFrame(); f.appendChild(chip);
  chip.layoutMode = 'HORIZONTAL'; chip.primaryAxisSizingMode = 'AUTO'; chip.counterAxisSizingMode = 'AUTO'; chip.itemSpacing = 6;
  chip.paddingLeft = chip.paddingRight = 8; chip.paddingTop = chip.paddingBottom = 4; chip.fills = solid(STRUCTURE);
  chip.topLeftRadius = 8; chip.bottomRightRadius = 6; chip.x = 0; chip.y = 0;
  chip.appendChild(text(tagName, 12, 'Bold', WHITE));
  if (name) chip.appendChild(text(name, 12, 'Medium', WHITE));
  return f;
}

// ---------- placement ----------
function placeBeside(ann, target, kind) {
  const b = bounds(target);
  if (kind === 'heading') { ann.x = b.x - ann.width - 8; ann.y = b.y + (b.height - ann.height) / 2; return; }
  if (kind === 'landmark') { ann.x = b.x; ann.y = b.y; return; }
  // pins: just outside the top-right corner, never over the label
  ann.x = b.x + b.width + 4; ann.y = b.y - ann.height / 2;
}
function cardColumnPosition(target) {
  const frame = topFrame(target);
  const fb = bounds(frame);
  const x = fb.x + fb.width + 60;
  let y = fb.y;
  for (const c of annotations().filter(n => data(n, 'role') === 'card' && data(n, 'frame') === frame.id)) y = Math.max(y, c.y + c.height + 16);
  return { x, y, frameId: frame.id };
}
function readingOrder(nodes) {
  return nodes.slice().sort((a, b) => {
    const A = bounds(a), B = bounds(b);
    if (Math.abs(A.y - B.y) > 8) return A.y - B.y;
    return A.x - B.x;
  });
}

async function place(msg) {
  const sel = figma.currentPage.selection.filter(n => n.type !== 'PAGE' && !(n.parent && data(n.parent, 'overlay') === '1'));
  if (!sel.length) return post('Select one or more layers to annotate.', true);
  await fonts();
  const o = overlay();
  const ordered = msg.order === 'selection' ? sel : readingOrder(sel);
  const created = [];
  for (const target of ordered) {
    let ann, kindKey = msg.kind, ref, title = cleanName(target), body, category;
    if (msg.kind === 'heading') {
      ann = await buildHeadingTag(msg.level || 'H2', title);
      ref = msg.level || 'H2'; category = 'Heading';
      body = `Level: ${(msg.level || 'H2').toLowerCase()}\nText: "${title}"\nNo skipped levels; one h1 per page`;
    } else if (msg.kind === 'landmark') {
      const b = bounds(target);
      ann = await buildLandmark(msg.landmark || '<main>', msg.landmarkName || '', b.width, b.height);
      ref = msg.landmark || '<main>'; category = 'Landmark';
      body = `Element: ${msg.landmark || '<main>'}\nName: ${msg.landmarkName ? '"' + msg.landmarkName + '"' : 'none needed (only one of its type)'}\nContains: ${title}`;
    } else {
      const num = nextNumber(msg.kind);
      ann = await buildPin(msg.kind, num);
      ref = refFor(msg.kind, num);
      body = details(msg.kind, target, num);
      tag(ann, { num });
    }
    o.appendChild(ann);
    ann.name = `${ref} → ${target.name}`;
    tag(ann, { kind: kindKey, role: 'marker', target: target.id, ref });
    placeBeside(ann, target, msg.kind);
    created.push(ann);
    if (msg.withCard) {
      const card = await buildCard(KINDS[msg.kind] ? msg.kind : null, ref, title, body + (KINDS[msg.kind] ? `\nWCAG: ${KINDS[msg.kind].wcag}` : ''), category);
      o.appendChild(card);
      const pos = cardColumnPosition(target);
      card.x = pos.x; card.y = pos.y; card.name = `Card ${ref}`;
      tag(card, { kind: kindKey, role: 'card', target: target.id, ref, frame: pos.frameId });
      created.push(card);
    }
  }
  figma.currentPage.selection = created.filter(n => data(n, 'role') === 'marker');
  post(`Placed ${ordered.length} ${labelFor(msg)}${ordered.length === 1 ? '' : 's'}${msg.withCard ? ' with spec cards' : ''}.`);
}
function labelFor(msg) { return msg.kind === 'heading' ? 'heading tag' : msg.kind === 'landmark' ? 'landmark region' : KINDS[msg.kind].label.toLowerCase(); }

async function refresh() {
  let moved = 0, orphans = 0;
  for (const ann of annotations()) {
    const id = data(ann, 'target'); if (!id) continue;
    const target = await figma.getNodeByIdAsync(id);
    if (!target || target.removed) { if (!ann.name.startsWith('⚠')) ann.name = '⚠ orphan · ' + ann.name; orphans++; continue; }
    if (data(ann, 'role') === 'marker') { placeBeside(ann, target, data(ann, 'kind')); moved++; }
  }
  // restack cards per frame in pin order
  const groups = {};
  for (const c of annotations().filter(n => data(n, 'role') === 'card')) (groups[data(c, 'frame')] = groups[data(c, 'frame')] || []).push(c);
  for (const [fid, cards] of Object.entries(groups)) {
    const frame = await figma.getNodeByIdAsync(fid); if (!frame) continue;
    const fb = bounds(frame); let y = fb.y;
    cards.sort((a, b) => a.y - b.y).forEach(c => { c.x = fb.x + fb.width + 60; c.y = y; y += c.height + 16; });
  }
  post(`Moved ${moved} markers to follow their layers.${orphans ? ` ${orphans} have no target any more (renamed “⚠ orphan”).` : ''}`);
}

async function renumberFocus() {
  await fonts();
  const pins = annotations('focus').filter(n => data(n, 'role') === 'marker');
  const targets = [];
  for (const p of pins) { const t = await figma.getNodeByIdAsync(data(p, 'target')); targets.push({ p, t }); }
  const live = targets.filter(x => x.t);
  const byOrder = live.sort((a, b) => parseInt(data(a.p, 'num'), 10) - parseInt(data(b.p, 'num'), 10));
  let n = 0; const map = {};
  const K = await kit(); const numKey = K['Pin'] ? propKey(K['Pin'], 'Number') : null;
  for (const { p } of byOrder) {
    n++; const oldRef = data(p, 'ref'); const ref = refFor('focus', n); map[oldRef] = ref;
    if (p.type === 'INSTANCE' && numKey) p.setProperties({ [numKey]: String(n) });
    else { const t = p.findAll(x => x.type === 'TEXT'); const last = t[t.length - 1]; if (last) last.characters = String(n); }
    tag(p, { num: n, ref }); p.name = `${ref} → ${p.name.split(' → ').slice(1).join(' → ')}`;
  }
  // Cards: drop the ones whose pin was deleted, renumber the rest (ref + "Tab stop: N" line).
  const S = K['Spec card']; const refKey = S ? propKey(S, 'Ref') : null; const detKey = S ? propKey(S, 'Details') : null;
  const liveTargets = new Set(byOrder.map(x => data(x.p, 'target')));
  let removedCards = 0;
  for (const c of annotations('focus').filter(x => data(x, 'role') === 'card')) {
    const nr = map[data(c, 'ref')];
    if (!nr || !liveTargets.has(data(c, 'target'))) { c.remove(); removedCards++; continue; }
    const stop = nr.replace('#', '');
    if (c.type === 'INSTANCE' && refKey) {
      const props = { [refKey]: nr };
      if (detKey) props[detKey] = String(c.componentProperties[detKey].value).replace(/Tab stop: \d+/, 'Tab stop: ' + stop);
      c.setProperties(props);
    } else {
      for (const t of c.findAll(x => x.type === 'TEXT')) {
        if (/^#\d+$/.test(t.characters)) t.characters = nr;
        else if (/Tab stop: \d+/.test(t.characters)) t.characters = t.characters.replace(/Tab stop: \d+/, 'Tab stop: ' + stop);
      }
    }
    tag(c, { ref: nr }); c.name = `Card ${nr}`;
  }
  // Pins whose target layer was deleted are left as orphans for "Follow layers" to flag.
  post(`Renumbered ${n} focus stops 1–${n} with no gaps.${removedCards ? ` Removed ${removedCards} card${removedCards === 1 ? '' : 's'} whose pin was deleted.` : ''}`);
}

function clearAll(scope) {
  const sel = new Set(figma.currentPage.selection.map(n => n.id));
  let removed = 0;
  for (const a of annotations()) {
    if (scope === 'selection' && !sel.has(a.id) && !sel.has(data(a, 'target'))) continue;
    a.remove(); removed++;
  }
  post(`Removed ${removed} annotation${removed === 1 ? '' : 's'}.`);
}

// ---------- UI wiring ----------
function post(message, isError) { figma.ui.postMessage({ type: 'status', message, isError: !!isError }); }
function postSelection() {
  const n = figma.currentPage.selection.length;
  figma.ui.postMessage({ type: 'selection', count: n });
}

figma.showUI(__html__, { width: 320, height: 600, themeColors: true, title: 'A11y Annotation Placer' });
figma.on('selectionchange', postSelection);
figma.on('currentpagechange', postSelection);
postSelection();
kit().then(K => figma.ui.postMessage({ type: 'kit', found: Object.keys(K) }));

figma.ui.onmessage = async msg => {
  try {
    if (msg.type === 'place') await place(msg);
    else if (msg.type === 'refresh') await refresh();
    else if (msg.type === 'renumber') await renumberFocus();
    else if (msg.type === 'clear') clearAll(msg.scope);
    else if (msg.type === 'close') figma.closePlugin();
  } catch (e) {
    post('Something went wrong: ' + (e && e.message ? e.message : String(e)), true);
  }
};
