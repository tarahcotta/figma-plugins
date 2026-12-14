// Loop Doctor: reads a top-level frame's Motion timeline and turns it into issues, and applies fixes.
// Kept apart from code.ts (UI and storage) so the same code can be run against a real file in tests.
import {
  Issue, Settings, Track, TrackPath, Fix, walkTracks, analyseSeam, handsOff, closeLoop, trimmed, snapRotation, retimeTrack,
  exportWidthIssue, durationIssue, formatValue, pathKey, pathLabel, valueAt, sortIssues,
} from './logic'

/** Where ignored issues and confirmed symmetry angles are kept. code.ts stores them as plugin data on the layer. */
export interface Store {
  ignored(node: BaseNode): string[]
  /** Per track name: the distance after which this layer looks the same (degrees for ROTATION, px for TRANSLATION_X/Y). */
  repeats(node: BaseNode): Record<string, number>
}

export interface FrameSummary {
  id: string; name: string; width: number; height: number; duration: number | null
  nodes: number; animatedLayers: number; keyframes: number
}
export interface ScanResult { frame: FrameSummary; issues: Issue[]; ignored: Issue[] }

type Motion = SceneNode & MotionNodeMixin
const hasMotion = (n: BaseNode): n is Motion => 'manualKeyframeTracks' in n

/** The page-level frame a node sits in (sections don't count: they have no timeline). */
export function topFrame(node: BaseNode | null): FrameNode | null {
  let n = node
  while (n && n.parent && n.parent.type !== 'PAGE' && n.parent.type !== 'SECTION') n = n.parent
  return n && n.type === 'FRAME' ? n : null
}

function readTracks(n: BaseNode): { ok: true; list: { path: TrackPath; track: Track }[] } | { ok: false; error: string } {
  if (!hasMotion(n)) return { ok: true, list: [] }
  try { return { ok: true, list: walkTracks(n.manualKeyframeTracks as unknown as Record<string, unknown>) } }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) } }
}

function timelineOf(frame: FrameNode): Timeline | null {
  try { return (frame as unknown as Motion).timelines[0] || null } catch { return null }
}

const key = (check: string, nodeId: string, extra = '') => `${check}|${nodeId}|${extra}`
const s = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const sec = (n: number) => `${Math.round(n * 100) / 100} s`
const round1 = (n: number) => Math.round(n * 10) / 10

export function scanFrame(frame: FrameNode, settings: Settings, store: Store): ScanResult {
  const issues: Issue[] = []
  try { void (frame as unknown as Motion).timelines } catch (e) {
    // Motion APIs throw "… is not a supported API" when Motion isn't enabled for this account.
    return {
      frame: { id: frame.id, name: frame.name, width: Math.round(frame.width), height: Math.round(frame.height), duration: null, nodes: 0, animatedLayers: 0, keyframes: 0 },
      issues: [{ key: key('duration', frame.id, 'no-motion'), check: 'duration', severity: 'info', frameId: frame.id, nodeIds: [frame.id], title: 'Motion isn\'t available here',
        detail: `Figma didn't give the plugin access to Motion (${e instanceof Error ? e.message : String(e)}). Motion is in beta and may not be on for your account or this file.`, fixes: [] }],
      ignored: [],
    }
  }
  const tl = timelineOf(frame)
  const D = tl ? tl.duration : null
  const add = (i: Omit<Issue, 'frameId'>) => issues.push({ ...i, frameId: frame.id })

  const all = frame.findAll(() => true)
  let keyframes = 0, animatedLayers = 0, vectors = 0
  const animatedAncestors = new Set<string>()
  const blurNodes: SceneNode[] = [], shadowNodes: SceneNode[] = [], animatedEffectNodes: SceneNode[] = []
  const styledNodes: { node: SceneNode; end: number }[] = []

  // ---- the frame itself: Figma records WIDTH/HEIGHT here when you resize with the timeline open ----
  const ft = readTracks(frame)
  if (ft.ok && ft.list.length) {
    const size = ft.list.filter(t => t.path.kind === 'prop' && (t.path.name === 'WIDTH' || t.path.name === 'HEIGHT'))
    const other = ft.list.filter(t => !size.includes(t))
    if (size.length) {
      const at = (name: string, t: number) => {
        const tr = size.find(x => x.path.kind === 'prop' && x.path.name === name)
        const v = tr ? valueAt(tr.track, t) : null
        return v ? Math.round(v.value as number) : Math.round(name === 'WIDTH' ? frame.width : frame.height)
      }
      const end = D || 0
      const sw = at('WIDTH', 0), sh = at('HEIGHT', 0), ew = at('WIDTH', end), eh = at('HEIGHT', end)
      const fixes: Fix[] = [{ id: 'size-start', label: `Keep ${sw}×${sh}` }]
      if (ew !== sw || eh !== sh) fixes.push({ id: 'size-end', label: `Keep ${ew}×${eh}` })
      add({
        key: key('frame-track', frame.id, 'size'), check: 'frame-track', severity: 'error', nodeIds: [frame.id],
        title: 'The frame\'s own size is keyframed',
        detail: (sw === ew && sh === eh ? `Size is keyframed at ${sw}×${sh}. ` : `The frame resizes from ${sw}×${sh} to ${ew}×${eh} while it plays. `) +
          'Figma records this when you resize a frame with the timeline open. Removing the keyframes fixes the size.',
        fixes,
      })
    }
    for (const o of other) add({
      key: key('frame-track', frame.id, pathKey(o.path)), check: 'frame-track', severity: 'warn', nodeIds: [frame.id],
      title: `The frame's own ${pathLabel(o.path).toLowerCase()} is keyframed`,
      detail: 'Keyframes on the top frame animate the whole canvas, and the video export follows them. Animate a layer inside the frame instead.',
      fixes: [{ id: 'remove-track', label: 'Remove keyframes' }], path: o.path,
    })
  }

  // ---- length ----
  if (D == null) add({
    key: key('duration', frame.id), check: 'duration', severity: 'info', nodeIds: [frame.id],
    title: 'No timeline', detail: 'This frame has no Motion timeline, so there is no loop to check.', fixes: [],
  })
  else if (durationIssue(D, settings)) add({
    key: key('duration', frame.id), check: 'duration', severity: 'error', nodeIds: [frame.id],
    title: `The loop is ${sec(D)} long`,
    detail: `Loops of ${settings.maxSeconds} s or more are rejected as too long (exactly 30 s failed). Retiming scales every keyframe, so the motion keeps its shape, only faster.`,
    fixes: [{ id: 'retime', label: `Retime to ${settings.retimeTo} s` }],
  })

  // ---- every layer: first read all tracks, then judge seams (hand-offs need the siblings' tracks) ----
  const tracksOf = new Map<string, { path: TrackPath; track: Track }[]>()
  for (const n of all) {
    if (n.type === 'VECTOR' || n.type === 'BOOLEAN_OPERATION' || n.type === 'STAR' || n.type === 'POLYGON') vectors++
    if ('effects' in n && n.visible) {
      const fx = (n.effects || []).filter(e => e.visible)
      if (fx.some(e => e.type === 'LAYER_BLUR' || e.type === 'BACKGROUND_BLUR' || (e.type as string) === 'GLASS')) blurNodes.push(n)
      if (fx.some(e => e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW')) shadowNodes.push(n)
    }
    if (!hasMotion(n)) continue
    const r = readTracks(n)
    if (!r.ok) {
      add({
        key: key('unreadable', n.id), check: 'unreadable', severity: 'warn', nodeIds: [n.id],
        title: `Can't read the keyframes on "${n.name}"`,
        detail: `Figma returned "${r.error}". This is a known Figma bug on layers with visibility keyframes. This layer wasn't checked; check its loop by eye.`,
        fixes: [],
      })
      continue
    }
    try {
      const st = n.animationStyles || []
      if (st.length) styledNodes.push({ node: n, end: Math.max(...st.map(x => (x.timelineOffset || 0) + ('duration' in x && x.duration ? x.duration : 0))) })
    } catch { /* styles unreadable: nothing to add */ }
    if (!r.list.length) continue
    tracksOf.set(n.id, r.list)
    animatedLayers++
    keyframes += r.list.reduce((a, t) => a + t.track.keyframes.length, 0)
    for (let p: BaseNode | null = n; p && p !== frame; p = p.parent) animatedAncestors.add(p.id)
    if (r.list.some(t => t.path.kind === 'effect')) animatedEffectNodes.push(n)
  }

  // Opacity at time t, including parents: a layer that is invisible at the loop point can jump unseen.
  const opacityAt = (n: BaseNode, t: number) => {
    let o = 1
    for (let p: BaseNode | null = n; p && p !== frame && o > 0.001; p = p.parent) {
      if (!('opacity' in p)) continue
      if ('visible' in p && !p.visible) return 0
      const tr = (tracksOf.get(p.id) || []).find(x => x.path.kind === 'prop' && x.path.name === 'OPACITY')
      o *= tr ? (valueAt(tr.track, t)!.value as number) : p.opacity
    }
    return o
  }
  const rot = (n: SceneNode) => ('rotation' in n ? n.rotation : 0)
  const sameSlot = (a: SceneNode, b: SceneNode) => a !== b && a.type === b.type && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5 && Math.abs(rot(a) - rot(b)) < 0.05

  if (D != null) for (const n of all) {
    const list = tracksOf.get(n.id)
    if (!list) continue
    const reps = store.repeats(n)
    const results = list.map(({ path, track }) => ({ path, track, res: analyseSeam(track, path, D, reps[pathKey(path)] || 0, { w: n.width, h: n.height }) }))
    for (const { path, res } of results) if (res.late) add({
      key: key('late', n.id, pathKey(path)), check: 'late', severity: 'warn', nodeIds: [n.id], path,
      title: `${pathLabel(path)} on "${n.name}": ${s(res.late, 'keyframe')} after the loop end`,
      detail: `Keyframes after ${sec(D)} never play, so the loop cuts in mid-move. This often happens after a loop is shortened.`,
      fixes: [{ id: 'trim', label: 'Trim to loop end' }],
    })
    const broken = results.filter(x => !x.res.ok)
    if (!broken.length) continue
    if (opacityAt(n, 0) < 0.01 && opacityAt(n, D) < 0.01) continue // hidden at the loop point
    const siblings = n.parent && 'children' in n.parent ? n.parent.children : []
    if (siblings.some(b => sameSlot(n, b) && tracksOf.has(b.id) && handsOff(list, tracksOf.get(b.id)!, D))) continue // hand-off loop

    for (const { path, res } of broken) {
      const what = `${pathLabel(path)} on "${n.name}"`
      const range = `starts at ${formatValue(res.start, path)} and ends at ${formatValue(res.end, path)}`
      if (res.rotation) {
        const { delta, folds, nearestTurns } = res.rotation
        const fixes: Fix[] = []
        if (folds) fixes.push({ id: 'repeats', label: `Mark as ${folds}-fold symmetric`, mark: true })
        fixes.push({ id: 'snap-turns', label: `Snap to ${s(Math.abs(nearestTurns) || 1, 'full turn')}` })
        fixes.push({ id: 'close', label: 'Return to start' })
        add({
          key: key('rotation', n.id, pathKey(path)), check: 'rotation', severity: folds ? 'info' : 'error', nodeIds: [n.id], path,
          title: `${what} ends ${round1(delta)}° from where it started`,
          detail: folds
            ? `Seamless only if the layer looks the same every ${round1(Math.abs(delta))}° (${folds}-fold symmetry), like a hexagon or a ${folds}-spoke wheel. Confirm it, or snap to a full turn.`
            : `It ${range}, so it jumps at the loop point. Snapping stretches every keyframe evenly so it ends on a full turn.`,
          fixes,
        })
      } else if (res.shift) {
        const { delta, tiles } = res.shift
        const mark: Fix = { id: 'repeats', label: `Mark as repeating every ${round1(Math.abs(delta))} px`, mark: true }
        add({
          key: key('seam', n.id, pathKey(path)), check: 'seam', severity: tiles ? 'info' : 'error', nodeIds: [n.id], path,
          title: `${what} ends ${round1(Math.abs(delta))} px from where it started`,
          detail: tiles
            ? `That's 1/${tiles} of the layer's ${pathKey(path) === 'TRANSLATION_X' ? 'width' : 'height'}, so it is probably a repeating pattern that loops seamlessly. Confirm it, or return it to the start.`
            : `It ${range}, so it jumps at the loop point. If the layer is a repeating pattern that looks the same after ${round1(Math.abs(delta))} px, mark it.`,
          fixes: tiles ? [mark, { id: 'close', label: 'Return to start' }] : [{ id: 'close', label: 'Return to start at loop end' }, mark],
        })
      } else add({
        key: key('seam', n.id, pathKey(path)), check: 'seam', severity: 'error', nodeIds: [n.id], path,
        title: `${what} doesn't end where it starts`,
        detail: `It ${range}, so it jumps at the loop point.`,
        fixes: [{ id: 'close', label: 'Return to start at loop end' }],
      })
    }
  }

  // ---- animation styles: their keyframes aren't exposed as editable tracks, so only timing is checked ----
  if (styledNodes.length && D != null) {
    const past = styledNodes.filter(x => x.end > D + 1e-3)
    add({
      key: key('styles', frame.id), check: 'styles', severity: past.length ? 'warn' : 'info', nodeIds: styledNodes.map(x => x.node.id),
      title: `${s(styledNodes.length, 'layer')} ${styledNodes.length === 1 ? 'uses' : 'use'} animation styles`,
      detail: (past.length ? `${s(past.length, 'style')} ${past.length === 1 ? 'runs' : 'run'} past the loop end. ` : '') +
        'Loop Doctor can check keyframes but not where a style ends, so play the loop point to check these by eye.',
      fixes: [],
    })
  }

  // ---- export ----
  const ew = exportWidthIssue(frame.width, settings.exportWidth)
  if (ew) add({
    key: key('export-width', frame.id, String(settings.exportWidth)), check: 'export-width', severity: 'warn', nodeIds: [frame.id],
    title: `Can't export at ${settings.exportWidth} px wide`,
    detail: `Video export stops at 10× the frame's size, so this ${Math.round(frame.width)} px frame exports at most ${ew.maxWidth} px wide and comes out blurry when scaled up. Export a copy rescaled to ${settings.exportWidth} px; rescaling scales the motion too.`,
    fixes: [{ id: 'export-copy', label: `Make a ${settings.exportWidth} px copy` }],
  })
  if (all.length > settings.nodeLimit) add({
    key: key('nodes', frame.id), check: 'nodes', severity: 'warn', nodeIds: [frame.id],
    title: `${all.length.toLocaleString('en-US')} layers`,
    detail: `Large frames are slow to render and export can time out. Above ${settings.nodeLimit.toLocaleString('en-US')} layers, flatten or rasterize parts that don't move.`, fixes: [],
  })
  if (vectors > settings.vectorLimit) add({
    key: key('vectors', frame.id), check: 'vectors', severity: 'warn', nodeIds: [frame.id],
    title: `${vectors.toLocaleString('en-US')} vector layers`,
    detail: 'Every vector is redrawn on every frame. A frame with hundreds of stars timed out at every export size until the static sky was replaced with an image.', fixes: [],
  })
  if (keyframes > settings.keyframeLimit) add({
    key: key('keyframes', frame.id), check: 'keyframes', severity: 'info', nodeIds: [frame.id],
    title: `${keyframes.toLocaleString('en-US')} keyframes`,
    detail: 'Densely sampled keyframes make exports slower. If export times out, sample less often, or export at a smaller width.', fixes: [],
  })
  const heavy = [...new Set([...blurNodes, ...(shadowNodes.length > settings.shadowLimit ? shadowNodes : []), ...animatedEffectNodes])]
  if (heavy.length) add({
    key: key('effects', frame.id, heavy.map(n => n.id).sort().join(',')), check: 'effects', severity: 'warn', nodeIds: heavy.map(n => n.id),
    title: `Blur, shadow or glow on ${s(heavy.length, 'layer')}`,
    detail: [
      blurNodes.length ? `${s(blurNodes.length, 'layer')} with blur` : '',
      shadowNodes.length > settings.shadowLimit ? `${s(shadowNodes.length, 'layer')} with shadows or glows` : '',
      animatedEffectNodes.length ? `${s(animatedEffectNodes.length, 'layer')} with animated effects` : '',
    ].filter(Boolean).join(', ') + '. These are re-rendered every frame; glows on 14 layers made every 60 fps export time out, even at 480 px. Turning them off hides the effects but keeps them in the file.',
    fixes: [{ id: 'effects-off', label: 'Turn these effects off' }],
  })

  // ---- bounds ----
  const fb = frame.absoluteBoundingBox
  if (fb && 'children' in frame) {
    const outside = (b: Rect | null) => !!b && (b.x < fb.x - 0.5 || b.y < fb.y - 0.5 || b.x + b.width > fb.x + fb.width + 0.5 || b.y + b.height > fb.y + fb.height + 0.5)
    const fully = (b: Rect | null) => !!b && (b.x >= fb.x + fb.width || b.y >= fb.y + fb.height || b.x + b.width <= fb.x || b.y + b.height <= fb.y)
    const rb = (c: SceneNode) => ('absoluteRenderBounds' in c ? c.absoluteRenderBounds : c.absoluteBoundingBox)
    const kids = frame.children.filter(c => c.visible)
    const spill = kids.filter(c => outside(rb(c)))
    if (!frame.clipsContent) add({
      key: key('clip', frame.id), check: 'clip', severity: 'error', nodeIds: [frame.id],
      title: 'Clip content is off',
      detail: (spill.length ? `${s(spill.length, 'layer')} ${spill.length === 1 ? 'reaches' : 'reach'} past the frame's edges. ` : '') +
        'Without clipping, anything that moves past the edge shows on the canvas and in the cover image, and export can include it.',
      fixes: [{ id: 'clip-on', label: 'Turn on Clip content' }],
    })
    const off = kids.filter(c => fully(c.absoluteBoundingBox) && !animatedAncestors.has(c.id))
    if (off.length) add({
      key: key('offstage', frame.id, off.map(n => n.id).sort().join(',')), check: 'offstage', severity: 'info', nodeIds: off.map(n => n.id),
      title: `${s(off.length, 'layer')} entirely outside the frame`,
      detail: `${off.slice(0, 3).map(n => `"${n.name}"`).join(', ')}${off.length > 3 ? '…' : ''} ${off.length === 1 ? 'sits' : 'sit'} outside the frame and ${off.length === 1 ? 'doesn\'t' : 'don\'t'} move, so ${off.length === 1 ? 'it is' : 'they are'} never seen but still rendered.`,
      fixes: [{ id: 'hide', label: 'Hide them' }],
    })
  }

  // ---- split ignored ----
  const ignoredKeys = new Set<string>()
  const seen = new Set<string>()
  for (const i of issues) for (const id of i.nodeIds.slice(0, 1)) {
    if (seen.has(id)) continue; seen.add(id)
    const node = all.find(n => n.id === id) || (id === frame.id ? frame : null)
    if (node) store.ignored(node).forEach(k => ignoredKeys.add(k))
  }
  return {
    frame: { id: frame.id, name: frame.name, width: Math.round(frame.width), height: Math.round(frame.height), duration: D, nodes: all.length, animatedLayers, keyframes },
    issues: sortIssues(issues.filter(i => !ignoredKeys.has(i.key))),
    ignored: sortIssues(issues.filter(i => ignoredKeys.has(i.key))),
  }
}

// ---------- fixes ----------
function field(p: TrackPath): KeyframeField {
  if (p.kind === 'prop') return { type: 'PROPERTY', name: p.name as KeyframePropertyFieldName }
  if (p.kind === 'paint') return p.propertyId
    ? { type: 'INDEXED_ITEM', collection: p.collection, index: p.index, propertyId: p.propertyId }
    : { type: 'INDEXED_ITEM', collection: p.collection, index: p.index }
  return p.propertyId
    ? { type: 'INDEXED_ITEM', collection: 'effects', index: p.index, propertyId: p.propertyId }
    : { type: 'INDEXED_ITEM', collection: 'effects', index: p.index, field: p.field as EffectKeyframeFieldName }
}
function trackAt(n: Motion, p: TrackPath): Track {
  const r = readTracks(n)
  const t = r.ok && r.list.find(x => pathKey(x.path) === pathKey(p))
  if (!t) throw new Error(`"${n.name}" no longer has that track. Scan again.`)
  return t.track
}
const write = (n: Motion, p: TrackPath, t: Track) => n.applyManualKeyframeTrack(field(p), t as unknown as ManualKeyframeTrackInput)

/** Applies one fix. Returns a sentence for the panel's live region. `setRepeat` stores a confirmed symmetry or tile size. */
export async function applyFix(issue: Issue, fixId: string, settings: Settings, setRepeat: (n: BaseNode, track: string, by: number) => void): Promise<string> {
  const frame = (await figma.getNodeByIdAsync(issue.frameId)) as FrameNode | null
  if (!frame) throw new Error('The frame is gone. Select another frame.')
  const D = timelineOf(frame)?.duration ?? 0
  const node = (await figma.getNodeByIdAsync(issue.nodeIds[0])) as Motion | null
  if (!node) throw new Error('That layer is gone. Scan again.')
  const p = issue.path

  switch (fixId) {
    case 'close': write(node, p!, closeLoop(trackAt(node, p!), D)); return `${pathLabel(p!)} on "${node.name}" now returns to its start value at ${sec(D)}.`
    case 'trim': write(node, p!, trimmed(trackAt(node, p!), D)); return `Removed the keyframes after ${sec(D)} on "${node.name}".`
    case 'snap-turns': {
      const t = trackAt(node, p!)
      const delta = (valueAt(trimmed(t, D), D)!.value as number) - (valueAt(t, 0)!.value as number)
      const turns = Math.round(delta / 360) || (delta < 0 ? -1 : 1)
      write(node, p!, snapRotation(t, D, turns * 360))
      return `"${node.name}" now turns ${Math.abs(turns)} full ${Math.abs(turns) === 1 ? 'turn' : 'turns'} per loop.`
    }
    case 'repeats': {
      const t = trackAt(node, p!)
      const by = Math.abs((valueAt(t, D)!.value as number) - (valueAt(t, 0)!.value as number))
      setRepeat(node, pathKey(p!), by)
      const rot = pathKey(p!) === 'ROTATION'
      return `Noted: "${node.name}" looks the same every ${round1(by)}${rot ? '°' : ' px'}, so it loops.`
    }
    case 'remove-track': node.removeManualKeyframeTrack(field(p!)); return `Removed the ${pathLabel(p!).toLowerCase()} keyframes from the frame.`
    case 'size-start': case 'size-end': {
      const r = readTracks(frame)
      if (!r.ok) throw new Error(r.error)
      const at = (name: string) => {
        const tr = r.list.find(x => x.path.kind === 'prop' && x.path.name === name)
        return tr ? (valueAt(tr.track, fixId === 'size-start' ? 0 : D)!.value as number) : (name === 'WIDTH' ? frame.width : frame.height)
      }
      const w = at('WIDTH'), h = at('HEIGHT')
      for (const name of ['WIDTH', 'HEIGHT'] as const)
        if (r.list.some(x => x.path.kind === 'prop' && x.path.name === name)) (frame as unknown as Motion).removeManualKeyframeTrack({ type: 'PROPERTY', name })
      frame.resizeWithoutConstraints(w, h)
      return `The frame is now a fixed ${Math.round(w)}×${Math.round(h)}.`
    }
    case 'retime': return retime(frame, D, settings.retimeTo)
    case 'export-copy': {
      const copy = frame.clone() // clone() lands on the current page; put it next to the original instead
      const parent = frame.parent as BaseNode & ChildrenMixin
      parent.insertChild(parent.children.indexOf(frame) + 1, copy)
      copy.rescale(settings.exportWidth / frame.width)
      copy.name = `${frame.name} @${settings.exportWidth} (export)`
      placeBeside(frame, copy)
      return `Made "${copy.name}", ${Math.round(copy.width)}×${Math.round(copy.height)}, beside the original. Export that copy at 1×.`
    }
    case 'effects-off': {
      let count = 0
      for (const id of issue.nodeIds) {
        const n = (await figma.getNodeByIdAsync(id)) as (SceneNode & BlendMixin) | null
        if (!n || !('effects' in n)) continue
        n.effects = n.effects.map(e => (e.visible ? (count++, { ...e, visible: false }) : e))
      }
      return `Turned off ${s(count, 'effect')}. They're still in the file; turn them back on in the Effects panel.`
    }
    case 'clip-on': frame.clipsContent = true; return 'Clip content is on.'
    case 'hide': {
      for (const id of issue.nodeIds) { const n = (await figma.getNodeByIdAsync(id)) as SceneNode | null; if (n) n.visible = false }
      return `Hid ${s(issue.nodeIds.length, 'layer')}.`
    }
  }
  throw new Error('Unknown fix: ' + fixId)
}

/** Scales every keyframe and style timing in the frame, then sets the new timeline length. */
export function retime(frame: FrameNode, from: number, to: number): string {
  const f = to / from
  let tracks = 0
  for (const n of [frame as SceneNode, ...frame.findAll(() => true)]) {
    if (!hasMotion(n)) continue
    const r = readTracks(n)
    if (!r.ok) continue
    for (const { path, track } of r.list) { write(n, path, retimeTrack(track, f)); tracks++ }
    try {
      const st = n.animationStyles || []
      if (st.length) (n as unknown as { animationStyles: AppliedAnimationStyle[] }).animationStyles = st.map(x => ({
        ...x, timelineOffset: (x.timelineOffset || 0) * f, ...('duration' in x && x.duration ? { duration: x.duration * f } : {}),
      }))
    } catch { /* leave styles as they are */ }
  }
  const tl = timelineOf(frame)!
  ;(frame as unknown as Motion).setTimelineDuration(tl.id, to)
  return `Retimed ${s(tracks, 'track')} from ${sec(from)} to ${sec(to)}.`
}

/** Puts `copy` to the right of `frame`, past any sibling it would overlap. */
function placeBeside(frame: FrameNode, copy: FrameNode) {
  const siblings = (frame.parent && 'children' in frame.parent ? frame.parent.children : []).filter(c => c !== copy)
  let x = frame.x + frame.width + 160
  const hits = () => siblings.find(c => x < c.x + c.width && x + copy.width > c.x && frame.y < c.y + c.height && frame.y + copy.height > c.y)
  for (let h = hits(), i = 0; h && i < 200; h = hits(), i++) x = h.x + h.width + 160
  copy.x = x; copy.y = frame.y
}
