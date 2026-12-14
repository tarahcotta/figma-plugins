// Pure logic for the Heuristic Review plugin: no Figma APIs, unit-tested in Node.

export const HEURISTICS = [
  'Visibility of system status', 'Match with the real world', 'User control and freedom', 'Consistency and standards',
  'Error prevention', 'Recognition rather than recall', 'Flexibility and efficiency', 'Aesthetic and minimalist design',
  'Error recognition and recovery', 'Help and documentation',
];
export const SEVERITY = [
  { n: 0, name: 'Not a problem', def: 'You don’t think this is a usability problem. Record it only if someone else might raise it.' },
  { n: 1, name: 'Cosmetic', def: 'Noticeable but harmless. Fix only if there is spare time.' },
  { n: 2, name: 'Minor', def: 'Slows people down or annoys them, but they recover. Low priority.' },
  { n: 3, name: 'Major', def: 'Some people get stuck, make errors or need help. Fix before release if you can.' },
  { n: 4, name: 'Catastrophe', def: 'People can’t finish the task, or lose data or money. Fix before release.' },
];

export interface Person { id: string; name: string }
export interface Finding {
  id: string;
  by: Person;
  pageId: string;
  nodeId: string;
  layerName: string;
  screenId: string;
  screenName: string;
  heuristic: number;      // 1–10
  severity: number;       // 0–4, the first rating
  rerate: number | null;  // the fresh-eyes rating, until resolved
  problem: string;
  fix: string;
  createdAt: string;
}
export interface UserStore { findings: Finding[]; done: boolean; rerateActive: boolean }
export interface Settings { mode: 'solo' | 'team'; revealedAt: string; merged: Record<string, boolean>; agreed: Record<string, number> }
export const emptyUser = (): UserStore => ({ findings: [], done: false, rerateActive: false });
export const emptySettings = (): Settings => ({ mode: 'solo', revealedAt: '', merged: {}, agreed: {} });

export const hLabel = (h: number) => `H${h}`;
export const hName = (h: number) => `H${h} ${HEURISTICS[h - 1]}`;
export const sevLabel = (s: number) => `${s} ${SEVERITY[s].name}`;

/** Which findings this person may see. Team mode hides other people's findings until the reveal, so ratings stay independent. */
export function visibleFindings(all: Finding[], meId: string, s: Settings): Finding[] {
  if (s.mode === 'solo' || s.revealedAt) return all;
  return all.filter(f => f.by.id === meId);
}

export const groupKey = (f: Finding) => `${f.screenId}|${f.heuristic}`;

export interface Group { key: string; screenName: string; heuristic: number; findings: Finding[]; ratings: number[]; spread: number; evaluators: number; median: number }

/** Possible duplicates: same screen, same heuristic, more than one finding. */
export function groups(findings: Finding[]): Group[] {
  const m = new Map<string, Finding[]>();
  for (const f of findings) { const k = groupKey(f); if (!m.has(k)) m.set(k, []); m.get(k)!.push(f); }
  const out: Group[] = [];
  for (const [key, fs] of m) {
    if (fs.length < 2) continue;
    const ratings = fs.map(f => f.severity).sort((a, b) => a - b);
    out.push({
      key, screenName: fs[0].screenName, heuristic: fs[0].heuristic, findings: fs, ratings,
      spread: ratings[ratings.length - 1] - ratings[0], evaluators: new Set(fs.map(f => f.by.id)).size, median: median(ratings),
    });
  }
  return out.sort((a, b) => b.spread - a.spread || a.screenName.localeCompare(b.screenName) || a.heuristic - b.heuristic);
}

export function median(sorted: number[]): number {
  const n = sorted.length;
  return n % 2 ? sorted[(n - 1) / 2] : Math.round((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
}

export interface Coverage { heuristicsMissing: number[]; screensMissing: { id: string; name: string }[]; unresolved: Finding[] }

/** What hasn't been looked at: heuristics with no findings, screens on the page with no findings, re-ratings that disagree. */
export function coverage(findings: Finding[], screens: { id: string; name: string }[]): Coverage {
  const hs = new Set(findings.map(f => f.heuristic));
  const ss = new Set(findings.map(f => f.screenId));
  return {
    heuristicsMissing: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(h => !hs.has(h)),
    screensMissing: screens.filter(s => !ss.has(s.id)),
    unresolved: findings.filter(f => f.rerate !== null && f.rerate !== f.severity),
  };
}

export interface Row { problem: string; fix: string; heuristic: number; severity: number; screenName: string; count: number; ratings: number[] }

/** One row per finding, or one per merged group (with the agreed severity, or the median until one is set). */
export function rows(findings: Finding[], s: Settings): Row[] {
  const out: Row[] = [];
  const done = new Set<string>();
  for (const f of findings) {
    const k = groupKey(f);
    if (s.merged[k]) {
      if (done.has(k)) continue;
      done.add(k);
      const fs = findings.filter(x => groupKey(x) === k);
      const ratings = fs.map(x => x.severity).sort((a, b) => a - b);
      out.push({ problem: fs[0].problem, fix: fs.map(x => x.fix).find(Boolean) || '', heuristic: f.heuristic, severity: s.agreed[k] ?? median(ratings), screenName: f.screenName, count: fs.length, ratings });
    } else {
      out.push({ problem: f.problem, fix: f.fix, heuristic: f.heuristic, severity: f.severity, screenName: f.screenName, count: 1, ratings: [f.severity] });
    }
  }
  return out;
}

/** Severity counts in the board's layout: heuristics down, 4 to 1 across, "–" for zero. Severity 0 isn't a problem, so it isn't counted. */
export function countsTSV(rs: Row[]): string {
  const cols = [4, 3, 2, 1];
  const head = ['Heuristic', '4 Catastrophe', '3 Major', '2 Minor', '1 Cosmetic', 'Total'];
  const lines = [head.join('\t')];
  const totals = [0, 0, 0, 0];
  for (let h = 1; h <= 10; h++) {
    const c = cols.map(s => rs.filter(r => r.heuristic === h && r.severity === s).length);
    c.forEach((v, i) => totals[i] += v);
    lines.push([hName(h), ...c.map(v => (v ? String(v) : '–')), String(c.reduce((a, b) => a + b, 0))].join('\t'));
  }
  lines.push(['Total', ...totals.map(v => (v ? String(v) : '–')), String(totals.reduce((a, b) => a + b, 0))].join('\t'));
  return lines.join('\n');
}

/** Fix first: severity 3 and 4 only, worst first, in the board's columns. */
export function fixFirstTSV(rs: Row[]): string {
  const top = rs.filter(r => r.severity >= 3).sort((a, b) => b.severity - a.severity || a.heuristic - b.heuristic);
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  return [['#', 'Problem', 'Heuristic', 'Severity', 'Fix', 'Owner', 'After testing'].join('\t'),
    ...top.map((r, i) => [String(i + 1), clean(r.problem), hLabel(r.heuristic), String(r.severity), clean(r.fix), '', 'Not tested'].join('\t'))].join('\n');
}

/** One sticky per row, in the board's format, separated by blank lines. */
export function stickiesText(rs: Row[]): string {
  return rs.filter(r => r.severity > 0).sort((a, b) => a.heuristic - b.heuristic || b.severity - a.severity).map(r =>
    [`${hLabel(r.heuristic)} · Severity ${r.severity} · ${SEVERITY[r.severity].name}`, `Where: ${r.screenName}`, `Problem: ${r.problem}`, r.fix ? `Fix idea: ${r.fix}` : '', r.count > 1 ? `Found by ${r.count} evaluators (rated ${r.ratings.join(', ')})` : '']
      .filter(Boolean).join('\n')).join('\n\n');
}

/** Team status: who has findings, who is done. Reveal is ready when everyone with findings is done. */
export function teamStatus(users: { person: Person; store: UserStore }[]) {
  const active = users.filter(u => u.store.findings.length > 0 || u.store.done);
  return {
    people: active.map(u => ({ name: u.person.name, count: u.store.findings.length, done: u.store.done })),
    ready: active.length > 0 && active.every(u => u.store.done),
  };
}
