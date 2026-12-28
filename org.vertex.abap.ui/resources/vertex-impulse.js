/* Recorded and statically analyzed ABAP calls for the VS Code and ADT Smart Debugger pages. */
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
    function identify(f, staticCall) {
      if (frames.has(f)) return frames.get(f);
      const program = String(f.program || ""),
        include = String(f.include || "");
      const pool = program.length === 32 && /CP$/i.test(program);
      let owner = pool ? program.slice(0, -2).replace(/=+$/, "") : program;
      const raw = String(f.unit || f.label || "").trim();
      const type = String(f.unitType || "").trim().toUpperCase() ||
        (raw.match(/^(METHOD|FUNCTION(?: MODULE)?|FORM|MODULE(?: *\((?:PAI|PBO)\))?)\s+/i)?.[1] || "").toUpperCase();
      const kind = type === "EVENT" ? "EVENT" : /^(FUNCTION(?: MODULE)?|FUNC)$/.test(type) ? "FUNCTION"
        : type === "FORM" ? "FORM"
        : /^MODULE(?: *\((?:PAI|PBO)\)| (?:PAI|PBO))?$/.test(type) ? "MODULE"
        : type === "METHOD" || pool || (!type && /^(?:ZCL_|YCL_|CL_|LCL_)/i.test(program)) ? "METHOD"
        // SAP GUI recordings name no kind: a function module stands in a U include of its group, the rest goes by its name
        : type ? "" : /^SAPL/i.test(program) && /^L.+U\w\w$/i.test(include) ? "FUNCTION" : "EVENT";
      const unit = raw.replace(/^(?:METHOD|FUNCTION(?: MODULE)?|FORM|MODULE(?: *\((?:PAI|PBO)\))?)\s+/i, "");
      const custom = customer(program);
      let method = null;
      if (owner && unit && kind && !include.startsWith("<") && (full || custom)) { // <SYSINI> is the kernel: there is no code to show
        if (kind !== "METHOD") {
          owner = kind === "FUNCTION" ? "FG " + program.replace(/^SAPL/i, "") : "PROG " + program;
        } else if (!staticCall && (/CCIMP$/i.test(include) || !pool) && source) {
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
          : kind === "EVENT" ? unit : (phase ? phase[0] : kind) + " " + unit;
        const k = owner + " → " + m;
        if (!classes.has(owner))
          classes.set(owner, { c: owner, zcode: custom, ms: [], d: Infinity, first: Infinity });
        const group = classes.get(owner);
        if (!methods.has(k)) {
          method = { k, m, kind, group, n: 0 };
          methods.set(k, method);
          group.ms.push(method);
        } else method = methods.get(k);
        if (Number.isInteger(f.loc) && f.loc > 0) method.loc = f.loc;
        if (staticCall && f.bse) method.bse = group.bse = true;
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
      const row = (stop.stack || []).map(frame => identify(frame, stop.staticCall)).reverse();
      let d = 0;
      while (d < row.length && row[d].key === previous[d]?.key) d++;
      // Each analyzed site contributes its own edge even for consecutive
      // calls to the same method. Ancestors are context only.
      if (stop.staticCall) d = Math.max(0, row.length - 1);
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
    return { groups, methods, routes, events, staticAnalysis: !!timeline[0]?.staticCall, methodOf: (f) => frames.get(f)?.method || null };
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
    const declared = new Map(), lengths = new Map();
    for (const input of sources) {
      const text = Array.isArray(input) ? input.join("\n") : input;
      // Recorded frames can arrive before the class implementation.
      // Keep physical line numbers while ignoring comments and literals.
      if (/\bimplementation\b/i.test(text)) {
        let owner, name, first;
        const lines = text.split("\n");
        for (let i = 0; i < lines.length; i++) {
          const code = lines[i].replace(/^\*.*$|'(?:''|[^'])*'|`(?:``|[^`])*`|"[\s\S]*$/g, " ");
          for (const part of code.toUpperCase().split(".")) {
            const match = /^\s*(CLASS\s+([\w/]+)\s+IMPLEMENTATION|METHOD\s+([\w/~]+)|ENDMETHOD|ENDCLASS)\s*$/.exec(part);
            if (!match) continue;
            if (match[2]) owner = match[2];
            else if (match[3]) { name = match[3]; first = i; }
            else if (match[1] === "ENDCLASS") owner = name = null;
            else if (owner && name) {
              lengths.set(owner + "=>" + name, i - first + 1);
              name = null;
            }
          }
        }
      }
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
        if (lengths.has(key)) m.loc = lengths.get(key);
        m.access =
          declared.get(key) ||
          (m.m.includes("~") && declared.get(key.slice(0, key.indexOf("~") + 1))) ||
          "UNKNOWN";
      }
    }
  }
  function distribute(a, j) {
    a.membrane = a.ms.some(m => m.access === "PRIVATE");
    if (!a.membrane) {
      // Without a visibility boundary the entire surface is available.
      a.ms.forEach((m, i) => {
        const h = (2 * i + 1) / a.ms.length - 1;
        const r = Math.sqrt(1 - h * h), t = i * 2.4 + j * 0.73;
        m.vec = [r * Math.cos(t), h, r * Math.sin(t)];
      });
      return;
    }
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
  // Both views use the same first-visit order and observed stack levels.
  // A shared terminal service belongs after its callers even when first
  // used near the start. Intra-class calls do not change that role.
  function callGrid({ groups, routes }) {
    const callers = new Map(), outgoing = new Set();
    for (const { u, v } of routes.values()) {
      if (u.group === v.group) continue;
      outgoing.add(u.group);
      if (!callers.has(v.group)) callers.set(v.group, new Set());
      callers.get(v.group).add(u.group);
    }
    const order = groups.slice().sort((a, b) => a.first - b.first || a.d - b.d);
    const ordinary = [], shared = [], depths = new Set();
    for (const g of order) {
      if (!outgoing.has(g) && callers.get(g)?.size > 1) shared.push(g);
      else {
        ordinary.push(g);
        depths.add(g.d);
      }
    }
    const level = new Map([...depths].sort((a, b) => a - b).map((d, i) => [d, i]));
    const cells = new Map(), used = new Set();
    let col = 0;
    // A descent or return may share a column. Advance as soon as the
    // current column already contains this depth. Never rewind on a return.
    for (const g of ordinary) {
      const row = level.get(g.d);
      if (used.has(row)) {
        col++;
        used.clear();
      }
      cells.set(g, { row, col });
      used.add(row);
    }
    for (const g of shared) cells.set(g, { row: level.size, col: ++col });
    return { cells, columns: col + 1, levels: level.size + (shared.length ? 1 : 0), sharedLevel: level.size };
  }

  function sizeByLoc(groups, full) {
    let maxClass = 0, maxMethod = 0;
    for (const a of groups) {
      a.loc = a.measured = 0;
      for (const m of a.ms) {
        if (!m.loc) continue;
        a.loc += m.loc;
        a.measured++;
        maxMethod = Math.max(maxMethod, m.loc);
      }
      maxClass = Math.max(maxClass, a.loc);
    }
    // Scale area with LOC above a minimum visible area. Apply the grid
    // limit before scaling so dense rows retain their size differences.
    for (const a of groups) {
      const cap = Math.min(a.limit, full ? 0.052 : 0.15);
      a.r = a.loc ? cap * Math.sqrt(0.16 + 0.84 * a.loc / maxClass)
        : Math.min(a.defaultRadius, a.limit, maxClass ? cap * 0.5 : Infinity);
      for (const m of a.ms)
        m.dotRadius = (full ? 3.5 : 6) * (m.loc ? Math.sqrt(0.12 + 0.88 * m.loc / maxMethod) : 0.45);
    }
  }

  function position(model, full) {
    const { groups, routes } = model;
    const { cells, columns, levels } = callGrid(model);
    const sections = [true, false]
      .map((custom) =>
        clusterClasses(
          groups.filter((a) => a.zcode === custom),
          custom,
          routes,
        ),
      )
      .filter((side) => side.groups.length);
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
      a.defaultRadius = full
        ? (0.036 + Math.min(0.024, 0.006 * Math.sqrt(a.ms.length))) * 0.81
        : (0.091 + Math.sqrt(a.ms.length) * 0.023) * 0.86;
      distribute(a, j);
    });
    // Start head-on so cluster depth cannot reverse the reading order.
    // Rotation reveals the original interaction planes along Z.
    const dx = 1.85 / Math.max(1, columns - 1), dy = 1.47 / Math.max(1, levels - 1);
    for (const a of groups) {
      const { col, row } = cells.get(a);
      a.x = dx * (col - (columns - 1) / 2);
      a.y = dy * (row - (levels - 1) / 2);
      a.z = a.zone && planes.length > 1 ? 1.45 * (a.plane / (planes.length - 1) - 0.5) : 0;
      a.limit = Math.min(dx, dy) * 0.41;
    }
    sizeByLoc(groups, full);
    return sections;
  }
  // Rank dispatchers by distinct destinations. Repeated calls to one
  // service, recursive calls and inbound traffic cannot win the ranking.
  function boardCore(model) {
    const candidates = new Map(), adjacent = new Map();
    function link(a, b) {
      if (!adjacent.has(a)) adjacent.set(a, new Set());
      adjacent.get(a).add(b);
    }
    for (const { u, v } of model.routes.values()) {
      if (u === v) continue;
      link(u, v);
      link(v, u);
      if (!candidates.has(u)) candidates.set(u, { method: u, services: new Set(), targets: new Set() });
      const item = candidates.get(u);
      item.targets.add(v);
      if (u.group !== v.group) item.services.add(v.group);
    }
    const ranked = [...candidates.values()].filter(c => c.targets.size >= 2);
    ranked.sort((a, b) => Number(b.method.group.zcode) - Number(a.method.group.zcode) ||
      b.services.size - a.services.size || b.targets.size - a.targets.size ||
      a.method.group.d - b.method.group.d || a.method.group.first - b.method.group.first);
    const core = ranked[0];
    if (!core) return null;

    // Walk real method edges in both directions. A chip takes the nearest
    // distance of its methods. Disconnected components have no distance.
    const queue = [core.method], distance = new Map([[core.method, 0]]);
    core.rings = new Map();
    for (let i = 0; i < queue.length; i++) {
      const m = queue[i], depth = distance.get(m);
      if (!core.rings.has(m.group)) core.rings.set(m.group, depth);
      for (const next of adjacent.get(m)) {
        if (distance.has(next)) continue;
        distance.set(next, depth + 1);
        queue.push(next);
      }
    }
    return core;
  }

  // Fill a single grid from the centre out. Sparse logical rings share
  // physical space, so a chain no longer adds a border per call.
  function placeRings(chips, core, aspect, sharedLevel, gap, pitch) {
    const rings = new Map();
    for (const c of chips) {
      c.ring = core.rings.get(c.group) ?? Infinity;
      if (!rings.has(c.ring)) rings.set(c.ring, []);
      rings.get(c.ring).push(c);
    }
    const center = rings.get(0)[0];
    const priority = c => c.level === sharedLevel ? 2 : c.group.d < center.group.d ? 0 : 1;
    const layers = [...rings].sort(([a], [b]) => a - b).map(([, items]) =>
      items.sort((a, b) => priority(a) - priority(b) || a.group.first - b.group.first || a.id - b.id));
    const area = chips.reduce((sum, c) => sum + c.h + gap, 0);
    const target = Math.sqrt(area * aspect / pitch);
    const odd = n => 2 * Math.floor(n / 2) + 1;
    const min = chips.length > 3 ? 3 : 1;
    const max = Math.max(min, odd(Math.ceil(chips.length / min)));
    const clamp = n => Math.min(max, Math.max(min, odd(n)));
    // Try a bounded set of widths. Score real row heights, including the
    // routing channels, rather than assuming uniformly sized chips.
    const widths = new Set([clamp(target - 2), clamp(target), clamp(target + 2), clamp(target * 1.5)]);
    let best;
    for (const columns of widths) {
      const rows = odd(Math.ceil(chips.length / columns));
      const mid = (rows - 1) / 2, half = (columns - 1) / 2;
      const slots = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const d = ((row - mid) / rows) ** 2 + ((col - half) / columns) ** 2;
          slots.push({ row, col, d });
        }
      }
      slots.sort((a, b) => a.d - b.d || b.row - a.row || b.col - a.col);
      const heights = Array(rows).fill(0), layout = [];
      let start = 0;
      for (const layer of layers) {
        const cells = slots.slice(start, start + layer.length);
        cells.sort((a, b) => a.row - b.row || a.col - b.col);
        layer.forEach((c, i) => {
          const { row, col } = cells[i];
          heights[row] = Math.max(heights[row], c.h);
          layout.push({ c, row, col });
        });
        start += layer.length;
      }
      const span = list => list.reduce((sum, h) => sum + (h ? h + gap : 0), 0);
      const above = span(heights.slice(0, mid)), below = span(heights.slice(mid + 1));
      const height = 2 * Math.max(above, below) + heights[mid] + gap;
      const score = Math.max(columns * pitch / aspect, height);
      if (!best || score < best.score || (score === best.score && columns * height < best.columns * best.height))
        best = { columns, heights, layout, height, score, pad: Math.max(0, below - above) };
    }
    for (const { c, row, col } of best.layout) Object.assign(c, { row, col });
    return best;
  }

  // The board never moves a chip during playback or changes the 3D layout.
  function boardLayout(model, width = 1200, height = 720) {
    const chip = 248, pitch = chip + 62, gap = 44;
    const { cells, sharedLevel } = callGrid(model);
    const core = boardCore(model);
    // Keep the original discovery order for playback and Constellations.
    const rank = { PUBLIC: 0, PROTECTED: 1, PRIVATE: 2 };
    const chips = model.groups.map((group, i) => ({
      methods: group.ms.slice().sort((a, b) => (rank[a.access] ?? 3) - (rank[b.access] ?? 3)),
      group, h: 42 + 21 * group.ms.length, id: i + 1, level: cells.get(group).row,
    }));
    const aspect = (width || 1200) / (height || 720);
    let columns, heights, total = 0, pad = 0;
    if (core) {
      ({ columns, heights, height: total, pad } = placeRings(chips, core, aspect, sharedLevel, gap, pitch));
    } else {
      // No branching routine: pack consecutive entries without inventing a core.
      columns = Math.max(1, Math.min(chips.length, Math.round(Math.sqrt(chips.length * aspect * 130 / pitch))));
      heights = Array(Math.ceil(chips.length / columns)).fill(0);
      chips.slice().sort((a, b) => a.level - b.level || a.group.first - b.group.first)
        .forEach((c, i) => {
          c.row = Math.floor(i / columns);
          c.col = i % columns;
          heights[c.row] = Math.max(heights[c.row], c.h);
        });
    }
    const tops = [];
    for (const h of heights) {
      tops.push(pad + gap / 2);
      if (h) pad += h + gap;
    }
    if (!core) total = pad;
    for (const c of chips) {
      c.x = 31 + c.col * pitch;
      c.y = tops[c.row] + (heights[c.row] - c.h) / 2;
    }
    const rows = new Map();
    for (const c of chips) c.methods.forEach((m, i) => rows.set(m, { chip: c, offset: 44 + 21 * i }));
    const wires = new Map();
    function contacts(r) {
      if (wires.has(r)) return wires.get(r);
      const a = rows.get(r.u),
        b = rows.get(r.v),
        left = a.chip.x,
        right = b.chip.x;
      const inner = a.chip === b.chip;
      const x = left + (inner ? chip - 55 : right < left ? -6 : chip + 6);
      const y = a.chip.y + a.offset;
      const u = right + (inner ? chip - 55 : left < right ? -6 : chip + 6);
      const v = b.chip.y + b.offset;
      // Cross columns in the horizontal channel above the lower chip.
      const points = [[inner && r.u !== r.v ? x - 54 : x, y]];
      if (!inner) {
        const offset = 10 + (r.id % 4) * 4;
        const exit = x + (right < left ? -offset : offset);
        const entry = u + (left < right ? -offset : offset);
        if (a.chip.row === b.chip.row && Math.abs(a.chip.col - b.chip.col) === 1) {
          const mid = (x + u) / 2;
          points.push([mid, y], [mid, v]);
        } else {
          points.push([exit, y]);
          if (left !== right) {
            const lower = a.chip.row < b.chip.row ? b.chip : a.chip;
            const track = tops[lower.row] - gap / 2 + ((r.id % 5) - 2) * 4;
            points.push([exit, track], [entry, track]);
          }
          points.push([entry, v]);
        }
      }
      points.push([u, v]);
      let length = 0;
      const path = points.map(([px, py], i) => {
        if (i) length += Math.hypot(px - points[i-1][0], py - points[i-1][1]);
        return { x: px, y: py, distance: length };
      });
      const wire = { x, y, u, v, inner, path, length };
      wires.set(r, wire);
      return wire;
    }
    return { chips, rows, contacts, chip, core, width: columns * pitch, height: total || gap };
  }

  // Trace a fraction of the wire by distance, keeping pulse speed constant
  // around corners. Base tracks and live highlights use identical geometry.
  function traceWire(ctx, wire, start = 0, end = 1) {
    const { path, length } = wire;
    let point = path[0], started = false;
    ctx.beginPath();
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], span = b.distance - a.distance;
      if (!span || b.distance < start * length) continue;
      const at = t => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
      if (!started) {
        const from = at(Math.max(0, (start * length - a.distance) / span));
        ctx.moveTo(from.x, from.y);
        started = true;
      }
      point = at(Math.min(1, (end * length - a.distance) / span));
      ctx.lineTo(point.x, point.y);
      if (b.distance >= end * length) break;
    }
    ctx.stroke();
    return point;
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

  // The labels that fit without covering an earlier one. Largest groups come first.
  function clearLabels(labels) {
    const placed = [];
    for (const label of labels.slice().sort((a, b) => b.weight - a.weight || a.order - b.order))
      if (!placed.some((other) => overlaps(label, other))) placed.push(label);
    return placed;
  }
  function overlaps(a, b) {
    return Math.abs(a.x - b.x) * 2 < a.w + b.w + 6 && Math.abs(a.y - b.y) < 20;
  }
  // Constellations drawn by the graphics card, under the canvas that keeps labels, marks and the pointer. mount()
  // still places every sphere, dot and pulse in pixels; without WebGL its own 2D drawing stays.
  // One stage per window: a recording that grows mounts the view again, and a browser has few WebGL contexts.
  const stages = new WeakMap();
  function stageFor(viewport, THREE) {
    if (!THREE || !viewport.prepend) return null;
    if (!stages.has(viewport)) {
      let stage = null;
      try { stage = webglStage(viewport, THREE); }
      catch (error) { console.warn("Constellations stay in 2D:", error.message || error); }
      stages.set(viewport, stage);
    }
    return stages.get(viewport);
  }
  function webglStage(viewport, THREE) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    viewport.prepend(canvas);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1), scene = new THREE.Scene();
    const shared = { lt: { value: 0 }, size: { value: new THREE.Vector2(1, 1) }, turn: { value: new THREE.Vector2() }, px: { value: 1 } };
    // Light on a dark theme becomes ink on a light one.
    const FIN = `uniform float lt;vec4 fin(vec3 e,float a){if(lt<.5)return vec4(e,a);float m=max(e.r,max(e.g,e.b));vec3 h=m>0.?e/m:vec3(1.);
      float s=1.-min(h.r,min(h.g,h.b)),c=1.-exp(-m*2.2);vec3 ink=mix(vec3(.16,.22,.3),pow(h,vec3(1.4))*.6,smoothstep(.05,.35,s));a*=.6;return vec4(ink*c+vec3(a*(1.-c)),c+a*(1.-c));}
      vec3 view(vec3 v,vec2 t){float c=cos(t.x),s=sin(t.x),k=cos(t.y),p=sin(t.y);return vec3(c*v.x-s*p*v.y+s*k*v.z,k*v.y+p*v.z,-s*v.x-c*p*v.y+c*k*v.z);}`;
    const over = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const material = (vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial(Object.assign({}, over, { uniforms: shared, vertexShader, fragmentShader: FIN + fragmentShader }, extra));
    const put = (geometry, mat, order) => { const m = new THREE.Mesh(geometry, mat); m.frustumCulled = false; m.renderOrder = order; geometry.boundingSphere = new THREE.Sphere(); scene.add(m); return m; };

    put(new THREE.PlaneGeometry(2, 2), material("varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", `uniform vec2 size,turn;varying vec2 u;
      float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
      float stars(vec3 d,float k){vec3 p=d*k,i=floor(p);float h=h1(i);vec3 c=i+.5+.6*(vec3(h1(i+3.1),h1(i+5.7),h1(i+9.2))-.5);float r=length(p-c);return step(.965,h)*exp(-r*r*260.)*(h-.96)*60.;}
      void main(){vec2 q=(u-.5)*vec2(size.x/size.y,-1.);vec3 d=normalize(view(normalize(vec3(q,-1.35)),turn*.55));float a=fbm(d*2.1+4.),b=fbm(d*4.3+a*2.),w=smoothstep(.40,.8,a*.6+b*.5);
        if(lt>.5){gl_FragColor=vec4(mix(vec3(.93,.965,1.),mix(vec3(.74,.85,.97),vec3(.80,.94,.93),b),w*.55),1.);return;}
        vec3 c=vec3(.004,.007,.018)+mix(vec3(.012,.04,.12),vec3(.02,.15,.17),b)*w*.8+vec3(.18,.07,.03)*smoothstep(.7,0.,length(d-normalize(vec3(-.8,.3,-.6))))*b*.6;
        c+=vec3(.75,.88,1.)*(stars(d,26.)+stars(d.zxy,41.)*.6);gl_FragColor=vec4(c,1.);}`, { blending: THREE.NoBlending }), 0);

    // One draw call, back to front: spheres (kind 0), routine dots (1) and arrival rings (2).
    const quad = new THREE.InstancedBufferGeometry(), dynamicQuad = new THREE.InstancedBufferGeometry();
    for (const g of [quad, dynamicQuad]) { g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); }
    const quads = material(`attribute vec4 a,b;attribute vec2 e;uniform vec2 size;varying vec2 q;varying vec4 col;varying vec3 k;varying float row;void main(){row=e.y;float m=a.w<.5?1.4:1.;q=position.xy*m;col=b;k=vec3(a.w,e.x,a.z);
        gl_Position=vec4((a.xy+q*a.z)/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);}`, `uniform vec2 turn;uniform float px;uniform sampler2D names;varying vec2 q;varying vec4 col;varying vec3 k;varying float row;
      // The longitude jumps by a turn behind the sphere: the smaller of two derivatives has no jump there.
      float ln(float x,float f){return f>.35?0.:smoothstep(f*1.5,0.,abs(fract(x-.5)-.5));}
      float turns(vec3 o){return atan(o.x,o.z)/6.2831853;}
      float grid(vec3 o){float l=turns(o),f=min(fwidth(l),fwidth(fract(l)))*24.,a=asin(clamp(o.y,-1.,1.))*3.8197186+.5;return max(ln(l*24.,f)*smoothstep(1.,.93,abs(o.y)),ln(a,fwidth(a)));}
      void main(){float r=length(q);vec3 c=col.rgb;
        if(k.x>1.5&&k.x<2.5){float w=1.6/k.z,d=abs(r-.9);gl_FragColor=fin(c*2.2*smoothstep(w*1.5,w*.3,d)+c*.5*exp(-d*d*60.)*step(r,1.),0.)*col.a;return;}
        if(k.x>.5&&k.x<1.5){float g=max(0.,1.-r);vec3 e=c*(pow(g,3.)*1.3+smoothstep(.42,.30,r)*1.1)+vec3(1.)*smoothstep(.20,.10,r)*1.4;
          if(lt>.5){float m=smoothstep(.42,.34,r),i=smoothstep(.20,.12,r);gl_FragColor=vec4(mix(pow(c,vec3(1.3))*.75,vec3(1.),i)*m,m)*col.a+fin(c*pow(g,3.)*.35,0.)*(1.-m)*col.a;return;}gl_FragColor=vec4(e,0.)*col.a;return;}
        bool front=k.x>2.5;float pix=px/k.z;if(r>1.){if(front)discard;float g=exp(-(r-1.)*16.)*.09*smoothstep(1.4,1.1,r);gl_FragColor=fin(c*g*(lt>.5?.6:1.),0.)*col.a;return;}
        // kind 0 is the whole sphere, or its far half where plates hang inside; kind 3 is the near half over them
        float z=sqrt(max(0.,1.-r*r)),f=pow(1.-z,2.3),fine=smoothstep(12.,40.,k.z),edge=smoothstep(1.,1.-1.5*pix,r);bool whole=k.y<1.5;vec3 e=vec3(0.);float a=0.;
        if(!front){e+=c*grid(view(vec3(q,-z),turn))*.10*fine+vec3(.004,.011,.02);a=lt>.5?.45:.34;
          float member=k.y-2.*step(1.5,k.y),p=sin(turn.y),h=cos(turn.y);if(member>.5&&abs(p)>.015){float t=-h*q.y/p,d=sqrt(q.x*q.x+q.y*q.y+t*t);e+=c*(smoothstep(1.,.985,d)*.05+smoothstep(.03,.0,abs(d-.985))*.30);}}
        if(front||whole){vec3 o=view(vec3(q,z),turn);e+=c*grid(o)*(.10+.35*f)*fine+mix(c,vec3(.6,.95,1.),.35)*f*.62+mix(c,vec3(.85,1.,1.),.6)*pow(1.-z,8.)*.55+c*pow(1.-z,1.3)*.07;a+=.30*f;
          // long lights bent along the glass
          float w=q.x/max(.15,sqrt(max(0.,1.-q.y*q.y))),tall=smoothstep(.80,.25,abs(q.y));e+=vec3(.7,.9,1.)*(smoothstep(.035,.0,abs(w-.66))*.30+smoothstep(.16,.0,abs(w+.60))*.07+smoothstep(.02,.0,abs(w+.52))*.16)*tall*(lt>.5?.12:1.);
          if(row>.5){float l=turns(o);vec2 u=vec2((l-floor(l*2.+.5)/2.)/.46+.5,(asin(clamp(o.y,-1.,1.))/3.14159265-.262)/.041+.5);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)e+=mix(c,vec3(.85,1.,1.),.6)*textureLod(names,vec2(u.x,1.-(row-1.+u.y)/32.),0.).a*.62*smoothstep(45.,90.,k.z);}}
        gl_FragColor=fin(e*edge,a*edge)*col.a;}`);
    // Plates of the routines in the spheres that are large enough, each with its source from one shared sheet.
    const CELLS = { x: 8, y: 6, w: 512, h: 341 }, sheetCanvas = document.createElement("canvas"), nameCanvas = document.createElement("canvas");
    sheetCanvas.width = CELLS.x * CELLS.w; sheetCanvas.height = CELLS.y * CELLS.h; nameCanvas.width = 1024; nameCanvas.height = 2048;
    const sheetTexture = new THREE.CanvasTexture(sheetCanvas), nameTexture = new THREE.CanvasTexture(nameCanvas), cells = new Map(), rows = new Map();
    sheetTexture.colorSpace = THREE.SRGBColorSpace; sheetTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); shared.sheet = { value: sheetTexture }; shared.names = { value: nameTexture };
    const plateMaterial = material("attribute vec4 c;attribute vec4 e;uniform vec2 size;varying vec4 col;varying vec4 k;void main(){col=c;k=e;gl_Position=vec4(position.xy/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);}", `uniform sampler2D sheet;varying vec4 col;varying vec4 k;
      void main(){vec2 u=k.xy,q=(u-.5)*vec2(1.5,1.);vec2 e=abs(q)-vec2(.75,.5)+.045;float d=length(max(e,0.))+min(max(e.x,e.y),0.)-.045,aa=fwidth(d),m=smoothstep(aa,-aa,d);if(m<=0.)discard;
        vec2 cell=vec2(mod(k.z,8.),floor(k.z/8.));vec4 t=texture2D(sheet,vec2((cell.x+u.x)/8.,1.-(cell.y+u.y)/6.));vec3 c=col.rgb*k.w;
        vec3 g=c*(exp(-abs(d+.006)*150.)*1.0+exp(-abs(d+.03)*110.)*.28+exp(d*16.)*.10+.012)+vec3(.004,.01,.017);float st=q.x*.88+q.y*.48;g+=vec3(.5,.8,1.)*.02*smoothstep(-.1,.05,st)*smoothstep(.45,.3,st)*(1.-lt);
        vec4 o=fin(g,.62);if(lt<.5)o.rgb+=t.rgb*t.a*mix(.6,1.05,min(k.w,1.));else{float x=pow(t.a,.7);o=vec4(t.rgb*x+o.rgb*(1.-x),x+o.a*(1.-x));}gl_FragColor=o*m*col.a;}`);
    const plates = put(new THREE.BufferGeometry(), plateMaterial, 2.4), dynamicFront = new THREE.InstancedBufferGeometry(); dynamicFront.setAttribute("position", quad.getAttribute("position").clone()); dynamicFront.setIndex([0, 1, 2, 0, 2, 3]);
    const nearGlass = put(dynamicFront, quads, 2.7);
    /* The cell of a routine on the sheet; the ones not wanted now make room. paint(g, w, h) draws it. */
    function cellsFor(wanted, paint) {
      const keep = new Set(wanted), free = []; let dirty = false; for (const [m, c] of [...cells]) if (!keep.has(m) && cells.size + wanted.length > CELLS.x * CELLS.y) { cells.delete(m); }
      const used = new Set(cells.values()); for (let c = 0; c < CELLS.x * CELLS.y; c++) if (!used.has(c)) free.push(c);
      const g = sheetCanvas.getContext("2d"); for (const m of wanted) { if (cells.has(m) || !free.length) continue; const c = free.shift(), x = (c % CELLS.x) * CELLS.w, y = Math.floor(c / CELLS.x) * CELLS.h; cells.set(m, c); g.save(); g.beginPath(); g.rect(x, y, CELLS.w, CELLS.h); g.clip(); g.clearRect(x, y, CELLS.w, CELLS.h); g.translate(x, y); paint(g, m, CELLS.w, CELLS.h); g.restore(); dirty = true; }
      if (dirty) sheetTexture.needsUpdate = true; return cells;
    }
    function rowFor(name) {
      if (rows.has(name)) return rows.get(name); if (rows.size >= 32) rows.clear(); const n = rows.size, g = nameCanvas.getContext("2d"); g.clearRect(0, n * 64, 1024, 64); let size = 54; do g.font = "600 " + size + "px Consolas,monospace"; while (g.measureText(name).width > 1000 && (size -= 3) > 18); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(name, 512, n * 64 + 34); rows.set(name, n + 1); nameTexture.needsUpdate = true; return n + 1;
    }
    function setPlates(items) {
      const P = [], C = [], E = [], I = []; items.forEach(({ corners, col, alpha, cell, light }, n) => { corners.forEach(([x, y], j) => { P.push(x, y, 0); C.push(col[0], col[1], col[2], alpha); E.push(j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0, cell, light); }); I.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3); });
      const g = plates.geometry; fill(g, "position", P, 3); fill(g, "c", C, 4); fill(g, "e", E, 4); g.setIndex(I); plates.visible = !!I.length;
    }
    const still = put(quad, quads, 2), moving = put(dynamicQuad, quads, 4);
    const lineMaterial = material("attribute vec4 c;attribute vec2 e;uniform vec2 size;varying vec4 col;varying vec2 k;void main(){col=c;k=e;gl_Position=vec4(position.xy/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);}",
      "varying vec4 col;varying vec2 k;void main(){float a=abs(k.x),g=exp(-a*a*5.)*(1.-a*a);float core=smoothstep(k.y+.12,k.y,a);gl_FragColor=fin((col.rgb*g*.45+mix(col.rgb,vec3(1.),step(.5,k.y)*.0)*core)*col.a,0.);}");
    const lines = put(new THREE.BufferGeometry(), lineMaterial, 1), trails = put(new THREE.BufferGeometry(), lineMaterial, 3);
    const buffers = new Map();
    function fill(geometry, name, data, item, instanced) {
      const id = geometry.uuid + name; let b = buffers.get(id);
      if (!b || b.array.length < data.length) {
        const array = new Float32Array(Math.max(256, Math.ceil(data.length * 1.5)));
        b = instanced ? new THREE.InstancedBufferAttribute(array, item) : new THREE.BufferAttribute(array, item); b.setUsage(THREE.DynamicDrawUsage);
        geometry.dispose(); geometry.setAttribute(name, b); buffers.set(id, b);
      }
      b.array.set(data); b.needsUpdate = true;
    }
    function setQuads(mesh, items) {
      const A = [], B = [], E = []; for (const i of items) { A.push(i.x, i.y, i.r, i.kind); B.push(i.col[0], i.col[1], i.col[2], i.alpha ?? 1); E.push(i.flag || 0, i.row || 0); }
      const g = mesh.geometry; fill(g, "a", A, 4, true); fill(g, "b", B, 4, true); fill(g, "e", E, 2, true); g.instanceCount = items.length; mesh.visible = !!items.length;
    }
    // A ribbon: points [x, y], colour and strength from tail to head, width in pixels with its glow.
    function setLines(mesh, items) {
      const P = [], C = [], E = [], I = []; let v = 0;
      for (const { points, col, from, to, width, glow = 5 } of items) {
        if (points.some((p) => !Number.isFinite(p[0] + p[1]))) continue;
        const n = points.length, half = width / 2 + glow; if (n < 2) continue;
        for (let i = 0; i < n; i++) {
          const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)]; let x = b[0] - a[0], y = b[1] - a[1]; const l = Math.hypot(x, y) || 1; x /= l; y /= l;
          const k = from + (to - from) * i / (n - 1); for (const s of [-1, 1]) { P.push(points[i][0] - y * half * s, points[i][1] + x * half * s, 0); C.push(col[0], col[1], col[2], k); E.push(s, width / 2 / half); }
          if (i) I.push(v - 2, v - 1, v, v, v - 1, v + 1); v += 2;
        }
      }
      const g = mesh.geometry; fill(g, "position", P, 3); fill(g, "c", C, 4); fill(g, "e", E, 2); mesh.visible = !!I.length;
      let x = buffers.get(g.uuid + "index"); if (!x || x.array.length < I.length) { x = new THREE.BufferAttribute(new Uint32Array(Math.max(256, Math.ceil(I.length * 1.5))), 1); x.setUsage(THREE.DynamicDrawUsage); buffers.set(g.uuid + "index", x); g.setIndex(x); }
      x.array.set(I); x.needsUpdate = true; g.setDrawRange(0, I.length);
    }
    const RT = (o) => new THREE.WebGLRenderTarget(4, 4, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, o)), beauty = RT(), glow = [3, 9].map((k) => ({ k, a: RT(), b: RT() }));
    const flat = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); sheet.frustumCulled = false; flat.add(sheet);
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "varying vec2 u;" + fragmentShader }), blit = (m, t) => { sheet.material = m; renderer.setRenderTarget(t); renderer.render(flat, camera); };
    const blur = pass("uniform sampler2D a;uniform vec2 d;uniform float th;void main(){vec3 s=vec3(0.);float k=0.;for(int i=-7;i<=7;i++){float g=exp(-float(i*i)/18.);s+=max(min(texture2D(a,u+d*float(i)).rgb,vec3(8.))-th,0.)*g;k+=g;}gl_FragColor=vec4(s/k,1.);}", { a: { value: null }, d: { value: new THREE.Vector2() }, th: { value: 0 } });
    const film = pass("uniform float lt;uniform sampler2D a,b0,b1;vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}void main(){vec3 c=texture2D(a,u).rgb;if(lt>.5){gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);return;}vec2 q=u-.5;c+=texture2D(b0,u).rgb*.35+texture2D(b1,u).rgb*.45;c=pow(aces(c*(1.-dot(q,q)*.6)*1.1),vec3(1./2.2));gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)*.012,1.);}", { lt: shared.lt, a: { value: beauty.texture }, b0: { value: glow[0].b.texture }, b1: { value: glow[1].b.texture } });
    const colours = new Map(), probe = new THREE.Color();
    let lost = false; canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; }); canvas.addEventListener("webglcontextrestored", () => { lost = false; });
    return {
      canvas, setQuads: (items) => setQuads(still, items), setMoving: (items) => setQuads(moving, items), setFront: (items) => setQuads(nearGlass, items), setPlates, cellsFor, rowFor,
      forget() { cells.clear(); rows.clear(); }, setLines: (items) => setLines(lines, items), setTrails: (items) => setLines(trails, items),
      colour(hex) { if (!colours.has(hex)) { probe.set(hex); colours.set(hex, [probe.r, probe.g, probe.b]); } return colours.get(hex); },
      show(on) { canvas.style.display = on ? "" : "none"; },
      resize(w, h, ratio) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); shared.size.value.set(w, h); shared.px.value = 1 / ratio; const W = Math.max(1, w * ratio | 0), H = Math.max(1, h * ratio | 0); beauty.setSize(W, H); glow.forEach((g) => { g.a.setSize(Math.max(1, W / g.k | 0), Math.max(1, H / g.k | 0)); g.b.setSize(Math.max(1, W / g.k | 0), Math.max(1, H / g.k | 0)); }); },
      render(yaw, pitch, dark) {
        if (lost) return; shared.lt.value = dark ? 0 : 1; shared.turn.value.set(yaw, pitch); renderer.setRenderTarget(beauty); renderer.render(scene, camera);
        if (dark) { let from = beauty.texture; glow.forEach((g, i) => { const U = blur.uniforms; U.a.value = from; U.th.value = i ? 0 : 0.45; U.d.value.set(1 / g.a.width, 0); blit(blur, g.a); U.a.value = g.a.texture; U.th.value = 0; U.d.value.set(0, 1 / g.a.height); blit(blur, g.b); from = g.b.texture; }); }
        blit(film, null);
      },
    };
  }
  function mount(pane, model, full, replay, at, describeStep = (step) => "Step " + step, { THREE = null, enter = null, source = null } = {}) {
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
    const stage = stageFor(viewport, THREE), eye = { x: 0, y: 0, z: 0, zoom: 1 };
    let entering = null;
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
      neighbors,
      selectedRoutes,
      center,
      drag,
      g = overlay,
      cacheKey = "",
      lastDraw = "",
      dark = true;
    let zoom = 1,
      yaw = 0,
      pitch = 0,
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
        : model.staticAnalysis
          ? "Static · No direct calls in this selection. Check the path or enable SAP standard."
          : groups.length
          ? "No direct calls in this selection"
          : "No visible calls. Analyze flow path in Breakpoints or record a run.";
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
        // Inside a glass sphere the way is short: slow enough to be followed by eye.
        dur: Math.max(flightDuration(dist, +rate.value), stage && e.u.group === e.v.group ? 620 : 0),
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
      neighbors = set && new Set(set);
      selectedRoutes = set && new Set();
      if (set) for (const e of seq) {
        neighbors.add(e.u.group);
        neighbors.add(e.v.group);
        selectedRoutes.add(e.r);
      }
      toggle($("Bridge"), bridge);
      legend.querySelectorAll("button").forEach((b) => toggle(b, b.impulseSet === set));
      sync(step - 1);
      if (resume && seq.length) togglePlayback();
      invalidate();
    }
    function reset() {
      entering = null;
      panX = panY = 0;
      bzoom = 1;
      center = null;
      zoom = 1;
      yaw = 0;
      pitch = 0;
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
      const moving = approach(interval ? dt : 16);
      draw();
      if (playing || spinning || moving) schedule();
    }
    // The view glides to a focused sphere on the graphics card; the 2D drawing jumps, as each of its frames is dear.
    function approach(dt) {
      const to = { x: center?.x || 0, y: center?.y || 0, z: center?.z || 0, zoom }, k = stage ? 1 - Math.exp(-dt * 0.009) : 1;
      let far = false;
      for (const key of ["x", "y", "z", "zoom"]) {
        const gap = to[key] - eye[key], done = k === 1 || Math.abs(gap) < 0.002 * (key === "zoom" ? eye.zoom : 1);
        eye[key] = done ? to[key] : eye[key] + gap * k;
        far ||= !done;
      }
      if (entering && eye.zoom > entering.at) { const { group, method } = entering; entering = null; center = null; zoom = eye.zoom = 1; choose(null); pause(); enter(group.first - 1, method); return false; }
      return far;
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
    // On the graphics card warm light belongs to the call, as in 3D: custom classes are turquoise, SAP classes blue.
    const glassTones = { true: { true: ["#5fe3d3", "#5ad2f0", "#6fe0a8", "#7fd6c0"], false: ["#7aa7ff", "#a694ff", "#6f8dfa", "#c09bff"] }, false: { true: ["#007f7a", "#00718f", "#1b7d4b", "#2a6f68"], false: ["#2456ae", "#5243a7", "#3651c2", "#7040ac"] } };
    function hue(a) {
      if (stage) { const tones = glassTones[dark][!!a.zcode]; return tones[a.zone ? (a.zone - 1) % tones.length : 0]; }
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
        return c.methods[row] || c.group;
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
      cv.setAttribute(
        "aria-label",
        active ? "Group chips and direct calls" : "Constellations of classes and method calls",
      );
      spinning = false;
      toggle($("Rotate"), false);
      tip.hidden = true;
      hover = null;
      drag = null;
      if (stage) stage.show(!active);
      setBackdrop();
      if (board && !geometry) geometry = boardLayout(model, W, H);
      if (board) boardHelp();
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
        // Let the editor background of the viewport show through.
        base.clearRect(0, 0, baseLayer.width, baseLayer.height);
        transform(base);
        base.fillStyle = dark ? "#94a3b840" : "#64748b38";
        if (bk >= 0.3) {
          for (let x = 10; x < width; x += 16)
            for (let y = 10; y < height; y += 16) base.fillRect(x, y, 1.5, 1.5);
        }
        if (links.checked) {
          base.strokeStyle = dark ? "#94a3b87a" : "#627e9b75";
          base.lineWidth = 1 / bk;
          for (const r of selectedRoutes || routes.values()) {
            const p = contacts(r);
            if (p.inner) continue;
            traceWire(base, p);
          }
        }
        for (const c of chips) {
          const { group: a, x, y, h } = c;
          if (x * bk + bx > W || (x + chip) * bk + bx < 0 || y * bk + by > H || (y + h) * bk + by < 0)
            continue;
          const muted = neighbors && !neighbors.has(a);
          const main = geometry.core?.method.group === a;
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
          if (main) {
            base.strokeStyle = dark ? "#5affdc" : "#007563";
            base.lineWidth = 2.5;
            base.strokeRect(x - 3, y - 3, chip + 6, h + 6);
          }
          base.textAlign = "left";
          base.font = "bold 17px monospace";
          base.fillText(a.label, x + 10, y + 20, chip - 60);
          base.textAlign = "right";
          base.font = "12px monospace";
          base.fillStyle = dark ? "#94abae" : "#344f69";
          base.fillText(main ? "CORE" : c.ring === Infinity ? "—" : c.ring ? "R" + c.ring : "D" + a.d, x + chip - 8, y + 20);
          c.methods.forEach((m, i) => {
            const yy = y + rows.get(m).offset;
            if (m === geometry.core?.method) {
              base.fillStyle = dark ? "#5affdc38" : "#00756322";
              base.fillRect(x + 2, yy - 10, chip - 4, 20);
            } else if (!dark && m.bse) {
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
            base.font = m === geometry.core?.method ? "bold 16px monospace" : "16px monospace";
            base.fillStyle = !dark && m.bse ? "#98243d" : ink;
            base.textAlign = "left";
            base.fillText(short(m), x + 23, yy + 5, chip - 68);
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
          wire = contacts(r),
          { x, y, inner } = wire,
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
        let point = wire.path[0];
        if (r.u === r.v) {
          c.beginPath();
          c.lineWidth = 2;
          c.arc(x, y, 4 + 5 * Math.sin(t * Math.PI), 0, 7);
          c.stroke();
        } else {
          c.lineWidth = 1.2 / bk;
          traceWire(c, wire);
          c.lineWidth = 3 / bk;
          point = traceWire(c, wire, Math.max(0, t - 0.35), t);
        }
        c.beginPath();
        const { x: px, y: py } = point,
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
      const changed = W !== cv.clientWidth || H !== cv.clientHeight;
      W = cv.clientWidth;
      H = cv.clientHeight;
      if (!W || !H) return;
      if (changed) {
        geometry = board ? boardLayout(model, W, H) : null;
        if (board) boardHelp();
        panX = panY = 0;
        bzoom = 1;
      }
      scale = Math.min(devicePixelRatio, full ? 1.4 : 1.75);
      for (let layer of [baseLayer, cv]) {
        layer.width = W * scale;
        layer.height = H * scale;
        layer.getContext("2d").setTransform(scale, 0, 0, scale, 0, 0);
      }
      if (stage) stage.resize(W, H, scale);
      cacheKey = lastDraw = "";
      if (!raf) approach(0);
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
      if (a.membrane) {
        // Project the equatorial plane with the same tilt as the method positions.
        g.beginPath();
        g.ellipse(x, y, r, Math.abs(Math.sin(pitch)) * r, 0, 0, Math.PI * 2);
        g.fillStyle = dark ? "#acf0ff36" : "#368cbe30";
        g.fill();
        g.strokeStyle = dark ? "#d7f8ffd0" : "#34698999";
        g.lineWidth = 1;
        g.stroke();
      }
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
        const d = v.dotRadius * 3 * Math.sqrt(zoom);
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
      if (u.group === v.group) {
        const a = u.group;
        if (t === 0 || t === 1) return t ? [v.X, v.Y] : [x, y];
        if (u === v) {
          // A loop tangent at the method, with its centre towards the sphere centre.
          const angle = Math.atan2(y - a.Y, x - a.X), r = a.radius * 0.25;
          const turn = angle + t * Math.PI * 2;
          return [x + r * (Math.cos(turn) - Math.cos(angle)), y + r * (Math.sin(turn) - Math.sin(angle))];
        }
        // All three Bezier points lie in the projected disk, even after rotation.
        const b = 2 * t * (1 - t);
        return [x + t * dx + b * (a.X - x - dx / 2 - dy * 0.18),
                y + t * dy + b * (a.Y - y - dy / 2 + dx * 0.18)];
      }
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
      const internal = e.u.group === e.v.group;
      if (internal) {
        // Contain the glow, arrival ring and lightning jitter as well.
        const a = e.u.group;
        g.save();
        g.beginPath();
        g.arc(a.X, a.Y, a.radius, 0, Math.PI * 2);
        g.clip();
      }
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
      if (internal) g.restore();
    }
    /* A routine on its plate: the name and the first lines of its source, coloured as little as the size allows. */
    function paintPlate(g, m, w, h) {
      const block = source?.(m), lines = block ? block.lines : [], used = lines.filter((l) => l.trim()), indent = used.length ? Math.min(8, ...used.map((l) => l.length - l.trimStart().length)) : 0;
      g.textBaseline = "middle"; g.fillStyle = dark ? "#ffffff" : "#17344e"; let size = 30; do g.font = "600 " + size + "px Consolas,monospace"; while (g.measureText(m.m).width > w - 130 && (size -= 2) > 14); g.fillText(m.m, 22, 30, w - 130);
      g.font = "15px Consolas,monospace"; g.fillStyle = dark ? "#a9c6d6" : "#50687c"; g.textAlign = "right"; g.fillText(m.kind === "METHOD" ? (m.access && m.access !== "UNKNOWN" ? m.access : "") : m.kind, w - 20, 31); g.textAlign = "left"; g.fillRect(20, 52, w - 40, 1);
      const rows = 17, step = (h - 70) / rows; g.font = "12.5px Consolas,monospace"; const cw = g.measureText("0000000000").width / 10, tint = dark ? { word: "#7cc4ff", text: "#a6e3a1", note: "#86aa97", plain: "#dfeaf2" } : { word: "#0451a5", text: "#107c10", note: "#5f6f5f", plain: "#2b3a48" };
      if (!block) { g.fillStyle = tint.note; g.fillText("Source not read", 22, 76); return; }
      lines.slice(0, rows).forEach((line, i) => {
        const y = 66 + (i + 0.5) * step, text = line.slice(indent, indent + 64), re = /(^\*.*$|".*$)|('[^']*'|`[^`]*`|\|[^|]*\|)|(\b[A-Z][A-Z-]+\b)|([^\s"'`|]+|["'`|])/g; let t;
        g.fillStyle = dark ? "#6f8a9b" : "#8495a3"; const n = block.numbers ? block.numbers[i] : block.first + i; g.textAlign = "right"; g.fillText(n || "", 46, y); g.textAlign = "left";
        while ((t = re.exec(text))) { g.fillStyle = t[1] ? tint.note : t[2] ? tint.text : t[3] ? tint.word : tint.plain; g.fillText(t[0], 56 + t.index * cw, y); }
      });
    }
    /* Rows of plates inside a sphere of up to 24 routines, public ones on top, bent round its middle. More keep their
       places on the visibility hemispheres. */
    function shelve(a) {
      const n = a.ms.length;
      if (a.shelved === n + a.ms.map((m) => m.access).join()) return;
      a.shelved = n + a.ms.map((m) => m.access).join();
      if (n > 24) { a.plateWidth = 1.22 / Math.sqrt(n); for (const m of a.ms) m.inner = null; return; }
      const rank = { PUBLIC: 0, PROTECTED: 1, PRIVATE: 2 }, list = a.ms.slice().sort((x, y) => (rank[x.access] ?? 3) - (rank[y.access] ?? 3)), rows = Math.max(1, Math.round(Math.sqrt(n * 0.8))), cols = Math.ceil(n / rows);
      const w = Math.min(0.62, 1.52 / (cols * 1.12), 1.95 / (rows * 1.3)), h = w / 1.5;
      a.plateWidth = w;
      list.forEach((m, i) => { const row = Math.floor(i / cols), count = row === rows - 1 || (row + 1) * cols > n ? n - row * cols : cols, x = ((i % cols) - (count - 1) / 2) * w * 1.12, y = (row - (rows - 1) / 2) * h * 1.3 - 0.06; m.inner = [x, y, 0.42 * Math.sqrt(Math.max(0, 1 - x * x)) - 0.2]; });
    }
    const curve = (e, from, to, jitter = 0, seed = 0) => Array.from({ length: 25 }, (_, i) => {
      const [x, y] = point(e, from + ((to - from) * i) / 24), r = i && i < 24 ? jitter : 0;
      return [x + Math.sin(seed + i * 74.3) * r, y + Math.sin(i * 15.4 + seed * 7) * r];
    });
    /* What drawBall and stroke draw in 2D, handed to the graphics card: links below, then each sphere between its far and near dots. */
    function stageScene(e) {
      const links3d = [], items = [];
      // Many links share the light of a few, so the spheres stay the brightest thing on the map.
      const calm = Math.min(1, Math.sqrt(12 / Math.max(1, routes.size)));
      if (links.checked)
        for (const r of routes.values()) {
          if (!r.u.group.visible && !r.v.group.visible) continue;
          const bright = selected && (r.u.group === selected || r.v.group === selected);
          if (full && !bright && r.u.group !== e.u.group && r.v.group !== e.v.group) continue;
          const col = stage.colour(bright ? (dark ? "#8bd6ff" : "#146890") : dark ? "#6fa8e8" : "#40658b"), k = bright ? (dark ? 0.4 : 0.7) : dark ? 0.16 * calm : 0.45 * Math.max(0.5, calm);
          links3d.push({ points: curve(r, 0, 1), col, from: k, to: k, width: bright ? 1.8 : 1, glow: 3 });
        }
      const plates = [], front = [], large = groups.filter((a) => a.visible && a.radius > 62).sort((a, b) => b.radius - a.radius), named = large.slice(0, 32);
      const wanted = large.flatMap((a) => a.ms).slice(0, 48), cells = stage.cellsFor(wanted, paintPlate);
      for (const a of groups) for (const v of a.ms) v.plate = null;
      for (const a of groups.slice().sort((a, b) => a.D - b.D)) {
        if (!a.visible) continue;
        const alpha = highlight && !highlight.has(a) ? 0.18 : 1, held = large.includes(a) && a.ms.some((v) => cells.has(v)), col = stage.colour(hue(a)), row = named.includes(a) ? stage.rowFor(a.c) : 0;
        const dots = a.ms.filter((v) => !cells.has(v) || !held).map((v) => ({ near: v.D >= a.D, x: v.X, y: v.Y, r: v.dotRadius * 2.4 * Math.sqrt(eye.zoom), kind: 1, col: stage.colour(methodColor(v)), alpha: alpha * (v.D < a.D ? 0.5 : 1) }));
        items.push(...dots.filter((d) => !d.near), { x: a.X, y: a.Y, r: a.radius, kind: 0, col, alpha, flag: (a.membrane ? 1 : 0) + (held ? 2 : 0), row: held ? 0 : row }, ...dots.filter((d) => d.near));
        if (!held) continue;
        front.push({ x: a.X, y: a.Y, r: a.radius, kind: 3, col, alpha, row });
        const width = a.plateWidth * a.radius;
        for (const v of a.ms.filter((v) => cells.has(v)).sort((x, y) => x.D - y.D)) {
          // Turned towards the middle of the sphere, never so far that the text is lost.
          const x = (v.X - a.X) / a.radius, y = (v.Y - a.Y) / a.radius, near = 1 + (v.D - a.D) * 0.12 / Math.max(0.05, a.r), ay = -x * 0.75, ax = y * 0.6, w = width * near / 2, h = w / 1.5;
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([cx, cy]) => { const X = cx * w * Math.cos(ay), z0 = -cx * w * Math.sin(ay), Y = cy * h * Math.cos(ax) - z0 * Math.sin(ax) * 0.5, z = cy * h * Math.sin(ax) + z0, k = 1 / Math.max(0.5, 1 - z / (a.radius * 2.6)); return [v.X + X * k, v.Y + Y * k]; });
          v.plate = { w: w * Math.cos(ay), h };
          plates.push({ corners, col: stage.colour(v === e.u || v === e.v ? (dark ? "#ff9b3d" : "#b45600") : methodColor(v)), alpha, cell: cells.get(v), light: v === e.u || v === e.v ? 1.5 : v.D < a.D ? 0.6 : 0.85 });
        }
      }
      stage.setPlates(plates);
      stage.setFront(front);
      stage.setLines(links3d);
      stage.setQuads(items);
    }
    function stagePulses(list, staticView) {
      const trails = [], heads = [];
      for (const p of list) {
        const { e, age, dur, id } = p;
        // A call that leaves the window is still seen leaving it.
        if (!e.u.group.visible && !e.v.group.visible) continue;
        const t = staticView ? 0.68 : Math.min(1, age / dur), fade = staticView ? 1 : Math.min(1, Math.max(0, 1 - (age - dur) / 220));
        const col = stage.colour(e.u === e.v ? recursionColor() : e.u.group.zcode !== e.v.group.zcode ? (dark ? "#ff78b0" : "#be1468") : flash ? (dark ? "#bcadff" : "#6b35c3") : dark ? "#ff9f38" : "#b45600");
        // The light grows with the sphere it runs in, so it is as clear in a sphere that fills the window.
        const big = Math.max(1, Math.min(3, Math.sqrt(Math.min(e.u.group.radius, e.v.group.radius) / 45)));
        if (flash) {
          const seed = id + Math.floor(age / 65), end = Math.min(1, t * 2.7);
          trails.push({ points: curve(e, 0, end, 7 * big, seed), col, from: 1.8 * fade, to: 1.8 * fade, width: 3 * big, glow: 9 * big }, { points: curve(e, 0, end, 7 * big, seed), col: [1, 1, 1], from: 1.6 * fade, to: 1.6 * fade, width: 1.3 * big, glow: 2 });
        } else {
          const [x, y] = point(e, t), wide = (p.farCall ? 3.4 : 2.6) * big, start = Math.max(0, t - 0.7);
          trails.push({ points: curve(e, 0, 1), col, from: 0.45 * fade, to: 0.45 * fade, width: 1.2 * big, glow: 3 * big }, { points: curve(e, start, t), col, from: 0.02, to: 3.2 * fade, width: wide, glow: wide * 3.2 },
            { points: curve(e, Math.max(0, t - 0.25), t), col: [1, 0.92, 0.75], from: 0.02, to: 2.6 * fade, width: wide * 0.45, glow: wide * 0.6 });
          heads.push({ x, y, r: 21 * big, kind: 1, col, alpha: fade });
        }
        if (staticView || t === 1) heads.push({ x: e.v.X, y: e.v.Y, r: ((7 + (staticView ? t : Math.min(1, (age - dur) / 220)) * 9) * big) / 0.9, kind: 2, col, alpha: fade });
      }
      stage.setTrails(trails);
      stage.setMoving(heads);
    }
    function captionBox(text, x, y, font = 12) {
      g.font = "600 " + font + "px Consolas,monospace";
      const w = g.measureText(text).width + 10;
      return { x: Math.max(w / 2 + 1, Math.min(W - w / 2 - 1, x)), y, w };
    }
    function caption(text, atX, y, col, font = 12) {
      const { x, w } = captionBox(text, atX, y, font);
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
          eye.zoom,
          eye.x, eye.y, eye.z,
          links.checked,
          selected?.c,
          stage ? e.u.k + "-" + e.v.k : full && links.checked && seq.length ? e.u.group.c + "-" + e.v.group.c : "",
        ].join("/");
      let scene = [key, hover?.k || hover?.c, ticks, flash, playing, rate.value].join("/");
      if (!playing && lastDraw === scene) return;
      lastDraw = scene;
      if (cacheKey !== key) {
        g = base;
        g.clearRect(0, 0, W, H);
        R = Math.max(1, Math.min((W - 110) / 2.16, (H - 118) / 1.87)) * eye.zoom * 0.86;
        let scaleX = Math.max(1, Math.min(2, (W - 125) / ((R / eye.zoom) * 2.05)));
        for (let a of groups) {
          let x = (a.x - eye.x) * scaleX,
            y = a.y - eye.y,
            z = a.z - eye.z;
          Object.assign(a, project(x, y, z));
          // Nearer spheres are larger on the graphics card; a sphere and its dots share one scale, so dots stay on it.
          const near = stage ? 1 / Math.max(0.35, 1 - a.D * 0.24) : 1;
          a.X = W / 2 + (a.X - W / 2) * near;
          a.Y = H / 2 + (a.Y - H / 2) * near;
          const size = a.r * (stage ? 1.4 : 1);
          a.radius = R * size * near;
          a.visible = a.X >= -a.radius && a.X <= W + a.radius && a.Y >= -a.radius && a.Y <= H + a.radius;
          if (stage) shelve(a);
          for (let v of a.ms) {
            let [i, j, k] = v.inner || v.vec;
            // Inside the glass, not on it: a routine is a plate as soon as its sphere is large enough.
            const deep = v.inner ? size : stage ? size * 0.64 : size, p = project(i * deep, j * deep, k * deep);
            v.X = a.X + (p.X - W / 2) * near;
            v.Y = a.Y + (p.Y - H / 2) * near;
            v.D = a.D + p.D;
          }
        }
        if (stage) stageScene(e);
        else if (links.checked)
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
        for (let a of stage ? [] : groups.slice().sort((a, b) => a.D - b.D))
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
      if (stage) stagePulses(seq.length && !playing ? [pulses.at(-1) || { e, age: 0, dur: 1, id: 1 }] : [...pulses.filter((p) => !p.thinned && !p.farCall), ...pulses.filter((p) => !p.thinned && p.farCall)], seq.length && !playing);
      else if (seq.length && !playing) pulse(pulses.at(-1) || { e, age: 0, dur: 1, id: 1 }, true);
      else {
        for (let p of pulses) if (!p.thinned && !p.farCall) pulse(p, false);
        for (let p of pulses) if (!p.thinned && p.farCall) pulse(p, false);
      }
      g.globalCompositeOperation = "source-over";
      // The current call, the selection and the sphere under the pointer always
      // have their label. The others show only where they cover no other label,
      // and fade under one of those.
      const pointed = hover?.group || hover, font = W > 950 ? 13 : 11;
      const named = new Set([selected, e.u.group, e.v.group, pointed]);
      const labels = groups
        .filter((a) => a.visible && a.X >= 0 && a.X <= W && a.Y >= 0 && a.Y <= H)
        .map((a) => ({ a, order: a.first, weight: a.ms.length, ...captionBox(a.label, a.X, a.Y + a.radius + 16, font) }));
      const front = labels.filter((label) => named.has(label.a))
        .sort((a, b) => (a.a === pointed) - (b.a === pointed));
      const rest = full && eye.zoom < 3 ? [] : clearLabels(labels).filter((label) => !named.has(label.a));
      const callLabels = seq.length && (!playing || +rate.value <= 4 || center)
        ? [...new Set([e.u, e.v])].filter((v) => !v.plate && v.X > 0 && v.X < W && v.Y > 0 && v.Y < H) : [];
      const over = [...front, ...callLabels.map((v) => captionBox(short(v), v.X, v.Y - 15))];
      for (const label of [...rest, ...front]) {
        const a = label.a;
        g.globalAlpha = named.has(a) ? 1 : over.some((other) => overlaps(label, other)) ? 0.2 : 0.75;
        caption(
          a.label,
          a.X,
          label.y,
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
          font,
        );
      }
      g.globalAlpha = 1;
      {
        g.font = "12px Segoe UI";
        g.textAlign = "left";
        g.fillStyle = stage ? glassTones[dark].true[0] : dark ? "#ffc77a" : "#974400";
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
      for (const v of callLabels) caption(short(v), v.X, v.Y - 15, dark ? "#fff3bb" : "#754000");
      if (stage) stage.render(yaw, pitch, dark);
    }
    function hit(e) {
      if (board) return boardHit(e);
      let a = null,
        d = Infinity;
      for (let m of methods.values()) {
        let dist = Math.hypot(m.X - e.offsetX, m.Y - e.offsetY);
        if (m.plate && m.group.visible) {
          // The plate in front wins where two overlap.
          if (Math.abs(m.X - e.offsetX) < m.plate.w && Math.abs(m.Y - e.offsetY) < m.plate.h && (!a?.plate || m.D > a.D)) { a = m; d = 0; }
          continue;
        }
        if (m.group.visible && dist < Math.min(full ? 5 : stage ? 7 : 10, m.group.radius * 0.62) && dist < d) {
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
          if (!board) tip.textContent += hover.loc
            ? " · " + hover.loc + " LOC" + (!hover.k && hover.measured < hover.ms.length
              ? " (" + hover.measured + "/" + hover.ms.length + " measured)" : "")
            : " · LOC unavailable";
          tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, e.offsetX + 14)) + "px";
          tip.style.top = Math.max(0, e.offsetY - tip.offsetHeight - 10) + "px";
        }
      }
      schedule();
    });
    listen(cv, "pointerup", (e) => {
      if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) {
        const v = hit(e);
        if (stage && enter && !board && v?.k) {
          drag = null;
          goInside(v.group, v);
          return;
        }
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
    const focusZoom = (group) => Math.max(1.2, (Math.min(W, H) * 0.4) / ((R / eye.zoom) * group.r * 1.4));
    /* The view flies through the shell and the 3D view takes over, at the routine if one was chosen. */
    function goInside(group, method = null) {
      if (entering) return;
      const from = Math.max(eye.zoom, focusZoom(group));
      center = group;
      zoom = from * 4.5;
      entering = { group, method, at: from * 2.6 };
      tip.hidden = true;
      hover = null;
      schedule();
    }
    listen(cv, "dblclick", (e) => {
      if (entering) return;
      const v = hit(e);
      if (board) {
        if (v) boardFocus(v);
        return;
      }
      const group = v?.group || v;
      // A second double-click goes into the sphere: the view flies up to its shell and the 3D view takes over inside.
      if (group && stage && enter && group === center) {
        goInside(group);
        return;
      }
      center = group;
      zoom = !center ? 1 : stage ? focusZoom(center) : full ? 5 : 2.8;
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
        zoom = Math.max(0.35, Math.min(stage ? 90 : 9, zoom * Math.exp(-e.deltaY * 0.0015)));
        schedule();
      },
      { passive: false },
    );
    function boardHelp() {
      const core = geometry?.core;
      $("Help").textContent = core
        ? "Core · " + core.method.k + " · " + core.targets.size + " call targets · " +
          core.services.size + " external groups · R1 direct · R2 two calls away · Click to filter"
        : "D = stack depth · Click a chip or routine to filter · Double-click to focus";
    }
    function setBackdrop() {
      if (!board)
        $("Help").textContent =
          "Size · LOC   |   Green · Public   Blue · Private   Amber · Protected   Grey · Unknown   |   Drag to rotate · Scroll to zoom · Double-click to focus" + (stage && enter ? " · Click a routine to go inside" : "");

      for (const [button, group] of swatches)
        button.style.setProperty("--impulse-hue", board && !dark ? chipGlass(group)[0] : hue(group));
      if (board) boardHelp();
      cv.style.background = board || stage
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
      if (stage) stage.forget();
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
              .filter((a) => a.ms.some((m) => m.access === "UNKNOWN" || (m.kind === "METHOD" && !m.loc)))
              .map((a) => a.c.split("/LCL_")[0])
              .filter((n) => /^(?:\/\w+\/)?[A-Z][A-Z0-9_]{0,29}$/i.test(n)),
          ),
        ];
      },
      updateAccess(sources) {
        access(model, sources);
        groups.forEach(distribute);
        sizeByLoc(groups, full);
        if (geometry) geometry = boardLayout(model, W, H);
        invalidate();
      },
      /* The sources read since the view was built. */
      sourcesRead() { if (stage) { stage.forget(); invalidate(); } },
      boardMode,
      currentStep: () => seq[index] ? seq[index].s - 1 : null,
      sync,
      pause,
      dispose() {
        pause();
        handlers.abort();
        resizeObserver.disconnect();
        theme.disconnect();

        entering = null;
        tip.hidden = true;
        legend.replaceChildren();
      },
    };
  }
  const api = { access, build, clearLabels, position, boardLayout, mount, advance, flightDuration, launchPulse };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.vertexImpulse = api;
})(typeof window === "undefined" ? globalThis : window);
