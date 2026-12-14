// Pure logic for the Prediction Tracker widget: no Figma APIs, so it can be unit-tested in Node.

export type Result = 'pass' | 'help' | 'fail' | 'noshow';
export type Measure = 'pass' | 'passAny' | 'help' | 'fail';
export type Comparator = 'atLeast' | 'atMost';
export type Status = 'met' | 'notMet' | 'alreadyMet' | 'cantBeMet' | 'open';

export interface Prediction {
  comparator: Comparator;
  threshold: number;   // people, absolute
  planned: number;     // participants planned when the prediction was written
  measure: Measure;
}

export const MEASURE_TEXT: Record<Measure, string> = {
  pass: 'pass without help',
  passAny: 'pass, with or without help',
  help: 'need help',
  fail: 'fail',
};

export const RESULT_TEXT: Record<Result, string> = { pass: 'Pass', help: 'Pass with help', fail: 'Fail', noshow: 'No-show' };

/** Does one participant's result count toward the predicted measure? */
export function counts(measure: Measure, r: Result): boolean {
  if (r === 'noshow') return false;
  if (measure === 'pass') return r === 'pass';
  if (measure === 'passAny') return r === 'pass' || r === 'help';
  if (measure === 'help') return r === 'help';
  return r === 'fail';
}

export function predictionSentence(p: Prediction): string {
  return `${p.comparator === 'atLeast' ? 'At least' : 'At most'} ${p.threshold} of ${p.planned} ${MEASURE_TEXT[p.measure]}`;
}

export interface Tally { pass: number; help: number; fail: number; noshow: number; recorded: number; pending: number; }

export function tally(results: (Result | undefined)[]): Tally {
  const t: Tally = { pass: 0, help: 0, fail: 0, noshow: 0, recorded: 0, pending: 0 };
  for (const r of results) { if (r) { t[r]++; t.recorded++; } else t.pending++; }
  return t;
}

export interface Verdict { status: Status; count: number; attended: number; pending: number; final: boolean; }

/** Compare results with the locked prediction. Decides early when the pending participants can no longer change the outcome. */
export function evaluate(p: Prediction, results: (Result | undefined)[]): Verdict {
  let count = 0, pending = 0, noshow = 0;
  for (const r of results) {
    if (!r) pending++;
    else if (r === 'noshow') noshow++;
    else if (counts(p.measure, r)) count++;
  }
  const attended = results.length - noshow - pending;
  const max = count + pending; // if every pending participant counted
  const final = pending === 0;
  let status: Status;
  if (p.comparator === 'atLeast') {
    if (count >= p.threshold) status = final ? 'met' : 'alreadyMet';
    else if (max < p.threshold) status = final ? 'notMet' : 'cantBeMet';
    else status = 'open';
  } else {
    if (count > p.threshold) status = final ? 'notMet' : 'cantBeMet';
    else if (max <= p.threshold) status = final ? 'met' : 'alreadyMet';
    else status = 'open';
  }
  return { status, count, attended, pending, final };
}

export const STATUS_TEXT: Record<Status, string> = {
  met: 'Met',
  notMet: 'Not met',
  alreadyMet: 'Met already',
  cantBeMet: 'Can’t be met',
  open: 'Not decided yet',
};

/** The numbers behind a verdict, without the status word (the verdict box shows the status as its heading). */
export function verdictDetail(p: Prediction, v: Verdict): string {
  const got = `${v.count} of ${v.attended} ${MEASURE_TEXT[p.measure]}`;
  const rest = v.pending ? ` · ${v.pending} still to run` : '';
  if (v.status === 'open') {
    const need = p.comparator === 'atLeast' ? p.threshold - v.count : null;
    return `${got} so far${rest}${need ? ` · needs ${need} more` : ''}`;
  }
  return got + rest;
}

/** One line with the status, for the result sticky. */
export function verdictLine(p: Prediction, v: Verdict): string {
  return v.status === 'open' ? verdictDetail(p, v) : `${STATUS_TEXT[v.status]}: ${verdictDetail(p, v)}`;
}

export function stickyText(o: { taskId: string; task: string; prediction: Prediction; decision: string; lockedAt: string; results: (Result | undefined)[] }): string {
  const v = evaluate(o.prediction, o.results);
  const t = tally(o.results);
  const lines = [
    `${o.taskId} · ${o.task}`,
    `Predicted (locked ${formatTime(o.lockedAt)}): ${predictionSentence(o.prediction)}`,
    `Result: ${verdictLine(o.prediction, v)}`,
    `Pass ${t.pass} · With help ${t.help} · Fail ${t.fail}${t.noshow ? ` · No-show ${t.noshow}` : ''}`,
  ];
  if (o.decision && (v.status === 'notMet' || v.status === 'cantBeMet')) lines.push(`Decision: ${o.decision}`);
  return lines.join('\n');
}

export function formatTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${m} ${d.getFullYear()}, ${hh}:${mm}`;
}
