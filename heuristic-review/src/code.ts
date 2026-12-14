// Heuristic Review — main thread. Stores each evaluator's findings under their own key, so people
// working at the same time never overwrite each other. The panel (ui.html) only renders what this sends.
import {
  Finding, Person, Settings, UserStore, emptySettings, emptyUser, coverage, countsTSV, fixFirstTSV, groups,
  rows, stickiesText, teamStatus, visibleFindings, HEURISTICS, SEVERITY,
} from './logic'

const USER_KEY = 'hr.user.'
const SETTINGS_KEY = 'hr.settings'
const PINS_MARK = 'hr.pins'

figma.showUI(__html__, { width: 380, height: 640, themeColors: true, title: 'Heuristic Review' })

// Startup steps and errors go to the panel (and the console), so a stuck or failed start says where it stopped.
function status(step: string) { console.log('[Heuristic Review] ' + step); figma.ui.postMessage({ type: 'status', step }) }
function report(where: string, e: unknown) {
  const msg = e instanceof Error ? `${e.name}: ${e.message}\n${e.stack || ''}` : String(e)
  console.error('[Heuristic Review] ' + where, e)
  figma.ui.postMessage({ type: 'error', where, msg })
}
status('Plugin started')

function currentPerson(): Person {
  try {
    const u = figma.currentUser
    return { id: (u && u.id) || 'me', name: (u && u.name) || 'You' }
  } catch (e) {
    report('Reading your Figma name', e)
    return { id: 'me', name: 'You' }
  }
}
const me: Person = currentPerson()
status('Signed in as ' + me.name)

// ---------- storage ----------
function readJSON<T extends object>(key: string, fallback: () => T): T {
  const raw = figma.root.getPluginData(key)
  if (!raw) return fallback()
  try { return Object.assign(fallback(), JSON.parse(raw)) } catch { return fallback() }
}
const readSettings = () => readJSON<Settings>(SETTINGS_KEY, emptySettings)
const writeSettings = (s: Settings) => figma.root.setPluginData(SETTINGS_KEY, JSON.stringify(s))
const readMine = () => readJSON<UserStore & { person?: Person }>(USER_KEY + me.id, emptyUser)
function writeMine(s: UserStore) { figma.root.setPluginData(USER_KEY + me.id, JSON.stringify({ ...s, person: me })) }

function readAll(): { person: Person; store: UserStore }[] {
  return figma.root.getPluginDataKeys().filter(k => k.startsWith(USER_KEY)).map(k => {
    const store = readJSON<UserStore & { person?: Person }>(k, emptyUser)
    return { person: store.person || { id: k.slice(USER_KEY.length), name: 'Someone' }, store }
  })
}

// ---------- selection ----------
function screenOf(node: BaseNode): SceneNode | null {
  let n: BaseNode | null = node
  while (n && n.parent && n.parent.type !== 'PAGE') n = n.parent
  return n && n.parent && n.parent.type === 'PAGE' ? (n as SceneNode) : null
}
const isPin = (n: BaseNode | null) => {
  for (let x = n; x; x = x.parent) if ('getPluginData' in x && x.getPluginData(PINS_MARK) === '1') return true
  return false
}

function selectionInfo() {
  const sel = figma.currentPage.selection
  if (sel.length !== 1) return { ok: false, reason: sel.length ? 'Select one layer at a time.' : 'Select the layer the problem is about.' }
  const node = sel[0]
  if (isPin(node)) {
    const id = pinFindingId(node)
    return { ok: false, reason: 'That’s a finding pin.', pinFinding: id }
  }
  const screen = screenOf(node)
  if (!screen) return { ok: false, reason: 'Select a layer inside a screen.' }
  return { ok: true, nodeId: node.id, layerName: node.name, screenId: screen.id, screenName: screen.name }
}
function pinFindingId(node: BaseNode): string | null {
  for (let x: BaseNode | null = node; x; x = x.parent) {
    const id = 'getPluginData' in x ? x.getPluginData('hr.finding') : ''
    if (id) return id
  }
  return null
}

function screensOnPage(): { id: string; name: string }[] {
  return figma.currentPage.children
    .filter(n => (n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'SECTION' || n.type === 'COMPONENT_SET') && !isPin(n))
    .map(n => ({ id: n.id, name: n.name }))
}

// ---------- pins ----------
const SEV_PIN: [RGB, RGB][] = [
  [{ r: .32, g: .32, b: .36 }, { r: .97, g: .97, b: .97 }],
  [{ r: .32, g: .32, b: .36 }, { r: .88, g: .88, b: .9 }],
  [{ r: .57, g: .25, b: .05 }, { r: .996, g: .953, b: .78 }],
  [{ r: .73, g: .11, b: .11 }, { r: .996, g: .886, b: .886 }],
  [{ r: 1, g: 1, b: 1 }, { r: .73, g: .11, b: .11 }],
]

async function drawPins(settings: Settings, all: Finding[]) {
  for (const n of figma.currentPage.children.filter(n => n.getPluginData(PINS_MARK) === '1')) n.remove()
  // The canvas is shared: in team mode nothing goes on it until the reveal, or everyone could see everyone's ratings.
  if (settings.mode === 'team' && !settings.revealedAt) return
  const onPage = visibleFindings(all, me.id, settings).filter(f => f.pageId === figma.currentPage.id)
  if (!onPage.length) return
  await figma.loadFontAsync({ family: 'Inter', style: 'Semi Bold' })
  const perNode = new Map<string, number>()
  const pins: SceneNode[] = []
  for (const f of onPage) {
    const target = await figma.getNodeByIdAsync(f.nodeId)
    if (!target || !('absoluteBoundingBox' in target) || !target.absoluteBoundingBox) continue
    const box = target.absoluteBoundingBox
    const i = perNode.get(f.nodeId) || 0
    perNode.set(f.nodeId, i + 1)
    const [fg, bg] = SEV_PIN[f.severity]
    const pin = figma.createFrame()
    pin.name = `H${f.heuristic} · ${f.severity} · ${f.problem.slice(0, 40)}`
    pin.layoutMode = 'HORIZONTAL'
    pin.primaryAxisSizingMode = 'AUTO'
    pin.counterAxisSizingMode = 'AUTO'
    pin.paddingLeft = pin.paddingRight = 8
    pin.paddingTop = pin.paddingBottom = 3
    pin.cornerRadius = 999
    pin.fills = [{ type: 'SOLID', color: bg }]
    pin.strokes = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]
    pin.strokeWeight = 1.5
    pin.effects = [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: .18 }, offset: { x: 0, y: 1 }, radius: 3, spread: 0, visible: true, blendMode: 'NORMAL' }]
    const t = figma.createText()
    t.fontName = { family: 'Inter', style: 'Semi Bold' }
    t.fontSize = 11
    t.characters = `H${f.heuristic} · ${f.severity}`
    t.fills = [{ type: 'SOLID', color: fg }]
    pin.appendChild(t)
    pin.setPluginData('hr.finding', f.id)
    pin.x = box.x + box.width - 12
    pin.y = box.y - 10 + i * 24
    pins.push(pin)
  }
  if (!pins.length) return
  const group = figma.group(pins, figma.currentPage)
  group.name = 'Heuristic review pins'
  group.setPluginData(PINS_MARK, '1')
}

// ---------- view ----------
let rerateOpenFor: string | null = null

function buildView() {
  const settings = readSettings()
  const all = readAll()
  const mine = readMine()
  const allFindings = all.flatMap(u => u.store.findings)
  const visible = visibleFindings(allFindings, me.id, settings)
  const page = figma.currentPage.id
  const onPage = visible.filter(f => f.pageId === page)
  const rs = rows(visible, settings)
  const team = teamStatus(all)
  return {
    me, settings, heuristics: HEURISTICS, severity: SEVERITY,
    selection: selectionInfo(),
    findings: visible.map(f => ({ ...f, own: f.by.id === me.id, onThisPage: f.pageId === page })),
    hiddenCount: allFindings.length - visible.length,
    myDone: mine.done,
    rerateActive: mine.rerateActive,
    groups: settings.mode === 'solo' || settings.revealedAt ? groups(visible) : [],
    coverage: coverage(onPage, screensOnPage()),
    team,
    exports: { counts: countsTSV(rs), fixFirst: fixFirstTSV(rs), stickies: stickiesText(rs), rows: rs.length },
    focus: rerateOpenFor,
  }
}

async function push(redraw = false, where = 'Refreshing') {
  try {
    const view = buildView()
    figma.ui.postMessage({ type: 'view', view })
    if (redraw) {
      await drawPins(readSettings(), readAll().flatMap(u => u.store.findings))
    }
  } catch (e) { report(where, e) }
}

// ---------- actions ----------
type Msg =
  | { type: 'refresh' }
  | { type: 'add'; heuristic: number; severity: number; problem: string; fix: string }
  | { type: 'update'; id: string; heuristic: number; severity: number; problem: string; fix: string }
  | { type: 'delete'; id: string }
  | { type: 'goto'; id?: string; screenId?: string }
  | { type: 'mode'; mode: 'solo' | 'team' }
  | { type: 'done'; done: boolean }
  | { type: 'reveal' } | { type: 'hide' }
  | { type: 'merge'; key: string; merged: boolean }
  | { type: 'agree'; key: string; severity: number }
  | { type: 'rerateStart' } | { type: 'rerate'; id: string; severity: number } | { type: 'rerateEnd' }
  | { type: 'resolve'; id: string; severity: number }
  | { type: 'notify'; text: string }

figma.ui.onmessage = async (m: Msg) => {
  try { await handle(m) } catch (e) { report('Handling ' + m.type, e) }
}

async function handle(m: Msg) {
  const mine = readMine()
  const settings = readSettings()
  let redraw = false
  switch (m.type) {
    case 'refresh': redraw = true; break
    case 'add': {
      const sel = selectionInfo()
      if (!sel.ok) { figma.notify(sel.reason as string); break }
      const f: Finding = {
        id: `${me.id}-${Date.now().toString(36)}`, by: me, pageId: figma.currentPage.id,
        nodeId: sel.nodeId as string, layerName: sel.layerName as string, screenId: sel.screenId as string, screenName: sel.screenName as string,
        heuristic: m.heuristic, severity: m.severity, rerate: null, problem: m.problem.trim(), fix: m.fix.trim(), createdAt: new Date().toISOString(),
      }
      mine.findings.push(f)
      if (mine.done) mine.done = false // adding more reopens your pass
      writeMine(mine); redraw = true
      figma.notify(settings.mode === 'team' && !settings.revealedAt ? 'Added. Only you can see it until the reveal.' : 'Added')
      break
    }
    case 'update': {
      const f = mine.findings.find(x => x.id === m.id)
      if (f) { Object.assign(f, { heuristic: m.heuristic, severity: m.severity, problem: m.problem.trim(), fix: m.fix.trim() }); writeMine(mine); redraw = true }
      break
    }
    case 'delete': mine.findings = mine.findings.filter(x => x.id !== m.id); writeMine(mine); redraw = true; break
    case 'goto': {
      const all = readAll().flatMap(u => u.store.findings)
      const f = m.id ? all.find(x => x.id === m.id) : null
      const node = await figma.getNodeByIdAsync(f ? f.nodeId : (m.screenId as string))
      if (!node || node.type === 'DOCUMENT' || node.type === 'PAGE') { figma.notify('That layer no longer exists. Edit the finding or delete it.'); break }
      let page: BaseNode | null = node
      while (page && page.type !== 'PAGE') page = page.parent
      if (page && page.id !== figma.currentPage.id) { await figma.setCurrentPageAsync(page as PageNode); redraw = true }
      figma.currentPage.selection = [node as SceneNode]
      figma.viewport.scrollAndZoomIntoView([node as SceneNode])
      break
    }
    case 'mode':
      settings.mode = m.mode
      if (m.mode === 'solo') settings.revealedAt = ''
      writeSettings(settings); redraw = true; break
    case 'done': mine.done = m.done; writeMine(mine); break
    case 'reveal': settings.revealedAt = new Date().toISOString(); writeSettings(settings); redraw = true; break
    case 'hide': settings.revealedAt = ''; writeSettings(settings); redraw = true; break
    case 'merge': settings.merged[m.key] = m.merged; if (!m.merged) delete settings.agreed[m.key]; writeSettings(settings); break
    case 'agree': settings.agreed[m.key] = m.severity; writeSettings(settings); break
    case 'rerateStart': mine.rerateActive = true; mine.findings.forEach(f => (f.rerate = null)); writeMine(mine); break
    case 'rerate': { const f = mine.findings.find(x => x.id === m.id); if (f) { f.rerate = m.severity; writeMine(mine) } break }
    case 'rerateEnd':
      mine.rerateActive = false
      mine.findings.forEach(f => { if (f.rerate === f.severity) f.rerate = null })
      writeMine(mine)
      break
    case 'resolve': { const f = mine.findings.find(x => x.id === m.id); if (f) { f.severity = m.severity; f.rerate = null; writeMine(mine); redraw = true } break }
    case 'notify': figma.notify(m.text); break
  }
  await push(redraw, 'After ' + m.type)
}

figma.on('selectionchange', () => push(false))
figma.on('currentpagechange', () => push(true))
// Pick up other evaluators' changes (their pass status, the reveal) without a manual refresh.
let lastSettings = figma.root.getPluginData(SETTINGS_KEY)
setInterval(() => {
  const now = figma.root.getPluginData(SETTINGS_KEY)
  const changed = now !== lastSettings
  lastSettings = now
  push(changed)
}, 4000)
status('Reading findings')
push(true, 'First load').then(() => status('Ready'))
