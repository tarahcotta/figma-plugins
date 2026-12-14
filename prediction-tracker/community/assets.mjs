import { renderState } from './render.mjs';
import fs from 'node:fs';
const base = { taskId: 'T2', task: 'Change the date range to last month', threshold: 4, planned: 5, measure: 'pass', decision: 'Revisit the range fix before launch' };
const locked = { ...base, lockedAt: '2026-12-13T20:41:00', lockedBy: 'Tarah', rows: 5 };
const draft = renderState(base, {});
const done = renderState(locked, { P1: 'pass', P2: 'fail', P3: 'help', P4: 'pass', P5: 'pass' });
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <rect width="128" height="128" rx="28" fill="#4F46E5"/>
  <path d="M44 56v-10a20 20 0 0 1 40 0v10" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>
  <rect x="32" y="54" width="64" height="48" rx="11" fill="#fff"/>
  <path d="M49 78l10 10 21-21" fill="none" stroke="#4F46E5" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
fs.writeFileSync('icon.svg', icon);
fs.writeFileSync('icon.html', `<html><body style="margin:0">${icon}</body></html>`);
fs.writeFileSync('thumb.html', `<html><head><style>body{margin:0}</style></head><body>
<div style="width:1920px;height:1080px;background:#EEF0FF;display:flex;align-items:center;gap:96px;padding:0 120px;box-sizing:border-box;font-family:Inter,sans-serif;overflow:hidden">
  <div style="flex:0 0 700px;display:flex;flex-direction:column;gap:28px">
    <div style="display:flex;align-items:center;gap:16px">${icon.replace('width="128" height="128"','width="64" height="64"')}<span style="font:600 26px Inter;color:#4F46E5">Prediction Tracker</span></div>
    <div style="font:700 72px/1.08 Inter;color:#18181B;letter-spacing:-1px">Lock the prediction. Then run the test.</div>
    <div style="font:400 28px/1.45 Inter;color:#52525B">Commit to a number before session 1, record each participant, and see whether it held. For FigJam and Figma Design.</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap">${['Locked with time and name','Decides early','Met or Not met'].map(t=>`<span style="font:600 20px Inter;color:#4F46E5;background:#fff;border:1px solid #C7D2FE;border-radius:999px;padding:10px 18px">${t}</span>`).join('')}</div>
  </div>
  <div style="position:relative;flex:0 0 840px;height:900px">
    <div style="position:absolute;left:0;top:70px;transform:scale(1.08);transform-origin:top left;opacity:.97">${draft}</div>
    <div style="position:absolute;left:330px;top:150px;transform:scale(1.08);transform-origin:top left;filter:drop-shadow(0 18px 40px rgba(24,24,27,.18))">${done}</div>
  </div>
</div></body></html>`);
