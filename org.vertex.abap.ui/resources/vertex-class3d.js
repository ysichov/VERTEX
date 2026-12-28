/* The stack of source cards, on a canvas: the calls of a debugger recording (3D in Flow), the way taken in Open in 3D and the versions
   of a source. The running routine is the front card, its callers stand behind it. The page owns the steps: it calls sync() from its slider.
   A page that browses code instead of steps gives onCode, onChoose and onOpen and keeps the trail of its jumps as the stack. */
(function (root) {
  "use strict";

  // ---------- plain functions, tested without a canvas

  /* The routine a line stands in: { first, lines }, first counted from 1. An event has no closing statement: it ends
     where the next routine or event begins. */
  function routineAt(lines, line) {
    if (!lines || !lines.length || !(line > 0) || line > lines.length) return null;
    const opens = /^\s*(?:METHOD|FORM|FUNCTION|MODULE)\s+[\w/~<>]/i, closes = /^\s*END(?:METHOD|FORM|FUNCTION|MODULE)\s*\./i;
    const event = /^\s*(?:START-OF-SELECTION|END-OF-SELECTION|INITIALIZATION|LOAD-OF-PROGRAM|TOP-OF-PAGE|END-OF-PAGE|AT\s+(?:SELECTION-SCREEN|LINE-SELECTION|USER-COMMAND|PF\d+))\b/i;
    const outside = /^\s*(?:CLASS\s+\S+\s+(?:DEFINITION|IMPLEMENTATION)|ENDCLASS)\b/i;
    let first = line - 1;
    for (; first > 0; first--) {
      if (opens.test(lines[first]) || event.test(lines[first])) break;
      if (first < line - 1 && (closes.test(lines[first]) || outside.test(lines[first]))) { first++; break; }
    }
    const routine = opens.test(lines[first]);
    let last = line - 1;
    if (!closes.test(lines[last])) for (last++; last < lines.length; last++) {
      if (closes.test(lines[last])) { if (!routine) last--; break; }
      if (!routine && (opens.test(lines[last]) || event.test(lines[last]) || outside.test(lines[last]))) { last--; break; }
    }
    last = Math.min(last, lines.length - 1);
    return { first: first + 1, lines: lines.slice(first, last + 1) };
  }

  /* The column of a source line, counted from 0, at the character AT of the line as a plate draws it: a tab is two wide there. */
  function columnAt(text, at) {
    let shown = 0;
    for (let i = 0; i < text.length; i++) { shown += text[i] === "\t" ? 2 : 1; if (at < shown) return i; }
    return text.length;
  }

  /* The row of a plate a source line stands in. A static plate holds only the analyzed statements, so its line numbers
     have gaps: the statement the line belongs to is the last one that starts at or before it. */
  function rowOf(source, line) {
    if (!source || !(line > 0)) return -1;
    if (!source.numbers) return line >= source.first && line < source.first + source.lines.length ? line - source.first : -1;
    let row = -1;
    source.numbers.forEach((n, i) => { if (n <= line) row = i; });
    return row;
  }

  /* The visible routines of a stop, outermost first. */
  function stackOf(model, stop) {
    return (stop && stop.stack || []).map((f) => ({ method: model.methodOf(f), line: Number(f.line) || 0, frame: f })).filter((x) => x.method).reverse();
  }

  // ---------- places of the cards, tested without a canvas

  /* A card's place is where its top left corner stands (x, y), how much it is drawn smaller (sx, sy) and how far its right side
     hangs down (skew): a point (u, v) of the card is seen at x + sx·u, y + skew·u + sy·v. a: how much of it is seen. */
  const CALLERS = 4, LESS = 0.95, AHEAD = 3;
  /* The stack: the card K levels behind the front one stands above it, smaller, with STEP of its top free. */
  function stackPose(k, front, step) {
    let y = front.y; const s = LESS ** Math.min(k, CALLERS); for (let j = 0; j < Math.min(k, CALLERS); j++) y -= step * LESS ** (j + 1);
    return { x: front.x + front.w * (1 - s) / 2, y, sx: s, sy: s, skew: 0, a: k > CALLERS ? 0 : 1 };
  }
  /* The whole stack seen from its side, fitted into VIEW { w, h }: N cards of W by H, the front one first. */
  function fanPoses(n, w, h, view) {
    const gap = Math.min(110, 1300 / Math.max(1, n - 1)), far = 1000, list = [];
    for (let k = 0; k < n; k++) { const r = far / (far + k * gap), way = far * (1 - r); list.push({ x: way * 0.62, y: -way * 0.8, sx: 0.8 * r, sy: r, skew: 0.17 * r, a: 1 }); }
    const last = list[n - 1], raise = 0.5 * h * last.sy, left = 0, top = Math.min(0, last.y) - raise, right = Math.max(list[0].sx * w, last.x + last.sx * w), bottom = h + list[0].skew * w;
    const f = Math.min(1, (view.w - 32) / (right - left), (view.h - 32) / (bottom - top)), dx = (view.w - (right + left) * f) / 2, dy = (view.h - (bottom + top) * f) / 2;
    return list.map((p) => ({ x: p.x * f + dx, y: p.y * f + dy, sx: p.sx * f, sy: p.sy * f, skew: p.skew * f, a: 1 }));
  }
  /* The point of a card under a point of the view. */
  const inside = (p, x, y) => { const u = (x - p.x) / p.sx; return { u, v: (y - p.y - p.skew * u) / p.sy }; };
  /* A line of ABAP as [column, text, kind] pieces for the colours of the cards. */
  function pieces(text) {
    const out = [], re = /(^\*.*$|".*$)|('(?:''|[^'])*'|`[^`]*`|\|[^|]*\|)|(\b\d+\b)|([\w~]+(?=\())|([A-Za-z_][\w-]*)|(\s+)|([^\s\w'"`|]+|.)/g; let m;
    while ((m = re.exec(text))) if (!m[6]) out.push([m.index, m[0], m[1] ? "comment" : m[2] ? "string" : m[3] ? "literal" : m[4] ? "call" : m[5] && KEYWORDS.has(m[5].toUpperCase()) ? "keyword" : "text"]);
    return out;
  }

  // ---------- the view

  function mount(host, options) {
    const doc = host.ownerDocument, canvas = doc.createElement("canvas"), layer = doc.createElement("div"), g = canvas.getContext("2d"), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
    const calm = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)").matches : false, events = new AbortController();
    const on = (el, type, fn, extra) => el.addEventListener(type, fn, Object.assign({ signal: events.signal }, extra));
    canvas.tabIndex = 0; canvas.style.outline = "none"; canvas.setAttribute("aria-label", "The stack of routines. Scroll the code, click a card behind to bring it forward, pull a card by its heading.");
    host.prepend(canvas); host.append(layer);
    /* The text of the front card lies over the canvas, unseen: it can be selected and copied as in an editor. */
    layer.style.cssText = "position:absolute;overflow:hidden;white-space:pre;color:transparent;user-select:text;-webkit-user-select:text;cursor:text;display:none";

    let look, W = 1, H = 1, dpr = 1, fs = 13, cw = 7.8, lh = 20, headH = 28, cardW = 600, cardH = 400, frontAt = { x: 0, y: 0, w: 600 }, step = 44, panelW = 0;
    function readTheme() {
      const css = getComputedStyle(host), probe = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = (value, fallback) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = fallback; if (value && value.trim()) probe.fillStyle = value.trim(); probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
      const v = (name, fallback) => rgb(css.getPropertyValue(name), fallback), paper = v("--vscode-editor-background", css.backgroundColor && css.backgroundColor !== "rgba(0, 0, 0, 0)" ? css.backgroundColor : "#1e1e1e");
      const light = (paper[0] * 0.299 + paper[1] * 0.587 + paper[2] * 0.114) > 140, text = v("--vscode-editor-foreground", light ? "#1f1f1f" : "#e6edf3");
      const mix = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k)), hex = (c) => "rgb(" + c.join(",") + ")", cool = v("--vscode-terminal-ansiCyan", light ? "#05848c" : "#22b8b0"), warm = v("--vscode-charts-orange", "#e58a2b"), dim = v("--vscode-descriptionForeground", light ? "#6a6a6a" : "#9fb4c2");
      look = { light, mix, hex, cool, warm, paper, card: mix(paper, cool, light ? 0.03 : 0.05), back: mix(paper, cool, light ? 0.07 : 0.1), text: hex(text), dim: hex(dim), number: hex(v("--vscode-editorLineNumber-foreground", light ? "#7a7a7a" : "#7f96a5")), size: parseFloat(css.getPropertyValue("--vscode-editor-font-size")) || 13,
        font: css.getPropertyValue("--vscode-editor-font-family").trim() || "monospace", keyword: hex(v("--vscode-terminal-ansiBlue", light ? "#0451a5" : "#6cb6ff")), string: hex(v("--vscode-terminal-ansiGreen", light ? "#107c10" : "#8fdc8c")), literal: hex(v("--vscode-terminal-ansiYellow", light ? "#8a6100" : "#f0c674")),
        call: hex(cool), comment: hex(dim), add: hex(mix(paper, v("--vscode-terminal-ansiGreen", light ? "#107c10" : "#8fdc8c"), 0.22)), gone: hex(mix(paper, v("--vscode-charts-red", "#f14c4c"), light ? 0.2 : 0.3)) };
    }

    // ---------- what is shown
    let model = null, stack = [], ahead = [], front = null, frontDepth = -1, focus = null, fan = false, whole = false, playing = false, own = [], ownSy = [], valued = false, panels = true, zoom = 0, alive = true, visible = true;
    const cards = new Map(), placed = new Map(), opened = new Set(); let placedNo = 0, stackNo = 0, drag = null, hover = null, wiped = false, waiting = 0; // waiting: how many cards stand below the front one
    const idOf = (f, d) => (f.id == null ? d : "#" + f.id) + "\n" + f.method.k, keyOf = (d) => idOf(stack[d], d), now = () => performance.now(), wantOf = (m, s) => m.k + "|" + (m.access || "") + "|" + (s ? (s.first || 0) + "|" + s.lines.length : 0);

    function measure() {
      dpr = Math.min(root.devicePixelRatio || 1, 3); W = host.clientWidth || 1; H = host.clientHeight || 1; const wide = Math.round(W * dpr), high = Math.round(H * dpr);
      // setting the size wipes the canvas, so only a new size is set, and the cards are drawn again before the next frame is shown
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; wiped = true; }
      fs = Math.round(look.size * 2 ** (zoom * 0.8) * 2) / 2; g.font = "400 " + fs + "px " + look.font; cw = g.measureText("0000000000").width / 10; lh = Math.round(fs * 1.5); headH = Math.round(fs * 2.1); step = headH + Math.round(lh * 0.8);
      panelW = valued && panels && W > 520 ? Math.round(Math.min(W * 0.32, 38 * cw)) : 0; cardW = Math.round(Math.min(W - 32 - (panelW ? panelW + 6 : 0), 108 * cw));
      let above = 0; const levels = H > 460 ? CALLERS : 2; for (let j = 1; j <= levels; j++) above += step * LESS ** j;
      const y = Math.round(above + 6 - step * 0.3); cardH = Math.max(headH + 4 * lh, H - y - 12 - (fan ? 0 : Math.min(AHEAD, waiting) * (headH + 6))); frontAt = { x: Math.max(12, Math.round((W - cardW - (panelW ? panelW + 6 : 0)) / 2)), y, w: cardW };
    }
    const fits = () => Math.max(1, Math.floor((cardH - headH - 8) / lh)), highOf = (p) => p.ahead ? headH + 2 : headH + Math.min(fits(), p.source.lines.length) * lh + 8;
    function cardOf(key, m) {
      const source = options.source(m) || { first: 0, numbers: [0], lines: ["Source not read"] }, want = wantOf(m, source); let p = cards.get(key);
      if (!p || p.want !== want) {
        const used = source.lines.filter((l) => l.trim());
        p = { key, want, source, indent: used.length ? Math.max(0, Math.min(8, Math.min(...used.map((l) => l.length - l.trimStart().length)))) : 0, top: 0, topTo: 0, row: -1, end: -1, level: 0, light: 0, lightTo: 0, pose: null, to: null, vars: 0, texts: new Map(), fresh: true };
      }
      p.m = m; p.source = source; cards.delete(key); cards.set(key, p); return p;
    }
    const moveTo = (p, to, ms, bump, even) => {
      if (!p.pose || calm || playing || !ms) { p.pose = Object.assign({}, to); p.to = to; p.way = null; return; }
      if (p.to && ["x", "y", "sx", "sy", "skew", "a"].every((k) => Math.abs(p.to[k] - to[k]) < 0.01)) return;
      p.way = { from: Object.assign({}, p.pose), at: now(), ms, bump: bump || 0, even }; p.to = to;
    };
    const readable = (p) => p === front || !!p.place, total = () => stack.length + ahead.length;
    // only the first and the last card can be closed: without one in the middle the rest would be no way any more
    const atEnd = (p) => !!options.onClose && total() > 1 && (p.depth === 0 || p.depth === total() - 1), closable = (p) => !fan && (!!p.place || atEnd(p));
    function statementEnd(source, row) { if (source.numbers) return row; let i = row; while (i < source.lines.length - 1 && i - row < 14 && !/[.]\s*$/.test(source.lines[i].replace(/".*$/, ""))) i++; return i; }
    function aim(p, row) { const n = Math.min(fits(), p.source.lines.length), max = p.source.lines.length - n; let t = p.topTo; if (row < t + Math.min(3, n / 4) || row > t + n - 4) t = row - Math.floor(n * 0.4); p.topTo = clamp(t, 0, Math.max(0, max)); }

    /* Which card stands where. The order never changes: the active card is open, what came before it stands behind and above it, and what
       came after it waits below, a heading each. A card the user pulled out keeps its place and the next one takes its turn. */
    function arrange(ms, even) {
      const picked2 = focus == null ? -1 : stack.findIndex((f, d) => keyOf(d) === focus), n = (picked2 >= 0 ? picked2 : stack.length - 1) + 1, after = stack.slice(n).concat(ahead); waiting = after.filter((f) => !placed.has(f.method.k)).length;
      measure(); const live = new Set(), seen = new Set(), list = stack.slice(0, n).map((f, d) => ({ f, d, place: null }));
      for (let d = n - 1; d >= 0; d--) { const k = stack[d].method.k; if (placed.has(k) && !seen.has(k)) list[d].place = placed.get(k); seen.add(k); }
      let turn = 0; for (let d = n - 1; d >= 0; d--) list[d].k = list[d].place ? 0 : turn++;
      const at = n - 1, poses = fan ? fanPoses(Math.max(1, turn), cardW, Math.min(cardH, cardW * 0.62), { w: W, h: H }) : null;
      frontDepth = at; front = null;
      for (const { f, d, place, k } of list) {
        const key = place ? "place\n" + f.method.k : keyOf(d); let p = cards.get(key);
        if (place && !p) { const old = cards.get(keyOf(d)); if (old) { cards.delete(old.key); old.key = key; cards.set(key, old); } }
        p = cardOf(key, f.method); live.add(p); const was = p.level, before = p.row; p.level = k; p.place = place; p.depth = d; p.ahead = 0; p.lit = !!(f.scan || !f.cool); p.scan = !!f.scan; p.lightTo = p.lit ? 1 : 0;
        p.row = f.line ? rowOf(p.source, f.line) : -1; p.end = p.row < 0 ? -1 : f.one ? p.row : statementEnd(p.source, p.row); const look2 = f.look ? rowOf(p.source, f.look) : -1;
        if (d === at) front = p;
        // a caller shows its call right under its heading: the rest of it is behind the card it called
        if (k > 0 && d !== at && !fan) p.topTo = Math.max(0, p.row >= 0 ? p.row : look2);
        else { p.topTo = clamp(p.topTo, 0, Math.max(0, p.source.lines.length - fits())); if (p.row >= 0 && (d === at || p.row !== before || was > 0)) aim(p, p.row); else if (p.row < 0 && look2 >= 0 && (p.fresh || was > 0)) aim(p, look2); }
        let to;
        if (place) { place.m = f.method; if (p.fresh && place.top != null) p.topTo = place.top; to = { x: place.x, y: place.y, sx: 1, sy: 1, skew: 0, a: 1 }; }
        else if (fan) { to = Object.assign({}, poses[k]); if (f.lift) to.y -= 0.5 * Math.min(cardH, cardW * 0.62) * to.sy; }
        else { to = stackPose(k, frontAt, step); if (f.lift) to.y -= step * 0.45; }
        to.x = to.sx === 1 ? Math.round(to.x) : to.x; to.y = to.sy === 1 ? Math.round(to.y) : to.y;
        if (p.fresh) { p.top = p.topTo; p.light = p.lightTo; if (!p.pose && was === 0 && k === 0 && !place && !calm && !playing) p.pose = Object.assign({}, to, { y: to.y + 36 }); p.fresh = false; }
        moveTo(p, to, ms, 0, even);
      }
      // what came after the active card, the nearest first
      let nth = 0; after.forEach((f, j0) => {
        if (placed.has(f.method.k)) { const key = "place\n" + f.method.k, q = cards.get(key); if (q) q.depth = n + j0; return; } const j = nth++, p = cardOf(idOf(f, n + j0), f.method), under = front ? (front.place ? frontAt.y + cardH : frontAt.y + highOf(front)) : frontAt.y, s = LESS ** Math.min(j, AHEAD); live.add(p);
        p.level = j + 1; p.ahead = j + 1; p.place = null; p.depth = n + j0; p.lit = !f.cool; p.scan = false; p.lightTo = p.lit ? 1 : 0; p.row = f.line ? rowOf(p.source, f.line) : -1; p.end = p.row; if (p.fresh) { p.light = p.lightTo; p.top = p.topTo = Math.max(0, p.row); p.fresh = false; }
        moveTo(p, { x: frontAt.x + cardW * (1 - s) / 2, y: Math.round(under + 6 + Math.min(j, AHEAD) * (headH + 6)), sx: s, sy: s, skew: 0, a: fan || j >= AHEAD ? 0 : 1 }, ms, 0, even);
      });
      // a card pulled out stays when its routine has ended
      for (const [k, place] of placed) { const key = "place\n" + k; if ([...live].some((p) => p.key === key)) continue; const p = cardOf(key, place.m); live.add(p); p.level = 0; p.ahead = 0; p.place = place; p.depth = -1; p.row = p.end = -1; p.lit = false; p.lightTo = 0; if (p.fresh) { p.topTo = p.top = place.top || 0; p.fresh = false; } moveTo(p, { x: place.x, y: place.y, sx: 1, sy: 1, skew: 0, a: 1 }, ms); }
      for (const [key, p] of cards) if (!live.has(p)) { if (!p.pose || p.gone && !p.way || calm || playing) { cards.delete(key); continue; } if (!p.gone) { p.gone = true; p.place = null; moveTo(p, Object.assign({}, p.to, { y: p.to.y + (p.level ? 0 : 60), a: 0 }), Math.min(160, ms || 160)); } } else p.gone = false;
      showVars(); if (wiped) { wiped = false; draw(); } wake();
    }

    // ---------- variables: a panel docked to the card they belong to
    function showVars() {
      for (const p of cards.values()) {
        const d = !fan && !p.gone && readable(p) ? p.depth : -1, known = !(d >= 0 && d < stack.length) ? null : d === stack.length - 1 ? { vars: own, sy: ownSy } : options.varsOf && options.varsOf(stack[d]);
        p.known = panelW && known && (known.vars.length || known.sy && known.sy.length || known.note) ? varLines(known) : null; if (p.known) p.vars = clamp(p.vars, 0, Math.max(0, p.known.length - fits()));
      }
    }
    function varLines(known) {
      const lines = []; if (known.sy && known.sy.length) lines.push({ sy: known.sy }); if (known.note) lines.push({ note: known.note });
      for (const v of known.vars) { const open = !!v.fields && opened.has(v.name); lines.push({ v, name: v.name, mark: v.fields ? open ? "\u25be" : "\u25b8" : v.data ? "\u2922" : "" }); if (open) for (const f of v.fields) lines.push({ v: f, name: "  " + f.label, mark: "" }); }
      return lines;
    }

    // ---------- drawing: every letter is drawn anew at the size it is seen in, so none is ever a stretched picture
    const cut = (t, n) => t.length > n ? t.slice(0, Math.max(1, n - 1)) + "\u2026" : t, tint = (p) => look.mix(look.cool, look.warm, p.light);
    function box(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
    function heading(p) {
      const m = p.m, y = headH / 2 + 1, x = 14; g.textBaseline = "middle"; g.textAlign = "right"; g.font = "400 " + fs * 0.92 + "px " + look.font; const right = m.sub != null ? m.right || "" : m.group ? m.group.c : ""; let end = cardW - 14; g.fillStyle = look.dim;
      if (closable(p)) { g.lineWidth = 1.6; g.strokeStyle = hover && hover.p === p && hover.close ? look.text : look.dim; const r = fs * 0.32, cx = end - r; g.beginPath(); g.moveTo(cx - r, y - r); g.lineTo(cx + r, y + r); g.moveTo(cx + r, y - r); g.lineTo(cx - r, y + r); g.stroke(); end -= 2 * r + 12; }
      if (right) { const t = cut(right, Math.floor(cardW * 0.4 / cw)); g.fillText(t, end, y); end -= g.measureText(t).width + 14; }
      g.textAlign = "left"; g.font = "600 " + fs * 1.1 + "px " + look.font; g.fillStyle = look.text; const title = cut(m.m, Math.floor((end - x) / (cw * 1.1))); g.fillText(title, x, y); const from = x + g.measureText(title + "  ").width;
      if (m.sub) { g.font = "400 " + fs + "px " + look.font; g.fillStyle = look.literal; const n = Math.floor((end - from) / cw); if (n > 3) g.fillText(cut(m.sub, n), from, y); }
    }
    function drawCard(p) {
      const q = p.pose, h = fan && !p.place ? Math.min(highOf(p), cardW * 0.62) : highOf(p), c = tint(p); if (q.a < 0.01) return;
      g.save(); g.setTransform(dpr * q.sx, dpr * q.skew, 0, dpr * q.sy, dpr * q.x, dpr * q.y); g.globalAlpha = q.a;
      // an edge that glows, more on a lit card
      const strong = 0.25 + 0.75 * p.light; g.strokeStyle = look.hex(c); for (const [w, a] of [[9, 0.05], [5, 0.1]]) { g.globalAlpha = q.a * a * (1 + strong); g.lineWidth = w; box(0, 0, cardW, h, 10); g.stroke(); }
      g.globalAlpha = q.a; box(0, 0, cardW, h, 10); g.fillStyle = look.hex(look.mix(look.card, look.warm, p.light * (p.scan || p.lit && fan ? 0.18 : 0.03))); g.fill(); g.lineWidth = 1.5; g.stroke();
      g.save(); g.clip(); heading(p); g.globalAlpha = q.a * 0.5; g.fillStyle = look.hex(c); g.fillRect(12, headH, cardW - 24, 1); g.globalAlpha = q.a;
      // the rows; of a card behind only those that are seen
      const behind = !fan && p.level > 0 && !readable(p), most = behind ? 2 : fan && p.level > 0 ? 9 : Infinity, gx = 6 * cw, cols = Math.ceil((cardW - gx) / cw), first = Math.floor(p.top), last = Math.min(p.source.lines.length - 1, first + Math.min(most, Math.ceil((h - headH) / lh)));
      if (p.ahead) { g.restore(); g.restore(); return; }
      g.beginPath(); g.rect(0, headH + 2, cardW, h - headH - 4); g.clip(); g.font = "400 " + fs + "px " + look.font;
      for (let i = first; i <= last; i++) {
        const y = headH + 4 + (i - p.top) * lh, mark = p.source.marks && p.source.marks[i], number = p.source.numbers ? p.source.numbers[i] : p.source.first + i, mid = y + lh / 2;
        if (mark) { g.fillStyle = mark === "gone" ? look.gone : look.add; g.fillRect(gx - cw * 0.5, y, cardW - gx, lh); }
        if (i >= p.row && i <= p.end && p.row >= 0) { g.globalAlpha = q.a * 0.28; g.fillStyle = look.hex(c); g.fillRect(0, y, cardW, lh); g.globalAlpha = q.a; g.fillRect(0, y, 3, lh); }
        if (hover && hover.p === p && hover.row === i) { g.globalAlpha = q.a * 0.08; g.fillStyle = look.text; g.fillRect(0, y, cardW, lh); g.globalAlpha = q.a; }
        if (p.source.picked && p.source.picked.has(i)) { g.fillStyle = look.call; g.fillRect(gx - cw * 0.9, y, 2, lh); }
        g.textAlign = "right"; g.fillStyle = look.number; if (number) g.fillText(number, gx - cw * 1.4, mid); else if (mark === "gone") g.fillText("\u2212", gx - cw * 1.4, mid); g.textAlign = "left";
        let line = p.texts.get(i); if (!line) p.texts.set(i, line = pieces(textOf(p, i)));
        for (const [x, t, kind] of line) { if (x > cols) break; g.fillStyle = look[kind]; g.fillText(t, gx + x * cw, mid); }
      }
      if (p.source.lines.length > fits() && readable(p) && !fan) { const all = h - headH - 12, part = fits() / p.source.lines.length; g.globalAlpha = q.a * 0.35; g.fillStyle = look.dim; box(cardW - 8, headH + 6 + all * p.top / p.source.lines.length, 4, Math.max(16, all * part), 2); g.fill(); }
      g.restore();
      // farther cards sink into the background
      const dim = fan ? 0.3 * (1 - p.light * (p.lit ? 1 : 0)) * (p.level ? 1 : 0) : behind ? Math.min(0.55, p.level * 0.14) * (p.scan ? 1 - p.light : 1) : 0; if (dim > 0.01) { g.globalAlpha = q.a * dim; g.fillStyle = look.hex(look.paper); box(0, 0, cardW, h, 10); g.fill(); }
      if (p.known) drawVars(p, h, c); g.restore();
    }
    const textOf = (p, i) => String(p.source.lines[i] || "").replace(/\t/g, "  ").slice(p.indent);
    function drawVars(p) {
      const x = cardW + 6, n = Math.min(fits(), p.known.length), h = n * lh + 10, cols = Math.floor((panelW - 16) / cw); g.globalAlpha = p.pose.a; box(x, 0, panelW, h, 8); g.fillStyle = look.hex(look.card); g.fill(); g.strokeStyle = look.hex(look.mix(look.cool, look.paper, 0.4)); g.lineWidth = 1; g.stroke(); g.clip();
      const names = Math.min(Math.floor(cols * 0.55), p.known.reduce((most, l) => l.v ? Math.max(most, l.name.length) : most, 0)); p.valueAt = x + 8 + (names + 2) * cw; g.textBaseline = "middle"; g.textAlign = "left";
      for (let i = 0; i < n; i++) {
        const l = p.known[p.vars + i], y = 5 + i * lh, mid = y + lh / 2; let at = x + 8; g.font = "400 " + fs + "px " + look.font; if (!l) break;
        if (l.sy) { for (const s of l.sy) { g.fillStyle = look.dim; g.fillText(s.name, at, mid); at += (s.name.length + 1) * cw; g.fillStyle = s.bad ? look.literal : look.string; g.fillText(s.text, at, mid); at += (s.text.length + 2) * cw; } continue; }
        if (l.note) { g.fillStyle = look.dim; g.fillText(cut(l.note, cols), at, mid); continue; }
        // the latest change: a bar over the whole row and the value in bold
        if (l.v.last) { g.globalAlpha = p.pose.a * 0.3; g.fillStyle = look.hex(look.warm); g.fillRect(x + 3, y, panelW - 6, lh); g.globalAlpha = p.pose.a; }
        g.fillStyle = look.dim; g.fillText(l.mark, at, mid); g.fillText(cut(l.name, names), at + 2 * cw, mid); if (l.v.last) g.font = "700 " + fs + "px " + look.font; g.fillStyle = look.text; g.fillText(cut(String(l.v.text), cols - names - 3), at + (names + 3) * cw, mid);
      }
      if (p.known.length > n) { g.globalAlpha = 0.5; g.fillStyle = look.dim; g.fillRect(x + panelW - 5, 5 + (h - 10) * p.vars / p.known.length, 3, (h - 10) * n / p.known.length); }
    }
    /* The way of a call: from its line in the caller to the heading of the card it opened, along the left edge. */
    const linked = (d) => { const a = stack[d] || ahead[d - stack.length], b = stack[d + 1] || ahead[d + 1 - stack.length]; return !b || b.from === undefined || b.from === a.id; };
    function drawWires() {
      if (fan) return; const list = [...cards.values()].filter((p) => !p.gone && p.depth >= 0 && p.lit).sort((a, b) => a.depth - b.depth);
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1], b = list[i]; if (b.depth !== a.depth + 1 || a.pose.a < 0.5 || b.pose.a < 0.5 || a.row < 0 || a.ahead || a.level > CALLERS || linked(a.depth) === false) continue;
        const y1 = a.pose.y + a.pose.sy * (headH + 4 + (clamp(a.row - a.top, 0, fits()) + 0.5) * lh), y2 = b.pose.y + b.pose.sy * headH / 2, x = Math.min(a.pose.x, b.pose.x) - 9;
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 0.6; g.strokeStyle = look.hex(look.warm); g.lineWidth = 1.5; g.beginPath(); g.moveTo(a.pose.x, y1); g.bezierCurveTo(x, y1, x, y2, b.pose.x, y2); g.stroke();
      }
      g.globalAlpha = 1;
    }
    const order = () => [...cards.values()].sort((a, b) => (a.place ? a.place.no : stackNo) - (b.place ? b.place.no : stackNo) || (a === front) - (b === front) || b.level - a.level || !!a.gone - !!b.gone);
    function draw() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; const sky = g.createRadialGradient(W * 0.6, H * 0.35, 0, W * 0.6, H * 0.35, Math.max(W, H) * 0.8); sky.addColorStop(0, look.hex(look.back)); sky.addColorStop(1, look.hex(look.paper)); g.fillStyle = sky; g.fillRect(0, 0, W, H);
      for (const p of order()) drawCard(p); drawWires();
    }

    // ---------- motion: frames are drawn only while something moves
    let frame = 0, last = 0;
    function wake() { layer.style.display = "none"; if (!frame && alive && visible) { last = now(); frame = requestAnimationFrame(loop); } }
    function loop() {
      frame = 0; if (!alive || !visible) return; const t = now(), dt = Math.min(0.1, (t - last) / 1000); last = t; let moving = !!drag;
      for (const [key, p] of cards) {
        if (p.way) {
          const x = Math.min(1, (t - p.way.at) / p.way.ms), e = p.way.even ? x : x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2, up = 1 + p.way.bump * Math.sin(Math.PI * x); for (const k of ["x", "y", "sx", "sy", "skew", "a"]) p.pose[k] = p.way.from[k] + (p.to[k] - p.way.from[k]) * e;
          if (p.way.bump) { p.pose.x -= cardW * p.pose.sx * (up - 1) / 2; p.pose.sx *= up; p.pose.sy *= up; }
          if (x >= 1) { p.pose = Object.assign({}, p.to); p.way = null; if (p.gone) { cards.delete(key); continue; } } moving = true;
        }
        if (p.light !== p.lightTo) { p.light = playing || calm || Math.abs(p.light - p.lightTo) < 0.02 ? p.lightTo : p.light + (p.lightTo - p.light) * (1 - Math.exp(-dt * (p.lightTo ? 16 : 6))); moving = true; }
        if (p.top !== p.topTo) { p.top = playing || calm || Math.abs(p.top - p.topTo) < 0.01 ? p.topTo : p.top + (p.topTo - p.top) * (1 - Math.exp(-dt * 16)); moving = true; }
      }
      draw(); if (moving) frame = requestAnimationFrame(loop); else rest();
    }
    /* At rest the text of the front card, or of the one pulled out last, can be selected. */
    function rest() {
      const p = fan ? null : order().filter(readable).pop(); if (!p || p.pose.sx !== 1) return; const n = Math.min(fits(), p.source.lines.length), first = Math.round(p.top), gx = 6 * cw;
      layer.textContent = Array.from({ length: n }, (_, i) => textOf(p, first + i)).join("\n"); Object.assign(layer.style, { display: "block", left: p.pose.x + gx + "px", top: p.pose.y + headH + 4 + "px", width: cardW - gx - 10 + "px", height: n * lh + "px", font: "400 " + fs + "px " + look.font, lineHeight: lh + "px" });
    }

    // ---------- pointer
    const point = (e) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    function pick(e) {
      const at = point(e); for (const p of order().reverse()) {
        if (p.gone || p.pose.a < 0.5) continue; const { u, v } = inside(p.pose, at.x, at.y), h = highOf(p);
        if (p.known && u > cardW + 6 && u < cardW + 6 + panelW && v > 0 && v < Math.min(fits(), p.known.length) * lh + 10) return { p, l: p.known[p.vars + Math.floor((v - 5) / lh)] || null, value: u > p.valueAt, vars: true };
        if (u < 0 || u > cardW || v < 0 || v > h) continue; const row = Math.floor((v - headH - 4) / lh + p.top);
        return { p, head: v < headH, close: v < headH && u > cardW - 14 - fs * 1.2 && closable(p), row: v >= headH && row >= 0 && row < p.source.lines.length ? row : -1, char: Math.floor((u - 6 * cw) / cw) + p.indent, at };
      }
      return null;
    }
    const numberOf = (p, row) => p.source.numbers ? p.source.numbers[row] : p.source.first + row, columnOf = (h) => columnAt(h.p.source.lines[h.row] || "", h.char);
    // the heading of a card pulled out chooses its routine, as a click on a caller in the stack does
    const chooses = (h) => !readable(h.p) || h.head && h.p !== front;
    let down = null;
    on(host, "pointerdown", (e) => { const h = pick(e); if (e.button) return; canvas.focus({ preventScroll: true }); if (h) { if (h.p.place) h.p.place.no = ++placedNo; else if (!h.vars) stackNo = ++placedNo; } down = { x: e.clientX, y: e.clientY, h, moved: false }; if (h && h.head && !h.close && !fan) host.setPointerCapture(e.pointerId); if (e.target !== layer) wake(); });
    on(host, "pointermove", (e) => {
      if (down && !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; if (down.h && down.h.head && !down.h.close && !fan) { const p = down.h.p, k = p.m.k, place = { m: p.m, x: p.pose.x, y: p.pose.y, no: ++placedNo }; placed.set(k, place); drag = { place, dx: p.pose.x - down.x, dy: p.pose.y - down.y }; arrange(120); } }
      if (drag) { drag.place.x = clamp(e.clientX + drag.dx, 40 - cardW, W - 40); drag.place.y = clamp(e.clientY + drag.dy, 0, H - headH); const p = cards.get("place\n" + drag.place.m.k); if (p) moveTo(p, { x: Math.round(drag.place.x), y: Math.round(drag.place.y), sx: 1, sy: 1, skew: 0, a: 1 }, 0); wake(); return; }
      if (down) return; const h = pick(e), old = hover; hover = h && h.close ? { p: h.p, row: -1, close: true } : h && h.row >= 0 && readable(h.p) && !fan ? { p: h.p, row: h.row } : null; host.style.cursor = !h ? "" : h.vars ? h.l && h.l.v ? "pointer" : "" : h.close ? "pointer" : h.head && !fan ? "move" : "pointer"; host.title = h && h.vars && h.l && h.l.v ? h.l.v.name + " = " + String(h.l.v.text).slice(0, 300) : "";
      if ((old && old.p) !== (hover && hover.p) || (old && old.row) !== (hover && hover.row)) { const shown = layer.style.display; if (!frame) draw(); layer.style.display = shown; }
    });
    on(host, "pointerup", (e) => {
      const d = down, g2 = drag; down = drag = null; if (g2) { if (Math.hypot(g2.place.x - frontAt.x, g2.place.y - frontAt.y) < 60) putBack(g2.place.m.k); arrange(300); return; } if (!d || d.moved) return;
      const h = pick(e); if (!h) return;
      if (h.close) { const { m, depth, place } = h.p, end = atEnd(h.p); hover = null; if (place) putBack(m.k); if (end) options.onClose(m, depth); else arrange(300); return; }
      if (h.vars) { const v = h.l && h.l.v; if (!v) return; if (v.fields) { if (!opened.delete(v.name)) opened.add(v.name); showVars(); wake(); } else if (v.data && h.value && options.onTable) options.onTable(v); else if (options.onVariable) options.onVariable(v); return; }
      if (options.onCode && readable(h.p) && !h.head) { if (h.row >= 0) options.onCode(h.p.m, numberOf(h.p, h.row), columnOf(h), e.ctrlKey || e.metaKey); }
      else if (options.onChoose && chooses(h)) options.onChoose(h.p.m, h.p.depth);
      else if (h.row >= 0 && readable(h.p)) { if (options.onLine) options.onLine(h.p.m, numberOf(h.p, h.row)); }
      else if (chooses(h)) { if (fan) return; const d2 = h.p.depth; focus = d2 >= 0 && d2 < stack.length - 1 ? keyOf(d2) : null; arrange(300); }
    });
    if (options.onOpen) on(host, "dblclick", (e) => { const h = pick(e); if (h && !h.vars && h.row >= 0 && readable(h.p)) { const s = root.getSelection && root.getSelection(); if (s) s.removeAllRanges(); options.onOpen(h.p.m, numberOf(h.p, h.row), columnOf(h), h.char < h.p.indent - 0.5); } }); // the last one: on the line number
    on(host, "pointercancel", () => { const g2 = drag; down = drag = null; if (g2) arrange(300); });
    on(host, "wheel", (e) => {
      e.preventDefault(); if (e.ctrlKey) { setZoom(zoom - e.deltaY * 0.004); return; } const h = pick(e); if (!h || fan) return;
      if (h.vars) h.p.vars = clamp(h.p.vars + Math.sign(e.deltaY) * 3, 0, Math.max(0, h.p.known.length - fits())); else if (readable(h.p)) { h.p.topTo = clamp(Math.round(h.p.topTo + e.deltaY * 0.03), 0, Math.max(0, h.p.source.lines.length - fits())); if (h.p.place) h.p.place.top = h.p.topTo; } wake();
    }, { passive: false });
    function putBack(k) { const p = cards.get("place\n" + k); placed.delete(k); if (!p) return; cards.delete(p.key); p.place = null; if (p.depth >= 0 && p.depth < stack.length && stack[p.depth].method.k === k && !cards.has(keyOf(p.depth))) { p.key = keyOf(p.depth); cards.set(p.key, p); } }

    function setZoom(v, snap) { zoom = clamp(v, -1, 1); if (snap && Math.abs(zoom) < 0.04) zoom = 0; if (options.onZoom) options.onZoom(zoom); if (stack.length) arrange(150); }
    const watch = new ResizeObserver(() => { if (!host.clientWidth) return; for (const place of placed.values()) { place.x = clamp(place.x, 40 - cardW, host.clientWidth - 40); place.y = clamp(place.y, 0, Math.max(0, host.clientHeight - headH)); } if (stack.length) arrange(0); else { measure(); wake(); } }); watch.observe(host);
    const themeKey = () => { const c = getComputedStyle(host); return ["--vscode-editor-background", "--vscode-editor-foreground", "--vscode-charts-orange", "--vscode-terminal-ansiCyan", "--vscode-editor-font-family", "--vscode-editor-font-size"].map((n) => c.getPropertyValue(n)).join("|") + c.backgroundColor; };
    let themed = themeKey(), themeTimer = 0; const themes = new MutationObserver(() => { clearTimeout(themeTimer); themeTimer = setTimeout(() => { if (alive && themeKey() !== themed) { themed = themeKey(); readTheme(); if (stack.length) arrange(0); else wake(); } }, 60); });
    for (const el of [doc.documentElement, doc.body]) themes.observe(el, { attributes: true, attributeFilter: ["class", "style", "data-vscode-theme-id"] });
    readTheme(); measure(); wake();

    return {
      setModel(next) {
        if (next.staticAnalysis) valued = false; model = next; const known = new Map(next.groups.flatMap((x) => x.ms).map((m) => [m.k, m]));
        for (const [k, place] of [...placed]) { if (known.has(k)) place.m = known.get(k); else putBack(k); }
      },
      /* STATE.stack: { method, line } outermost first. cool: not lit; scan: lit in any case; one: only the line, not its statement; look: a line to
         open at; lift: raised a little. fan: the whole stack is seen from its side. glide: the time in ms for an even move, as the next one follows at once.
         ahead: cards that were in front of the last one of the stack, the nearest first; they wait below it. id: names an entry whose place in the stack may change;
         from: the id of the entry whose line leads to this one, null for none. */
      sync(state) {
        const turned = fan !== (whole || !!state.fan); fan = whole || !!state.fan; playing = !!state.playing; focus = null; stack = state.stack; ahead = state.ahead || []; own = state.vars || []; ownSy = state.sy || []; if (own.length || ownSy.length) valued = true; if (!stack.length) { wake(); return; } arrange(turned ? 1000 : state.glide || 380, !!state.glide);
      },
      /* Takes the card of a routine out of the stack: it flies to the front, the Nth of several a little lower to the right. */
      pullOut(m, nth) {
        const p = [...cards.values()].find((x) => x.m === m && !x.gone); if (!p) return false; nth = nth || 0; const place = { m, x: frontAt.x + 26 + 26 * nth, y: frontAt.y + headH + 8 + (headH + 6) * nth, no: ++placedNo }; placed.set(m.k, place); arrange(1000); const q = cards.get("place\n" + m.k); if (q && q.way) q.way.bump = 0.12; return true;
      },
      release() { for (const k of [...placed.keys()]) putBack(k); if (stack.length) arrange(380); },
      setZoom: (v) => setZoom(v, true),
      /* Shows or hides the variables; without them the code takes their room. */
      showPanels(on2) { panels = !!on2; if (stack.length) arrange(250); },
      overview() { fan = whole = !whole; focus = null; if (stack.length) arrange(1000); return whole; },
      /* The sources read since: only a card whose text would change is made again. */
      refresh() { for (const [key, p] of [...cards]) { const s = options.source(p.m); if (wantOf(p.m, s) !== p.want) cards.delete(key); } if (stack.length) arrange(0); },
      info: () => stack.length ? { group: stack[stack.length - 1].method.group.c, plates: stack.length, hidden: 0 } : null,
      pause() { visible = false; }, resume() { visible = true; if (stack.length && host.clientWidth && (host.clientWidth !== W || host.clientHeight !== H)) arrange(0); wake(); },
      dispose() { alive = false; events.abort(); watch.disconnect(); themes.disconnect(); clearTimeout(themeTimer); cancelAnimationFrame(frame); canvas.remove(); layer.remove(); },
    };
  }

  const KEYWORDS = new Set(("ABAP_FALSE ABAP_TRUE ADD AND APPEND APPENDING AS ASCENDING ASSIGN ASSIGNING AT AUTHORITY-CHECK BASE BEGIN BETWEEN BY CALL CASE CATCH CHANGING CHECK CLASS CLASS-DATA CLASS-METHODS CLEANUP CLEAR CLOSE COLLECT COMMIT COMPARING CONCATENATE COND CONDENSE CONSTANTS CONTINUE CONV CORRESPONDING CP CREATE CS CURSOR DATA DEFAULT DEFINITION DELETE DESCENDING DESCRIBE DESTINATION DIV DO DUPLICATES ELSE ELSEIF END ENDAT ENDCASE ENDCLASS ENDDO ENDFORM ENDFUNCTION ENDIF ENDLOOP ENDMETHOD ENDMODULE ENDSELECT ENDTRY ENDWHILE EQ EXCEPTION EXCEPTIONS EXIT EXPORT EXPORTING FETCH FIELD FIELD-SYMBOLS FIELD-SYMBOL FILTER FIND FIRST FOR FORM FREE FROM FUNCTION GE GET GROUP GT HASHED HAVING ID IF IMPLEMENTATION IMPORT IMPORTING IN INDEX INITIAL INNER INSERT INTO IS JOIN KEY LE LEFT LENGTH LET LIKE LINE LINES LOOP LT MESSAGE METHOD METHODS MOD MODIFY MODULE MOVE MOVE-CORRESPONDING NE NEW NEXT NO NOT NULL OCCURRENCES OF ON OPEN OR ORDER OTHERS PERFORM PROGRAM RAISE RAISING RANGE READ RECEIVING REDEFINITION REDUCE REF REFERENCE REFRESH REGEX REPLACE REPORT RESULT RESULTS RETURN RETURNING ROLLBACK ROWS SELECT SET SINGLE SORT SORTED SPLIT STANDARD STATIC SUBMIT SWITCH TABLE TABLES THEN TIMES TO TRANSLATE TRANSPORTING TRY TYPE TYPES UNIQUE UNTIL UP UPDATE USING VALUE VARYING WHEN WHERE WHILE WITH WORK WRITE XSDBOOL").split(" "));

  const api = { mount, routineAt, rowOf, columnAt, stackOf, stackPose, fanPoses, inside, pieces };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.vertexClass3d = api;
})(typeof window === "undefined" ? globalThis : window);
