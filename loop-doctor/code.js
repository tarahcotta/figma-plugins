// Generated from src by build.mjs. Edit src, not this file.
"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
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
  var GROUP_OF = {
    seam: "Loop seams",
    rotation: "Loop seams",
    late: "Loop seams",
    styles: "Loop seams",
    unreadable: "Loop seams",
    "frame-track": "Frame",
    duration: "Length",
    "export-width": "Export",
    nodes: "Export",
    vectors: "Export",
    keyframes: "Export",
    effects: "Export",
    clip: "Bounds",
    offstage: "Bounds"
  };
  var GROUP_ORDER = ["Frame", "Length", "Loop seams", "Export", "Bounds"];
  var DEFAULT_SETTINGS = {
    maxSeconds: 30,
    retimeTo: 29,
    exportWidth: 2160,
    nodeLimit: 1500,
    vectorLimit: 400,
    keyframeLimit: 1e4,
    shadowLimit: 4
  };
  var EXPORT_SCALE_CAP = 10;
  var pathKey = (p) => p.kind === "prop" ? p.name : p.kind === "paint" ? `${p.collection}[${p.index}]${p.propertyId ? "." + p.propertyId : ""}` : `effects[${p.index}].${p.field || p.propertyId}`;
  function pathLabel(p) {
    if (p.kind === "prop") return {
      TRANSLATION_X: "Position X",
      TRANSLATION_Y: "Position Y",
      TRANSLATION_XY: "Position",
      ROTATION: "Rotation",
      SCALE_X: "Scale X",
      SCALE_Y: "Scale Y",
      SCALE_XY: "Scale",
      OPACITY: "Opacity",
      WIDTH: "Width",
      HEIGHT: "Height",
      CORNER_RADIUS: "Corner radius",
      STROKE_WEIGHT: "Stroke weight",
      PATH_TRIM_START: "Trim start",
      PATH_TRIM_END: "Trim end"
    }[p.name] || p.name.toLowerCase().replace(/_/g, " ");
    if (p.kind === "paint") return `${p.collection === "fills" ? "Fill" : "Stroke"} ${p.index + 1}${p.propertyId ? " shader property" : " color"}`;
    return `Effect ${p.index + 1} ${(p.field || "shader property").toLowerCase().replace(/_/g, " ")}`;
  }
  var isTrack = (t) => !!t && Array.isArray(t.keyframes);
  function walkTracks(tracks) {
    const out = [];
    if (!tracks) return out;
    for (const [name, t] of Object.entries(tracks)) {
      if (name === "fills" || name === "strokes") {
        for (const [i, pt] of Object.entries(t || {})) {
          const index = Number(i);
          if (isTrack(pt)) out.push({ path: { kind: "paint", collection: name, index }, track: pt });
          else for (const [pid, st] of Object.entries((pt || {}).properties || {}))
            if (isTrack(st)) out.push({ path: { kind: "paint", collection: name, index, propertyId: pid }, track: st });
        }
      } else if (name === "effects") {
        for (const [i, et] of Object.entries(t || {})) {
          const index = Number(i);
          for (const [field2, ft] of Object.entries(et || {})) {
            if (field2 === "properties") {
              for (const [pid, st] of Object.entries(ft || {}))
                if (isTrack(st)) out.push({ path: { kind: "effect", index, propertyId: pid }, track: st });
            } else if (isTrack(ft)) out.push({ path: { kind: "effect", index, field: field2 }, track: ft });
          }
        }
      } else if (isTrack(t)) out.push({ path: { kind: "prop", name }, track: t });
    }
    return out;
  }
  var sorted = (t) => t.keyframes.slice().sort((a, b) => a.timelinePosition - b.timelinePosition);
  function numbers(v) {
    const x = v.value;
    if (v.type === "FLOAT") return [x];
    if (v.type === "COLOR") return [x.r, x.g, x.b, x.a];
    if (v.type === "VECTOR") return [x.x, x.y];
    if (x && typeof x === "object" && Object.values(x).every((n) => typeof n === "number")) return Object.values(x);
    if (typeof x === "number") return [x];
    return null;
  }
  function fromNumbers(like, n) {
    if (like.type === "FLOAT") return { type: "FLOAT", value: n[0] };
    if (like.type === "COLOR") return { type: "COLOR", value: { r: n[0], g: n[1], b: n[2], a: n[3] } };
    if (like.type === "VECTOR") return { type: "VECTOR", value: { x: n[0], y: n[1] } };
    if (like.value && typeof like.value === "object") {
      const keys = Object.keys(like.value);
      const o = {};
      keys.forEach((k, i) => o[k] = n[i]);
      return { type: like.type, value: o };
    }
    return { type: like.type, value: n[0] };
  }
  function tolerance(p) {
    if (p.kind !== "prop") return 1 / 255 + 1e-6;
    if (/^SCALE|OPACITY|PATH_TRIM/.test(p.name)) return 2e-3;
    if (/ROTATION/.test(p.name)) return 0.05;
    return 0.25;
  }
  function valueAt(track, t) {
    const k = sorted(track);
    if (!k.length) return null;
    if (t <= k[0].timelinePosition) return k[0].value;
    if (t >= k[k.length - 1].timelinePosition) return k[k.length - 1].value;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].timelinePosition) {
        const a = k[i - 1], b = k[i], na = numbers(a.value), nb = numbers(b.value);
        if (!na || !nb) return a.value;
        const f = (t - a.timelinePosition) / (b.timelinePosition - a.timelinePosition || 1);
        return fromNumbers(a.value, na.map((x, j) => x + (nb[j] - x) * f));
      }
    }
    return k[k.length - 1].value;
  }
  function difference(a, b) {
    if (!a || !b) return 0;
    const na = numbers(a), nb = numbers(b);
    if (!na || !nb) return JSON.stringify(a.value) === JSON.stringify(b.value) ? 0 : Infinity;
    return Math.max(...na.map((x, i) => Math.abs(x - nb[i])));
  }
  function formatValue(v, p) {
    if (!v) return "\u2013";
    const x = v.value;
    const r = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d);
    if (v.type === "FLOAT") {
      if (p && p.kind === "prop" && /ROTATION/.test(p.name)) return r(x) + "\xB0";
      if (p && p.kind === "prop" && /SCALE|OPACITY|TRIM/.test(p.name)) return r(x, 2);
      return r(x);
    }
    if (v.type === "COLOR") {
      const h = (n) => Math.round(n * 255).toString(16).padStart(2, "0").toUpperCase();
      return "#" + h(x.r) + h(x.g) + h(x.b) + (x.a < 1 ? ` ${Math.round(x.a * 100)}%` : "");
    }
    if (v.type === "VECTOR") return `${r(x.x)}, ${r(x.y)}`;
    return JSON.stringify(x);
  }
  function analyseSeam(track, path, duration, repeat = 0, size) {
    const k = sorted(track);
    const late = k.filter((f) => f.timelinePosition > duration + 1e-6).length;
    const start = valueAt(track, 0), end = valueAt(track, duration);
    const tol = tolerance(path);
    const name = path.kind === "prop" ? path.name : "";
    if (start && start.type === "FLOAT" && /ROTATION/.test(name)) {
      const delta = end.value - start.value;
      const ok = offBy(delta, 360) <= tol || repeat > 0 && offBy(delta, repeat) <= tol;
      const n = Math.abs(delta) > tol ? 360 / Math.abs(delta) : 0;
      const folds = isWhole(n) && Math.round(n) >= 2 ? Math.round(n) : null;
      return { ok, start, end, late, rotation: { delta, folds, nearestTurns: Math.round(delta / 360) } };
    }
    if (start && start.type === "FLOAT" && (name === "TRANSLATION_X" || name === "TRANSLATION_Y")) {
      const delta = end.value - start.value;
      const ok = Math.abs(delta) <= tol || repeat > 0 && offBy(delta, repeat) <= tol;
      const side = size ? name === "TRANSLATION_X" ? size.w : size.h : 0;
      const tiles = side && Math.abs(delta) > tol && isWhole(side / Math.abs(delta)) && Math.round(side / Math.abs(delta)) >= 2 ? Math.round(side / Math.abs(delta)) : null;
      return { ok, start, end, late, shift: { delta, tiles } };
    }
    return { ok: difference(start, end) <= tol, start, end, late };
  }
  var offBy = (x, step) => Math.abs(x - Math.round(x / step) * step);
  function handsOff(a, b, duration) {
    if (!a.length || a.length !== b.length) return false;
    return a.every((x) => {
      const y = b.find((t) => pathKey(t.path) === pathKey(x.path));
      return !!y && difference(valueAt(x.track, duration), valueAt(y.track, 0)) <= tolerance(x.path) * 2;
    });
  }
  var isWhole = (x) => Math.abs(x - Math.round(x)) < 0.01;
  var keepIds = (t, keyframes) => __spreadProps(__spreadValues(__spreadValues({}, t.id ? { id: t.id } : {}), t.baseValue ? { baseValue: t.baseValue } : {}), { keyframes });
  var EASE = { type: "EASE_IN_AND_OUT" };
  function closeLoop(track, duration) {
    const k = trimmed(track, duration).keyframes;
    const start = valueAt(track, 0);
    const last = k[k.length - 1];
    if (Math.abs(last.timelinePosition - duration) < 1e-3) return keepIds(track, [...k.slice(0, -1), __spreadProps(__spreadValues({}, last), { value: start })]);
    return keepIds(track, [...k, { timelinePosition: duration, value: start, easing: last.easing || EASE }]);
  }
  function trimmed(track, duration) {
    const k = sorted(track);
    const inside = k.filter((f) => f.timelinePosition <= duration + 1e-6);
    if (inside.length === k.length) return keepIds(track, k);
    const endValue = valueAt(track, duration);
    const next = k[inside.length];
    const atEnd = inside.length && Math.abs(inside[inside.length - 1].timelinePosition - duration) < 1e-3;
    return keepIds(track, atEnd ? inside : [...inside, { timelinePosition: duration, value: endValue, easing: next.easing || EASE }]);
  }
  function snapRotation(track, duration, target) {
    const t = trimmed(track, duration);
    const start = valueAt(t, 0).value;
    const delta = valueAt(t, duration).value - start;
    if (Math.abs(delta) < 1e-9) return closeLoop(track, duration);
    const f = target / delta;
    const k = t.keyframes.map((kf) => __spreadProps(__spreadValues({}, kf), { value: { type: "FLOAT", value: start + (kf.value.value - start) * f } }));
    const last = k[k.length - 1];
    if (Math.abs(last.timelinePosition - duration) > 1e-3) k.push({ timelinePosition: duration, value: { type: "FLOAT", value: start + target }, easing: last.easing || EASE });
    return keepIds(t, k);
  }
  function retimeTrack(track, factor) {
    return keepIds(track, track.keyframes.map((k) => __spreadProps(__spreadValues({}, k), { timelinePosition: round3(k.timelinePosition * factor) })));
  }
  var round3 = (x) => Math.round(x * 1e3) / 1e3;
  function exportWidthIssue(frameWidth, target) {
    const maxWidth = Math.floor(frameWidth * EXPORT_SCALE_CAP);
    return maxWidth < target ? { maxWidth, scale: target / frameWidth } : null;
  }
  function durationIssue(duration, s2) {
    return duration >= s2.maxSeconds - 1e-6;
  }
  function reportText(frameName, issues) {
    if (!issues.length) return `${frameName}: no problems found.`;
    const lines = [`${frameName}: ${issues.length} ${issues.length === 1 ? "problem" : "problems"}`];
    for (const g of GROUP_ORDER) {
      const inGroup = issues.filter((i) => GROUP_OF[i.check] === g);
      if (!inGroup.length) continue;
      lines.push("", g);
      for (const i of inGroup) lines.push(`- [${SEVERITY_LABEL[i.severity]}] ${i.title}. ${i.detail}`);
    }
    return lines.join("\n");
  }
  var SEVERITY_LABEL = { error: "Breaks the loop", warn: "Risk", info: "Check" };
  function sortIssues(issues) {
    const rank = { error: 0, warn: 1, info: 2 };
    return issues.slice().sort((a, b) => GROUP_ORDER.indexOf(GROUP_OF[a.check]) - GROUP_ORDER.indexOf(GROUP_OF[b.check]) || rank[a.severity] - rank[b.severity]);
  }

  // src/scan.ts
  var hasMotion = (n) => "manualKeyframeTracks" in n;
  function topFrame(node) {
    let n = node;
    while (n && n.parent && n.parent.type !== "PAGE" && n.parent.type !== "SECTION") n = n.parent;
    return n && n.type === "FRAME" ? n : null;
  }
  function readTracks(n) {
    if (!hasMotion(n)) return { ok: true, list: [] };
    try {
      return { ok: true, list: walkTracks(n.manualKeyframeTracks) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  function timelineOf(frame) {
    try {
      return frame.timelines[0] || null;
    } catch (e) {
      return null;
    }
  }
  var key = (check, nodeId, extra = "") => `${check}|${nodeId}|${extra}`;
  var s = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
  var sec = (n) => `${Math.round(n * 100) / 100} s`;
  var round1 = (n) => Math.round(n * 10) / 10;
  function scanFrame(frame, settings2, store2) {
    const issues = [];
    try {
      void frame.timelines;
    } catch (e) {
      return {
        frame: { id: frame.id, name: frame.name, width: Math.round(frame.width), height: Math.round(frame.height), duration: null, nodes: 0, animatedLayers: 0, keyframes: 0 },
        issues: [{
          key: key("duration", frame.id, "no-motion"),
          check: "duration",
          severity: "info",
          frameId: frame.id,
          nodeIds: [frame.id],
          title: "Motion isn't available here",
          detail: `Figma didn't give the plugin access to Motion (${e instanceof Error ? e.message : String(e)}). Motion is in beta and may not be on for your account or this file.`,
          fixes: []
        }],
        ignored: []
      };
    }
    const tl = timelineOf(frame);
    const D = tl ? tl.duration : null;
    const add = (i) => issues.push(__spreadProps(__spreadValues({}, i), { frameId: frame.id }));
    const all = frame.findAll(() => true);
    let keyframes = 0, animatedLayers = 0, vectors = 0;
    const animatedAncestors = /* @__PURE__ */ new Set();
    const blurNodes = [], shadowNodes = [], animatedEffectNodes = [];
    const styledNodes = [];
    const ft = readTracks(frame);
    if (ft.ok && ft.list.length) {
      const size = ft.list.filter((t) => t.path.kind === "prop" && (t.path.name === "WIDTH" || t.path.name === "HEIGHT"));
      const other = ft.list.filter((t) => !size.includes(t));
      if (size.length) {
        const at = (name, t) => {
          const tr = size.find((x) => x.path.kind === "prop" && x.path.name === name);
          const v = tr ? valueAt(tr.track, t) : null;
          return v ? Math.round(v.value) : Math.round(name === "WIDTH" ? frame.width : frame.height);
        };
        const end = D || 0;
        const sw = at("WIDTH", 0), sh = at("HEIGHT", 0), ew2 = at("WIDTH", end), eh = at("HEIGHT", end);
        const fixes = [{ id: "size-start", label: `Keep ${sw}\xD7${sh}` }];
        if (ew2 !== sw || eh !== sh) fixes.push({ id: "size-end", label: `Keep ${ew2}\xD7${eh}` });
        add({
          key: key("frame-track", frame.id, "size"),
          check: "frame-track",
          severity: "error",
          nodeIds: [frame.id],
          title: "The frame's own size is keyframed",
          detail: (sw === ew2 && sh === eh ? `Size is keyframed at ${sw}\xD7${sh}. ` : `The frame resizes from ${sw}\xD7${sh} to ${ew2}\xD7${eh} while it plays. `) + "Figma records this when you resize a frame with the timeline open. Removing the keyframes fixes the size.",
          fixes
        });
      }
      for (const o of other) add({
        key: key("frame-track", frame.id, pathKey(o.path)),
        check: "frame-track",
        severity: "warn",
        nodeIds: [frame.id],
        title: `The frame's own ${pathLabel(o.path).toLowerCase()} is keyframed`,
        detail: "Keyframes on the top frame animate the whole canvas, and the video export follows them. Animate a layer inside the frame instead.",
        fixes: [{ id: "remove-track", label: "Remove keyframes" }],
        path: o.path
      });
    }
    if (D == null) add({
      key: key("duration", frame.id),
      check: "duration",
      severity: "info",
      nodeIds: [frame.id],
      title: "No timeline",
      detail: "This frame has no Motion timeline, so there is no loop to check.",
      fixes: []
    });
    else if (durationIssue(D, settings2)) add({
      key: key("duration", frame.id),
      check: "duration",
      severity: "error",
      nodeIds: [frame.id],
      title: `The loop is ${sec(D)} long`,
      detail: `Loops of ${settings2.maxSeconds} s or more are rejected as too long (exactly 30 s failed). Retiming scales every keyframe, so the motion keeps its shape, only faster.`,
      fixes: [{ id: "retime", label: `Retime to ${settings2.retimeTo} s` }]
    });
    const tracksOf = /* @__PURE__ */ new Map();
    for (const n of all) {
      if (n.type === "VECTOR" || n.type === "BOOLEAN_OPERATION" || n.type === "STAR" || n.type === "POLYGON") vectors++;
      if ("effects" in n && n.visible) {
        const fx = (n.effects || []).filter((e) => e.visible);
        if (fx.some((e) => e.type === "LAYER_BLUR" || e.type === "BACKGROUND_BLUR" || e.type === "GLASS")) blurNodes.push(n);
        if (fx.some((e) => e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW")) shadowNodes.push(n);
      }
      if (!hasMotion(n)) continue;
      const r = readTracks(n);
      if (!r.ok) {
        add({
          key: key("unreadable", n.id),
          check: "unreadable",
          severity: "warn",
          nodeIds: [n.id],
          title: `Can't read the keyframes on "${n.name}"`,
          detail: `Figma returned "${r.error}". This is a known Figma bug on layers with visibility keyframes. This layer wasn't checked; check its loop by eye.`,
          fixes: []
        });
        continue;
      }
      try {
        const st = n.animationStyles || [];
        if (st.length) styledNodes.push({ node: n, end: Math.max(...st.map((x) => (x.timelineOffset || 0) + ("duration" in x && x.duration ? x.duration : 0))) });
      } catch (e) {
      }
      if (!r.list.length) continue;
      tracksOf.set(n.id, r.list);
      animatedLayers++;
      keyframes += r.list.reduce((a, t) => a + t.track.keyframes.length, 0);
      for (let p = n; p && p !== frame; p = p.parent) animatedAncestors.add(p.id);
      if (r.list.some((t) => t.path.kind === "effect")) animatedEffectNodes.push(n);
    }
    const opacityAt = (n, t) => {
      let o = 1;
      for (let p = n; p && p !== frame && o > 1e-3; p = p.parent) {
        if (!("opacity" in p)) continue;
        if ("visible" in p && !p.visible) return 0;
        const tr = (tracksOf.get(p.id) || []).find((x) => x.path.kind === "prop" && x.path.name === "OPACITY");
        o *= tr ? valueAt(tr.track, t).value : p.opacity;
      }
      return o;
    };
    const rot = (n) => "rotation" in n ? n.rotation : 0;
    const sameSlot = (a, b) => a !== b && a.type === b.type && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5 && Math.abs(rot(a) - rot(b)) < 0.05;
    if (D != null) for (const n of all) {
      const list = tracksOf.get(n.id);
      if (!list) continue;
      const reps = store2.repeats(n);
      const results2 = list.map(({ path, track }) => ({ path, track, res: analyseSeam(track, path, D, reps[pathKey(path)] || 0, { w: n.width, h: n.height }) }));
      for (const { path, res } of results2) if (res.late) add({
        key: key("late", n.id, pathKey(path)),
        check: "late",
        severity: "warn",
        nodeIds: [n.id],
        path,
        title: `${pathLabel(path)} on "${n.name}": ${s(res.late, "keyframe")} after the loop end`,
        detail: `Keyframes after ${sec(D)} never play, so the loop cuts in mid-move. This often happens after a loop is shortened.`,
        fixes: [{ id: "trim", label: "Trim to loop end" }]
      });
      const broken = results2.filter((x) => !x.res.ok);
      if (!broken.length) continue;
      if (opacityAt(n, 0) < 0.01 && opacityAt(n, D) < 0.01) continue;
      const siblings = n.parent && "children" in n.parent ? n.parent.children : [];
      if (siblings.some((b) => sameSlot(n, b) && tracksOf.has(b.id) && handsOff(list, tracksOf.get(b.id), D))) continue;
      for (const { path, res } of broken) {
        const what = `${pathLabel(path)} on "${n.name}"`;
        const range = `starts at ${formatValue(res.start, path)} and ends at ${formatValue(res.end, path)}`;
        if (res.rotation) {
          const { delta, folds, nearestTurns } = res.rotation;
          const fixes = [];
          if (folds) fixes.push({ id: "repeats", label: `Mark as ${folds}-fold symmetric`, mark: true });
          fixes.push({ id: "snap-turns", label: `Snap to ${s(Math.abs(nearestTurns) || 1, "full turn")}` });
          fixes.push({ id: "close", label: "Return to start" });
          add({
            key: key("rotation", n.id, pathKey(path)),
            check: "rotation",
            severity: folds ? "info" : "error",
            nodeIds: [n.id],
            path,
            title: `${what} ends ${round1(delta)}\xB0 from where it started`,
            detail: folds ? `Seamless only if the layer looks the same every ${round1(Math.abs(delta))}\xB0 (${folds}-fold symmetry), like a hexagon or a ${folds}-spoke wheel. Confirm it, or snap to a full turn.` : `It ${range}, so it jumps at the loop point. Snapping stretches every keyframe evenly so it ends on a full turn.`,
            fixes
          });
        } else if (res.shift) {
          const { delta, tiles } = res.shift;
          const mark = { id: "repeats", label: `Mark as repeating every ${round1(Math.abs(delta))} px`, mark: true };
          add({
            key: key("seam", n.id, pathKey(path)),
            check: "seam",
            severity: tiles ? "info" : "error",
            nodeIds: [n.id],
            path,
            title: `${what} ends ${round1(Math.abs(delta))} px from where it started`,
            detail: tiles ? `That's 1/${tiles} of the layer's ${pathKey(path) === "TRANSLATION_X" ? "width" : "height"}, so it is probably a repeating pattern that loops seamlessly. Confirm it, or return it to the start.` : `It ${range}, so it jumps at the loop point. If the layer is a repeating pattern that looks the same after ${round1(Math.abs(delta))} px, mark it.`,
            fixes: tiles ? [mark, { id: "close", label: "Return to start" }] : [{ id: "close", label: "Return to start at loop end" }, mark]
          });
        } else add({
          key: key("seam", n.id, pathKey(path)),
          check: "seam",
          severity: "error",
          nodeIds: [n.id],
          path,
          title: `${what} doesn't end where it starts`,
          detail: `It ${range}, so it jumps at the loop point.`,
          fixes: [{ id: "close", label: "Return to start at loop end" }]
        });
      }
    }
    if (styledNodes.length && D != null) {
      const past = styledNodes.filter((x) => x.end > D + 1e-3);
      add({
        key: key("styles", frame.id),
        check: "styles",
        severity: past.length ? "warn" : "info",
        nodeIds: styledNodes.map((x) => x.node.id),
        title: `${s(styledNodes.length, "layer")} ${styledNodes.length === 1 ? "uses" : "use"} animation styles`,
        detail: (past.length ? `${s(past.length, "style")} ${past.length === 1 ? "runs" : "run"} past the loop end. ` : "") + "Loop Doctor can check keyframes but not where a style ends, so play the loop point to check these by eye.",
        fixes: []
      });
    }
    const ew = exportWidthIssue(frame.width, settings2.exportWidth);
    if (ew) add({
      key: key("export-width", frame.id, String(settings2.exportWidth)),
      check: "export-width",
      severity: "warn",
      nodeIds: [frame.id],
      title: `Can't export at ${settings2.exportWidth} px wide`,
      detail: `Video export stops at 10\xD7 the frame's size, so this ${Math.round(frame.width)} px frame exports at most ${ew.maxWidth} px wide and comes out blurry when scaled up. Export a copy rescaled to ${settings2.exportWidth} px; rescaling scales the motion too.`,
      fixes: [{ id: "export-copy", label: `Make a ${settings2.exportWidth} px copy` }]
    });
    if (all.length > settings2.nodeLimit) add({
      key: key("nodes", frame.id),
      check: "nodes",
      severity: "warn",
      nodeIds: [frame.id],
      title: `${all.length.toLocaleString("en-US")} layers`,
      detail: `Large frames are slow to render and export can time out. Above ${settings2.nodeLimit.toLocaleString("en-US")} layers, flatten or rasterize parts that don't move.`,
      fixes: []
    });
    if (vectors > settings2.vectorLimit) add({
      key: key("vectors", frame.id),
      check: "vectors",
      severity: "warn",
      nodeIds: [frame.id],
      title: `${vectors.toLocaleString("en-US")} vector layers`,
      detail: "Every vector is redrawn on every frame. A frame with hundreds of stars timed out at every export size until the static sky was replaced with an image.",
      fixes: []
    });
    if (keyframes > settings2.keyframeLimit) add({
      key: key("keyframes", frame.id),
      check: "keyframes",
      severity: "info",
      nodeIds: [frame.id],
      title: `${keyframes.toLocaleString("en-US")} keyframes`,
      detail: "Densely sampled keyframes make exports slower. If export times out, sample less often, or export at a smaller width.",
      fixes: []
    });
    const heavy = [.../* @__PURE__ */ new Set([...blurNodes, ...shadowNodes.length > settings2.shadowLimit ? shadowNodes : [], ...animatedEffectNodes])];
    if (heavy.length) add({
      key: key("effects", frame.id, heavy.map((n) => n.id).sort().join(",")),
      check: "effects",
      severity: "warn",
      nodeIds: heavy.map((n) => n.id),
      title: `Blur, shadow or glow on ${s(heavy.length, "layer")}`,
      detail: [
        blurNodes.length ? `${s(blurNodes.length, "layer")} with blur` : "",
        shadowNodes.length > settings2.shadowLimit ? `${s(shadowNodes.length, "layer")} with shadows or glows` : "",
        animatedEffectNodes.length ? `${s(animatedEffectNodes.length, "layer")} with animated effects` : ""
      ].filter(Boolean).join(", ") + ". These are re-rendered every frame; glows on 14 layers made every 60 fps export time out, even at 480 px. Turning them off hides the effects but keeps them in the file.",
      fixes: [{ id: "effects-off", label: "Turn these effects off" }]
    });
    const fb = frame.absoluteBoundingBox;
    if (fb && "children" in frame) {
      const outside = (b) => !!b && (b.x < fb.x - 0.5 || b.y < fb.y - 0.5 || b.x + b.width > fb.x + fb.width + 0.5 || b.y + b.height > fb.y + fb.height + 0.5);
      const fully = (b) => !!b && (b.x >= fb.x + fb.width || b.y >= fb.y + fb.height || b.x + b.width <= fb.x || b.y + b.height <= fb.y);
      const rb = (c) => "absoluteRenderBounds" in c ? c.absoluteRenderBounds : c.absoluteBoundingBox;
      const kids = frame.children.filter((c) => c.visible);
      const spill = kids.filter((c) => outside(rb(c)));
      if (!frame.clipsContent) add({
        key: key("clip", frame.id),
        check: "clip",
        severity: "error",
        nodeIds: [frame.id],
        title: "Clip content is off",
        detail: (spill.length ? `${s(spill.length, "layer")} ${spill.length === 1 ? "reaches" : "reach"} past the frame's edges. ` : "") + "Without clipping, anything that moves past the edge shows on the canvas and in the cover image, and export can include it.",
        fixes: [{ id: "clip-on", label: "Turn on Clip content" }]
      });
      const off = kids.filter((c) => fully(c.absoluteBoundingBox) && !animatedAncestors.has(c.id));
      if (off.length) add({
        key: key("offstage", frame.id, off.map((n) => n.id).sort().join(",")),
        check: "offstage",
        severity: "info",
        nodeIds: off.map((n) => n.id),
        title: `${s(off.length, "layer")} entirely outside the frame`,
        detail: `${off.slice(0, 3).map((n) => `"${n.name}"`).join(", ")}${off.length > 3 ? "\u2026" : ""} ${off.length === 1 ? "sits" : "sit"} outside the frame and ${off.length === 1 ? "doesn't" : "don't"} move, so ${off.length === 1 ? "it is" : "they are"} never seen but still rendered.`,
        fixes: [{ id: "hide", label: "Hide them" }]
      });
    }
    const ignoredKeys = /* @__PURE__ */ new Set();
    const seen = /* @__PURE__ */ new Set();
    for (const i of issues) for (const id of i.nodeIds.slice(0, 1)) {
      if (seen.has(id)) continue;
      seen.add(id);
      const node = all.find((n) => n.id === id) || (id === frame.id ? frame : null);
      if (node) store2.ignored(node).forEach((k) => ignoredKeys.add(k));
    }
    return {
      frame: { id: frame.id, name: frame.name, width: Math.round(frame.width), height: Math.round(frame.height), duration: D, nodes: all.length, animatedLayers, keyframes },
      issues: sortIssues(issues.filter((i) => !ignoredKeys.has(i.key))),
      ignored: sortIssues(issues.filter((i) => ignoredKeys.has(i.key)))
    };
  }
  function field(p) {
    if (p.kind === "prop") return { type: "PROPERTY", name: p.name };
    if (p.kind === "paint") return p.propertyId ? { type: "INDEXED_ITEM", collection: p.collection, index: p.index, propertyId: p.propertyId } : { type: "INDEXED_ITEM", collection: p.collection, index: p.index };
    return p.propertyId ? { type: "INDEXED_ITEM", collection: "effects", index: p.index, propertyId: p.propertyId } : { type: "INDEXED_ITEM", collection: "effects", index: p.index, field: p.field };
  }
  function trackAt(n, p) {
    const r = readTracks(n);
    const t = r.ok && r.list.find((x) => pathKey(x.path) === pathKey(p));
    if (!t) throw new Error(`"${n.name}" no longer has that track. Scan again.`);
    return t.track;
  }
  var write = (n, p, t) => n.applyManualKeyframeTrack(field(p), t);
  async function applyFix(issue, fixId, settings2, setRepeat) {
    var _a, _b;
    const frame = await figma.getNodeByIdAsync(issue.frameId);
    if (!frame) throw new Error("The frame is gone. Select another frame.");
    const D = (_b = (_a = timelineOf(frame)) == null ? void 0 : _a.duration) != null ? _b : 0;
    const node = await figma.getNodeByIdAsync(issue.nodeIds[0]);
    if (!node) throw new Error("That layer is gone. Scan again.");
    const p = issue.path;
    switch (fixId) {
      case "close":
        write(node, p, closeLoop(trackAt(node, p), D));
        return `${pathLabel(p)} on "${node.name}" now returns to its start value at ${sec(D)}.`;
      case "trim":
        write(node, p, trimmed(trackAt(node, p), D));
        return `Removed the keyframes after ${sec(D)} on "${node.name}".`;
      case "snap-turns": {
        const t = trackAt(node, p);
        const delta = valueAt(trimmed(t, D), D).value - valueAt(t, 0).value;
        const turns = Math.round(delta / 360) || (delta < 0 ? -1 : 1);
        write(node, p, snapRotation(t, D, turns * 360));
        return `"${node.name}" now turns ${Math.abs(turns)} full ${Math.abs(turns) === 1 ? "turn" : "turns"} per loop.`;
      }
      case "repeats": {
        const t = trackAt(node, p);
        const by = Math.abs(valueAt(t, D).value - valueAt(t, 0).value);
        setRepeat(node, pathKey(p), by);
        const rot = pathKey(p) === "ROTATION";
        return `Noted: "${node.name}" looks the same every ${round1(by)}${rot ? "\xB0" : " px"}, so it loops.`;
      }
      case "remove-track":
        node.removeManualKeyframeTrack(field(p));
        return `Removed the ${pathLabel(p).toLowerCase()} keyframes from the frame.`;
      case "size-start":
      case "size-end": {
        const r = readTracks(frame);
        if (!r.ok) throw new Error(r.error);
        const at = (name) => {
          const tr = r.list.find((x) => x.path.kind === "prop" && x.path.name === name);
          return tr ? valueAt(tr.track, fixId === "size-start" ? 0 : D).value : name === "WIDTH" ? frame.width : frame.height;
        };
        const w = at("WIDTH"), h = at("HEIGHT");
        for (const name of ["WIDTH", "HEIGHT"])
          if (r.list.some((x) => x.path.kind === "prop" && x.path.name === name)) frame.removeManualKeyframeTrack({ type: "PROPERTY", name });
        frame.resizeWithoutConstraints(w, h);
        return `The frame is now a fixed ${Math.round(w)}\xD7${Math.round(h)}.`;
      }
      case "retime":
        return retime(frame, D, settings2.retimeTo);
      case "export-copy": {
        const copy = frame.clone();
        const parent = frame.parent;
        parent.insertChild(parent.children.indexOf(frame) + 1, copy);
        copy.rescale(settings2.exportWidth / frame.width);
        copy.name = `${frame.name} @${settings2.exportWidth} (export)`;
        placeBeside(frame, copy);
        return `Made "${copy.name}", ${Math.round(copy.width)}\xD7${Math.round(copy.height)}, beside the original. Export that copy at 1\xD7.`;
      }
      case "effects-off": {
        let count = 0;
        for (const id of issue.nodeIds) {
          const n = await figma.getNodeByIdAsync(id);
          if (!n || !("effects" in n)) continue;
          n.effects = n.effects.map((e) => e.visible ? (count++, __spreadProps(__spreadValues({}, e), { visible: false })) : e);
        }
        return `Turned off ${s(count, "effect")}. They're still in the file; turn them back on in the Effects panel.`;
      }
      case "clip-on":
        frame.clipsContent = true;
        return "Clip content is on.";
      case "hide": {
        for (const id of issue.nodeIds) {
          const n = await figma.getNodeByIdAsync(id);
          if (n) n.visible = false;
        }
        return `Hid ${s(issue.nodeIds.length, "layer")}.`;
      }
    }
    throw new Error("Unknown fix: " + fixId);
  }
  function retime(frame, from, to) {
    const f = to / from;
    let tracks = 0;
    for (const n of [frame, ...frame.findAll(() => true)]) {
      if (!hasMotion(n)) continue;
      const r = readTracks(n);
      if (!r.ok) continue;
      for (const { path, track } of r.list) {
        write(n, path, retimeTrack(track, f));
        tracks++;
      }
      try {
        const st = n.animationStyles || [];
        if (st.length) n.animationStyles = st.map((x) => __spreadValues(__spreadProps(__spreadValues({}, x), {
          timelineOffset: (x.timelineOffset || 0) * f
        }), "duration" in x && x.duration ? { duration: x.duration * f } : {}));
      } catch (e) {
      }
    }
    const tl = timelineOf(frame);
    frame.setTimelineDuration(tl.id, to);
    return `Retimed ${s(tracks, "track")} from ${sec(from)} to ${sec(to)}.`;
  }
  function placeBeside(frame, copy) {
    const siblings = (frame.parent && "children" in frame.parent ? frame.parent.children : []).filter((c) => c !== copy);
    let x = frame.x + frame.width + 160;
    const hits = () => siblings.find((c) => x < c.x + c.width && x + copy.width > c.x && frame.y < c.y + c.height && frame.y + copy.height > c.y);
    for (let h = hits(), i = 0; h && i < 200; h = hits(), i++) x = h.x + h.width + 160;
    copy.x = x;
    copy.y = frame.y;
  }

  // src/code.ts
  var IGNORED = "ld.ignored";
  var REPEATS = "ld.repeats";
  var SETTINGS = "ld.settings";
  var NS = "loopdoctor";
  figma.skipInvisibleInstanceChildren = true;
  figma.showUI(__html__, { width: 380, height: 620, themeColors: true, title: "Loop Doctor" });
  var store = {
    ignored(n) {
      try {
        return JSON.parse(n.getSharedPluginData(NS, IGNORED) || "[]");
      } catch (e) {
        return [];
      }
    },
    repeats(n) {
      try {
        return JSON.parse(n.getSharedPluginData(NS, REPEATS) || "{}");
      } catch (e) {
        return {};
      }
    }
  };
  var settings = __spreadValues({}, DEFAULT_SETTINGS);
  var results = [];
  function report(where, e) {
    console.error("[Loop Doctor] " + where, e);
    figma.ui.postMessage({ type: "error", where, msg: e instanceof Error ? e.message : String(e) });
  }
  function framesInSelection() {
    const out = [];
    for (const n of figma.currentPage.selection) {
      const f = topFrame(n);
      if (f && !out.includes(f)) out.push(f);
    }
    return out;
  }
  function scan(announce = "") {
    try {
      results = framesInSelection().map((f) => scanFrame(f, settings, store));
      figma.ui.postMessage({
        type: "view",
        results,
        settings,
        announce,
        report: results.map((r) => reportText(r.frame.name, r.issues)).join("\n\n")
      });
    } catch (e) {
      report("Scanning", e);
    }
  }
  function findIssue(key2) {
    for (const r of results) {
      const i = [...r.issues, ...r.ignored].find((x) => x.key === key2);
      if (i) return i;
    }
  }
  async function setIgnored(issue, on) {
    const n = await figma.getNodeByIdAsync(issue.nodeIds[0]);
    if (!n) return;
    const list = new Set(store.ignored(n));
    on ? list.add(issue.key) : list.delete(issue.key);
    n.setSharedPluginData(NS, IGNORED, list.size ? JSON.stringify([...list]) : "");
  }
  var timer = 0;
  figma.on("selectionchange", () => {
    clearTimeout(timer);
    timer = setTimeout(() => scan(), 150);
  });
  figma.on("currentpagechange", () => scan());
  figma.ui.onmessage = async (m) => {
    try {
      if (m.type === "ready") {
        const saved = await figma.clientStorage.getAsync(SETTINGS);
        settings = __spreadValues(__spreadValues({}, DEFAULT_SETTINGS), saved || {});
        scan();
      } else if (m.type === "scan") scan("Scanned again.");
      else if (m.type === "settings") {
        settings = __spreadValues(__spreadValues({}, settings), m.settings);
        if (settings.retimeTo >= settings.maxSeconds) settings.retimeTo = Math.max(1, settings.maxSeconds - 1);
        await figma.clientStorage.setAsync(SETTINGS, settings);
        scan("Settings saved.");
      } else if (m.type === "select") {
        const issue = findIssue(m.key);
        if (!issue) return;
        const nodes = (await Promise.all(issue.nodeIds.map((id) => figma.getNodeByIdAsync(id)))).filter(Boolean);
        figma.currentPage.selection = nodes;
        figma.viewport.scrollAndZoomIntoView(nodes);
      } else if (m.type === "fix") {
        const issue = findIssue(m.key);
        if (!issue) return scan("That problem is already gone.");
        const done = await applyFix(issue, m.fix, settings, (n, track, by) => n.setSharedPluginData(NS, REPEATS, JSON.stringify(__spreadProps(__spreadValues({}, store.repeats(n)), { [track]: by }))));
        figma.commitUndo();
        scan(done + " Undo with \u2318Z / Ctrl+Z.");
      } else if (m.type === "ignore" || m.type === "unignore") {
        const issue = findIssue(m.key);
        if (!issue) return;
        await setIgnored(issue, m.type === "ignore");
        scan(m.type === "ignore" ? "Marked as intended. It moves to Ignored." : "Restored to the list.");
      }
    } catch (e) {
      report(m.type === "fix" ? "Applying the fix" : "Working", e);
    }
  };
})();
