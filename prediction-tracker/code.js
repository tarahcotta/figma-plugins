// Generated from widget-src by build.mjs. Edit widget-src, not this file.
"use strict";
(() => {
  var __defProp = Object.defineProperty;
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

  // widget-src/logic.ts
  var MEASURE_TEXT = {
    pass: "pass without help",
    passAny: "pass, with or without help",
    help: "need help",
    fail: "fail"
  };
  var RESULT_TEXT = { pass: "Pass", help: "Pass with help", fail: "Fail", noshow: "No-show" };
  function counts(measure, r) {
    if (r === "noshow") return false;
    if (measure === "pass") return r === "pass";
    if (measure === "passAny") return r === "pass" || r === "help";
    if (measure === "help") return r === "help";
    return r === "fail";
  }
  function predictionSentence(p) {
    return `${p.comparator === "atLeast" ? "At least" : "At most"} ${p.threshold} of ${p.planned} ${MEASURE_TEXT[p.measure]}`;
  }
  function tally(results) {
    const t = { pass: 0, help: 0, fail: 0, noshow: 0, recorded: 0, pending: 0 };
    for (const r of results) {
      if (r) {
        t[r]++;
        t.recorded++;
      } else t.pending++;
    }
    return t;
  }
  function evaluate(p, results) {
    let count = 0, pending = 0, noshow = 0;
    for (const r of results) {
      if (!r) pending++;
      else if (r === "noshow") noshow++;
      else if (counts(p.measure, r)) count++;
    }
    const attended = results.length - noshow - pending;
    const max = count + pending;
    const final = pending === 0;
    let status;
    if (p.comparator === "atLeast") {
      if (count >= p.threshold) status = final ? "met" : "alreadyMet";
      else if (max < p.threshold) status = final ? "notMet" : "cantBeMet";
      else status = "open";
    } else {
      if (count > p.threshold) status = final ? "notMet" : "cantBeMet";
      else if (max <= p.threshold) status = final ? "met" : "alreadyMet";
      else status = "open";
    }
    return { status, count, attended, pending, final };
  }
  var STATUS_TEXT = {
    met: "Met",
    notMet: "Not met",
    alreadyMet: "Met already",
    cantBeMet: "Can\u2019t be met",
    open: "Not decided yet"
  };
  function verdictDetail(p, v) {
    const got = `${v.count} of ${v.attended} ${MEASURE_TEXT[p.measure]}`;
    const rest = v.pending ? ` \xB7 ${v.pending} still to run` : "";
    if (v.status === "open") {
      const need = p.comparator === "atLeast" ? p.threshold - v.count : null;
      return `${got} so far${rest}${need ? ` \xB7 needs ${need} more` : ""}`;
    }
    return got + rest;
  }
  function verdictLine(p, v) {
    return v.status === "open" ? verdictDetail(p, v) : `${STATUS_TEXT[v.status]}: ${verdictDetail(p, v)}`;
  }
  function stickyText(o) {
    const v = evaluate(o.prediction, o.results);
    const t = tally(o.results);
    const lines = [
      `${o.taskId} \xB7 ${o.task}`,
      `Predicted (locked ${formatTime(o.lockedAt)}): ${predictionSentence(o.prediction)}`,
      `Result: ${verdictLine(o.prediction, v)}`,
      `Pass ${t.pass} \xB7 With help ${t.help} \xB7 Fail ${t.fail}${t.noshow ? ` \xB7 No-show ${t.noshow}` : ""}`
    ];
    if (o.decision && (v.status === "notMet" || v.status === "cantBeMet")) lines.push(`Decision: ${o.decision}`);
    return lines.join("\n");
  }
  function formatTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
    const hh = String(d.getHours()).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0");
    return `${d.getDate()} ${m} ${d.getFullYear()}, ${hh}:${mm}`;
  }

  // widget-src/code.tsx
  var { widget } = figma;
  var { AutoLayout, Text, Input, useSyncedState, useSyncedMap, usePropertyMenu, useWidgetNodeId } = widget;
  var C = {
    canvas: "#FFFFFF",
    surface: "#F7F7F8",
    text: "#18181B",
    secondary: "#52525B",
    disabled: "#A1A1AA",
    accent: "#4F46E5",
    accentSubtle: "#E0E7FF",
    onAccent: "#FFFFFF",
    success: "#15803D",
    successSubtle: "#DCFCE7",
    danger: "#B91C1C",
    dangerSubtle: "#FEE2E2",
    warning: "#92400E",
    warningSubtle: "#FEF3C7",
    border: "#71717A",
    subtle: "#E1E1E5"
  };
  var FONT = "Inter";
  var DOCS = "https://github.com/tarahcotta/state-complete/tree/main/plugins/figma/prediction-tracker";
  var MEASURES = ["pass", "passAny", "help", "fail"];
  var RESULTS = ["pass", "help", "fail", "noshow"];
  var RESULT_TONE = {
    pass: [C.success, C.successSubtle],
    help: [C.warning, C.warningSubtle],
    fail: [C.danger, C.dangerSubtle],
    noshow: [C.secondary, C.surface]
  };
  function Widget() {
    const widgetId = useWidgetNodeId();
    const [kind, setKind] = useSyncedState("kind", "check");
    const [taskId, setTaskId] = useSyncedState("taskId", "T1");
    const [task, setTask] = useSyncedState("task", "");
    const [comparator, setComparator] = useSyncedState("comparator", "atLeast");
    const [threshold, setThreshold] = useSyncedState("threshold", 4);
    const [planned, setPlanned] = useSyncedState("planned", 5);
    const [measure, setMeasure] = useSyncedState("measure", "pass");
    const [decision, setDecision] = useSyncedState("decision", "");
    const [question, setQuestion] = useSyncedState("question", "");
    const [lockedAt, setLockedAt] = useSyncedState("lockedAt", "");
    const [lockedBy, setLockedBy] = useSyncedState("lockedBy", "");
    const [rows, setRows] = useSyncedState("rows", 5);
    const [lockError, setLockError] = useSyncedState("lockError", "");
    const results = useSyncedMap("results");
    const locked = lockedAt !== "";
    const prediction = { comparator, threshold, planned, measure };
    const list = Array.from({ length: rows }, (_, i) => results.get("P" + (i + 1)));
    const t = tally(list);
    async function postSticky() {
      const node = await figma.getNodeByIdAsync(widgetId);
      if (!node || !("x" in node)) return;
      const text = kind === "check" ? stickyText({ taskId, task, prediction, decision, lockedAt, results: list }) : [`${taskId} \xB7 ${task}`, `Explore: ${question || "no question written"}`, `Pass ${t.pass} \xB7 With help ${t.help} \xB7 Fail ${t.fail}${t.noshow ? ` \xB7 No-show ${t.noshow}` : ""}`].join("\n");
      const out = figma.editorType === "figjam" ? await stickyNode(text) : await cardNode(text);
      const parent = node.parent;
      if (parent && parent.type !== "DOCUMENT" && "appendChild" in parent) parent.appendChild(out);
      out.x = node.x + node.width + 40;
      out.y = node.y;
      figma.notify("Result posted next to the tracker");
    }
    usePropertyMenu(
      [
        ...!locked ? [{
          itemType: "dropdown",
          propertyName: "kind",
          tooltip: "Task type",
          selectedOption: kind,
          options: [{ option: "check", label: "Check: predict a number" }, { option: "explore", label: "Explore: open question" }]
        }] : [],
        ...locked ? [{ itemType: "action", propertyName: "add", tooltip: "Add participant" }] : [],
        ...locked && t.recorded > 0 ? [{ itemType: "action", propertyName: "post", tooltip: figma.editorType === "figjam" ? "Post result as sticky" : "Post result as card" }] : [],
        { itemType: "separator" },
        { itemType: "link", propertyName: "docs", tooltip: "How to use", href: DOCS }
      ],
      async ({ propertyName, propertyValue }) => {
        if (propertyName === "kind") setKind(propertyValue);
        if (propertyName === "add") setRows(Math.min(rows + 1, MAX_ROWS));
        if (propertyName === "post") await postSticky();
      }
    );
    function lock() {
      if (!task.trim()) {
        setLockError("task");
        return;
      }
      if (kind === "check" && threshold > planned) {
        setLockError("threshold");
        return;
      }
      if (kind === "explore" && !question.trim()) {
        setLockError("question");
        return;
      }
      setLockError("");
      setLockedAt((/* @__PURE__ */ new Date()).toISOString());
      setLockedBy(figma.currentUser && figma.currentUser.name || "");
      setRows(planned);
    }
    function setResult(p, r) {
      if (results.get(p) === r) results.delete(p);
      else results.set(p, r);
    }
    const v = evaluate(prediction, list);
    const tone = {
      met: [C.success, C.successSubtle],
      alreadyMet: [C.success, C.successSubtle],
      notMet: [C.danger, C.dangerSubtle],
      cantBeMet: [C.danger, C.dangerSubtle],
      open: [C.secondary, C.surface]
    };
    return /* @__PURE__ */ figma.widget.h(
      AutoLayout,
      {
        name: "Prediction Tracker",
        direction: "vertical",
        width: 440,
        padding: 24,
        spacing: 16,
        fill: C.canvas,
        cornerRadius: 16,
        stroke: C.subtle,
        strokeWidth: 1,
        effect: { type: "drop-shadow", color: { r: 0, g: 0, b: 0, a: 0.08 }, offset: { x: 0, y: 2 }, blur: 8 }
      },
      /* @__PURE__ */ figma.widget.h(AutoLayout, { width: "fill-parent", verticalAlignItems: "center", spacing: 8 }, locked ? /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 14, fontWeight: 700, fill: C.accent }, taskId) : /* @__PURE__ */ figma.widget.h(
        Input,
        {
          value: taskId,
          onTextEditEnd: (e) => setTaskId(e.characters.trim() || "T1"),
          width: 44,
          fontFamily: FONT,
          fontSize: 14,
          fontWeight: 700,
          fill: C.accent,
          inputFrameProps: { fill: C.accentSubtle, cornerRadius: 6, padding: { horizontal: 6, vertical: 4 } }
        }
      ), /* @__PURE__ */ figma.widget.h(Pill, { text: kind === "check" ? "CHECK" : "EXPLORE", fg: C.secondary, bg: C.surface }), /* @__PURE__ */ figma.widget.h(AutoLayout, { width: "fill-parent", horizontalAlignItems: "end" }, /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 12, fill: locked ? C.secondary : C.warning }, locked ? `Locked ${formatTime(lockedAt)}${lockedBy ? " \xB7 " + lockedBy : ""}` : "Draft \xB7 not locked"))),
      locked ? /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 18, fontWeight: 600, fill: C.text, width: "fill-parent" }, task) : /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 6 }, /* @__PURE__ */ figma.widget.h(
        Input,
        {
          value: task,
          placeholder: "Task, e.g. Change the date range to last month",
          onTextEditEnd: (e) => {
            setTask(e.characters.trim());
            if (lockError === "task" && e.characters.trim()) setLockError("");
          },
          fontFamily: FONT,
          fontSize: 18,
          fontWeight: 600,
          fill: C.text,
          width: "fill-parent",
          inputBehavior: "wrap",
          inputFrameProps: __spreadValues({ fill: C.surface, cornerRadius: 8, padding: { horizontal: 12, vertical: 8 } }, errFrame(lockError === "task"))
        }
      ), lockError === "task" ? /* @__PURE__ */ figma.widget.h(FieldError, { text: "Write the task first, then lock." }) : null),
      kind === "check" ? /* @__PURE__ */ figma.widget.h(
        CheckSetup,
        {
          locked,
          p: prediction,
          decision,
          set: { setComparator, setThreshold, setPlanned, setMeasure, setDecision },
          error: lockError === "threshold" ? `The prediction can\u2019t be more than ${planned} people.` : ""
        }
      ) : /* @__PURE__ */ figma.widget.h(
        ExploreSetup,
        {
          locked,
          question,
          error: lockError === "question",
          setQuestion: (q) => {
            setQuestion(q);
            if (lockError === "question" && q) setLockError("");
          }
        }
      ),
      !locked && /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 8 }, /* @__PURE__ */ figma.widget.h(Button, { label: kind === "check" ? "Lock prediction" : "Lock question and start", onClick: lock }), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 12, fill: C.secondary, width: "fill-parent" }, kind === "check" ? "Lock before session 1. After that the prediction can\u2019t be edited, so the result can\u2019t quietly move it. To change it, add a new tracker; this one stays as the record." : "Explore tasks have no pass line. Lock the question so the sessions answer what you set out to ask.")),
      locked && /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 6 }, list.map((r, i) => {
        const p = "P" + (i + 1);
        return /* @__PURE__ */ figma.widget.h(AutoLayout, { key: p, width: "fill-parent", verticalAlignItems: "center", spacing: 6 }, /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 13, fontWeight: 600, fill: C.text, width: 28 }, p), RESULTS.map((res) => /* @__PURE__ */ figma.widget.h(
          Chip,
          {
            key: res,
            label: RESULT_TEXT[res],
            on: r === res,
            tone: RESULT_TONE[res],
            tooltip: r === res ? "Click again to clear" : void 0,
            onClick: () => setResult(p, res)
          }
        )));
      }), /* @__PURE__ */ figma.widget.h(AutoLayout, { spacing: 8, verticalAlignItems: "center" }, rows < MAX_ROWS ? /* @__PURE__ */ figma.widget.h(SmallButton, { label: "+ Add participant", onClick: () => setRows(rows + 1) }) : null, rows > 1 && list[rows - 1] === void 0 ? /* @__PURE__ */ figma.widget.h(SmallButton, { label: `Remove P${rows}`, tooltip: "Only an empty last row can be removed", onClick: () => setRows(rows - 1) }) : null), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 12, fill: C.secondary }, `${t.recorded} of ${rows} recorded \xB7 Pass ${t.pass} \xB7 With help ${t.help} \xB7 Fail ${t.fail}${t.noshow ? ` \xB7 No-show ${t.noshow}` : ""}`)),
      locked && kind === "check" && /* @__PURE__ */ figma.widget.h(
        AutoLayout,
        {
          direction: "vertical",
          width: "fill-parent",
          padding: 14,
          spacing: 4,
          cornerRadius: 10,
          fill: tone[v.status][1],
          name: "Verdict"
        },
        /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 15, fontWeight: 700, fill: tone[v.status][0] }, (v.status === "met" || v.status === "alreadyMet" ? "\u2713 " : v.status === "open" ? "" : "\u2715 ") + STATUS_TEXT[v.status]),
        /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 13, fill: C.text, width: "fill-parent" }, verdictDetail(prediction, v)),
        (v.status === "notMet" || v.status === "cantBeMet") && decision ? /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 13, fill: C.text, width: "fill-parent" }, "Decision: " + decision) : null
      ),
      locked && t.recorded > 0 && /* @__PURE__ */ figma.widget.h(Button, { label: figma.editorType === "figjam" ? "Post result as sticky" : "Post result as card", secondary: true, onClick: postSticky })
    );
  }
  var MAX_ROWS = 40;
  function errFrame(on) {
    return on ? { stroke: C.danger, strokeWidth: 2 } : {};
  }
  function FieldError(props) {
    return /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 12, fontWeight: 600, fill: C.danger, width: "fill-parent" }, "\u2715 " + props.text);
  }
  function CheckSetup(props) {
    const { locked, p, decision, set } = props;
    if (locked) return /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 4 }, /* @__PURE__ */ figma.widget.h(Label, { text: "PREDICTED" }), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 15, fill: C.text, width: "fill-parent" }, predictionSentence(p)), decision ? /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 13, fill: C.secondary, width: "fill-parent" }, "If not met: " + decision) : null);
    return /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 10 }, /* @__PURE__ */ figma.widget.h(Label, { text: "PREDICTION" }), /* @__PURE__ */ figma.widget.h(AutoLayout, { width: "fill-parent", verticalAlignItems: "center", spacing: 6, wrap: true }, /* @__PURE__ */ figma.widget.h(
      Chip,
      {
        label: p.comparator === "atLeast" ? "At least" : "At most",
        on: true,
        tone: [C.accent, C.accentSubtle],
        tooltip: "Switch between at least and at most",
        onClick: () => set.setComparator(p.comparator === "atLeast" ? "atMost" : "atLeast")
      }
    ), /* @__PURE__ */ figma.widget.h(Stepper, { value: p.threshold, min: 0, max: p.planned, onChange: set.setThreshold, label: "people" }), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 14, fill: C.text }, "of"), /* @__PURE__ */ figma.widget.h(Stepper, { value: p.planned, min: 1, max: 20, onChange: (n) => {
      set.setPlanned(n);
      if (p.threshold > n) set.setThreshold(n);
    }, label: "participants" })), props.error ? /* @__PURE__ */ figma.widget.h(FieldError, { text: props.error }) : null, /* @__PURE__ */ figma.widget.h(AutoLayout, { width: "fill-parent", spacing: 6, wrap: true }, MEASURES.map((m) => /* @__PURE__ */ figma.widget.h(Chip, { key: m, label: MEASURE_TEXT[m], on: p.measure === m, tone: [C.accent, C.accentSubtle], onClick: () => set.setMeasure(m) }))), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 13, fill: C.secondary, width: "fill-parent" }, "Reads: " + predictionSentence(p)), /* @__PURE__ */ figma.widget.h(
      Input,
      {
        value: decision,
        placeholder: "If not met, we will\u2026 (e.g. revisit the fix before launch)",
        onTextEditEnd: (e) => set.setDecision(e.characters.trim()),
        fontFamily: FONT,
        fontSize: 14,
        fill: C.text,
        width: "fill-parent",
        inputBehavior: "wrap",
        inputFrameProps: { fill: C.surface, cornerRadius: 8, padding: { horizontal: 12, vertical: 8 } }
      }
    ));
  }
  function ExploreSetup(props) {
    if (props.locked) return /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 4 }, /* @__PURE__ */ figma.widget.h(Label, { text: "QUESTION" }), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 15, fill: C.text, width: "fill-parent" }, props.question));
    return /* @__PURE__ */ figma.widget.h(AutoLayout, { direction: "vertical", width: "fill-parent", spacing: 8 }, /* @__PURE__ */ figma.widget.h(Label, { text: "QUESTION" }), /* @__PURE__ */ figma.widget.h(
      Input,
      {
        value: props.question,
        placeholder: "What do you want to learn? e.g. How do people expect to set a custom range?",
        onTextEditEnd: (e) => props.setQuestion(e.characters.trim()),
        fontFamily: FONT,
        fontSize: 14,
        fill: C.text,
        width: "fill-parent",
        inputBehavior: "wrap",
        inputFrameProps: __spreadValues({ fill: C.surface, cornerRadius: 8, padding: { horizontal: 12, vertical: 8 } }, errFrame(props.error))
      }
    ), props.error ? /* @__PURE__ */ figma.widget.h(FieldError, { text: "Write the question you want this task to answer, then lock." }) : null);
  }
  function Label(props) {
    return /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 11, fontWeight: 600, letterSpacing: 0.6, fill: C.secondary }, props.text);
  }
  function Pill(props) {
    return /* @__PURE__ */ figma.widget.h(AutoLayout, { padding: { horizontal: 8, vertical: 3 }, cornerRadius: 999, fill: props.bg }, /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 11, fontWeight: 600, letterSpacing: 0.4, fill: props.fg }, props.text));
  }
  function Chip(props) {
    const [fg, bg] = props.tone;
    return /* @__PURE__ */ figma.widget.h(
      AutoLayout,
      {
        padding: { horizontal: 10, vertical: 6 },
        cornerRadius: 8,
        fill: props.on ? bg : C.canvas,
        stroke: props.on ? fg : C.border,
        strokeWidth: 1,
        onClick: props.onClick,
        tooltip: props.tooltip,
        hoverStyle: { fill: props.on ? bg : C.surface }
      },
      /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 12, fontWeight: props.on ? 700 : 500, fill: props.on ? fg : C.text }, (props.on ? "\u2713 " : "") + props.label)
    );
  }
  function Stepper(props) {
    const btn = (txt, next, tip) => /* @__PURE__ */ figma.widget.h(
      AutoLayout,
      {
        width: 28,
        height: 28,
        horizontalAlignItems: "center",
        verticalAlignItems: "center",
        cornerRadius: 6,
        fill: C.surface,
        hoverStyle: { fill: C.subtle },
        tooltip: tip,
        onClick: () => props.onChange(Math.max(props.min, Math.min(props.max, next)))
      },
      /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 16, fontWeight: 600, fill: C.text }, txt)
    );
    return /* @__PURE__ */ figma.widget.h(AutoLayout, { verticalAlignItems: "center", spacing: 4 }, btn("\u2013", props.value - 1, "Fewer " + props.label), /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 16, fontWeight: 700, fill: C.text, width: 24, horizontalAlignText: "center" }, String(props.value)), btn("+", props.value + 1, "More " + props.label));
  }
  function Button(props) {
    return /* @__PURE__ */ figma.widget.h(
      AutoLayout,
      {
        width: "fill-parent",
        height: 40,
        horizontalAlignItems: "center",
        verticalAlignItems: "center",
        cornerRadius: 8,
        fill: props.secondary ? C.canvas : C.accent,
        stroke: props.secondary ? C.border : void 0,
        strokeWidth: props.secondary ? 1 : 0,
        hoverStyle: { opacity: 0.9 },
        onClick: props.onClick
      },
      /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 14, fontWeight: 600, fill: props.secondary ? C.text : C.onAccent }, props.label)
    );
  }
  function SmallButton(props) {
    return /* @__PURE__ */ figma.widget.h(
      AutoLayout,
      {
        padding: { horizontal: 10, vertical: 6 },
        cornerRadius: 8,
        fill: C.canvas,
        stroke: C.border,
        strokeWidth: 1,
        hoverStyle: { fill: C.surface },
        onClick: props.onClick,
        tooltip: props.tooltip
      },
      /* @__PURE__ */ figma.widget.h(Text, { fontFamily: FONT, fontSize: 12, fontWeight: 600, fill: C.text }, props.label)
    );
  }
  async function stickyNode(text) {
    const st = figma.createSticky();
    await figma.loadFontAsync(st.text.fontName);
    st.text.characters = text;
    return st;
  }
  async function cardNode(text) {
    const regular = { family: FONT, style: "Regular" }, semi = { family: FONT, style: "Semi Bold" };
    await Promise.all([figma.loadFontAsync(regular), figma.loadFontAsync(semi)]);
    const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
    const card = figma.createFrame();
    card.name = "Prediction result";
    card.layoutMode = "VERTICAL";
    card.resize(320, 10);
    card.primaryAxisSizingMode = "AUTO";
    card.counterAxisSizingMode = "FIXED";
    card.paddingTop = card.paddingBottom = card.paddingLeft = card.paddingRight = 16;
    card.itemSpacing = 6;
    card.cornerRadius = 12;
    card.fills = [{ type: "SOLID", color: hex(C.surface) }];
    card.strokes = [{ type: "SOLID", color: hex(C.subtle) }];
    text.split("\n").forEach((line, i) => {
      const tx = figma.createText();
      tx.fontName = i === 0 ? semi : regular;
      tx.fontSize = i === 0 ? 14 : 13;
      tx.characters = line;
      tx.fills = [{ type: "SOLID", color: hex(i === 0 ? C.text : C.secondary) }];
      card.appendChild(tx);
      tx.layoutSizingHorizontal = "FILL";
    });
    return card;
  }
  widget.register(Widget);
})();
