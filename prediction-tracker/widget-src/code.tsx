// Prediction Tracker — a FigJam widget for usability tests.
// Write a prediction for a task before the first session and lock it, record each participant's result,
// and get Met / Not met against the number you committed to. Explore tasks just count.
import {
  Comparator, Measure, Prediction, Result, MEASURE_TEXT, RESULT_TEXT, STATUS_TEXT,
  evaluate, formatTime, predictionSentence, stickyText, tally, verdictDetail,
} from './logic'

const { widget } = figma
const { AutoLayout, Text, Input, useSyncedState, useSyncedMap, usePropertyMenu, useWidgetNodeId } = widget

// State-Complete Components light tokens
const C = {
  canvas: '#FFFFFF', surface: '#F7F7F8', text: '#18181B', secondary: '#52525B', disabled: '#A1A1AA',
  accent: '#4F46E5', accentSubtle: '#E0E7FF', onAccent: '#FFFFFF',
  success: '#15803D', successSubtle: '#DCFCE7', danger: '#B91C1C', dangerSubtle: '#FEE2E2',
  warning: '#92400E', warningSubtle: '#FEF3C7', border: '#71717A', subtle: '#E1E1E5',
}
const FONT = 'Inter'
const DOCS = 'https://github.com/tarahcotta/state-complete/tree/main/plugins/figma/prediction-tracker'
const MEASURES: Measure[] = ['pass', 'passAny', 'help', 'fail']
const RESULTS: Result[] = ['pass', 'help', 'fail', 'noshow']
const RESULT_TONE: Record<Result, [string, string]> = {
  pass: [C.success, C.successSubtle], help: [C.warning, C.warningSubtle], fail: [C.danger, C.dangerSubtle], noshow: [C.secondary, C.surface],
}

type Kind = 'check' | 'explore'

function Widget() {
  const widgetId = useWidgetNodeId()
  const [kind, setKind] = useSyncedState<Kind>('kind', 'check')
  const [taskId, setTaskId] = useSyncedState('taskId', 'T1')
  const [task, setTask] = useSyncedState('task', '')
  const [comparator, setComparator] = useSyncedState<Comparator>('comparator', 'atLeast')
  const [threshold, setThreshold] = useSyncedState('threshold', 4)
  const [planned, setPlanned] = useSyncedState('planned', 5)
  const [measure, setMeasure] = useSyncedState<Measure>('measure', 'pass')
  const [decision, setDecision] = useSyncedState('decision', '')
  const [question, setQuestion] = useSyncedState('question', '')
  const [lockedAt, setLockedAt] = useSyncedState('lockedAt', '')
  const [lockedBy, setLockedBy] = useSyncedState('lockedBy', '')
  const [rows, setRows] = useSyncedState('rows', 5)
  // Which field Lock found missing. Shown next to that field, not in a toast that disappears.
  const [lockError, setLockError] = useSyncedState<'' | 'task' | 'question' | 'threshold'>('lockError', '')
  const results = useSyncedMap<Result>('results')

  const locked = lockedAt !== ''
  const prediction: Prediction = { comparator, threshold, planned, measure }
  const list: (Result | undefined)[] = Array.from({ length: rows }, (_, i) => results.get('P' + (i + 1)))
  const t = tally(list)

  // FigJam: a sticky. Figma Design files have no stickies, so there it's a small card in the kit's style.
  async function postSticky() {
    const node = await figma.getNodeByIdAsync(widgetId)
    if (!node || !('x' in node)) return
    const text = kind === 'check'
      ? stickyText({ taskId, task, prediction, decision, lockedAt, results: list })
      : [`${taskId} · ${task}`, `Explore: ${question || 'no question written'}`, `Pass ${t.pass} · With help ${t.help} · Fail ${t.fail}${t.noshow ? ` · No-show ${t.noshow}` : ''}`].join('\n')
    const out = figma.editorType === 'figjam' ? await stickyNode(text) : await cardNode(text)
    const parent = node.parent
    if (parent && parent.type !== 'DOCUMENT' && 'appendChild' in parent) parent.appendChild(out)
    out.x = node.x + node.width + 40
    out.y = node.y
    figma.notify('Result posted next to the tracker')
  }

  usePropertyMenu(
    [
      ...(!locked ? [{
        itemType: 'dropdown' as const, propertyName: 'kind', tooltip: 'Task type', selectedOption: kind,
        options: [{ option: 'check', label: 'Check: predict a number' }, { option: 'explore', label: 'Explore: open question' }],
      }] : []),
      ...(locked ? [{ itemType: 'action' as const, propertyName: 'add', tooltip: 'Add participant' }] : []),
      ...(locked && t.recorded > 0 ? [{ itemType: 'action' as const, propertyName: 'post', tooltip: figma.editorType === 'figjam' ? 'Post result as sticky' : 'Post result as card' }] : []),
      { itemType: 'separator' as const },
      { itemType: 'link' as const, propertyName: 'docs', tooltip: 'How to use', href: DOCS },
    ],
    async ({ propertyName, propertyValue }) => {
      if (propertyName === 'kind') setKind(propertyValue as Kind)
      if (propertyName === 'add') setRows(Math.min(rows + 1, MAX_ROWS))
      if (propertyName === 'post') await postSticky()
    },
  )

  function lock() {
    if (!task.trim()) { setLockError('task'); return }
    if (kind === 'check' && threshold > planned) { setLockError('threshold'); return }
    if (kind === 'explore' && !question.trim()) { setLockError('question'); return }
    setLockError('')
    setLockedAt(new Date().toISOString())
    setLockedBy((figma.currentUser && figma.currentUser.name) || '')
    setRows(planned)
  }

  function setResult(p: string, r: Result) {
    if (results.get(p) === r) results.delete(p)
    else results.set(p, r)
  }

  const v = evaluate(prediction, list)
  const tone: Record<string, [string, string]> = {
    met: [C.success, C.successSubtle], alreadyMet: [C.success, C.successSubtle],
    notMet: [C.danger, C.dangerSubtle], cantBeMet: [C.danger, C.dangerSubtle], open: [C.secondary, C.surface],
  }

  return (
    <AutoLayout name="Prediction Tracker" direction="vertical" width={440} padding={24} spacing={16}
      fill={C.canvas} cornerRadius={16} stroke={C.subtle} strokeWidth={1}
      effect={{ type: 'drop-shadow', color: { r: 0, g: 0, b: 0, a: 0.08 }, offset: { x: 0, y: 2 }, blur: 8 }}>

      {/* Header: task ID, type, lock status */}
      <AutoLayout width="fill-parent" verticalAlignItems="center" spacing={8}>
        {locked
          ? <Text fontFamily={FONT} fontSize={14} fontWeight={700} fill={C.accent}>{taskId}</Text>
          : <Input value={taskId} onTextEditEnd={e => setTaskId(e.characters.trim() || 'T1')} width={44}
              fontFamily={FONT} fontSize={14} fontWeight={700} fill={C.accent}
              inputFrameProps={{ fill: C.accentSubtle, cornerRadius: 6, padding: { horizontal: 6, vertical: 4 } }} />}
        <Pill text={kind === 'check' ? 'CHECK' : 'EXPLORE'} fg={C.secondary} bg={C.surface} />
        <AutoLayout width="fill-parent" horizontalAlignItems="end">
          <Text fontFamily={FONT} fontSize={12} fill={locked ? C.secondary : C.warning}>
            {locked ? `Locked ${formatTime(lockedAt)}${lockedBy ? ' · ' + lockedBy : ''}` : 'Draft · not locked'}
          </Text>
        </AutoLayout>
      </AutoLayout>

      {/* Task */}
      {locked
        ? <Text fontFamily={FONT} fontSize={18} fontWeight={600} fill={C.text} width="fill-parent">{task}</Text>
        : <AutoLayout direction="vertical" width="fill-parent" spacing={6}>
            <Input value={task} placeholder="Task, e.g. Change the date range to last month"
              onTextEditEnd={e => { setTask(e.characters.trim()); if (lockError === 'task' && e.characters.trim()) setLockError('') }}
              fontFamily={FONT} fontSize={18} fontWeight={600} fill={C.text} width="fill-parent" inputBehavior="wrap"
              inputFrameProps={{ fill: C.surface, cornerRadius: 8, padding: { horizontal: 12, vertical: 8 }, ...errFrame(lockError === 'task') }} />
            {lockError === 'task' ? <FieldError text="Write the task first, then lock." /> : null}
          </AutoLayout>}

      {kind === 'check'
        ? <CheckSetup locked={locked} p={prediction} decision={decision}
            set={{ setComparator, setThreshold, setPlanned, setMeasure, setDecision }}
            error={lockError === 'threshold' ? `The prediction can’t be more than ${planned} people.` : ''} />
        : <ExploreSetup locked={locked} question={question} error={lockError === 'question'}
            setQuestion={q => { setQuestion(q); if (lockError === 'question' && q) setLockError('') }} />}

      {!locked && (
        <AutoLayout direction="vertical" width="fill-parent" spacing={8}>
          <Button label={kind === 'check' ? 'Lock prediction' : 'Lock question and start'} onClick={lock} />
          <Text fontFamily={FONT} fontSize={12} fill={C.secondary} width="fill-parent">
            {kind === 'check'
              ? 'Lock before session 1. After that the prediction can’t be edited, so the result can’t quietly move it. To change it, add a new tracker; this one stays as the record.'
              : 'Explore tasks have no pass line. Lock the question so the sessions answer what you set out to ask.'}
          </Text>
        </AutoLayout>
      )}

      {locked && (
        <AutoLayout direction="vertical" width="fill-parent" spacing={6}>
          {list.map((r, i) => {
            const p = 'P' + (i + 1)
            return (
              <AutoLayout key={p} width="fill-parent" verticalAlignItems="center" spacing={6}>
                <Text fontFamily={FONT} fontSize={13} fontWeight={600} fill={C.text} width={28}>{p}</Text>
                {RESULTS.map(res => <Chip key={res} label={RESULT_TEXT[res]} on={r === res} tone={RESULT_TONE[res]}
                  tooltip={r === res ? 'Click again to clear' : undefined} onClick={() => setResult(p, res)} />)}
              </AutoLayout>
            )
          })}
          {/* Adding and removing people is here, not only in the toolbar, so it can be found. */}
          <AutoLayout spacing={8} verticalAlignItems="center">
            {rows < MAX_ROWS ? <SmallButton label="+ Add participant" onClick={() => setRows(rows + 1)} /> : null}
            {rows > 1 && list[rows - 1] === undefined
              ? <SmallButton label={`Remove P${rows}`} tooltip="Only an empty last row can be removed" onClick={() => setRows(rows - 1)} /> : null}
          </AutoLayout>
          <Text fontFamily={FONT} fontSize={12} fill={C.secondary}>
            {`${t.recorded} of ${rows} recorded · Pass ${t.pass} · With help ${t.help} · Fail ${t.fail}${t.noshow ? ` · No-show ${t.noshow}` : ''}`}
          </Text>
        </AutoLayout>
      )}

      {locked && kind === 'check' && (
        <AutoLayout direction="vertical" width="fill-parent" padding={14} spacing={4} cornerRadius={10}
          fill={tone[v.status][1]} name="Verdict">
          <Text fontFamily={FONT} fontSize={15} fontWeight={700} fill={tone[v.status][0]}>
            {(v.status === 'met' || v.status === 'alreadyMet' ? '✓ ' : v.status === 'open' ? '' : '✕ ') + STATUS_TEXT[v.status]}
          </Text>
          <Text fontFamily={FONT} fontSize={13} fill={C.text} width="fill-parent">{verdictDetail(prediction, v)}</Text>
          {(v.status === 'notMet' || v.status === 'cantBeMet') && decision
            ? <Text fontFamily={FONT} fontSize={13} fill={C.text} width="fill-parent">{'Decision: ' + decision}</Text> : null}
        </AutoLayout>
      )}

      {locked && t.recorded > 0 && <Button label={figma.editorType === 'figjam' ? 'Post result as sticky' : 'Post result as card'} secondary onClick={postSticky} />}
    </AutoLayout>
  )
}

const MAX_ROWS = 40

// Error frame for an Input: a red stroke, plus the FieldError text below (so it isn't color alone).
function errFrame(on: boolean) { return on ? { stroke: C.danger, strokeWidth: 2 } : {} }
function FieldError(props: { text: string }) {
  return <Text fontFamily={FONT} fontSize={12} fontWeight={600} fill={C.danger} width="fill-parent">{'✕ ' + props.text}</Text>
}

function CheckSetup(props: {
  locked: boolean; p: Prediction; decision: string; error: string
  set: { setComparator: (c: Comparator) => void; setThreshold: (n: number) => void; setPlanned: (n: number) => void; setMeasure: (m: Measure) => void; setDecision: (s: string) => void }
}) {
  const { locked, p, decision, set } = props
  if (locked) return (
    <AutoLayout direction="vertical" width="fill-parent" spacing={4}>
      <Label text="PREDICTED" />
      <Text fontFamily={FONT} fontSize={15} fill={C.text} width="fill-parent">{predictionSentence(p)}</Text>
      {decision ? <Text fontFamily={FONT} fontSize={13} fill={C.secondary} width="fill-parent">{'If not met: ' + decision}</Text> : null}
    </AutoLayout>
  )
  return (
    <AutoLayout direction="vertical" width="fill-parent" spacing={10}>
      <Label text="PREDICTION" />
      <AutoLayout width="fill-parent" verticalAlignItems="center" spacing={6} wrap>
        <Chip label={p.comparator === 'atLeast' ? 'At least' : 'At most'} on tone={[C.accent, C.accentSubtle]}
          tooltip="Switch between at least and at most" onClick={() => set.setComparator(p.comparator === 'atLeast' ? 'atMost' : 'atLeast')} />
        <Stepper value={p.threshold} min={0} max={p.planned} onChange={set.setThreshold} label="people" />
        <Text fontFamily={FONT} fontSize={14} fill={C.text}>of</Text>
        <Stepper value={p.planned} min={1} max={20} onChange={n => { set.setPlanned(n); if (p.threshold > n) set.setThreshold(n) }} label="participants" />
      </AutoLayout>
      {props.error ? <FieldError text={props.error} /> : null}
      <AutoLayout width="fill-parent" spacing={6} wrap>
        {MEASURES.map(m => <Chip key={m} label={MEASURE_TEXT[m]} on={p.measure === m} tone={[C.accent, C.accentSubtle]} onClick={() => set.setMeasure(m)} />)}
      </AutoLayout>
      <Text fontFamily={FONT} fontSize={13} fill={C.secondary} width="fill-parent">{'Reads: ' + predictionSentence(p)}</Text>
      <Input value={decision} placeholder="If not met, we will… (e.g. revisit the fix before launch)" onTextEditEnd={e => set.setDecision(e.characters.trim())}
        fontFamily={FONT} fontSize={14} fill={C.text} width="fill-parent" inputBehavior="wrap"
        inputFrameProps={{ fill: C.surface, cornerRadius: 8, padding: { horizontal: 12, vertical: 8 } }} />
    </AutoLayout>
  )
}

function ExploreSetup(props: { locked: boolean; question: string; error: boolean; setQuestion: (s: string) => void }) {
  if (props.locked) return (
    <AutoLayout direction="vertical" width="fill-parent" spacing={4}>
      <Label text="QUESTION" />
      <Text fontFamily={FONT} fontSize={15} fill={C.text} width="fill-parent">{props.question}</Text>
    </AutoLayout>
  )
  return (
    <AutoLayout direction="vertical" width="fill-parent" spacing={8}>
      <Label text="QUESTION" />
      <Input value={props.question} placeholder="What do you want to learn? e.g. How do people expect to set a custom range?"
        onTextEditEnd={e => props.setQuestion(e.characters.trim())} fontFamily={FONT} fontSize={14} fill={C.text} width="fill-parent" inputBehavior="wrap"
        inputFrameProps={{ fill: C.surface, cornerRadius: 8, padding: { horizontal: 12, vertical: 8 }, ...errFrame(props.error) }} />
      {props.error ? <FieldError text="Write the question you want this task to answer, then lock." /> : null}
    </AutoLayout>
  )
}

function Label(props: { text: string }) {
  return <Text fontFamily={FONT} fontSize={11} fontWeight={600} letterSpacing={0.6} fill={C.secondary}>{props.text}</Text>
}

function Pill(props: { text: string; fg: string; bg: string }) {
  return (
    <AutoLayout padding={{ horizontal: 8, vertical: 3 }} cornerRadius={999} fill={props.bg}>
      <Text fontFamily={FONT} fontSize={11} fontWeight={600} letterSpacing={0.4} fill={props.fg}>{props.text}</Text>
    </AutoLayout>
  )
}

// Selected chips use a fill, a bold label and a check, so the state never depends on color alone.
// Unselected chips keep a #71717A outline (4.8:1), so they read as controls (WCAG 1.4.11 needs 3:1).
function Chip(props: { label: string; on: boolean; tone: [string, string]; onClick: () => void; tooltip?: string }) {
  const [fg, bg] = props.tone
  return (
    <AutoLayout padding={{ horizontal: 10, vertical: 6 }} cornerRadius={8} fill={props.on ? bg : C.canvas}
      stroke={props.on ? fg : C.border} strokeWidth={1} onClick={props.onClick} tooltip={props.tooltip}
      hoverStyle={{ fill: props.on ? bg : C.surface }}>
      <Text fontFamily={FONT} fontSize={12} fontWeight={props.on ? 700 : 500} fill={props.on ? fg : C.text}>
        {(props.on ? '✓ ' : '') + props.label}
      </Text>
    </AutoLayout>
  )
}

function Stepper(props: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  const btn = (txt: string, next: number, tip: string) => (
    <AutoLayout width={28} height={28} horizontalAlignItems="center" verticalAlignItems="center" cornerRadius={6}
      fill={C.surface} hoverStyle={{ fill: C.subtle }} tooltip={tip}
      onClick={() => props.onChange(Math.max(props.min, Math.min(props.max, next)))}>
      <Text fontFamily={FONT} fontSize={16} fontWeight={600} fill={C.text}>{txt}</Text>
    </AutoLayout>
  )
  return (
    <AutoLayout verticalAlignItems="center" spacing={4}>
      {btn('–', props.value - 1, 'Fewer ' + props.label)}
      <Text fontFamily={FONT} fontSize={16} fontWeight={700} fill={C.text} width={24} horizontalAlignText="center">{String(props.value)}</Text>
      {btn('+', props.value + 1, 'More ' + props.label)}
    </AutoLayout>
  )
}

function Button(props: { label: string; onClick: () => void; secondary?: boolean }) {
  return (
    <AutoLayout width="fill-parent" height={40} horizontalAlignItems="center" verticalAlignItems="center" cornerRadius={8}
      fill={props.secondary ? C.canvas : C.accent} stroke={props.secondary ? C.border : undefined} strokeWidth={props.secondary ? 1 : 0}
      hoverStyle={{ opacity: 0.9 }} onClick={props.onClick}>
      <Text fontFamily={FONT} fontSize={14} fontWeight={600} fill={props.secondary ? C.text : C.onAccent}>{props.label}</Text>
    </AutoLayout>
  )
}

function SmallButton(props: { label: string; onClick: () => void; tooltip?: string }) {
  return (
    <AutoLayout padding={{ horizontal: 10, vertical: 6 }} cornerRadius={8} fill={C.canvas} stroke={C.border} strokeWidth={1}
      hoverStyle={{ fill: C.surface }} onClick={props.onClick} tooltip={props.tooltip}>
      <Text fontFamily={FONT} fontSize={12} fontWeight={600} fill={C.text}>{props.label}</Text>
    </AutoLayout>
  )
}

async function stickyNode(text: string): Promise<SceneNode> {
  const st = figma.createSticky()
  await figma.loadFontAsync(st.text.fontName as FontName)
  st.text.characters = text
  return st
}

async function cardNode(text: string): Promise<SceneNode> {
  const regular = { family: FONT, style: 'Regular' }, semi = { family: FONT, style: 'Semi Bold' }
  await Promise.all([figma.loadFontAsync(regular), figma.loadFontAsync(semi)])
  const hex = (h: string) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 })
  const card = figma.createFrame()
  card.name = 'Prediction result'
  card.layoutMode = 'VERTICAL'
  card.resize(320, 10) // resize() sets both axes to fixed, so set the sizing modes after it
  card.primaryAxisSizingMode = 'AUTO'
  card.counterAxisSizingMode = 'FIXED'
  card.paddingTop = card.paddingBottom = card.paddingLeft = card.paddingRight = 16
  card.itemSpacing = 6
  card.cornerRadius = 12
  card.fills = [{ type: 'SOLID', color: hex(C.surface) }]
  card.strokes = [{ type: 'SOLID', color: hex(C.subtle) }]
  text.split('\n').forEach((line, i) => {
    const tx = figma.createText()
    tx.fontName = i === 0 ? semi : regular
    tx.fontSize = i === 0 ? 14 : 13
    tx.characters = line
    tx.fills = [{ type: 'SOLID', color: hex(i === 0 ? C.text : C.secondary) }]
    card.appendChild(tx)
    tx.layoutSizingHorizontal = 'FILL'
  })
  return card
}

widget.register(Widget)
