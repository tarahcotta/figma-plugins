// Loop Doctor: pure logic. No `figma` global here, so test-logic.mjs can run it in Node.
// Everything that reads or writes the document lives in scan.ts.

export type Severity = 'error' | 'warn' | 'info'
export type Check =
  | 'seam' | 'rotation' | 'late' | 'frame-track' | 'duration' | 'styles'
  | 'export-width' | 'nodes' | 'vectors' | 'keyframes' | 'effects' | 'clip' | 'offstage' | 'unreadable'

export type Group = 'Loop seams' | 'Frame' | 'Length' | 'Export' | 'Bounds'
export const GROUP_OF: Record<Check, Group> = {
  seam: 'Loop seams', rotation: 'Loop seams', late: 'Loop seams', styles: 'Loop seams', unreadable: 'Loop seams',
  'frame-track': 'Frame', duration: 'Length',
  'export-width': 'Export', nodes: 'Export', vectors: 'Export', keyframes: 'Export', effects: 'Export',
  clip: 'Bounds', offstage: 'Bounds',
}
export const GROUP_ORDER: Group[] = ['Frame', 'Length', 'Loop seams', 'Export', 'Bounds']

// mark: the action only records that something is intended; it changes nothing in the file, so it is never the primary button.
export interface Fix { id: string; label: string; mark?: boolean }
export interface Issue {
  key: string            // stable: check + node + track path. Used to ignore an issue.
  check: Check
  severity: Severity
  frameId: string
  nodeIds: string[]      // layers the issue is about (Select selects these)
  title: string
  detail: string
  fixes: Fix[]
  path?: TrackPath
}

export interface Settings {
  maxSeconds: number      // timelines this long or longer are flagged (Figma's riff limit rejected exactly 30 s)
  retimeTo: number        // the one-click retime target
  exportWidth: number     // width in px you plan to export the video at
  nodeLimit: number
  vectorLimit: number
  keyframeLimit: number
  shadowLimit: number     // drop or inner shadows on more layers than this are flagged
}
export const DEFAULT_SETTINGS: Settings = {
  maxSeconds: 30, retimeTo: 29, exportWidth: 2160, nodeLimit: 1500, vectorLimit: 400, keyframeLimit: 10000, shadowLimit: 4,
}
export const EXPORT_SCALE_CAP = 10 // Figma clamps video export to 10× the frame's size

// ---------- tracks ----------
// Mirrors the Plugin API shapes loosely, so tests can build them by hand.
export type Value =
  | { type: 'FLOAT'; value: number }
  | { type: 'COLOR'; value: { r: number; g: number; b: number; a: number } }
  | { type: 'VECTOR'; value: { x: number; y: number } }
  | { type: string; value: unknown }
export interface Keyframe { id?: string; timelinePosition: number; value: Value; easing?: unknown }
export interface Track { id?: string; baseValue?: Value; keyframes: Keyframe[] }

/** Where a track lives inside node.manualKeyframeTracks. */
export type TrackPath =
  | { kind: 'prop'; name: string }
  | { kind: 'paint'; collection: 'fills' | 'strokes'; index: number; propertyId?: string }
  | { kind: 'effect'; index: number; field?: string; propertyId?: string }

export const pathKey = (p: TrackPath): string =>
  p.kind === 'prop' ? p.name
    : p.kind === 'paint' ? `${p.collection}[${p.index}]${p.propertyId ? '.' + p.propertyId : ''}`
    : `effects[${p.index}].${p.field || p.propertyId}`

export function pathLabel(p: TrackPath): string {
  if (p.kind === 'prop') return ({
    TRANSLATION_X: 'Position X', TRANSLATION_Y: 'Position Y', TRANSLATION_XY: 'Position', ROTATION: 'Rotation',
    SCALE_X: 'Scale X', SCALE_Y: 'Scale Y', SCALE_XY: 'Scale', OPACITY: 'Opacity', WIDTH: 'Width', HEIGHT: 'Height',
    CORNER_RADIUS: 'Corner radius', STROKE_WEIGHT: 'Stroke weight', PATH_TRIM_START: 'Trim start', PATH_TRIM_END: 'Trim end',
  } as Record<string, string>)[p.name] || p.name.toLowerCase().replace(/_/g, ' ')
  if (p.kind === 'paint') return `${p.collection === 'fills' ? 'Fill' : 'Stroke'} ${p.index + 1}${p.propertyId ? ' shader property' : ' color'}`
  return `Effect ${p.index + 1} ${(p.field || 'shader property').toLowerCase().replace(/_/g, ' ')}`
}

const isTrack = (t: unknown): t is Track => !!t && Array.isArray((t as Track).keyframes)

/** Every track in a manualKeyframeTracks object, with its path. */
export function walkTracks(tracks: Record<string, unknown> | null | undefined): { path: TrackPath; track: Track }[] {
  const out: { path: TrackPath; track: Track }[] = []
  if (!tracks) return out
  for (const [name, t] of Object.entries(tracks)) {
    if (name === 'fills' || name === 'strokes') {
      for (const [i, pt] of Object.entries((t || {}) as Record<string, unknown>)) {
        const index = Number(i)
        if (isTrack(pt)) out.push({ path: { kind: 'paint', collection: name, index }, track: pt })
        else for (const [pid, st] of Object.entries(((pt as { properties?: Record<string, unknown> }) || {}).properties || {}))
          if (isTrack(st)) out.push({ path: { kind: 'paint', collection: name, index, propertyId: pid }, track: st })
      }
    } else if (name === 'effects') {
      for (const [i, et] of Object.entries((t || {}) as Record<string, Record<string, unknown>>)) {
        const index = Number(i)
        for (const [field, ft] of Object.entries(et || {})) {
          if (field === 'properties') {
            for (const [pid, st] of Object.entries((ft || {}) as Record<string, unknown>))
              if (isTrack(st)) out.push({ path: { kind: 'effect', index, propertyId: pid }, track: st })
          } else if (isTrack(ft)) out.push({ path: { kind: 'effect', index, field }, track: ft })
        }
      }
    } else if (isTrack(t)) out.push({ path: { kind: 'prop', name }, track: t })
  }
  return out
}

/** Returns a copy of `tracks` with the track at `path` replaced. */
export function setTrack(tracks: Record<string, unknown>, path: TrackPath, track: Track): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(tracks || {}))
  if (path.kind === 'prop') copy[path.name] = track
  else if (path.kind === 'paint') {
    const col = (copy[path.collection] = copy[path.collection] || {})
    if (path.propertyId) { col[path.index] = col[path.index] || { properties: {} }; col[path.index].properties[path.propertyId] = track }
    else col[path.index] = track
  } else {
    const col = (copy.effects = copy.effects || {})
    const e = (col[path.index] = col[path.index] || {})
    if (path.propertyId) { e.properties = e.properties || {}; e.properties[path.propertyId] = track }
    else e[path.field as string] = track
  }
  return copy
}

// ---------- values ----------
const sorted = (t: Track) => t.keyframes.slice().sort((a, b) => a.timelinePosition - b.timelinePosition)

function numbers(v: Value): number[] | null {
  const x = v.value as any
  if (v.type === 'FLOAT') return [x]
  if (v.type === 'COLOR') return [x.r, x.g, x.b, x.a]
  if (v.type === 'VECTOR') return [x.x, x.y]
  if (x && typeof x === 'object' && Object.values(x).every(n => typeof n === 'number')) return Object.values(x) as number[]
  if (typeof x === 'number') return [x]
  return null
}
function fromNumbers(like: Value, n: number[]): Value {
  if (like.type === 'FLOAT') return { type: 'FLOAT', value: n[0] }
  if (like.type === 'COLOR') return { type: 'COLOR', value: { r: n[0], g: n[1], b: n[2], a: n[3] } }
  if (like.type === 'VECTOR') return { type: 'VECTOR', value: { x: n[0], y: n[1] } }
  if (like.value && typeof like.value === 'object') {
    const keys = Object.keys(like.value as object); const o: Record<string, number> = {}
    keys.forEach((k, i) => (o[k] = n[i])); return { type: like.type, value: o } as Value
  }
  return { type: like.type, value: n[0] } as Value
}

/** Tolerance per field: below this, a difference is invisible. */
export function tolerance(p: TrackPath): number {
  if (p.kind !== 'prop') return 1 / 255 + 1e-6
  if (/^SCALE|OPACITY|PATH_TRIM/.test(p.name)) return 0.002
  if (/ROTATION/.test(p.name)) return 0.05
  return 0.25 // pixels
}

/**
 * Value at time t. Before the first keyframe the first value holds, after the last the last value holds.
 * Between keyframes this interpolates linearly, which ignores easing: exact at keyframes, an estimate between.
 */
export function valueAt(track: Track, t: number): Value | null {
  const k = sorted(track)
  if (!k.length) return null
  if (t <= k[0].timelinePosition) return k[0].value
  if (t >= k[k.length - 1].timelinePosition) return k[k.length - 1].value
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].timelinePosition) {
      const a = k[i - 1], b = k[i], na = numbers(a.value), nb = numbers(b.value)
      if (!na || !nb) return a.value
      const f = (t - a.timelinePosition) / (b.timelinePosition - a.timelinePosition || 1)
      return fromNumbers(a.value, na.map((x, j) => x + (nb[j] - x) * f))
    }
  }
  return k[k.length - 1].value
}

export function difference(a: Value | null, b: Value | null): number {
  if (!a || !b) return 0
  const na = numbers(a), nb = numbers(b)
  if (!na || !nb) return JSON.stringify(a.value) === JSON.stringify(b.value) ? 0 : Infinity
  return Math.max(...na.map((x, i) => Math.abs(x - nb[i])))
}

export function formatValue(v: Value | null, p?: TrackPath): string {
  if (!v) return '–'
  const x = v.value as any
  const r = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d)
  if (v.type === 'FLOAT') {
    if (p && p.kind === 'prop' && /ROTATION/.test(p.name)) return r(x) + '°'
    if (p && p.kind === 'prop' && /SCALE|OPACITY|TRIM/.test(p.name)) return r(x, 2)
    return r(x)
  }
  if (v.type === 'COLOR') {
    const h = (n: number) => Math.round(n * 255).toString(16).padStart(2, '0').toUpperCase()
    return '#' + h(x.r) + h(x.g) + h(x.b) + (x.a < 1 ? ` ${Math.round(x.a * 100)}%` : '')
  }
  if (v.type === 'VECTOR') return `${r(x.x)}, ${r(x.y)}`
  return JSON.stringify(x)
}

// ---------- seam analysis ----------
export interface SeamResult {
  ok: boolean
  start: Value | null
  end: Value | null
  late: number             // keyframes after the loop end (they never play)
  rotation?: { delta: number; folds: number | null; nearestTurns: number }
  shift?: { delta: number; tiles: number | null }
}

/**
 * Does this track end where it started? `repeat` is a distance the user confirmed the layer looks the same after:
 * degrees for rotation (symmetry), pixels for position (a tiling pattern). 0 means none.
 */
export function analyseSeam(track: Track, path: TrackPath, duration: number, repeat = 0, size?: { w: number; h: number }): SeamResult {
  const k = sorted(track)
  const late = k.filter(f => f.timelinePosition > duration + 1e-6).length
  const start = valueAt(track, 0), end = valueAt(track, duration)
  const tol = tolerance(path)
  const name = path.kind === 'prop' ? path.name : ''
  if (start && start.type === 'FLOAT' && /ROTATION/.test(name)) {
    const delta = (end!.value as number) - (start.value as number)
    const ok = offBy(delta, 360) <= tol || (repeat > 0 && offBy(delta, repeat) <= tol)
    const n = Math.abs(delta) > tol ? 360 / Math.abs(delta) : 0
    const folds = isWhole(n) && Math.round(n) >= 2 ? Math.round(n) : null
    return { ok, start, end, late, rotation: { delta, folds, nearestTurns: Math.round(delta / 360) } }
  }
  if (start && start.type === 'FLOAT' && (name === 'TRANSLATION_X' || name === 'TRANSLATION_Y')) {
    const delta = (end!.value as number) - (start.value as number)
    const ok = Math.abs(delta) <= tol || (repeat > 0 && offBy(delta, repeat) <= tol)
    // A layer that moves by a whole fraction of its own size is usually a tiled pattern (two copies of a star field).
    const side = size ? (name === 'TRANSLATION_X' ? size.w : size.h) : 0
    const tiles = side && Math.abs(delta) > tol && isWhole(side / Math.abs(delta)) && Math.round(side / Math.abs(delta)) >= 2 ? Math.round(side / Math.abs(delta)) : null
    return { ok, start, end, late, shift: { delta, tiles } }
  }
  return { ok: difference(start, end) <= tol, start, end, late }
}
const offBy = (x: number, step: number) => Math.abs(x - Math.round(x / step) * step)

/**
 * Hand-off loops: layer A ends exactly where its sibling B starts (rings moving one slot down a tunnel).
 * Each layer jumps, but the picture doesn't, so A's seam is fine. Both lists are walkTracks() output.
 */
export function handsOff(a: { path: TrackPath; track: Track }[], b: { path: TrackPath; track: Track }[], duration: number): boolean {
  if (!a.length || a.length !== b.length) return false
  return a.every(x => {
    const y = b.find(t => pathKey(t.path) === pathKey(x.path))
    return !!y && difference(valueAt(x.track, duration), valueAt(y.track, 0)) <= tolerance(x.path) * 2
  })
}
const isWhole = (x: number) => Math.abs(x - Math.round(x)) < 0.01

// ---------- fixes (return new tracks; scan.ts writes them) ----------
const keepIds = (t: Track, keyframes: Keyframe[]): Track => ({ ...(t.id ? { id: t.id } : {}), ...(t.baseValue ? { baseValue: t.baseValue } : {}), keyframes })
const EASE = { type: 'EASE_IN_AND_OUT' }

/** Make the value at the loop end equal the start: edit a keyframe sitting at the end, or add one there. */
export function closeLoop(track: Track, duration: number): Track {
  const k = trimmed(track, duration).keyframes
  const start = valueAt(track, 0)!
  const last = k[k.length - 1]
  if (Math.abs(last.timelinePosition - duration) < 1e-3) return keepIds(track, [...k.slice(0, -1), { ...last, value: start }])
  return keepIds(track, [...k, { timelinePosition: duration, value: start, easing: last.easing || EASE }])
}

/** Remove keyframes after the loop end; a keyframe at the end keeps the (estimated) value the loop used to cut at. */
export function trimmed(track: Track, duration: number): Track {
  const k = sorted(track)
  const inside = k.filter(f => f.timelinePosition <= duration + 1e-6)
  if (inside.length === k.length) return keepIds(track, k)
  const endValue = valueAt(track, duration)!
  const next = k[inside.length]
  const atEnd = inside.length && Math.abs(inside[inside.length - 1].timelinePosition - duration) < 1e-3
  return keepIds(track, atEnd ? inside : [...inside, { timelinePosition: duration, value: endValue, easing: next.easing || EASE }])
}

/**
 * Stretch a rotation so it ends on `target` degrees past its start (a whole turn, or a multiple of a symmetry angle).
 * Every keyframe scales around the start value, so speed stays even and the motion keeps its shape.
 */
export function snapRotation(track: Track, duration: number, target: number): Track {
  const t = trimmed(track, duration)
  const start = valueAt(t, 0)!.value as number
  const delta = (valueAt(t, duration)!.value as number) - start
  if (Math.abs(delta) < 1e-9) return closeLoop(track, duration)
  const f = target / delta
  const k = t.keyframes.map(kf => ({ ...kf, value: { type: 'FLOAT', value: start + ((kf.value.value as number) - start) * f } as Value }))
  const last = k[k.length - 1]
  if (Math.abs(last.timelinePosition - duration) > 1e-3) k.push({ timelinePosition: duration, value: { type: 'FLOAT', value: start + target }, easing: last.easing || EASE })
  return keepIds(t, k)
}

/** Scale every keyframe time by `factor` (retiming a loop to a new length). */
export function retimeTrack(track: Track, factor: number): Track {
  return keepIds(track, track.keyframes.map(k => ({ ...k, timelinePosition: round3(k.timelinePosition * factor) })))
}
const round3 = (x: number) => Math.round(x * 1000) / 1000

// ---------- export & frame checks ----------
export function exportWidthIssue(frameWidth: number, target: number): { maxWidth: number; scale: number } | null {
  const maxWidth = Math.floor(frameWidth * EXPORT_SCALE_CAP)
  return maxWidth < target ? { maxWidth, scale: target / frameWidth } : null
}

export function durationIssue(duration: number, s: Settings): boolean {
  return duration >= s.maxSeconds - 1e-6
}

/** One line per issue, for "Copy report". */
export function reportText(frameName: string, issues: Issue[]): string {
  if (!issues.length) return `${frameName}: no problems found.`
  const lines = [`${frameName}: ${issues.length} ${issues.length === 1 ? 'problem' : 'problems'}`]
  for (const g of GROUP_ORDER) {
    const inGroup = issues.filter(i => GROUP_OF[i.check] === g)
    if (!inGroup.length) continue
    lines.push('', g)
    for (const i of inGroup) lines.push(`- [${SEVERITY_LABEL[i.severity]}] ${i.title}. ${i.detail}`)
  }
  return lines.join('\n')
}
export const SEVERITY_LABEL: Record<Severity, string> = { error: 'Breaks the loop', warn: 'Risk', info: 'Check' }

export function sortIssues(issues: Issue[]): Issue[] {
  const rank = { error: 0, warn: 1, info: 2 }
  return issues.slice().sort((a, b) =>
    GROUP_ORDER.indexOf(GROUP_OF[a.check]) - GROUP_ORDER.indexOf(GROUP_OF[b.check]) || rank[a.severity] - rank[b.severity])
}
