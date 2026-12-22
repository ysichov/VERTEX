"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const { write, request } = require("../review-front");
const { entryKey } = require("../versions-front");

const cls = (name, n) => [`CLASS ${name} DEFINITION.`, "PUBLIC SECTION.", "METHODS run.", "ENDCLASS.", `CLASS ${name} IMPLEMENTATION.`,
  "METHOD run.", `WRITE ${n}.`, "ENDMETHOD.", "ENDCLASS."].join("\n");
// A request of COUNT whole classes, kept in a file; the names of the classes read are recorded.
function host(count) {
  const keys = Array.from({ length: count }, (_, i) => ({ PGMID: "R3TR", OBJECT: "CLAS", OBJ_NAME: "ZCL_C" + i }));
  const read = new Set(); let stored = null, feeds = 0;
  const nameOf = url => /classes\/([^/?]+)/.exec(url)[1];
  const api = { user: async () => "DEV",
    query: async sql => ({ values: /FROM e070 WHERE trkorr = /.test(sql) ? [{ TRKORR: "K1", TRSTATUS: "D" }]
      : /^SELECT (trkorr, )?pgmid, object, obj_name FROM e071/.test(sql) ? keys : [] }),
    classComponents: async url => { read.add(nameOf(url)); return { components: [{ "adtcore:type": "CLAS/OM", "adtcore:name": "RUN", visibility: "public" }] }; },
    currentSource: async (url, include) => { if (include && include !== "main") { throw new Error("404 not found"); } return cls(nameOf(url), 2); },
    revisions: async url => { feeds++; return [{ id: "00000", transport: "K1", author: "DEV", uri: "new:" + nameOf(url), time: "" },
      { id: "00001", transport: "K0", author: "DEV", uri: "old:" + nameOf(url), time: "" }]; },
    revisionSource: async uri => cls(uri.slice(4), uri.startsWith("new") ? 2 : 1) };
  const io = { mode: "file", wanted: "file", canStore: false, hasFolder: true, read: async () => stored, where: () => "K1.json",
    write: async (t, r, text) => { stored = text; } };
  return { keys, read, feeds: () => feeds, scope: () => request(api, "/sap/bc/adt/vertex/review/K1?scope=1", undefined, io), saved: () => JSON.parse(stored.replace(/:(\d+\.\d+)/g, ':"$1"')), act: command => write(api, "/sap/bc/adt/vertex/review/K1", JSON.stringify(command), io) };
}

test("only the ticked object is read and built, and the saved review says so", async () => {
  const h = host(4);
  const answer = await h.act({ action: "S", saved_at: "", objects: ["CLAS~ZCL_C2"] });
  assert.deepEqual([...h.read], ["zcl_c2"]);
  assert.deepEqual(answer.objects.map(o => o.class_name), ["ZCL_C2"]);
  assert.equal(answer.chosen, 1);
  assert.deepEqual(h.saved().VERTEX_BUILD.OBJECTS, ["CLAS~ZCL_C2"]);
});
test("a rebuild of some objects keeps the choice, a whole rebuild takes the whole request", async () => {
  const h = host(3);
  await h.act({ action: "S", saved_at: "", objects: ["CLAS~ZCL_C0", "CLAS~ZCL_C1"] });
  const some = await h.act({ action: "R", objects: ["METH~" + "ZCL_C1".padEnd(30) + "RUN"] });
  assert.equal(some.chosen, 2); assert.deepEqual(some.objects.map(o => o.class_name), ["ZCL_C0", "ZCL_C1"]);
  assert.ok(!h.read.has("zcl_c2"));
  const all = await h.act({ action: "R" });
  assert.equal(all.chosen, 0); assert.equal(all.objects.length, 3);
});
test("a rebuild first lists the request's objects with those in the review marked, and reads no version", async () => {
  const h = host(3);
  await h.act({ action: "S", saved_at: "", objects: ["CLAS~ZCL_C0"] });
  h.read.clear();
  const scope = await h.scope();
  assert.equal(scope.rebuild_scope, true);
  assert.deepEqual(scope.overview.map(o => [o.key, o.held]), [["CLAS~ZCL_C0", true], ["CLAS~ZCL_C1", false], ["CLAS~ZCL_C2", false]]);
  assert.equal(h.read.size, 0); assert.equal(h.feeds(), 1);
  // Swapped without deleting: one object out, another in.
  const answer = await h.act({ action: "R", entries: ["CLAS~ZCL_C2"] });
  assert.deepEqual(answer.objects.map(o => o.class_name), ["ZCL_C2"]); assert.equal(answer.chosen, 1);
  assert.deepEqual([...h.read], ["zcl_c2"]);
});
test("a review of the whole request marks the objects its changes belong to", async () => {
  const { reviewScope } = require("../review-front");
  const stat = (OBJTYPE, OBJ_NAME, CLASS_NAME = "") => ({ OBJTYPE, OBJ_NAME, CLASS_NAME, INS_COUNT: 1 });
  const rows = ["CLAS~ZCL_A", "CLAS~ZCL_B", "METH~" + "ZCL_M".padEnd(30) + "RUN", "INTF~ZIF_X", "FUGR~ZGRP", "PROG~ZPROG", "TABL~ZTAB", "DTEL~ZTAB"]
    .map(key => ({ key, type: key.slice(0, 4), name: key.slice(5) }));
  const held = reviewScope({ OBJ_STATS: [stat("METH", "ZCL_A".padEnd(30) + "RUN", "ZCL_A"), stat("METH", "ZCL_M".padEnd(30) + "RUN", "ZCL_M"),
    stat("REPS", "ZIF_X=========================IU"), stat("REPS", "LZGRPF01"), stat("REPS", "ZPROG"), stat("TABD", "ZTAB")] }, rows);
  assert.deepEqual(rows.filter(r => !held.has(r.key)).map(r => r.key), ["CLAS~ZCL_B", "DTEL~ZTAB"]);
});
test("a generated class is not read at all while generated code is ignored", async () => {
  const h = host(1);
  h.keys.push({ PGMID: "R3TR", OBJECT: "CLAS", OBJ_NAME: "ZCL_GW_MPC_EXT" });
  await h.act({ action: "S", saved_at: "" });
  assert.deepEqual([...h.read], ["zcl_c0"]);
  assert.ok(h.saved().VERTEX_BUILD.LOG.some(line => /^SKIP CLAS ZCL_GW_MPC_EXT: generated/.test(line)));
});
test("an object no longer on the request is named, and an empty choice is refused", async () => {
  const h = host(2);
  const answer = await h.act({ action: "S", saved_at: "", objects: ["CLAS~ZCL_C0", "CLAS~ZCL_GONE"] });
  assert.deepEqual(answer.missing.map(m => [m.object, m.name]), [["CLAS", "ZCL_GONE"]]);
  await assert.rejects(host(1).act({ action: "S", saved_at: "", objects: [] }), /at least one object/);
});
test("over a thousand ticked objects all reach the build", async () => {
  const h = host(1200), objects = h.keys.slice(1).map(entryKey);
  const answer = await h.act({ action: "S", saved_at: "", objects });
  assert.equal(answer.objects.length, 1199); assert.equal(answer.chosen, 1199); assert.ok(!h.read.has("zcl_c0"));
});
test("the object search takes every word, in type, name, class and author", () => {
  const page = require("./tools-page").toolsPage("versions.html"), c = vm.createContext({});
  vm.runInContext(page.slice(page.indexOf("function filterOverview("), page.indexOf("/* The overview with a tick")), c);
  const rows = [{ type: "CLAS", name: "ZCL_A", class: "", type_text: "Class", authors: ["Dev One"] },
    { type: "METH", name: "RUN", class: "ZCL_A", type_text: "Method", authors: ["Dev Two"] }];
  assert.equal(c.filterOverview(rows, "").length, 2); assert.equal(c.filterOverview(rows, "zcl_a").length, 2);
  assert.deepEqual(Array.from(c.filterOverview(rows, "zcl_a two"), r => r.name), ["RUN"]);
});
