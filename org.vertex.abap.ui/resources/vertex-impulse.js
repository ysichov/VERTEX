/* Recorded ABAP calls for the VS Code and ADT Smart Debugger pages. */
(function (root) {
  "use strict";

  // A direct edge exists only when two adjacent, visible frames are callable units.
  // Keep hidden frames in the prefix comparison so filtering never invents calls.
  function build(timeline, full, source, customer, slicePoints = null) {
    const classes = new Map(),
      methods = new Map(),
      routes = new Map(),
      events = [];
    const frames = new WeakMap(),
      implementsAt = new Map();
    function identify(f) {
      if (frames.has(f)) return frames.get(f);
      const program = String(f.program || ""),
        include = String(f.include || "");
      const pool = program.length === 32 && /CP$/i.test(program);
      let owner = pool ? program.slice(0, -2).replace(/=+$/, "") : program;
      const raw = String(f.unit || f.label || "").trim();
      const type = String(f.unitType || "").trim().toUpperCase() ||
        (raw.match(/^(METHOD|FUNCTION(?: MODULE)?|FORM|MODULE(?: *\((?:PAI|PBO)\))?)\s+/i)?.[1] || "").toUpperCase();
      const kind = /^(FUNCTION(?: MODULE)?|FUNC)$/.test(type) ? "FUNCTION"
        : type === "FORM" ? "FORM"
        : /^MODULE(?: *\((?:PAI|PBO)\)| (?:PAI|PBO))?$/.test(type) ? "MODULE"
        : type === "METHOD" || pool || (!type && /^(?:ZCL_|YCL_|CL_|LCL_)/i.test(program)) ? "METHOD" : "";
      const unit = raw.replace(/^(?:METHOD|FUNCTION(?: MODULE)?|FORM|MODULE(?: *\((?:PAI|PBO)\))?)\s+/i, "");
      const custom = customer(program);
      let method = null;
      if (owner && unit && kind && (full || custom)) {
        if (kind !== "METHOD") {
          owner = kind === "FUNCTION" ? "FG " + program.replace(/^SAPL/i, "") : "PROG " + program;
        } else if ((/CCIMP$/i.test(include) || !pool) && source) {
          const url = f.url || include;
          if (!implementsAt.has(url)) {
            const blocks = [];
            (source(f) || []).forEach((line, index) => {
              const match = /^\s*class\s+(\S+)\s+implementation\b/i.exec(line);
              if (match) blocks.push({ line: index + 1, name: match[1].toUpperCase() });
            });
            implementsAt.set(url, blocks.reverse());
          }
          const local = implementsAt.get(url).find((b) => b.line <= f.line);
          if (local && local.name !== owner) owner += "/" + local.name;
        }
        const phase = kind === "MODULE" && type.match(/PAI|PBO/);
        const m = kind === "METHOD" ? (unit.startsWith(owner + "=>") ? unit.slice(owner.length + 2) : unit)
          : (phase ? phase[0] : kind) + " " + unit;
        const k = owner + " → " + m;
        if (!classes.has(owner))
          classes.set(owner, { c: owner, zcode: custom, ms: [], d: Infinity, first: Infinity });
        const group = classes.get(owner);
        if (!methods.has(k)) {
          method = { k, m, kind, group, n: 0 };
          methods.set(k, method);
          group.ms.push(method);
        } else method = methods.get(k);
        if (
          slicePoints &&
          [owner.split("/")[0], owner, program, include].some(
            (name) => name && Object.hasOwn(slicePoints, name.toUpperCase() + ":" + f.line),
          )
        ) {
          method.bse = group.bse = true;
        }
      }
      const entry = { method, key: method ? method.k : program + "|" + type + "|" + unit };
      frames.set(f, entry);
      return entry;
    }
    let previous = [];
    timeline.forEach((stop, index) => {
      const row = (stop.stack || []).map(identify).reverse();
      let d = 0;
      while (d < row.length && row[d].key === previous[d]?.key) d++;
      for (; d < row.length; d++) {
        const v = row[d].method,
          u = row[d - 1]?.method;
        if (!v) continue;
        v.n++;
        v.group.d = Math.min(v.group.d, d + 1);
        v.group.first = Math.min(v.group.first, index + 1);
        if (!u) continue;
        const key = u.k + " / " + v.k;
        if (!routes.has(key)) routes.set(key, { u, v, n: 0, id: routes.size });
        const r = routes.get(key);
        r.n++;
        events.push({ u, v, s: index + 1, d: d + 1, r });
      }
      previous = row;
    });
    const groups = [...classes.values()].sort((a, b) => a.d - b.d || a.first - b.first);
    for (const custom of [true, false]) {
      const side = groups.filter((a) => a.zcode === custom);
      if (!side.length) continue;
      const names = side.map((a) => a.c.replace(/^[ZY]?CL_/i, ""));
      const prefix = names[0].split("_")[0];
      const shorten =
        side.length > 1 && prefix && names.every((n) => n === prefix || n.startsWith(prefix + "_"));
      side.forEach((a, i) => {
        a.label = shorten && names[i] !== prefix ? names[i].slice(prefix.length + 1) : names[i];
      });
    }
    return { groups, methods, routes, events };
  }

  // Greedy modularity on sparse undirected edges. All direction and event data
  // stays in the original graph for replay. Each side has its own degree totals.
  function clusterClasses(groups, custom, routes) {
    const members = new Map(),
      adj = new Map(),
      degree = new Map();
    let total = 0;
    for (const a of groups) {
      members.set(a, [a]);
      adj.set(a, new Map());
      a.zone = 0;
      a.strength = 0;
    }
    for (const { u, v, n } of routes.values()) {
      const a = u.group,
        b = v.group;
      if (a === b || !adj.has(a) || !adj.has(b)) continue;
      const w = (adj.get(a).get(b) || 0) + n;
      adj.get(a).set(b, w);
      adj.get(b).set(a, w);
    }
    for (const [a, row] of adj) {
      let sum = 0;
      for (const [b, w] of row) {
        const weight = Math.log1p(w);
        row.set(b, weight);
        sum += weight;
      }
      degree.set(a, sum);
      total += sum;
    }
    while (total) {
      let best = 0,
        i,
        j;
      for (const [a, row] of adj)
        for (const [b, w] of row) {
          const gain = w - (degree.get(a) * degree.get(b)) / total;
          if (gain > best) {
            best = gain;
            i = a;
            j = b;
          }
        }
      if (!i) break;
      for (const [b, w] of adj.get(j)) {
        adj.get(b).delete(j);
        if (i === b) continue;
        const combined = w + (adj.get(i).get(b) || 0);
        adj.get(i).set(b, combined);
        adj.get(b).set(i, combined);
      }
      degree.set(i, degree.get(i) + degree.get(j));
      adj.delete(j);
      members.get(i).push(...members.get(j));
      members.delete(j);
    }
    const clusters = [...members.values()]
      .filter((a) => a.length > 1)
      .sort((a, b) => Math.min(...a.map((v) => v.first)) - Math.min(...b.map((v) => v.first)));
    clusters.forEach((set, i) => set.forEach((a) => (a.zone = i + 1)));
    for (const { u, v, n } of routes.values()) {
      let a = u.group,
        b = v.group;
      if (a !== b && a.zcode === custom && b.zcode === custom && a.zone && a.zone === b.zone) {
        a.strength += n;
        b.strength += n;
      }
    }
    clusters.forEach((set) =>
      set.sort((a, b) => b.strength - a.strength || a.first - b.first || a.c.localeCompare(b.c)),
    );
    const isolated = groups.filter((a) => !a.zone);
    if (isolated.length) clusters.push(isolated);
    return { groups, clusters, custom };
  }

  // A method body alone does not tell us its visibility.
  function access(model, sources) {
    const declared = new Map();
    for (const input of sources) {
      const text = Array.isArray(input) ? input.join("\n") : input;
      if (!/\bdefinition\b/i.test(text)) continue;
      let owner, section;
      for (const raw of text
        .replace(/^\*.*$|"[^\n]*|'(?:''|[^'])*'/gm, " ")
        .toUpperCase()
        .split(".")) {
        const line = raw.trim().replace(/\s+/g, " ");
        const cls = /^CLASS ([\w/]+) DEFINITION\b/.exec(line);
        if (cls) {
          owner = cls[1];
          section = null;
          continue;
        }
        if (/^ENDCLASS|^CLASS /.test(line)) owner = null;
        if (!owner) continue;
        const part = /^(PUBLIC|PRIVATE|PROTECTED) SECTION/.exec(line);
        if (part) section = part[1];
        const decl = /^(?:CLASS-)?(METHODS|INTERFACES)\b *:? *(.*)/.exec(line);
        if (!section || !decl) continue;
        for (const item of decl[2].split(",")) {
          const name = /^ *!?([\w/~]+)/.exec(item)?.[1];
          if (name) declared.set(owner + "=>" + name + (decl[1] === "INTERFACES" ? "~" : ""), section);
        }
      }
    }
    for (const a of model.groups) {
      const owner = a.c.includes("/LCL_") ? a.c.split("/").at(-1) : a.c;
      for (const m of a.ms) {
        if (m.kind !== "METHOD") continue;
        const key = (owner + "=>" + m.m).toUpperCase();
        m.access =
          declared.get(key) ||
          (m.m.includes("~") && declared.get(key.slice(0, key.indexOf("~") + 1))) ||
          "UNKNOWN";
      }
    }
  }
  function distribute(a, j) {
    const buckets = new Map();
    for (const m of a.ms) {
      const band = m.access === "PUBLIC" ? -1 : m.access === "PRIVATE" ? 1 : 0;
      if (!buckets.has(band)) buckets.set(band, []);
      buckets.get(band).push(m);
    }
    for (const [band, ms] of buckets)
      ms.forEach((m, i) => {
        const h =
            !m.access || m.access === "UNKNOWN"
              ? (i % 2 ? 1 : -1) * (0.34 + (0.52 * (i + 0.5)) / ms.length)
              : band * (0.32 + (0.59 * (i + 0.5)) / ms.length),
          r = Math.sqrt(1 - h * h);
        const t = (band ? i * 2.4 : (i * 2 * Math.PI) / ms.length) + j * 0.73 + (band > 0 ? 1.3 : 0);
        m.vec = [r * Math.cos(t), h, r * Math.sin(t)];
      });
  }
  function position(model, full) {
    const { groups, routes } = model,
      N = groups.length;
    const levels = [...new Set(groups.map((a) => a.d))];
    const sections = [true, false]
      .map((custom) =>
        clusterClasses(
          groups.filter((a) => a.zcode === custom),
          custom,
          routes,
        ),
      )
      .filter((side) => side.groups.length);
    const chronological = groups.slice().sort((a, b) => a.first - b.first || a.d - b.d);
    const planes = sections
      .flatMap((side) => side.clusters)
      .filter((a) => a[0].zone)
      .sort((a, b) => Math.min(...a.map((v) => v.first)) - Math.min(...b.map((v) => v.first)));
    planes.forEach((items, i) => items.forEach((v) => (v.plane = i)));
    const warm = ["#ffbe42", "#ff754d", "#ffa056", "#ffe48a"],
      cool = [
        "#78aaff",
        "#4bdbc2",
        "#bb99ff",
        "#76df99",
        "#68dbff",
        "#d090ee",
        "#6992fa",
        "#84d9eb",
        "#90dfbd",
        "#9894ff",
        "#4cc4a5",
      ];
    groups.forEach((a, j) => {
      const palette = a.zcode ? warm : cool;
      a.col = a.zone ? palette[(a.zone - 1) % palette.length] : a.zcode ? "#ffdeae" : "#94a6ba";
      a.r = full
        ? (0.036 + Math.min(0.024, 0.006 * Math.sqrt(a.ms.length))) * 0.81
        : (0.091 + Math.sqrt(a.ms.length) * 0.023) * 0.86;
      distribute(a, j);
    });
    chronological.forEach((a, i) => {
      a.x = a.x0 = N === 1 ? 0 : 1.85 * (i / (N - 1) - 0.5);
      a.y = a.y0 = levels.length === 1 ? 0 : 1.47 * ((a.d - levels[0]) / (levels.at(-1) - levels[0]) - 0.5);
      a.z = a.zone && planes.length > 1 ? 1.45 * (a.plane / (planes.length - 1) - 0.5) : 0;
    });
    // Separate markers in the initial projection without changing their cluster plane.
    const az = -0.32,
      el = 0.23;
    for (let pass = 0; pass < Math.min(90, Math.floor(4000000 / (N * N))); pass++) {
      for (let i = 0; i < N; i++) {
        const a = groups[i];
        a.x += (a.x0 - a.x) * 0.022;
        a.y += (a.y0 - a.y) * 0.022;
        for (let j = 0; j < i; j++) {
          const b = groups[j],
            dx = (a.x - b.x) * Math.cos(az) - (a.z - b.z) * Math.sin(az),
            dy =
              (a.y - b.y) * Math.cos(el) -
              ((a.x - b.x) * Math.sin(az) + (a.z - b.z) * Math.cos(az)) * Math.sin(el);
          const d = Math.hypot(dx, dy) || 0.001,
            min = (a.r + b.r) * (full ? 1.13 : 1.24);
          if (d < min) {
            const f = (0.49 * (min - d)) / d;
            a.x += dx * f;
            b.x -= dx * f;
            a.y += dy * f;
            b.y -= dy * f;
          }
        }
      }
    }
    return sections;
  }
  // Board geometry stays separate from the sphere coordinates so switching
  // views preserves the camera, selection and current recorded transition.
  function boardLayout(model) {
    const { groups, routes } = model,
      chip = 248,
      gutter = 82;
    const columns = Math.max(1, Math.ceil(Math.sqrt(groups.length)));
    const chips = groups.map((group, i) => ({
      group,
      h: 46 + 21 * group.ms.length,
      id: i + 1,
      col: Math.floor((i * columns) / groups.length),
    }));
    const rows = new Map();
    for (const c of chips) c.group.ms.forEach((m, i) => rows.set(m, { chip: c, offset: 44 + 21 * i }));
    function contacts(r) {
      const a = rows.get(r.u),
        b = rows.get(r.v),
        left = a.chip.x,
        right = b.chip.x;
      const inner = a.chip === b.chip;
      return {
        x: left + (inner ? chip - 55 : right < left ? -6 : chip + 6),
        y: a.chip.y + a.offset,
        u: right + (inner ? chip - 55 : left < right ? -6 : chip + 6),
        v: b.chip.y + b.offset,
        inner,
      };
    }
    let height;
    const lanes = Array.from({ length: columns }, () => []);
    for (const c of chips) lanes[c.col].push(c);
    function place() {
      const heights = lanes.map((set) => set.reduce((n, c) => n + c.h + 30, 0));
      height = Math.max(...heights) + 40;
      lanes.forEach((set, j) => {
        let y = 20,
          gap = (height - 40 - heights[j]) / Math.max(1, set.length);
        for (const c of set) {
          c.x = 24 + j * (chip + gutter);
          c.y = y + gap / 2;
          y += gap + c.h + 30;
        }
      });
    }
    // Refine small boards using call counts as edge weights. Keep larger
    // recordings in depth / first-visit order to bound layout time.
    if (chips.length > 1 && chips.length <= 24) {
      function score() {
        place();
        let sum = height * 60;
        for (const r of routes.values()) {
          const p = contacts(r);
          if (!p.inner) sum += r.n * Math.hypot(p.x - p.u, p.y - p.v);
        }
        lanes.forEach((set, i) => set.forEach((c) => (sum += Math.abs(c.col - i) * 2000)));
        return sum;
      }
      let best = score();
      for (let pass = 0; pass < 6; pass++) {
        const old = best;
        for (let i = 0; i < columns; i++)
          for (let j = i; j <= Math.min(columns - 1, i + 1); j++) {
            const a = lanes[i],
              b = lanes[j];
            for (let k = 0; k < a.length; k++)
              for (let l = i === j ? k + 1 : 0; l < b.length; l++) {
                if (a[k].id === 1 || b[l].id === 1) continue;
                [a[k], b[l]] = [b[l], a[k]];
                const val = score();
                if (val < best) best = val;
                else [a[k], b[l]] = [b[l], a[k]];
              }
          }
        if (old === best) break;
      }
    }
    place();
    return { chips, rows, contacts, chip, width: columns * (chip + gutter) - gutter + 48, height };
  }

  function flightDuration(dist, rate) {
    return Math.min(1550, Math.max(330, 260 + dist * 590, 780 / rate));
  }

  // The pilot starts the last call of each frame at age zero.
  function advance(elapsed, dt, rate, launch) {
    elapsed += dt;
    const gap = 1000 / rate;
    while (elapsed >= gap) {
      elapsed -= gap;
      launch(elapsed < gap ? 0 : elapsed);
    }
    return elapsed;
  }

  // Thin a busy route once, at launch. Choosing among pulses on every frame
  // swaps an older head for a newer one and makes the light jump backwards.
  function launchPulse(pulses, pulse) {
    const last = pulses.findLast((p) => p.e.r === pulse.e.r && !p.thinned);
    pulse.thinned = !!last && last.age - pulse.age < pulse.dur / (pulse.farCall ? 9 : 5);
    pulses.push(pulse);
  }

  function mount(pane, model, full, replay, at, describeStep = (step) => "Step " + step) {
    const $ = (id) => pane.querySelector("#impulse" + id);
    const { events, methods, groups, routes } = model;
    const customCount = groups.filter((a) => a.zcode).length;
    const sections = position(model, full),
      cv = $("Canvas"),
      tip = $("Tip"),
      rate = $("Rate");
    const viewport = $("View"),
      links = $("Links"),
      status = $("Status"),
      legend = $("Legend");
    const baseLayer = document.createElement("canvas"),
      overlay = cv.getContext("2d"),
      base = baseLayer.getContext("2d", { willReadFrequently: true });
    const short = (v) => v.m.split("~").pop();
    const handlers = new AbortController();
    function listen(element, name, fn, options = {}) {
      element.addEventListener(name, fn, { ...options, signal: handlers.signal });
    }
    let W,
      H,
      R,
      scale,
      hover,
      selected,
      highlight,
      center,
      drag,
      g = overlay,
      cacheKey = "",
      lastDraw = "",
      dark = true;
    let zoom = 1,
      yaw = -0.32,
      pitch = 0.23,
      spinning = false,
      following = false,
      cursor = 0,
      playing = false,
      flash = false;
    let seq = events,
      index = 0,
      elapsed = 0,
      lastStatus = 0,
      ticks = 0,
      pulses = [],
      raf = 0,
      time = 0;
    const cross = events.filter((e) => e.u.group.zcode !== e.v.group.zcode);
    const sprites = new Map();
    const recursionColor = () => (dark ? "#d3a0ff" : "#7e26aa");
    function toggle(button, on) {
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", String(on));
    }
    function invalidate() {
      cacheKey = lastDraw = "";
      schedule();
    }
    function schedule() {
      if (!raf && !handlers.signal.aborted) raf = requestAnimationFrame(frame);
    }
    function pause() {
      following = false;
      playing = false;
      spinning = false;
      showStatus();
      toggle($("Play"), false);
      toggle($("Rotate"), false);
      $("Play").textContent = "Play";
      cancelAnimationFrame(raf);
      raf = 0;
      time = 0;
    }
    const statusLine = document.createTextNode("");
    status.replaceChildren(statusLine);
    status.style.contain = "layout paint inline-size";
    let statusIndex;
    function showStatus() {
      statusIndex = index;
      const e = seq[index];
      statusLine.data = e
        ? describeStep(e.s) + " · " + e.u.k + " → " + e.v.k + " · " + (index + 1) + " / " + seq.length
        : groups.length
          ? "No direct calls in this selection"
          : "No visible calls. Record a run or enable SAP standard.";
      if (!playing) status.title = statusLine.data;
      else if (status.title) status.removeAttribute("title");
      if (playing) return;
      for (const id of ["Play", "Prev", "Next", "Go"]) $(id).disabled = !seq.length;
    }
    function emit(age = 0) {
      const e = seq[index];
      if (!e) return;
      const dist = distance(e);
      launchPulse(pulses, {
        e,
        id: ++ticks,
        age,
        dur: flightDuration(dist, +rate.value),
        linger: 220,
        farCall: dist > 0.85,
      });
    }
    function seek(i) {
      index = seq.length ? (i + seq.length) % seq.length : 0;
      elapsed = 0;
      pulses = [];
      emit();
      showStatus();
      schedule();
    }
    function sync(step, follow = false) {
      let lo = 0,
        hi = seq.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (seq[m].s <= step + 1) lo = m + 1;
        else hi = m;
      }
      if (!follow) {
        pause();
        seek(Math.max(0, lo - 1));
        return;
      }
      // Replay owns the call cursor. The canvas clock only ages live pulses.
      if (!following || lo < cursor) {
        pause();
        playing = following = true;
        $("Play").disabled = true;
        pulses = [];
        cursor = lo;
        while (cursor && seq[cursor - 1].s === step + 1) cursor--;
        index = Math.max(0, lo - 1);
        sampleMs = samples = worst = 0;
        showStatus();
      }
      while (cursor < lo) {
        index = cursor++;
        emit();
      }
      schedule();
    }
    function choose(set, method, bridge = false) {
      const resume = playing && !following;
      const step = seq[index]?.s || 1;
      highlight = set;
      selected = method?.group || (set?.size === 1 ? [...set][0] : null);
      seq = bridge
        ? cross
        : set
          ? events.filter((e) =>
              method ? e.u === method || e.v === method : set.has(e.u.group) || set.has(e.v.group),
            )
          : events;
      toggle($("Bridge"), bridge);
      legend.querySelectorAll("button").forEach((b) => toggle(b, b.impulseSet === set));
      sync(step - 1);
      if (resume && seq.length) togglePlayback();
      invalidate();
    }
    function reset() {
      panX = panY = 0;
      bzoom = 1;
      center = null;
      zoom = 1;
      yaw = -0.32;
      pitch = 0.23;
      choose(null);
    }
    function frame(now) {
      raf = 0;
      if (!cv.isConnected || pane.hidden) return;
      const interval = time ? now - time : 0;
      if ((playing || spinning) && interval > 0) {
        sampleMs += interval;
        samples++;
        worst = Math.max(worst, interval);
        if (sampleMs >= 1000) {
          meter.data =
            " · " + Math.round((samples * 1000) / sampleMs) + " FPS · max " + Math.round(worst) + " ms";
          sampleMs = samples = worst = 0;
        }
      }
      const dt = Math.min(80, interval);
      time = now;
      if (playing && seq.length) {
        for (let p of pulses) p.age += dt;
        pulses = pulses.filter((p) => p.age < p.dur + p.linger);
        if (!following)
          elapsed = advance(elapsed, dt, +rate.value, (age) => {
            index = (index + 1) % seq.length;
            emit(age);
          });
        if (statusIndex !== index && now - lastStatus >= 90) {
          showStatus();
          lastStatus = now;
        }
      }
      if (spinning && !drag) yaw += dt * 0.00021;
      draw();
      if (playing || spinning) schedule();
    }
    let sampleMs = 0,
      samples = 0,
      worst = 0;
    const meter = document.createTextNode("");
    const lightWarm = ["#965400", "#af3619", "#b94f02", "#815c00"];
    const lightCool = [
      "#2456ae",
      "#007468",
      "#7040ac",
      "#237138",
      "#006f95",
      "#854088",
      "#3651c2",
      "#116c80",
      "#006650",
      "#5243a7",
      "#087360",
    ];
    function hue(a) {
      if (dark) return a.col;
      const palette = a.zcode ? lightWarm : lightCool;
      return a.zone ? palette[(a.zone - 1) % palette.length] : a.zcode ? "#87401c" : "#4c6076";
    }
    const swatches = new Map();
    const count = $("Count");
    count.textContent =
      groups.length + " groups · " + methods.size + " routines · " + events.length + " calls";
    count.append(meter);
    $("Bridge").hidden = !full || !cross.length;
    $("Bridge").textContent = "Custom ↔ SAP · " + cross.length;
    legend.replaceChildren();
    for (const side of sections) {
      const heading = document.createElement("strong");
      heading.textContent = (side.custom ? "Custom" : "SAP standard") + " · " + side.groups.length;
      legend.append(heading);
      for (const members of side.clusters) {
        const first = members[0],
          button = document.createElement("button");
        button.className = "vertex-toggle";
        button.impulseSet = new Set(members);
        swatches.set(button, first);
        button.textContent = (first.zone ? first.label : "Ungrouped") + " · " + members.length;
        button.title =
          (first.zone ? "Most internal calls between groups: " + first.c + "\n" : "") +
          members.map((a) => a.c).join("\n");
        toggle(button, false);
        button.onclick = () => choose(highlight === button.impulseSet ? null : button.impulseSet);
        legend.append(button);
      }
    }
    function bind(name, fn) {
      listen($(name), "click", fn);
    }
    function togglePlayback() {
      playing = !playing;
      sampleMs = samples = worst = 0;
      if (playing) meter.data = "";
      toggle($("Play"), playing);
      $("Play").textContent = playing ? "Pause" : "Play";
      time = 0;
      if (playing) {
        seek(index);
      } else {
        showStatus();
        schedule();
      }
    }
    bind("Play", togglePlayback);
    bind("Rotate", () => {
      spinning = !spinning;
      if (!playing) {
        time = sampleMs = samples = worst = 0;
        if (spinning) meter.data = "";
      }
      toggle($("Rotate"), spinning);
      schedule();
    });
    bind("Flash", () => {
      flash = !flash;
      toggle($("Flash"), flash);
      schedule();
    });
    bind("Links", () => {
      links.checked = !links.checked;
      toggle(links, links.checked);
      invalidate();
    });
    bind("Bridge", () => choose(null, null, seq !== cross));
    bind("Reset", reset);
    bind("Prev", () => {
      pause();
      seek(index - 1);
    });
    bind("Next", () => {
      pause();
      seek(index + 1);
    });
    bind("Go", () => {
      pause();
      if (seq[index]) replay(seq[index].s - 1);
    });
    links.checked = !full;
    toggle(links, links.checked);
    toggle($("Flash"), false);
    toggle($("Bridge"), false);
    let board = $("Board").classList.contains("active"),
      geometry = null,
      panX = 0,
      panY = 0,
      bzoom = 1,
      bk,
      bx,
      by;
    function boardHit(e) {
      const x = (e.offsetX - bx) / bk,
        y = (e.offsetY - by) / bk;
      for (const c of geometry.chips) {
        if (x < c.x - 9 || x > c.x + geometry.chip + 9 || y < c.y || y > c.y + c.h) continue;
        const row = Math.floor((y - c.y - 33.5) / 21);
        return c.group.ms[row] || c.group;
      }
    }
    function boardZoom(f, x = W / 2, y = H / 2) {
      const n = Math.max(0.4, Math.min(100, bzoom * f)),
        r = n / bzoom;
      panX = panX * r + (x - W / 2) * (1 - r);
      panY = panY * r + (y - H / 2) * (1 - r);
      bzoom = n;
      invalidate();
    }
    function boardFocus(v) {
      const c = geometry.chips.find((a) => a.group === (v.group || v));
      if (!c) return;
      const x = c.x + geometry.chip / 2,
        y = c.y + (v.group ? geometry.rows.get(v).offset : c.h / 2);
      const k = Math.min(2, W / (geometry.chip + 40), H / (v.group ? 130 : c.h + 50));
      bzoom = k / Math.min(W / geometry.width, H / geometry.height);
      panX = (geometry.width / 2 - x) * k;
      panY = (geometry.height / 2 - y) * k;
      invalidate();
    }
    function boardMode(active) {
      board = active;
      for (const id of ["Spheres", "Board"]) {
        const on = (id === "Board") === active;
        $(id).classList.toggle("active", on);
        $(id).setAttribute("aria-pressed", String(on));
      }
      $("Rotate").hidden = $("Flash").hidden = active;
      $("Focus").hidden = !active;
      $("Help").textContent = active
        ? "Drag to pan · Scroll to zoom · Click a chip or routine to filter · Double-click to focus"
        : "Drag to rotate · Scroll to zoom · Click a group or routine to filter · Double-click to focus";
      cv.setAttribute(
        "aria-label",
        active ? "Group chips and direct calls" : "Group spheres and calls",
      );
      spinning = false;
      toggle($("Rotate"), false);
      tip.hidden = true;
      hover = null;
      drag = null;
      setBackdrop();
      if (board && !geometry) geometry = boardLayout(model);
      invalidate();
    }
    const glass = [
      ["#38a9f5", "#094f89"],
      ["#21c18a", "#05634b"],
      ["#ff6574", "#98243d"],
    ];
    const chipGlass = (a) => glass[a.bse ? 2 : a.zcode ? 0 : 1];
    function glassChip(a, x, y, w, h, muted) {
      const [tint, ink] = chipGlass(a);
      base.save();
      base.globalAlpha = muted ? 0.54 : 1;
      base.shadowColor = "#203d6226";
      base.shadowBlur = 8;
      base.shadowOffsetY = 3;
      base.fillStyle = "#ffffffad";
      base.fillRect(x, y, w, h);
      base.shadowColor = "transparent";
      const sheen = base.createLinearGradient(x, y, x + w, y + h);
      for (const [at, color] of [
        [0, tint + "5c"],
        [0.36, tint + "28"],
        [0.37, "#ffffff82"],
        [0.68, tint + "24"],
        [1, tint + "55"],
      ])
        sheen.addColorStop(at, color);
      base.fillStyle = sheen;
      base.fillRect(x, y, w, h);
      const cap = base.createLinearGradient(x, y, x, y + 30);
      cap.addColorStop(0, "#ffffffbb");
      cap.addColorStop(0.5, tint + "54");
      cap.addColorStop(1, tint + "80");
      base.fillStyle = cap;
      base.fillRect(x, y, w, 30);
      base.strokeStyle = "#ffffffee";
      base.lineWidth = 2;
      base.strokeRect(x + 2, y + 2, w - 4, h - 4);
      base.strokeStyle = a === selected ? ink : tint + "cc";
      base.lineWidth = a === selected ? 2.5 : 1.2;
      base.strokeRect(x, y, w, h);
      base.fillStyle = tint;
      base.fillRect(x, y, 5, 30);
      base.restore();
      base.fillStyle = ink;
    }
    function drawBoard() {
      const { chip, width, height, chips, rows, contacts } = geometry;
      bk = bzoom * Math.min(W / width, H / height);
      bx = (W - width * bk) / 2 + panX;
      by = (H - height * bk) / 2 + panY;
      const transform = (c) => c.setTransform(scale * bk, 0, 0, scale * bk, scale * bx, scale * by);
      const key = ["board", W, H, bk, bx, by, links.checked].join("/");

      if (key !== cacheKey) {
        const ink = dark ? "#dceae7" : "#183741";
        cacheKey = key;
        base.resetTransform();
        base.fillStyle = dark ? "#072720" : "#f1f6fc";
        base.fillRect(0, 0, baseLayer.width, baseLayer.height);
        transform(base);
        base.fillStyle = dark ? "#255044" : "#c8d6e7";
        if (bk >= 0.3) {
          for (let x = 10; x < width; x += 16)
            for (let y = 10; y < height; y += 16) base.fillRect(x, y, 1.5, 1.5);
        }
        if (links.checked) {
          base.strokeStyle = dark ? "#45816d99" : "#627e9b75";
          base.lineWidth = 1 / bk;
          for (const r of routes.values()) {
            const p = contacts(r);
            if (p.inner) continue;
            base.beginPath();
            base.moveTo(p.x, p.y);
            base.lineTo(p.u, p.v);
            base.stroke();
          }
        }
        for (const c of chips) {
          const { group: a, x, y, h } = c;
          if (x * bk + bx > W || (x + chip) * bk + bx < 0 || y * bk + by > H || (y + h) * bk + by < 0)
            continue;
          const muted = highlight && !highlight.has(a);
          if (!dark) glassChip(a, x, y, chip, h, muted);
          else {
            base.globalAlpha = muted ? 0.27 : 1;
            base.fillStyle = "#04120f";
            base.fillRect(x + 3, y + 4, chip, h);
            base.fillStyle = "#131f28";
            base.fillRect(x, y, chip, h);
            base.strokeStyle = a === selected ? "#fff4b2" : "#658077";
            base.lineWidth = 1;
            base.strokeRect(x, y, chip, h);
            base.fillStyle = "#233640";
            base.fillRect(x, y, chip, 30);
            base.fillStyle = hue(a);
            base.fillRect(x, y, 5, 30);
          }
          base.textAlign = "left";
          base.font = "bold 15px monospace";
          base.fillText(a.label, x + 10, y + 20, chip - 60);
          base.textAlign = "right";
          base.font = "12px monospace";
          base.fillStyle = dark ? "#94abae" : "#344f69";
          base.fillText("U" + String(c.id).padStart(2, "0"), x + chip - 8, y + 20);
          a.ms.forEach((m, i) => {
            const yy = y + rows.get(m).offset;
            if (!dark && m.bse) {
              base.fillStyle = "#ff657437";
              base.fillRect(x + 2, yy - 10, chip - 4, 20);
              base.fillStyle = "#c02542";
              base.fillRect(x + 2, yy - 10, 4, 20);
            } else if (i % 2 === 0) {
              base.fillStyle = dark ? "#1a2a33" : "#ffffff60";
              base.fillRect(x + 2, yy - 10, chip - 4, 20);
            }
            for (const side of [x - 9, x + chip - 3]) {
              base.fillStyle = dark ? "#bd9854" : "#a77520";
              base.fillRect(side, yy - 4, 12, 8);
              base.fillStyle = dark ? "#ffdd93" : "#f8ce76";
              base.fillRect(side, yy - 3, 12, 2);
            }
            if (bk < 0.23) return;
            base.font = "14px monospace";
            base.fillStyle = !dark && m.bse ? "#98243d" : ink;
            base.textAlign = "left";
            base.fillText(short(m), x + 23, yy + 5, chip - 100);
            base.fillStyle = methodColor(m);
            base.beginPath();
            base.arc(x + 13, yy, 4.4, 0, Math.PI * 2);
            base.fill();
            base.textAlign = "right";
            base.fillStyle = dark ? "#8bb9ac" : "#344f69";
            base.fillText(m.n, x + chip - 9, yy + 5, 42);
          });
        }
        base.globalAlpha = 1;
      }
      const c = overlay;
      c.resetTransform();
      c.clearRect(0, 0, cv.width, cv.height);
      c.drawImage(baseLayer, 0, 0);
      transform(c);
      const current = seq[index];
      if (!current) return;
      for (const m of [current.u, current.v]) {
        const a = rows.get(m),
          p = a.chip;
        const col = m === current.v ? (dark ? "#5affdc" : "#007563") : dark ? "#ffca72" : "#b96300";
        c.fillStyle = col + "38";
        c.fillRect(p.x, p.y + a.offset - 10, chip, 20);
        c.strokeStyle = col;
        c.lineWidth = 1.5 / bk;
        c.strokeRect(p.x, p.y, chip, p.h);
      }
      for (const p of playing ? pulses.filter((p) => !p.thinned) : [{ e: current, age: 0.72, dur: 1 }]) {
        const r = p.e.r,
          { x: pin, y, u, v, inner } = contacts(r),
          x = inner && r.u !== r.v ? pin - 54 : pin,
          t = Math.min(1, p.age / p.dur);
        const col =
          r.u === r.v
            ? recursionColor()
            : inner
              ? dark
                ? "#56f7d6"
                : "#00806a"
              : dark
                ? "#ffd472"
                : "#ca6800";
        c.save();
        c.globalAlpha = Math.min(1, Math.max(0, 1 - (p.age - p.dur) / (p.linger || 220)));
        if (inner) {
          const box = rows.get(r.u).chip;
          c.beginPath();
          c.rect(box.x, box.y + 30, chip, box.h - 30);
          c.clip();
        }
        c.strokeStyle = col;
        c.fillStyle = col;
        if (r.u === r.v) {
          c.beginPath();
          c.lineWidth = 2;
          c.arc(x, y, 4 + 5 * Math.sin(t * Math.PI), 0, 7);
          c.stroke();
        } else {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(u, v);
          c.lineWidth = 1.2 / bk;
          c.stroke();
          const start = Math.max(0, t - 0.35);
          c.beginPath();
          c.moveTo(x + (u - x) * start, y + (v - y) * start);
          c.lineTo(x + (u - x) * t, y + (v - y) * t);
          c.lineWidth = 3 / bk;
          c.stroke();
        }
        c.beginPath();
        const px = x + (u - x) * t,
          py = y + (v - y) * t,
          size = inner ? Math.min(7, 5 / bk) : 5 / bk;
        c.fillStyle = col + "50";
        c.arc(px, py, size * 2, 0, 7);
        c.fill();
        c.beginPath();
        c.fillStyle = col;
        c.arc(px, py, size, 0, 7);
        c.fill();
        c.beginPath();
        c.fillStyle = "white";
        c.arc(px, py, size * 0.58, 0, 7);
        c.fill();
        c.restore();
      }
    }
    bind("Board", () => boardMode(true));
    bind("Spheres", () => boardMode(false));
    bind("Focus", () => {
      if (seq[index]) boardFocus(seq[index].v);
    });
    boardMode(board);

    function sprite(key, size, render) {
      if (sprites.has(key)) return sprites.get(key);
      let img = document.createElement("canvas"),
        save = g;
      img.width = img.height = size;
      g = img.getContext("2d", { willReadFrequently: true });
      g.translate(size / 2, size / 2);
      render();
      g = save;
      sprites.set(key, img);
      return img;
    }
    function resize() {
      W = cv.clientWidth;
      H = cv.clientHeight;
      if (!W || !H) return;
      scale = Math.min(devicePixelRatio, full ? 1.4 : 1.75);
      for (let layer of [baseLayer, cv]) {
        layer.width = W * scale;
        layer.height = H * scale;
        layer.getContext("2d").setTransform(scale, 0, 0, scale, 0, 0);
      }
      cacheKey = lastDraw = "";
      draw();
    }
    function project(x, y, z) {
      let c = Math.cos(yaw),
        s = Math.sin(yaw),
        h = y * Math.cos(pitch) - (z * c + x * s) * Math.sin(pitch),
        d = y * Math.sin(pitch) + (z * c + x * s) * Math.cos(pitch);
      return { X: W / 2 + R * (x * c - z * s), Y: H / 2 + R * h, D: d };
    }
    function dot(x, y, r, color) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
    function shell(col) {
      let x = 0,
        y = 0,
        r = 94;
      let fill = g.createRadialGradient(x - r * 0.36, y - r * 0.42, r * 0.01, x, y, r);
      fill.addColorStop(0, col + "68");
      fill.addColorStop(0.35, col + "22");
      fill.addColorStop(0.75, col + "0e");
      fill.addColorStop(0.95, col + "44");
      fill.addColorStop(1, col + "94");
      dot(x, y, r, fill);
      g.strokeStyle = col + "b0";
      g.lineWidth = 1;
      g.stroke();
      g.strokeStyle = col + "42";
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.ellipse(x, y, r, r * (0.12 + 0.16 * i), i * 1.11, 0, 7);
        g.stroke();
      }
    }
    function methodColor(v) {
      if (v.kind === "FUNCTION") return dark ? "#40e5ef" : "#006d82";
      if (v.kind === "FORM") return dark ? "#d59aff" : "#7827a8";
      if (v.kind === "MODULE") return dark ? "#ff88ad" : "#b41451";
      return v.access === "PUBLIC"
        ? dark
          ? "#46ff92"
          : "#008548"
        : v.access === "PRIVATE"
          ? dark
            ? "#509aff"
            : "#154bea"
          : v.access === "PROTECTED"
            ? "#e99a22"
            : dark
              ? "#c4cad5"
              : "#606c80";
    }
    function drawBall(a) {
      let { X: x, Y: y, radius: r } = a;
      const col = hue(a);
      if (x + r < 0 || x - r > W || y + r < 0 || y - r > H) return;
      let img = sprite(col, 192, () => shell(col));
      g.save();
      g.translate(x, y);
      g.rotate(yaw * 0.45);
      let radius = (r * 96) / 94;
      g.drawImage(img, -radius, -radius, 2 * radius, 2 * radius);
      g.restore();
      // Project the equatorial plane with the same tilt as the method positions.
      g.beginPath();
      g.ellipse(x, y, r, Math.abs(Math.sin(pitch)) * r, 0, 0, Math.PI * 2);
      g.fillStyle = dark ? "#acf0ff36" : "#368cbe30";
      g.fill();
      g.strokeStyle = dark ? "#d7f8ffd0" : "#34698999";
      g.lineWidth = 1;
      g.stroke();
      for (let v of a.ms) {
        const col = methodColor(v);
        let star = sprite("star" + col, 48, () => {
          let halo = g.createRadialGradient(0, 0, 0, 0, 0, 24);
          halo.addColorStop(0, col);
          halo.addColorStop(0.38, col + "90");
          halo.addColorStop(1, col + "00");
          dot(0, 0, 24, halo);
          dot(0, 0, 8, col);
          dot(0, 0, 4, "white");
        });
        let d =
          (full ? Math.min(3.3, 1.65 + Math.log1p(v.n) * 0.22) : Math.min(7, 2.6 + Math.log1p(v.n) * 0.48)) *
          3 *
          Math.sqrt(zoom);
        g.globalAlpha = (highlight && !highlight.has(a) ? 0.18 : 1) * (v.D < a.D ? 0.67 : 1);
        g.drawImage(star, v.X - d, v.Y - d, 2 * d, 2 * d);
      }
      g.globalAlpha = 1;
    }
    function point(e, t) {
      let { u, v } = e,
        x = u.X,
        y = u.Y,
        dx = v.X - x,
        dy = v.Y - y,
        k = Math.sin(t * Math.PI);
      if (u === v) {
        let r = u.group.radius * 0.58;
        return [x + r * Math.sin(t * 6.283), y - r * (1 - Math.cos(t * 6.283))];
      }
      if (u.group === v.group)
        return [x + t * dx + k * u.group.radius * 0.65, y + t * dy - k * u.group.radius * 1.18];
      return [x + t * dx - dy * 0.1 * k, y + t * dy + dx * 0.1 * k];
    }
    function stroke(e, from, to, col, w, jitter = 0, seed = 0) {
      g.beginPath();
      g.strokeStyle = col;
      g.lineWidth = w;
      for (let i = 0; i <= 20; i++) {
        let t = from + ((to - from) * i) / 20,
          [x, y] = point(e, t),
          r = i && i < 20 ? jitter : 0;
        g.lineTo(x + Math.sin(seed + i * 74.3) * r, y + Math.sin(i * 15.4 + seed * 7) * r);
      }
      g.stroke();
    }
    function pulse(p, staticView) {
      if (!p.e.u.group.visible || !p.e.v.group.visible) return;
      let { e, age, dur, id } = p,
        t = staticView ? 0.68 : Math.min(1, age / dur),
        fade = staticView ? 1 : Math.min(1, Math.max(0, 1 - (age - dur) / 220)),
        col =
          e.u === e.v
            ? recursionColor()
            : e.u.group.zcode !== e.v.group.zcode
              ? dark
                ? "#ff78b0"
                : "#be1468"
              : p.farCall
                ? dark
                  ? "#ffd17b"
                  : "#b45600"
                : flash
                  ? dark
                    ? "#bcadff"
                    : "#6b35c3"
                  : dark
                    ? "#53efff"
                    : "#007a9e";
      g.globalAlpha = fade;
      g.shadowColor = col;
      g.shadowBlur = 0;
      if (flash) {
        let seed = id + Math.floor(age / 65),
          end = Math.min(1, t * 2.7);
        stroke(e, 0, end, col, 3, 7, seed);
        stroke(e, 0, end, "#fff", 1.25, 7, seed);
      } else {
        let start = Math.max(0, t - 0.84),
          [x, y] = point(e, t),
          [sx, sy] = point(e, start);
        let tail = g.createLinearGradient(sx, sy, x, y);
        tail.addColorStop(0, col + "12");
        tail.addColorStop(0.58, col + "ac");
        tail.addColorStop(1, "white");
        stroke(e, 0, 1, col + "42", 1);
        stroke(e, start, t, col + "30", p.farCall ? 10 : 6);
        stroke(e, start, t, tail, p.farCall ? 3.5 : 2);
        dot(x, y, 11, col + "36");
        dot(x, y, 6, col);
        dot(x, y, 3.5, "white");
      }
      // The ring marks arrival. The paused preview keeps it to show the target.
      if (staticView || t === 1) {
        const v = e.v,
          spread = staticView ? t : Math.min(1, (age - dur) / 220);
        g.strokeStyle = col;
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(v.X, v.Y, 7 + spread * 9, 0, 7);
        g.stroke();
      }
      g.shadowBlur = 0;
      g.globalAlpha = 1;
    }
    function caption(text, x, y, col, font = 12) {
      g.font = "600 " + font + "px Consolas,monospace";
      let w = g.measureText(text).width + 10;
      x = Math.max(w / 2 + 1, Math.min(W - w / 2 - 1, x));
      g.fillStyle = dark ? "#050e1de3" : "#f7fbffed";
      g.fillRect(x - w / 2, y - 12, w, 18);
      g.fillStyle = col;
      g.textAlign = "center";
      g.fillText(text, x, y + 1);
    }
    function draw() {
      if (!W || !H || overlay.isContextLost?.() || base.isContextLost?.()) return;
      if (board) {
        drawBoard();
        return;
      }
      base.setTransform(scale, 0, 0, scale, 0, 0);
      overlay.setTransform(scale, 0, 0, scale, 0, 0);
      let e = seq[index] || { u: {}, v: {} },
        key = [
          yaw,
          pitch,
          zoom,
          center?.c,
          links.checked,
          selected?.c,
          full && links.checked && seq.length ? e.u.group.c + "-" + e.v.group.c : "",
        ].join("/");
      let scene = [key, hover?.k || hover?.c, ticks, flash, playing, rate.value].join("/");
      if (!playing && lastDraw === scene) return;
      lastDraw = scene;
      if (cacheKey !== key) {
        g = base;
        g.clearRect(0, 0, W, H);
        R = Math.max(1, Math.min((W - 110) / 2.16, (H - 118) / 1.87)) * zoom * 0.86;
        let scaleX = Math.max(1, Math.min(2, (W - 125) / ((R / zoom) * 2.05)));
        for (let a of groups) {
          let x = (a.x - (center?.x || 0)) * scaleX,
            y = a.y - (center?.y || 0),
            z = a.z - (center?.z || 0);
          Object.assign(a, project(x, y, z));
          a.radius = R * a.r;
          a.visible = a.X >= -a.radius && a.X <= W + a.radius && a.Y >= -a.radius && a.Y <= H + a.radius;
          for (let v of a.ms) {
            let [i, j, k] = v.vec;
            Object.assign(v, project(x + i * a.r, y + j * a.r, z + k * a.r));
          }
        }
        if (links.checked)
          for (let r of routes.values()) {
            if (!r.u.group.visible || !r.v.group.visible) continue;
            let bright = selected && (r.u.group === selected || r.v.group === selected);
            if (full && !bright && r.u.group !== e.u.group && r.v.group !== e.v.group) continue;
            stroke(
              r,
              0,
              1,
              bright ? (dark ? "#8bd6ff70" : "#146890ab") : dark ? "#86b2e32c" : "#40658b55",
              bright ? 1.5 : 0.8,
            );
          }
        for (let a of groups.slice().sort((a, b) => a.D - b.D))
          if (a.visible) {
            g.save();
            g.globalAlpha = highlight && !highlight.has(a) ? 0.18 : 1;
            drawBall(a);
            g.restore();
          }
        cacheKey = key;
      }
      g = overlay;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "copy";
      g.drawImage(baseLayer, 0, 0);
      g.restore();
      for (let a of [selected, hover?.group || hover])
        if (a?.visible) {
          g.strokeStyle = dark ? "white" : "#17344e";
          g.lineWidth = 1;
          g.beginPath();
          g.arc(a.X, a.Y, a.radius + 4, 0, 7);
          g.stroke();
        }
      g.globalCompositeOperation = "source-over";
      if (seq.length && !playing) pulse(pulses.at(-1) || { e, age: 0, dur: 1, id: 1 }, true);
      else {
        for (let p of pulses) if (!p.thinned && !p.farCall) pulse(p, false);
        for (let p of pulses) if (!p.thinned && p.farCall) pulse(p, false);
      }
      g.globalCompositeOperation = "source-over";
      for (let a of groups) {
        if (!a.visible || a.X < 0 || a.X > W || a.Y < 0 || a.Y > H) continue;
        if (full && a !== selected && a !== e.u.group && a !== e.v.group && zoom < 3) continue;
        caption(
          a.label,
          a.X,
          a.Y + a.radius + 16,
          a === e.v.group
            ? dark
              ? "#93ffe8"
              : "#00604f"
            : a === e.u.group
              ? dark
                ? "#ffce86"
                : "#934300"
              : dark
                ? "#c9deee"
                : "#203c57",
          W > 950 ? 13 : 11,
        );
      }
      {
        g.font = "12px Segoe UI";
        g.textAlign = "left";
        g.fillStyle = dark ? "#ffc77a" : "#974400";
        g.fillText("● Z · " + customCount, 16, 50);
        if (full) {
          g.fillStyle = dark ? "#8ecfff" : "#155999";
          g.fillText("● SAP · " + (groups.length - customCount), 94, 50);
        }
        let dirs = [
          [Math.cos(yaw), -Math.sin(yaw) * Math.sin(pitch)],
          [0, Math.cos(pitch)],
          [-Math.sin(yaw), -Math.cos(yaw) * Math.sin(pitch)],
        ];
        dirs.forEach(([x, y], i) => {
          g.strokeStyle = g.fillStyle = (
            dark ? ["#ffbf7d", "#86f6d0", "#ab9cff"] : ["#a54800", "#006752", "#5641b4"]
          )[i];
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(54, H - 86);
          g.lineTo(54 + x * 31, H - 86 + y * 31);
          g.stroke();
          g.fillText("XYZ"[i], 50 + x * 42, H - 82 + y * 42);
        });
      }
      if (seq.length && (!playing || +rate.value <= 4 || center)) {
        for (let v of new Set([e.u, e.v]))
          if (v.X > 0 && v.X < W && v.Y > 0 && v.Y < H)
            caption(short(v), v.X, v.Y - 15, dark ? "#fff3bb" : "#754000");
      }
    }
    function hit(e) {
      if (board) return boardHit(e);
      let a = null,
        d = Infinity;
      for (let m of methods.values()) {
        let dist = Math.hypot(m.X - e.offsetX, m.Y - e.offsetY);
        if (m.group.visible && dist < Math.min(full ? 5 : 10, m.group.radius * 0.62) && dist < d) {
          a = m;
          d = dist;
        }
      }
      return (
        a ||
        groups
          .filter((v) => v.visible && Math.hypot(v.X - e.offsetX, v.Y - e.offsetY) < v.radius)
          .sort((a, b) => b.D - a.D)[0]
      );
    }
    function distance(e) {
      let a = e.u.group,
        b = e.v.group;
      if (a.zcode !== b.zcode) return 1.6;
      return Math.hypot((a.x - b.x) * 1.35, a.y - b.y, a.z - b.z);
    }

    listen(cv, "pointerdown", (e) => {
      cv.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY, yaw, pitch, panX, panY];
      tip.hidden = true;
      hover = null;
    });
    listen(cv, "pointermove", (e) => {
      if (drag && board) {
        panX = drag[4] + e.clientX - drag[0];
        panY = drag[5] + e.clientY - drag[1];
      } else if (drag) {
        yaw = drag[2] + (e.clientX - drag[0]) * 0.006;
        pitch = drag[3] + (e.clientY - drag[1]) * 0.006;
      } else {
        hover = hit(e);
        tip.hidden = !hover;
        if (hover) {
          tip.textContent = hover.k
            ? hover.k + " · " + (hover.access || hover.kind) + " · " + hover.n + " entries"
            : hover.c +
              " · first step " +
              hover.first +
              " · depth " +
              hover.d +
              " · " +
              hover.ms.length +
              " routines" +
              (hover.ms[0].kind === "METHOD" ? " · " +
              hover.ms.filter((m) => m.access && m.access !== "UNKNOWN").length +
              " with known visibility" : "");
          tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, e.offsetX + 14)) + "px";
          tip.style.top = Math.max(0, e.offsetY - tip.offsetHeight - 10) + "px";
        }
      }
      schedule();
    });
    listen(cv, "pointerup", (e) => {
      if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) {
        const v = hit(e);
        choose(v ? new Set([v.group || v]) : null, v?.k ? v : null);
      }
      drag = null;
    });
    listen(cv, "pointercancel", () => {
      drag = null;
    });
    listen(cv, "pointerleave", () => {
      tip.hidden = true;
      hover = null;
      schedule();
    });
    listen(cv, "dblclick", (e) => {
      const v = hit(e);
      if (board) {
        if (v) boardFocus(v);
        return;
      }
      center = v?.group || v;
      zoom = center ? (full ? 5 : 2.8) : 1;
      invalidate();
    });
    listen(
      cv,
      "wheel",
      (e) => {
        e.preventDefault();
        if (board) {
          boardZoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
          return;
        }
        zoom = Math.max(0.35, Math.min(9, zoom * Math.exp(-e.deltaY * 0.0015)));
        schedule();
      },
      { passive: false },
    );
    function setBackdrop() {
      if (!board)
        $("Help").textContent =
          "Green · Public ↑   Blue · Private ↓   Amber · Protected   Grey · Unknown   |   Drag to rotate · Scroll to zoom · Double-click to focus";

      for (const [button, group] of swatches)
        button.style.setProperty("--impulse-hue", board && !dark ? chipGlass(group)[0] : hue(group));
      if (board)
        $("Help").textContent =
          (dark ? "" : "Blue · Custom   Green · SAP standard   Red · BSE   |   ") +
          "Dots · Green public · Blue private · Amber protected · Grey unknown";
      cv.style.background = board
        ? ""
        : dark
          ? "radial-gradient(ellipse at 52% 46%,#102542,#050b17 76%)"
          : "radial-gradient(ellipse at 52% 46%,#e2eefb,#f8fbff 76%)";
    }
    function refresh() {
      const rgb = getComputedStyle(viewport).backgroundColor.match(/[\d.]+/g);
      dark =
        rgb && rgb.length >= 3 && rgb[3] !== "0"
          ? 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 128
          : /vscode-(dark|high-contrast)(\s|$)/.test(document.body.className);
      setBackdrop();

      sprites.clear();
      resize();
    }
    const resizeObserver = new ResizeObserver(refresh);
    resizeObserver.observe(viewport);
    const theme = new MutationObserver(refresh);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    theme.observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
    listen(cv, "contextrestored", refresh);
    listen(baseLayer, "contextrestored", refresh);
    listen(document, "visibilitychange", () => {
      if (document.hidden) pause();
      else refresh();
    });
    sync(at);
    if (seq.length) togglePlayback();
    refresh();
    return {
      unresolved() {
        return [
          ...new Set(
            groups
              .filter((a) => a.ms.some((m) => m.access === "UNKNOWN"))
              .map((a) => a.c.split("/LCL_")[0])
              .filter((n) => /^(?:\/\w+\/)?[A-Z][A-Z0-9_]{0,29}$/i.test(n)),
          ),
        ];
      },
      updateAccess(sources) {
        access(model, sources);
        groups.forEach(distribute);
        invalidate();
      },
      sync,
      pause,
      dispose() {
        pause();
        handlers.abort();
        resizeObserver.disconnect();
        theme.disconnect();

        tip.hidden = true;
        legend.replaceChildren();
      },
    };
  }
  const api = { access, build, position, boardLayout, mount, advance, flightDuration, launchPulse };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.vertexImpulse = api;
})(typeof window === "undefined" ? globalThis : window);
