"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  access,
  build,
  position,
  boardLayout,
  advance,
  flightDuration,
  launchPulse,
} = require("../../org.vertex.abap.ui/resources/vertex-impulse.js");
const frame = (program, unit) => ({ program, unit, unitType: "METHOD" });
const customer = (name) => /^[ZY]/.test(name);
const row = (...stack) => ({ stack });
const a = frame("ZCL_DEMO", "RUN"),
  b = frame("ZCL_DEMO_PARSE", "PARSE");
const c = frame("CL_SAP", "SHOW"),
  d = frame("CL_SAP_DISPLAY", "DRAW");

test("Impulse counts entries by stack prefix and replays original steps", () => {
  const tl = [
    row(a),
    row(b, a),
    row({ ...b, line: 2 }, a),
    row(b, b, a),
    row(b, a),
    row(c, b, a),
    row(d, c, b, a),
  ];
  const model = build(tl, true, null, customer);
  const sections = position(model, true);
  assert.deepEqual(
    model.events.map((e) => e.s),
    [2, 4, 6, 7],
  );
  assert.equal(model.events[1].u, model.events[1].v);
  assert.equal(model.events[1].v.n, 2);
  assert.equal(model.events[2].d, 3);
  assert.deepEqual(
    sections.map((s) => s.groups.length),
    [2, 2],
  );
  assert.equal(model.groups[1].label, "PARSE");
  assert.notEqual(model.groups[0].col, model.groups[2].col);
  assert.ok(model.groups.every((v) => Number.isFinite(v.x + v.y + v.z)));
});
test("Impulse leaves gaps at hidden SAP frames and unsupported screen frames", () => {
  const model = build(
    [row(b, c, a), row(b, { program: "ZDEMO", unit: "100", unitType: "PAI SCREEN" }, a)],
    false,
    null,
    customer,
  );
  assert.equal(model.events.length, 0);
  assert.equal(model.groups.length, 2);
  assert.equal(model.groups[1].d, 3);
  assert.equal(model.groups[1].ms[0].n, 2);
});
test("Impulse links methods, functions, forms and screen modules at their recorded steps", () => {
  const fn = { program: "SAPLZPAY", unitType: "FUNCTION", unit: "Z_PAY" };
  const form = { program: "SAPLZPAY", unitType: "FORM", unit: "SAVE" };
  const pai = { program: "SAPLZPAY", unitType: "MODULE (PAI)", unit: "SAVE" };
  const pbo = { ...pai, unitType: "MODULE (PBO)" };
  const model = build([row(a), row(fn,a), row(form,fn,a), row(pai,form,fn,a),
    row({ ...pai, line: 12 },form,fn,a), row(pbo,form,fn,a), row(b,pbo,form,fn,a)],
    false, null, name => /^(SAPL)?Z/.test(name));
  assert.deepEqual(model.groups.map(g => g.c), ["ZCL_DEMO","FG ZPAY","PROG SAPLZPAY","ZCL_DEMO_PARSE"]);
  assert.deepEqual(model.events.map(e => [e.s,e.u.m,e.v.m]), [
    [2,"RUN","FUNCTION Z_PAY"], [3,"FUNCTION Z_PAY","FORM SAVE"],
    [4,"FORM SAVE","PAI SAVE"], [6,"FORM SAVE","PBO SAVE"], [7,"PBO SAVE","PARSE"]]);
  access(model, []);
  assert.equal(model.groups[1].ms[0].access, undefined);
  assert.equal(boardLayout(model).rows.size, 6);
});
test("Impulse separates local classes with identically named methods", () => {
  const local = (line) => ({
    program: "ZCL_POOL".padEnd(30, "=") + "CP",
    include: "ZCL_POOL===CCIMP",
    line,
    unit: "CREATE",
  });
  const model = build(
    [row(local(2), local(1))],
    false,
    () => ["CLASS lcl_one IMPLEMENTATION.", "class lcl_two implementation."],
    customer,
  );
  assert.deepEqual(
    model.groups.map((a) => a.c),
    ["ZCL_POOL/LCL_ONE", "ZCL_POOL/LCL_TWO"],
  );
  assert.equal(model.events.length, 1);
});
test("Impulse handles empty recordings, a single class, and SAP-only calls", () => {
  assert.deepEqual(position(build([], false, null, customer), false), []);
  const model = build([row(a)], false, null, customer);
  position(model, false);
  assert.ok(Number.isFinite(model.groups[0].x + model.groups[0].y + model.groups[0].z));
  const sap = build([row(d, c)], true, null, customer);
  assert.deepEqual(
    position(sap, true).map((section) => section.custom),
    [false],
  );
});
test("Flow groups the three call views on both debugger hosts", () => {
  const read = (name) => fs.readFileSync(path.resolve(__dirname, "../..", name), "utf8");
  for (const file of ["vscode/pages/visual-debug.html", "org.vertex.abap.ui/assistant/visual-debug.html"]) {
    const html = read(file);
    assert.doesNotMatch(html, /data-pane="impulsepane"/);
    assert.match(html, /data-pane="spacepane"[^>]*>Flow</);
    assert.match(html, /aria-label="Flow view".*>Calls<.*>Constellations<.*>Board</);
    assert.match(html, /sdeAsset\("impulse"\)/);
    assert.match(html, /vertexImpulse\.mount/);
  }
  for (const file of [
    "vscode/extension.js",
    "org.vertex.abap.ui/src/org/vertex/abap/ui/DebugMonitorView.java",
    "vscode/package.js",
  ])
    assert.match(read(file), /vertex-impulse\.js/);
});

test("Board keeps internal contacts on the chip and recursion on one row", () => {
  const other = frame("ZCL_DEMO", "CHECK");
  const model = build([row(a), row(other, a), row(other, other, a), row(b, a)], false, null, customer);
  position(model, false);
  const before = model.groups.map((v) => [v.x, v.y, v.z]);
  const board = boardLayout(model);
  const [local, recursive, external] = model.events.map((e) => board.contacts(e.r));
  const origin = board.rows.get(model.events[0].u).chip;
  assert.equal(local.inner, true);
  assert.ok(local.x > origin.x && local.x < origin.x + board.chip);
  assert.equal(local.x, local.u);
  assert.notEqual(local.y, local.v);
  assert.equal(recursive.x, recursive.u);
  assert.equal(recursive.y, recursive.v);
  assert.equal(external.inner, false);
  assert.ok(external.v > external.y, "a deeper call moves down");
  assert.deepEqual(
    model.groups.map((v) => [v.x, v.y, v.z]),
    before,
  );
});

test("Board places every method inside its chip at large recording sizes", () => {
  const model = build(
    Array.from({ length: 207 }, (_, i) => row(frame("CL_" + i, "RUN"), a)),
    true,
    null,
    customer,
  );
  const board = boardLayout(model);
  assert.equal(board.chips.length, 208);
  assert.equal(board.rows.size, model.methods.size);
  for (const c of board.chips) {
    assert.ok(c.x >= 0 && c.x + board.chip <= board.width);
    assert.ok(c.y >= 0 && c.y + c.h <= board.height);
    for (const m of c.group.ms) assert.ok(board.rows.get(m).offset < c.h);
  }
  assert.ok(Number.isFinite(boardLayout(build([], false, null, customer)).height));
});

test("Playback matches pilot launch ages and carries leftover milliseconds", () => {
  const ages = [];
  let phase = advance(0, 7, 80, (age) => ages.push(age));
  phase = advance(phase, 50, 80, (age) => ages.push(age));
  assert.deepEqual(ages, [44.5, 32, 19.5, 0]);
  assert.equal(phase, 7);
  for (const rate of [1, 4, 10, 30, 80]) {
    assert.ok(flightDuration(1.6, rate) > flightDuration(0, rate));
  }
  assert.equal(flightDuration(1.6, 80), 1204);
  assert.equal(flightDuration(0, 10), 330);
});
test("Pulses on a busy route only move forward and stay visible until they arrive", () => {
  const route = {},
    dur = 1000;
  for (const farCall of [true, false])
    for (const rate of [10, 30, 80]) {
      let pulses = [],
        elapsed = 0,
        before = new Map();
      for (let now = 0; now < 4000; now += 16) {
        for (const p of pulses) p.age += 16;
        pulses = pulses.filter((p) => p.age < dur + 220);
        elapsed = advance(elapsed, 16, rate, (age) => launchPulse(pulses, { e: { r: route }, age, dur, farCall }));
        const shown = new Map(pulses.filter((p) => !p.thinned).map((p) => [p, p.age]));
        for (const [p, age] of before) {
          if (shown.has(p)) assert.ok(shown.get(p) > age);
          else assert.ok(age + 16 >= dur + 220);
        }
        assert.ok(shown.size <= (farCall ? 9 : 5) * 1.22 + 1);
        before = shown;
      }
      assert.ok(before.size > 1);
    }
  const pulses = [];
  launchPulse(pulses, { e: { r: {} }, age: 0, dur, farCall: false });
  launchPulse(pulses, { e: { r: {} }, age: 0, dur, farCall: false });
  assert.ok(pulses.every((p) => !p.thinned));
});
test("Timeline steps keep pulses moving and Board composites its chip layer", () => {
  const controls = {},
    points = [],
    tracks = [],
    rings = [],
    ringColors = [],
    whiteDots = [],
    copies = [],
    noop = () => {};
  let next, base, pathPoints;
  const ctx = new Proxy(
    {
      beginPath() { pathPoints = []; },
      lineTo(x, y) { pathPoints.push([x, y]); },
      stroke() { if (pathPoints?.length > 1) tracks.push(...pathPoints); },
      arc(x, y, r) {
        if (r === 3.5) points.push([x, y]);
        if (ctx.fillStyle === "white") whiteDots.push([x, y]);
        if (r >= 7 && r <= 16) {
          rings.push([x, y, r]);
          ringColors.push(ctx.strokeStyle);
        }
      },
      drawImage(img) {
        copies.push(img);
      },
      measureText: () => ({ width: 24 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: (_, color) => assert.equal(typeof color, "string") }),
    },
    { get: (o, k) => o[k] ?? noop },
  );
  function element() {
    return {
      style: { setProperty: noop },
      classList: { toggle: noop, contains: () => false },
      getContext: () => ctx,
      clientWidth: 1200,
      clientHeight: 600,
      value: "10",
      isConnected: true,
      addEventListener(type, fn) {
        this[type] = fn;
      },
      setAttribute: noop,
      removeAttribute: noop,
      append: noop,
      replaceChildren(child) { this.child = child; },
    };
  }
  class Observer {
    observe() {}
    disconnect() {}
  }
  const env = {
    window: {},
    AbortController,
    devicePixelRatio: 1,
    ResizeObserver: Observer,
    MutationObserver: Observer,
    getComputedStyle: () => ({ backgroundColor: "rgb(255, 255, 255)" }),
    document: {
      ...element(),
      createTextNode: element,
      createElement(tag) {
        const el = element();
        if (tag === "canvas") base ??= el;
        return el;
      },
    },
    requestAnimationFrame(fn) {
      next = fn;
      return 1;
    },
    cancelAnimationFrame: noop,
  };
  require("node:vm").runInNewContext(
    fs.readFileSync(path.resolve(__dirname, "../../org.vertex.abap.ui/resources/vertex-impulse.js"), "utf8"),
    env,
  );
  const pane = {
    querySelector(id) {
      return (controls[id] ??= element());
    },
  };
  const model = build([row(a), row(b, a), row(b, a), row(b, a)], false, null, customer);
  const view = env.window.vertexImpulse.mount(pane, model, false, noop, 0, (step) => `Recorded ${step} · slider 1/3`);
  assert.match(controls["#impulseStatus"].child.data, /^Recorded 2 · slider 1\/3/);
  assert.match(controls["#impulseCanvas"].style.background, /#e2eefb/);
  points.length = rings.length = 0;
  for (let step = 1; step <= 3; step++) {
    view.sync(step, true);
    next(100 + step * 60);
  }
  assert.equal(points.length, 3);
  assert.notDeepEqual(points[0], points[1]);
  assert.notDeepEqual(points[1], points[2]);
  const ringsAtTarget = () => {
    const { X, Y } = model.events[0].v;
    return rings.filter(([x, y]) => x === X && y === Y).length;
  };
  assert.equal(ringsAtTarget(), 0, "no ring while the pulse is in flight");
  for (let now = 360; now < 2200 && !ringsAtTarget(); now += 60) next(now);
  assert.ok(ringsAtTarget(), "the ring appears on arrival");
  assert.deepEqual(points.at(-1), [model.events[0].v.X, model.events[0].v.Y]);
  copies.length = 0;
  view.boardMode(true);
  assert.equal(view.currentStep(), 1);
  next(2300);
  assert.ok(copies.includes(base));
  view.sync(3, false);
  assert.equal(controls["#impulsePlay"].disabled, false);
  view.dispose();
  for (const [stops, recursive] of [
    [[row(a), row(a, a)], true],
    [[row(a), row(b, a)], false],
  ]) {
    ringColors.length = 0;
    const preview = env.window.vertexImpulse.mount(pane, build(stops, false, null, customer), false, noop, 1);
    preview.sync(1, false);
    next(2400);
    assert.ok(ringColors.length);
    assert.equal(ringColors.includes("#7e26aa"), recursive);
    preview.dispose();
  }
  for (const target of [a, frame("ZCL_DEMO", "OTHER")]) {
    const local = build([row(a), row(target, a)], false, null, customer);
    const ball = local.groups[0];
    const session = env.window.vertexImpulse.mount(pane, local, false, noop, 1);
    session.sync(1);
    tracks.length = 0;
    next(2450);
    assert.ok(tracks.length >= 20);
    for (const [x, y] of tracks)
      assert.ok(Math.hypot(x - ball.X, y - ball.Y) <= ball.radius + 1e-6);
    session.dispose();
  }
  const busy = build(Array.from({ length: 12 }, (_, i) => (i % 2 ? row(b, a) : row(a))), false, null, customer);
  const boardView = env.window.vertexImpulse.mount(pane, busy, false, noop, 0);
  boardView.boardMode(true);
  boardView.sync(1, true);
  boardView.sync(11, true);
  whiteDots.length = 0;
  next(2500);
  assert.equal(busy.events.length, 6);
  assert.equal(whiteDots.length, 1, "Board thins simultaneous pulses on one route");
  boardView.dispose();
});

test("Board marks only methods matching a BSE source line, even inside an existing call", () => {
  const model = build([row(a), row({ ...a, include: "ZINC", line: 7 }), row(b, a)], true, null, customer, {
    "ZINC:7": {},
  });
  assert.equal(model.groups[0].bse, true);
  assert.equal(model.groups[0].ms[0].bse, true);
  assert.ok(!model.groups[1].bse);
});

test("Sphere visibility follows ABAP declarations including chained and interface methods", () => {
  const model = build(
    ["A", "B", "C", "IF_TEST~D", "E"].map((n) => row(frame("ZCL_TEST", n))),
    false,
    null,
    customer,
  );
  access(model, [
    "CLASS zcl_test DEFINITION. PUBLIC SECTION. METHODS: a, b. PROTECTED SECTION. INTERFACES if_test. PRIVATE SECTION. CLASS-METHODS c. ENDCLASS.",
  ]);
  position(model, false);
  const ms = model.groups[0].ms;
  assert.deepEqual(
    ms.map((m) => m.access),
    ["PUBLIC", "PUBLIC", "PRIVATE", "PROTECTED", "UNKNOWN"],
  );
  assert.equal(model.groups[0].membrane, true);
  assert.ok(ms[0].vec[1] < 0 && ms[2].vec[1] > 0 && ms[4].vec[1] !== 0);
});

test("Saved class lookup accepts packed and expanded frames",()=>{
const {recordedClasses}=require("../tools-window");
const pool={program:"ZCL_ACE_WINDOW".padEnd(30,"=")+"CP"};
for(const record of [{stackFrames:[pool]},{timeline:[{stack:[pool]}]}]){
assert.deepEqual([...recordedClasses(record)],["ZCL_ACE_WINDOW"]);
}
});

test("Static Impulse and Calls share bounded call sites without a recording", () => {
  const { staticCalls, callSpace } = require("../../org.vertex.abap.ui/resources/vertex-flow-graph");
  const entry = "ZVERTEX_DEBUG_LAB→START-OF-SELECTION", run = "ZCL_CALC_FACADE→RUN", add = "ZCL_CALC_LOG→ADD";
  const statement = (scope, line) => ({ scope, line, aceLine: line, name: scope.split("→")[0], source: scope,
    text: "WRITE result.", type: scope === entry ? "PROG" : "CLAS", included: scope === add });
  const rows = [statement(entry, 11), statement(entry, 16), statement(entry, 17), statement(run, 30), statement(run, 31), statement(add, 42)];
  const sites = [ [1, run], [2, "ZOTHER→LATER"], [3, add], [4, add] ].map(([index, target]) =>
    ({ name: rows[index].name, line: rows[index].line, callees: [target] }));
  const steps = staticCalls({name: rows[0].name, point: {line: 11}, rows, sites, stopAt: {name: rows[0].name, line: 17}});
  const model = build(steps, false, null, customer);
  assert.deepEqual(model.events.map(e => [e.u.m, e.v.m, steps[e.s - 1].site.line]),
    [["START-OF-SELECTION", "RUN", 16], ["RUN", "ADD", 30], ["RUN", "ADD", 31]]);
  assert.equal(model.events[2].v.bse, true);
  assert.equal(model.events[1].r.n, 2);
  assert.equal(model.groups.length, 3);
  const calls = callSpace(steps, name => name);
  assert.equal(calls.nodes.length, 3);
  assert.deepEqual(calls.nodes[2].visits, [2, 3]);
  assert.deepEqual(calls.paths[3].path.map(node => node.unit), ["START-OF-SELECTION", "RUN", "ADD"]);
});

test("Spheres preserve stack order while Board centers the dispatcher and routes around chips", () => {
  const root = frame("ZROOT", "RUN"), facade = frame("ZMAIN", "RUN"), provider = frame("ZPROVIDER", "GET");
  const common = frame("ZSHARED", "ADD"), fuel = frame("ZFUEL", "APPLY"), tax = frame("ZTAX", "APPLY");
  const model = build([
    row(root), row(facade, root), row(provider, facade, root), row(common, provider, facade, root),
    row(fuel, facade, root), row(common, fuel, facade, root), row(tax, facade, root), row(common, tax, facade, root),
    row(frame("ZEND", "FINISH"), root)
  ], false, null, customer);
  position(model, false);
  const board = boardLayout(model);
  assert.equal(board.core.method.group.c, "ZMAIN");
  const center = board.rows.get(board.core.method).chip;
  assert.equal(center.x + board.chip / 2, board.width / 2);
  assert.equal(center.y + center.h / 2, board.height / 2);
  const chips = Object.fromEntries(board.chips.map(c => [c.group.c, c]));
  assert.equal(chips.ZROOT.ring, 1);
  assert.equal(chips.ZSHARED.ring, 2);
  assert.ok(chips.ZSHARED.x > center.x && chips.ZSHARED.y > center.y);
  {
    const byName = Object.fromEntries(model.groups.map(item => [item.c, item]));
    const {ZROOT, ZMAIN, ZPROVIDER, ZSHARED, ZFUEL, ZTAX, ZEND} = byName;
    assert.ok(ZROOT.y < ZMAIN.y && ZMAIN.y < ZPROVIDER.y);
    assert.equal(ZMAIN.y, ZEND.y);
    assert.equal(ZPROVIDER.y, ZFUEL.y);
    assert.equal(ZFUEL.y, ZTAX.y);
    assert.ok(ZPROVIDER.x < ZFUEL.x && ZFUEL.x < ZTAX.x && ZTAX.x <= ZEND.x);
    assert.ok(ZSHARED.y > ZTAX.y && ZSHARED.x > ZEND.x);
  }
  for (const route of model.routes.values()) {
    const {path} = board.contacts(route);
    for (let i = 1; i < path.length; i++) {
      const p = path[i-1], q = path[i];
      assert.ok(p.x === q.x || p.y === q.y);
      for (const c of board.chips) {
        assert.ok(Math.max(p.x, q.x) <= c.x || Math.min(p.x, q.x) >= c.x + board.chip ||
          Math.max(p.y, q.y) <= c.y || Math.min(p.y, q.y) >= c.y + c.h);
      }
    }
  }
});

test("Board ranks distinct targets, ignores recursion and keeps the shortest ring for shared services", () => {
  const run = frame("ZCORE", "RUN"), log = frame("ZLOG", "ADD"), child = frame("ZCHILD", "READ");
  const other = frame("ZOTHER", "RUN");
  const timeline = [row(run), row(run, run), row(child, run), row(log, child, run), row(run), row(log, run)];
  for (let i = 0; i < 20; i++) timeline.push(row(child, run), row(log, child, run));
  timeline.push(row(other));
  const model = build(timeline, false, null, customer);
  const board = boardLayout(model);
  assert.equal(board.core.method.k, "ZCORE → RUN");
  assert.equal(board.core.services.size, 2);
  assert.equal(board.chips.find(c => c.group.c === "ZLOG").ring, 1);
  assert.equal(board.chips.find(c => c.group.c === "ZOTHER").ring, Infinity);
  assert.equal(boardLayout(build([row(run), row(child, run)], false, null, customer)).core, null);
});

test("a wide fan-out stays on one perimeter without overlapping chips in either aspect ratio", () => {
  const run = frame("ZCORE", "EXECUTE");
  const model = build(Array.from({length: 11}, (_, i) => row(frame("ZS" + i, "USE"), run)), false, null, customer);
  for (const [w, h] of [[1654,416],[400,900]]) {
    const board = boardLayout(model, w, h);
    assert.equal(new Set(board.chips.map(c => c.row + "/" + c.col)).size, 12);
    assert.equal(board.chips.filter(c => c.ring === 1).length, 11);
    const center = board.rows.get(board.core.method).chip;
    assert.equal(center.x + board.chip / 2, board.width / 2);
    assert.equal(center.y + center.h / 2, board.height / 2);
    if (w > h) assert.ok(board.width / 5 < 320);
  }
});

test("Spheres measure unique method spans, including comments, independent of entry counts", () => {
  const small = frame("ZCL_DEMO", "SHORT");
  const model = build([row(a), row(small, a), row(a), row(small, a), row(b)], false, null, customer);
  access(model, [
    'class zcl_demo implementation.\nmethod run.\n* endmethod.\n\nWRITE 1.\nendmethod.\nmethod short. endmethod.\nendclass.',
    'class zcl_demo_parse implementation.\nmethod parse.\nendmethod.\nendclass.'
  ]);
  for (const full of [false, true]) {
    position(model, full);
    const [demo, parse] = model.groups;
    assert.equal(demo.loc, 6);
    assert.equal(parse.loc, 2);
    assert.ok(demo.r > parse.r);
    assert.ok(demo.ms[0].dotRadius > demo.ms[1].dotRadius);
  }
});

test("Static LOC comes from complete declarations even with a single path row", () => {
  const { pathRows } = require("../value-origin-points");
  const { staticCalls } = require("../../org.vertex.abap.ui/resources/vertex-flow-graph");
  const rows = pathRows({
    declarations: [{source:"s", owner:"ZCL_DEMO", name:"RUN", first:10, last:70}],
    fullFlow: [{source:"s", scope:"ZCL_DEMO→RUN", line:20, text:"WRITE 1."}]
  }, [{id:"s", objectName:"ZCL_DEMO", objectType:"CLAS"}]);
  assert.equal(rows[0].loc, 61);
  const model = build(staticCalls({name:"ZCL_DEMO", point:{line:20}, rows, sites:[]}), false, null, customer);
  position(model, false);
  assert.equal(model.groups[0].loc, 61);
});


test("Public methods occupy both hemispheres without a private boundary", () => {
  const model = build([row(a), row(frame("ZCL_DEMO", "CHECK"), a)], false, null, customer);
  access(model, ["CLASS zcl_demo DEFINITION. PUBLIC SECTION. METHODS: run, check. ENDCLASS."]);
  position(model, false);
  const group = model.groups[0];
  assert.equal(group.membrane, false);
  assert.ok(group.ms[0].vec[1] < 0 && group.ms[1].vec[1] > 0);
});

test("Board groups methods by visibility without reordering playback or Constellations", () => {
  const names = ["HIDDEN", "RUN", "UNKNOWN", "CHECK", "INIT", "SAVE"];
  const model = build(names.map(n => row(frame("ZCL_TEST", n))), false, null, customer);
  access(model, ["CLASS zcl_test DEFINITION. PUBLIC SECTION. METHODS: init, run. PROTECTED SECTION. METHODS check. PRIVATE SECTION. METHODS: save, hidden. ENDCLASS."]);
  const board = boardLayout(model);
  const chip = board.chips[0];
  assert.deepEqual(chip.methods.map(m => m.m), ["RUN", "INIT", "CHECK", "HIDDEN", "SAVE", "UNKNOWN"]);
  assert.deepEqual(chip.group.ms.map(m => m.m), names);
  chip.methods.forEach((m, i) => assert.equal(board.rows.get(m).offset, 44 + i * 21));
});

test("Sparse outer levels share a compact board with clear routing channels", () => {
  const sizes = [14,3,12,8,14,3,5,2,4,12,2,7,3,5,5,2,7,4,4,14,3];
  const method = (i, j = 0) => frame("ZCLASS" + i, "M" + j);
  const timeline = [];
  sizes.forEach((size, i) => {
    if (i) timeline.push(row(method(i), method(i <= 12 ? 0 : i - 1)));
    for (let j = 1; j < size; j++) timeline.push(row(method(i, j), method(i)));
  });
  const model = build(timeline, false, null, customer);
  for (const [width, height] of [[716, 798], [1600, 650]]) {
    const board = boardLayout(model, width, height);
    assert.equal(board.rows.size, 133);
    assert.equal(Math.max(...board.chips.map(c => c.ring)), 9);
    assert.ok(board.chip * Math.min(width / board.width, height / board.height) >= 100);
    const center = board.rows.get(board.core.method).chip;
    assert.equal(center.x + board.chip / 2, board.width / 2);
    assert.equal(center.y + center.h / 2, board.height / 2);
    for (const c of board.chips) {
      assert.ok(c.x >= 0 && c.x + board.chip <= board.width && c.y >= 0 && c.y + c.h <= board.height);
      for (const other of board.chips) {
        if (other === c || c.col !== other.col) continue;
        assert.ok(c.y + c.h <= other.y || other.y + other.h <= c.y);
      }
    }
    for (const route of model.routes.values()) {
      const { inner, path } = board.contacts(route);
      if (inner) continue;
      for (let i = 1; i < path.length; i++) {
        const p = path[i - 1], q = path[i];
        for (const c of board.chips)
          assert.ok(Math.max(p.x, q.x) <= c.x || Math.min(p.x, q.x) >= c.x + board.chip ||
            Math.max(p.y, q.y) <= c.y || Math.min(p.y, q.y) >= c.y + c.h);
      }
    }
  }
});

test("Constellation labels never cover each other and the larger group keeps its label", () => {
  const { clearLabels } = require("../../org.vertex.abap.ui/resources/vertex-impulse.js");
  const label = (order, weight, x, y) => ({ order, weight, x, y, w: 100 });
  const kept = clearLabels([label(1, 1, 50, 20), label(2, 5, 90, 25), label(3, 1, 50, 60), label(4, 1, 300, 20)]);
  assert.deepEqual(kept.map((l) => l.order), [2, 3, 4]);
});

test("Events, forms and function modules of a recording that names no kind are routines too, own code and SAP standard alike", () => {
  const f = (program, include, unit) => ({ program, include, unit, line: 1 });
  const stack = [f("SAPLSDTO", "LSDTOU06", "DDUT_TEXTTABLE_GET"), f("ZSDE2", "ZSDE2", "%_SEL_SCREEN"), f("ZSDE2", "<SYSINI>", "SYSTEM-EXIT")];
  const names = (full) => { const model = build([{ stack }], full, null, customer); return stack.map((x) => model.methodOf(x)?.k ?? null); };
  assert.deepEqual(names(true), ["FG SDTO → FUNCTION DDUT_TEXTTABLE_GET", "PROG ZSDE2 → %_SEL_SCREEN", null]);
  assert.deepEqual(names(false), [null, "PROG ZSDE2 → %_SEL_SCREEN", null]);
});
