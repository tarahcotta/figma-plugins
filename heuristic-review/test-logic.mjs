// Unit tests for src/logic.ts. Run: node plugins/figma/heuristic-review/test-logic.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const out = await build({ entryPoints: [join(here, 'src/logic.ts')], bundle: true, format: 'esm', write: false, platform: 'node' });
const L = await import('data:text/javascript,' + encodeURIComponent(out.outputFiles[0].text));
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'ok   ' : 'FAIL ') + m + (ok ? '' : `\n     got ${JSON.stringify(a)}\n     want ${JSON.stringify(b)}`)); if (!ok) fails++; };
const A = { id: 'a', name: 'Ana' }, B = { id: 'b', name: 'Bo' }, C = { id: 'c', name: 'Cy' };
let n = 0;
const F = (by, screen, h, sev, extra = {}) => ({ id: 'f' + (++n), by, pageId: 'p', nodeId: 'n' + n, layerName: 'Layer', screenId: screen, screenName: { s1: 'Booking', s2: 'Checkout', s3: 'Settings' }[screen], heuristic: h, severity: sev, rerate: null, problem: 'Problem ' + n, fix: 'Fix ' + n, createdAt: '', ...extra });
const all = [F(A, 's1', 5, 2), F(B, 's1', 5, 4), F(C, 's1', 5, 3), F(A, 's2', 9, 3), F(B, 's2', 1, 1)];
const solo = L.emptySettings(), team = { ...L.emptySettings(), mode: 'team' };

eq(L.visibleFindings(all, 'a', solo).length, 5, 'solo: everything visible');
eq(L.visibleFindings(all, 'a', team).map(f => f.by.id), ['a', 'a'], 'team before reveal: only my own findings');
eq(L.visibleFindings(all, 'a', { ...team, revealedAt: 'x' }).length, 5, 'team after reveal: everything');
const g = L.groups(all);
eq(g.length, 1, 'one possible-duplicate group (same screen and heuristic)');
eq([g[0].ratings, g[0].spread, g[0].evaluators, g[0].median], [[2, 3, 4], 2, 3, 3], 'group ratings, spread, evaluators, median');
eq(L.median([1, 4]), 3, 'even median rounds (2.5 → 3)');
const cov = L.coverage(all, [{ id: 's1', name: 'Booking' }, { id: 's2', name: 'Checkout' }, { id: 's3', name: 'Settings' }]);
eq([cov.heuristicsMissing, cov.screensMissing.map(s => s.name)], [[2, 3, 4, 6, 7, 8, 10], ['Settings']], 'coverage: heuristics and screens with nothing found');
eq(L.coverage([F(A, 's1', 2, 2, { rerate: 3 }), F(A, 's1', 3, 2, { rerate: 2 })], []).unresolved.length, 1, 'coverage: re-ratings that differ are unresolved');

const unmerged = L.rows(all, solo);
eq(unmerged.length, 5, 'not merged: one row per finding');
const merged = L.rows(all, { ...solo, merged: { 's1|5': true } });
eq([merged.length, merged[0].severity, merged[0].count, merged[0].ratings], [3, 3, 3, [2, 3, 4]], 'merged: one row with the median and all ratings');
eq(L.rows(all, { ...solo, merged: { 's1|5': true }, agreed: { 's1|5': 4 } })[0].severity, 4, 'merged: agreed severity wins over the median');

const counts = L.countsTSV(merged).split('\n');
eq(counts[0], 'Heuristic\t4 Catastrophe\t3 Major\t2 Minor\t1 Cosmetic\tTotal', 'counts header matches the board');
eq(counts[5], 'H5 Error prevention\t–\t1\t–\t–\t1', 'counts row uses – for zero');
eq(counts[11], 'Total\t–\t2\t–\t1\t3', 'counts totals');
eq(L.countsTSV([{ heuristic: 3, severity: 0, problem: '', fix: '', screenName: '', count: 1, ratings: [0] }]).split('\n')[11], 'Total\t–\t–\t–\t–\t0', 'severity 0 is not counted');

const ff = L.fixFirstTSV(merged).split('\n');
eq(ff[0], '#\tProblem\tHeuristic\tSeverity\tFix\tOwner\tAfter testing', 'fix-first header matches the board');
eq(ff.slice(1).map(l => l.split('\t').slice(2, 4).join(' ')), ['H5 3', 'H9 3'], 'fix first: severity 3+ only, worst first then by heuristic');
eq(L.fixFirstTSV([{ heuristic: 1, severity: 4, problem: 'Two\nlines\ttab', fix: '', screenName: '', count: 1, ratings: [4] }]).split('\n')[1].split('\t')[1], 'Two lines tab', 'tabs and newlines inside text cannot break the table');

const st = L.stickiesText(merged).split('\n\n');
eq(st[0].split('\n'), ['H1 · Severity 1 · Cosmetic', 'Where: Checkout', 'Problem: Problem 5', 'Fix idea: Fix 5'], 'sticky in the board format');
eq(st[1].split('\n').pop(), 'Found by 3 evaluators (rated 2, 3, 4)', 'merged sticky lists every rating');

eq(L.teamStatus([{ person: A, store: { findings: [all[0]], done: true, rerateActive: false } }, { person: B, store: { findings: [all[1]], done: false, rerateActive: false } }, { person: C, store: L.emptyUser() }]),
  { people: [{ name: 'Ana', count: 1, done: true }, { name: 'Bo', count: 1, done: false }], ready: false }, 'team status ignores people with nothing; not ready until all done');
console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
