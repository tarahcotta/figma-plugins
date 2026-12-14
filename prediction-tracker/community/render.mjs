// Preview harness: mocks the widget API, renders the widget tree to HTML for a screenshot. Layout approximates AutoLayout.
import fs from 'node:fs';
const code = fs.readFileSync(new URL('../code.js', import.meta.url), 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const px = v => typeof v === 'number' ? v + 'px' : v;
function pad(p) { if (p == null) return ''; if (typeof p === 'number') return `padding:${p}px;`; return `padding:${p.vertical ?? p.top ?? 0}px ${p.horizontal ?? p.right ?? 0}px;`; }
function size(p, parentDir) {
  let s = '';
  if (p.width === 'fill-parent') s += parentDir === 'horizontal' ? 'flex:1 1 0;min-width:0;' : 'align-self:stretch;';
  else if (p.width != null) s += `width:${px(p.width)};flex:none;`;
  if (p.height != null && p.height !== 'fill-parent' && p.height !== 'hug-contents') s += `height:${px(p.height)};`;
  return s;
}
function render(n, parentDir) {
  if (n == null || n === false) return '';
  if (Array.isArray(n)) return n.map(c => render(c, parentDir)).join('');
  if (typeof n === 'string' || typeof n === 'number') return esc(n);
  const p = n.props || {}; const kids = n.children;
  if (n.type === 'AutoLayout') {
    const dir = p.direction === 'vertical' ? 'vertical' : 'horizontal';
    const st = `display:flex;flex-direction:${dir === 'vertical' ? 'column' : 'row'};gap:${p.spacing || 0}px;${pad(p.padding)}${size(p, parentDir)}`
      + (p.fill ? `background:${p.fill};` : '') + (p.cornerRadius ? `border-radius:${p.cornerRadius}px;` : '')
      + (p.stroke ? `border:${p.strokeWidth ?? 1}px solid ${p.stroke};` : '') + (p.wrap ? 'flex-wrap:wrap;' : '')
      + `align-items:${{ center: 'center', end: 'flex-end' }[dir === 'vertical' ? p.horizontalAlignItems : p.verticalAlignItems] || 'flex-start'};`
      + `justify-content:${{ center: 'center', end: 'flex-end' }[dir === 'vertical' ? p.verticalAlignItems : p.horizontalAlignItems] || 'flex-start'};`
      + (p.effect ? 'box-shadow:0 2px 8px rgba(0,0,0,.08);' : '') + 'box-sizing:border-box;';
    return `<div style="${st}">${render(kids, dir)}</div>`;
  }
  const font = q => `font-family:Inter,sans-serif;font-size:${q.fontSize || 16}px;font-weight:${q.fontWeight || 400};color:${q.fill || '#000'};${q.letterSpacing ? `letter-spacing:${q.letterSpacing}px;` : ''}${q.horizontalAlignText === 'center' ? 'text-align:center;' : ''}line-height:1.4;`;
  if (n.type === 'Text') return `<span style="${font(p)}${size(p, parentDir)}white-space:pre-wrap;">${render(kids)}</span>`;
  if (n.type === 'Input') {
    const f = p.inputFrameProps || {};
    return `<div style="${pad(f.padding)}${f.fill ? `background:${f.fill};` : ''}border-radius:${f.cornerRadius || 0}px;${size(p, parentDir)}box-sizing:border-box;"><span style="${font(p)}${p.value ? '' : 'color:#A1A1AA;'}">${esc(p.value || p.placeholder || '')}</span></div>`;
  }
  return render(kids, parentDir);
}
export function renderState(state, map) {
  let root;
  const h = (type, props, ...children) => typeof type === 'function' ? type({ ...(props || {}), children }) : { type, props: props || {}, children };
  globalThis.figma = {
    widget: {
      h, Fragment: 'Fragment', AutoLayout: 'AutoLayout', Text: 'Text', Input: 'Input',
      useSyncedState: (k, d) => [k in state ? state[k] : d, () => {}], useSyncedMap: () => ({ get: k => map[k], set() {}, delete() {} }),
      usePropertyMenu() {}, useWidgetNodeId: () => '1:1', register: C => { root = C; },
    }, currentUser: { name: 'Tarah' }, editorType: 'figjam', notify() {},
  };
  new Function(code)();
  return render(root());
}
