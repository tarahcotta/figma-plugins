// Generated from src by build.mjs. Edit src, not this file.
"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // src/logic.ts
  var HEURISTICS = [
    "Visibility of system status",
    "Match with the real world",
    "User control and freedom",
    "Consistency and standards",
    "Error prevention",
    "Recognition rather than recall",
    "Flexibility and efficiency",
    "Aesthetic and minimalist design",
    "Error recognition and recovery",
    "Help and documentation"
  ];
  var SEVERITY = [
    { n: 0, name: "Not a problem", def: "You don\u2019t think this is a usability problem. Record it only if someone else might raise it." },
    { n: 1, name: "Cosmetic", def: "Noticeable but harmless. Fix only if there is spare time." },
    { n: 2, name: "Minor", def: "Slows people down or annoys them, but they recover. Low priority." },
    { n: 3, name: "Major", def: "Some people get stuck, make errors or need help. Fix before release if you can." },
    { n: 4, name: "Catastrophe", def: "People can\u2019t finish the task, or lose data or money. Fix before release." }
  ];
  var emptyUser = () => ({ findings: [], done: false, rerateActive: false });
  var emptySettings = () => ({ mode: "solo", revealedAt: "", merged: {}, agreed: {} });
  var hLabel = (h) => `H${h}`;
  var hName = (h) => `H${h} ${HEURISTICS[h - 1]}`;
  function visibleFindings(all, meId, s) {
    if (s.mode === "solo" || s.revealedAt) return all;
    return all.filter((f) => f.by.id === meId);
  }
  var groupKey = (f) => `${f.screenId}|${f.heuristic}`;
  function groups(findings) {
    const m = /* @__PURE__ */ new Map();
    for (const f of findings) {
      const k = groupKey(f);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(f);
    }
    const out = [];
    for (const [key, fs] of m) {
      if (fs.length < 2) continue;
      const ratings = fs.map((f) => f.severity).sort((a, b) => a - b);
      out.push({
        key,
        screenName: fs[0].screenName,
        heuristic: fs[0].heuristic,
        findings: fs,
        ratings,
        spread: ratings[ratings.length - 1] - ratings[0],
        evaluators: new Set(fs.map((f) => f.by.id)).size,
        median: median(ratings)
      });
    }
    return out.sort((a, b) => b.spread - a.spread || a.screenName.localeCompare(b.screenName) || a.heuristic - b.heuristic);
  }
  function median(sorted) {
    const n = sorted.length;
    return n % 2 ? sorted[(n - 1) / 2] : Math.round((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
  }
  function coverage(findings, screens) {
    const hs = new Set(findings.map((f) => f.heuristic));
    const ss = new Set(findings.map((f) => f.screenId));
    return {
      heuristicsMissing: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((h) => !hs.has(h)),
      screensMissing: screens.filter((s) => !ss.has(s.id)),
      unresolved: findings.filter((f) => f.rerate !== null && f.rerate !== f.severity)
    };
  }
  function rows(findings, s) {
    var _a;
    const out = [];
    const done = /* @__PURE__ */ new Set();
    for (const f of findings) {
      const k = groupKey(f);
      if (s.merged[k]) {
        if (done.has(k)) continue;
        done.add(k);
        const fs = findings.filter((x) => groupKey(x) === k);
        const ratings = fs.map((x) => x.severity).sort((a, b) => a - b);
        out.push({ problem: fs[0].problem, fix: fs.map((x) => x.fix).find(Boolean) || "", heuristic: f.heuristic, severity: (_a = s.agreed[k]) != null ? _a : median(ratings), screenName: f.screenName, count: fs.length, ratings });
      } else {
        out.push({ problem: f.problem, fix: f.fix, heuristic: f.heuristic, severity: f.severity, screenName: f.screenName, count: 1, ratings: [f.severity] });
      }
    }
    return out;
  }
  function countsTSV(rs) {
    const cols = [4, 3, 2, 1];
    const head = ["Heuristic", "4 Catastrophe", "3 Major", "2 Minor", "1 Cosmetic", "Total"];
    const lines = [head.join("	")];
    const totals = [0, 0, 0, 0];
    for (let h = 1; h <= 10; h++) {
      const c = cols.map((s) => rs.filter((r) => r.heuristic === h && r.severity === s).length);
      c.forEach((v, i) => totals[i] += v);
      lines.push([hName(h), ...c.map((v) => v ? String(v) : "\u2013"), String(c.reduce((a, b) => a + b, 0))].join("	"));
    }
    lines.push(["Total", ...totals.map((v) => v ? String(v) : "\u2013"), String(totals.reduce((a, b) => a + b, 0))].join("	"));
    return lines.join("\n");
  }
  function fixFirstTSV(rs) {
    const top = rs.filter((r) => r.severity >= 3).sort((a, b) => b.severity - a.severity || a.heuristic - b.heuristic);
    const clean = (s) => s.replace(/\s+/g, " ").trim();
    return [
      ["#", "Problem", "Heuristic", "Severity", "Fix", "Owner", "After testing"].join("	"),
      ...top.map((r, i) => [String(i + 1), clean(r.problem), hLabel(r.heuristic), String(r.severity), clean(r.fix), "", "Not tested"].join("	"))
    ].join("\n");
  }
  function stickiesText(rs) {
    return rs.filter((r) => r.severity > 0).sort((a, b) => a.heuristic - b.heuristic || b.severity - a.severity).map((r) => [`${hLabel(r.heuristic)} \xB7 Severity ${r.severity} \xB7 ${SEVERITY[r.severity].name}`, `Where: ${r.screenName}`, `Problem: ${r.problem}`, r.fix ? `Fix idea: ${r.fix}` : "", r.count > 1 ? `Found by ${r.count} evaluators (rated ${r.ratings.join(", ")})` : ""].filter(Boolean).join("\n")).join("\n\n");
  }
  function teamStatus(users) {
    const active = users.filter((u) => u.store.findings.length > 0 || u.store.done);
    return {
      people: active.map((u) => ({ name: u.person.name, count: u.store.findings.length, done: u.store.done })),
      ready: active.length > 0 && active.every((u) => u.store.done)
    };
  }

  // src/code.ts
  var USER_KEY = "hr.user.";
  var SETTINGS_KEY = "hr.settings";
  var PINS_MARK = "hr.pins";
  figma.showUI(__html__, { width: 380, height: 640, themeColors: true, title: "Heuristic Review" });
  function status(step) {
    console.log("[Heuristic Review] " + step);
    figma.ui.postMessage({ type: "status", step });
  }
  function report(where, e) {
    const msg = e instanceof Error ? `${e.name}: ${e.message}
${e.stack || ""}` : String(e);
    console.error("[Heuristic Review] " + where, e);
    figma.ui.postMessage({ type: "error", where, msg });
  }
  status("Plugin started");
  function currentPerson() {
    try {
      const u = figma.currentUser;
      return { id: u && u.id || "me", name: u && u.name || "You" };
    } catch (e) {
      report("Reading your Figma name", e);
      return { id: "me", name: "You" };
    }
  }
  var me = currentPerson();
  status("Signed in as " + me.name);
  function readJSON(key, fallback) {
    const raw = figma.root.getPluginData(key);
    if (!raw) return fallback();
    try {
      return Object.assign(fallback(), JSON.parse(raw));
    } catch (e) {
      return fallback();
    }
  }
  var readSettings = () => readJSON(SETTINGS_KEY, emptySettings);
  var writeSettings = (s) => figma.root.setPluginData(SETTINGS_KEY, JSON.stringify(s));
  var readMine = () => readJSON(USER_KEY + me.id, emptyUser);
  function writeMine(s) {
    figma.root.setPluginData(USER_KEY + me.id, JSON.stringify(__spreadProps(__spreadValues({}, s), { person: me })));
  }
  function readAll() {
    return figma.root.getPluginDataKeys().filter((k) => k.startsWith(USER_KEY)).map((k) => {
      const store = readJSON(k, emptyUser);
      return { person: store.person || { id: k.slice(USER_KEY.length), name: "Someone" }, store };
    });
  }
  function screenOf(node) {
    let n = node;
    while (n && n.parent && n.parent.type !== "PAGE") n = n.parent;
    return n && n.parent && n.parent.type === "PAGE" ? n : null;
  }
  var isPin = (n) => {
    for (let x = n; x; x = x.parent) if ("getPluginData" in x && x.getPluginData(PINS_MARK) === "1") return true;
    return false;
  };
  function selectionInfo() {
    const sel = figma.currentPage.selection;
    if (sel.length !== 1) return { ok: false, reason: sel.length ? "Select one layer at a time." : "Select the layer the problem is about." };
    const node = sel[0];
    if (isPin(node)) {
      const id = pinFindingId(node);
      return { ok: false, reason: "That\u2019s a finding pin.", pinFinding: id };
    }
    const screen = screenOf(node);
    if (!screen) return { ok: false, reason: "Select a layer inside a screen." };
    return { ok: true, nodeId: node.id, layerName: node.name, screenId: screen.id, screenName: screen.name };
  }
  function pinFindingId(node) {
    for (let x = node; x; x = x.parent) {
      const id = "getPluginData" in x ? x.getPluginData("hr.finding") : "";
      if (id) return id;
    }
    return null;
  }
  function screensOnPage() {
    return figma.currentPage.children.filter((n) => (n.type === "FRAME" || n.type === "COMPONENT" || n.type === "SECTION" || n.type === "COMPONENT_SET") && !isPin(n)).map((n) => ({ id: n.id, name: n.name }));
  }
  var SEV_PIN = [
    [{ r: 0.32, g: 0.32, b: 0.36 }, { r: 0.97, g: 0.97, b: 0.97 }],
    [{ r: 0.32, g: 0.32, b: 0.36 }, { r: 0.88, g: 0.88, b: 0.9 }],
    [{ r: 0.57, g: 0.25, b: 0.05 }, { r: 0.996, g: 0.953, b: 0.78 }],
    [{ r: 0.73, g: 0.11, b: 0.11 }, { r: 0.996, g: 0.886, b: 0.886 }],
    [{ r: 1, g: 1, b: 1 }, { r: 0.73, g: 0.11, b: 0.11 }]
  ];
  async function drawPins(settings, all) {
    for (const n of figma.currentPage.children.filter((n2) => n2.getPluginData(PINS_MARK) === "1")) n.remove();
    if (settings.mode === "team" && !settings.revealedAt) return;
    const onPage = visibleFindings(all, me.id, settings).filter((f) => f.pageId === figma.currentPage.id);
    if (!onPage.length) return;
    await figma.loadFontAsync({ family: "Inter", style: "Semi Bold" });
    const perNode = /* @__PURE__ */ new Map();
    const pins = [];
    for (const f of onPage) {
      const target = await figma.getNodeByIdAsync(f.nodeId);
      if (!target || !("absoluteBoundingBox" in target) || !target.absoluteBoundingBox) continue;
      const box = target.absoluteBoundingBox;
      const i = perNode.get(f.nodeId) || 0;
      perNode.set(f.nodeId, i + 1);
      const [fg, bg] = SEV_PIN[f.severity];
      const pin = figma.createFrame();
      pin.name = `H${f.heuristic} \xB7 ${f.severity} \xB7 ${f.problem.slice(0, 40)}`;
      pin.layoutMode = "HORIZONTAL";
      pin.primaryAxisSizingMode = "AUTO";
      pin.counterAxisSizingMode = "AUTO";
      pin.paddingLeft = pin.paddingRight = 8;
      pin.paddingTop = pin.paddingBottom = 3;
      pin.cornerRadius = 999;
      pin.fills = [{ type: "SOLID", color: bg }];
      pin.strokes = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
      pin.strokeWeight = 1.5;
      pin.effects = [{ type: "DROP_SHADOW", color: { r: 0, g: 0, b: 0, a: 0.18 }, offset: { x: 0, y: 1 }, radius: 3, spread: 0, visible: true, blendMode: "NORMAL" }];
      const t = figma.createText();
      t.fontName = { family: "Inter", style: "Semi Bold" };
      t.fontSize = 11;
      t.characters = `H${f.heuristic} \xB7 ${f.severity}`;
      t.fills = [{ type: "SOLID", color: fg }];
      pin.appendChild(t);
      pin.setPluginData("hr.finding", f.id);
      pin.x = box.x + box.width - 12;
      pin.y = box.y - 10 + i * 24;
      pins.push(pin);
    }
    if (!pins.length) return;
    const group = figma.group(pins, figma.currentPage);
    group.name = "Heuristic review pins";
    group.setPluginData(PINS_MARK, "1");
  }
  var rerateOpenFor = null;
  function buildView() {
    const settings = readSettings();
    const all = readAll();
    const mine = readMine();
    const allFindings = all.flatMap((u) => u.store.findings);
    const visible = visibleFindings(allFindings, me.id, settings);
    const page = figma.currentPage.id;
    const onPage = visible.filter((f) => f.pageId === page);
    const rs = rows(visible, settings);
    const team = teamStatus(all);
    return {
      me,
      settings,
      heuristics: HEURISTICS,
      severity: SEVERITY,
      selection: selectionInfo(),
      findings: visible.map((f) => __spreadProps(__spreadValues({}, f), { own: f.by.id === me.id, onThisPage: f.pageId === page })),
      hiddenCount: allFindings.length - visible.length,
      myDone: mine.done,
      rerateActive: mine.rerateActive,
      groups: settings.mode === "solo" || settings.revealedAt ? groups(visible) : [],
      coverage: coverage(onPage, screensOnPage()),
      team,
      exports: { counts: countsTSV(rs), fixFirst: fixFirstTSV(rs), stickies: stickiesText(rs), rows: rs.length },
      focus: rerateOpenFor
    };
  }
  async function push(redraw = false, where = "Refreshing") {
    try {
      const view = buildView();
      figma.ui.postMessage({ type: "view", view });
      if (redraw) {
        await drawPins(readSettings(), readAll().flatMap((u) => u.store.findings));
      }
    } catch (e) {
      report(where, e);
    }
  }
  figma.ui.onmessage = async (m) => {
    try {
      await handle(m);
    } catch (e) {
      report("Handling " + m.type, e);
    }
  };
  async function handle(m) {
    const mine = readMine();
    const settings = readSettings();
    let redraw = false;
    switch (m.type) {
      case "refresh":
        redraw = true;
        break;
      case "add": {
        const sel = selectionInfo();
        if (!sel.ok) {
          figma.notify(sel.reason);
          break;
        }
        const f = {
          id: `${me.id}-${Date.now().toString(36)}`,
          by: me,
          pageId: figma.currentPage.id,
          nodeId: sel.nodeId,
          layerName: sel.layerName,
          screenId: sel.screenId,
          screenName: sel.screenName,
          heuristic: m.heuristic,
          severity: m.severity,
          rerate: null,
          problem: m.problem.trim(),
          fix: m.fix.trim(),
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        mine.findings.push(f);
        if (mine.done) mine.done = false;
        writeMine(mine);
        redraw = true;
        figma.notify(settings.mode === "team" && !settings.revealedAt ? "Added. Only you can see it until the reveal." : "Added");
        break;
      }
      case "update": {
        const f = mine.findings.find((x) => x.id === m.id);
        if (f) {
          Object.assign(f, { heuristic: m.heuristic, severity: m.severity, problem: m.problem.trim(), fix: m.fix.trim() });
          writeMine(mine);
          redraw = true;
        }
        break;
      }
      case "delete":
        mine.findings = mine.findings.filter((x) => x.id !== m.id);
        writeMine(mine);
        redraw = true;
        break;
      case "goto": {
        const all = readAll().flatMap((u) => u.store.findings);
        const f = m.id ? all.find((x) => x.id === m.id) : null;
        const node = await figma.getNodeByIdAsync(f ? f.nodeId : m.screenId);
        if (!node || node.type === "DOCUMENT" || node.type === "PAGE") {
          figma.notify("That layer no longer exists. Edit the finding or delete it.");
          break;
        }
        let page = node;
        while (page && page.type !== "PAGE") page = page.parent;
        if (page && page.id !== figma.currentPage.id) {
          await figma.setCurrentPageAsync(page);
          redraw = true;
        }
        figma.currentPage.selection = [node];
        figma.viewport.scrollAndZoomIntoView([node]);
        break;
      }
      case "mode":
        settings.mode = m.mode;
        if (m.mode === "solo") settings.revealedAt = "";
        writeSettings(settings);
        redraw = true;
        break;
      case "done":
        mine.done = m.done;
        writeMine(mine);
        break;
      case "reveal":
        settings.revealedAt = (/* @__PURE__ */ new Date()).toISOString();
        writeSettings(settings);
        redraw = true;
        break;
      case "hide":
        settings.revealedAt = "";
        writeSettings(settings);
        redraw = true;
        break;
      case "merge":
        settings.merged[m.key] = m.merged;
        if (!m.merged) delete settings.agreed[m.key];
        writeSettings(settings);
        break;
      case "agree":
        settings.agreed[m.key] = m.severity;
        writeSettings(settings);
        break;
      case "rerateStart":
        mine.rerateActive = true;
        mine.findings.forEach((f) => f.rerate = null);
        writeMine(mine);
        break;
      case "rerate": {
        const f = mine.findings.find((x) => x.id === m.id);
        if (f) {
          f.rerate = m.severity;
          writeMine(mine);
        }
        break;
      }
      case "rerateEnd":
        mine.rerateActive = false;
        mine.findings.forEach((f) => {
          if (f.rerate === f.severity) f.rerate = null;
        });
        writeMine(mine);
        break;
      case "resolve": {
        const f = mine.findings.find((x) => x.id === m.id);
        if (f) {
          f.severity = m.severity;
          f.rerate = null;
          writeMine(mine);
          redraw = true;
        }
        break;
      }
      case "notify":
        figma.notify(m.text);
        break;
    }
    await push(redraw, "After " + m.type);
  }
  figma.on("selectionchange", () => push(false));
  figma.on("currentpagechange", () => push(true));
  var lastSettings = figma.root.getPluginData(SETTINGS_KEY);
  setInterval(() => {
    const now = figma.root.getPluginData(SETTINGS_KEY);
    const changed = now !== lastSettings;
    lastSettings = now;
    push(changed);
  }, 4e3);
  status("Reading findings");
  push(true, "First load").then(() => status("Ready"));
})();
