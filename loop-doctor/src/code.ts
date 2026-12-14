// Loop Doctor: main thread. Scans the selected frame's Motion timeline and applies fixes.
// The panel (ui.html) only renders what this sends; every action comes back as a message.
import { DEFAULT_SETTINGS, Issue, Settings, reportText } from './logic'
import { ScanResult, Store, applyFix, scanFrame, topFrame } from './scan'

const IGNORED = 'ld.ignored'   // plugin data on a layer: JSON list of issue keys the user marked as intended
const REPEATS = 'ld.repeats'   // plugin data on a layer: { ROTATION: 60, TRANSLATION_X: 320 } — it looks the same after that much
const SETTINGS = 'ld.settings' // clientStorage: the user's settings
const NS = 'loopdoctor'        // shared plugin data namespace (private plugin data fails in some Figma hosts)

figma.skipInvisibleInstanceChildren = true
figma.showUI(__html__, { width: 380, height: 620, themeColors: true, title: 'Loop Doctor' })

const store: Store = {
  ignored(n) { try { return JSON.parse(n.getSharedPluginData(NS, IGNORED) || '[]') } catch { return [] } },
  repeats(n) { try { return JSON.parse(n.getSharedPluginData(NS, REPEATS) || '{}') } catch { return {} } },
}

let settings: Settings = { ...DEFAULT_SETTINGS }
let results: ScanResult[] = []

function report(where: string, e: unknown) {
  console.error('[Loop Doctor] ' + where, e)
  figma.ui.postMessage({ type: 'error', where, msg: e instanceof Error ? e.message : String(e) })
}

function framesInSelection(): FrameNode[] {
  const out: FrameNode[] = []
  for (const n of figma.currentPage.selection) {
    const f = topFrame(n)
    if (f && !out.includes(f)) out.push(f)
  }
  return out
}

function scan(announce = '') {
  try {
    results = framesInSelection().map(f => scanFrame(f, settings, store))
    figma.ui.postMessage({
      type: 'view', results, settings, announce,
      report: results.map(r => reportText(r.frame.name, r.issues)).join('\n\n'),
    })
  } catch (e) { report('Scanning', e) }
}

function findIssue(key: string): Issue | undefined {
  for (const r of results) { const i = [...r.issues, ...r.ignored].find(x => x.key === key); if (i) return i }
}

async function setIgnored(issue: Issue, on: boolean) {
  const n = await figma.getNodeByIdAsync(issue.nodeIds[0])
  if (!n) return
  const list = new Set(store.ignored(n))
  on ? list.add(issue.key) : list.delete(issue.key)
  n.setSharedPluginData(NS, IGNORED, list.size ? JSON.stringify([...list]) : '')
}

let timer = 0
figma.on('selectionchange', () => { clearTimeout(timer); timer = setTimeout(() => scan(), 150) as unknown as number })
figma.on('currentpagechange', () => scan())

figma.ui.onmessage = async (m: { type: string; key?: string; fix?: string; settings?: Partial<Settings> }) => {
  try {
    if (m.type === 'ready') {
      const saved = await figma.clientStorage.getAsync(SETTINGS)
      settings = { ...DEFAULT_SETTINGS, ...(saved || {}) }
      scan()
    } else if (m.type === 'scan') scan('Scanned again.')
    else if (m.type === 'settings') {
      settings = { ...settings, ...m.settings }
      if (settings.retimeTo >= settings.maxSeconds) settings.retimeTo = Math.max(1, settings.maxSeconds - 1)
      await figma.clientStorage.setAsync(SETTINGS, settings)
      scan('Settings saved.')
    } else if (m.type === 'select') {
      const issue = findIssue(m.key!)
      if (!issue) return
      const nodes = (await Promise.all(issue.nodeIds.map(id => figma.getNodeByIdAsync(id)))).filter(Boolean) as SceneNode[]
      figma.currentPage.selection = nodes
      figma.viewport.scrollAndZoomIntoView(nodes)
    } else if (m.type === 'fix') {
      const issue = findIssue(m.key!)
      if (!issue) return scan('That problem is already gone.')
      const done = await applyFix(issue, m.fix!, settings, (n, track, by) => n.setSharedPluginData(NS, REPEATS, JSON.stringify({ ...store.repeats(n), [track]: by })))
      figma.commitUndo()
      scan(done + ' Undo with ⌘Z / Ctrl+Z.')
    } else if (m.type === 'ignore' || m.type === 'unignore') {
      const issue = findIssue(m.key!)
      if (!issue) return
      await setIgnored(issue, m.type === 'ignore')
      scan(m.type === 'ignore' ? 'Marked as intended. It moves to Ignored.' : 'Restored to the list.')
    }
  } catch (e) { report(m.type === 'fix' ? 'Applying the fix' : 'Working', e) }
}
