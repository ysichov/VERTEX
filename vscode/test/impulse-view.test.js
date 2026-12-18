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
test("Impulse uses the same asset and tab on both debugger hosts", () => {
  const read = (name) => fs.readFileSync(path.resolve(__dirname, "../..", name), "utf8");
  for (const file of ["vscode/pages/visual-debug.html", "org.vertex.abap.ui/assistant/visual-debug.html"]) {
    const html = read(file);
    assert.match(html, /data-pane="impulsepane"/);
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
  assert.ok(external.u > external.x);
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
    rings = [],
    ringColors = [],
    whiteDots = [],
    copies = [],
    noop = () => {};
  let next, base;
  const ctx = new Proxy(
    {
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
  controls["#impulseBoard"].click();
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
  const busy = build(Array.from({ length: 12 }, (_, i) => (i % 2 ? row(b, a) : row(a))), false, null, customer);
  const boardView = env.window.vertexImpulse.mount(pane, busy, false, noop, 0);
  controls["#impulseBoard"].click();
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
  assert.ok(ms[0].vec[1] < 0 && ms[2].vec[1] > 0 && ms[4].vec[1] !== 0);
});

test("Saved class lookup accepts packed and expanded frames",()=>{
const {recordedClasses}=require("../tools-window");
const pool={program:"ZCL_ACE_WINDOW".padEnd(30,"=")+"CP"};
for(const record of [{stackFrames:[pool]},{timeline:[{stack:[pool]}]}]){
assert.deepEqual([...recordedClasses(record)],["ZCL_ACE_WINDOW"]);
}
});
