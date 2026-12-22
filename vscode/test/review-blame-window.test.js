"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { build } = require("../review-live");

/* A request saved the class twice, and another request was released in between: its lines are inside the request's
   window (the old side stands before the request's first version) but are its own developer's work. No VERTEX ABAP on the system: each method is cut
   from the class's versions. */
const source = ({ mine = 1, theirs = 1 }) => ["CLASS zcl_w DEFINITION.", "PUBLIC SECTION.", "METHODS mine.", "METHODS theirs.", "ENDCLASS.",
  "CLASS zcl_w IMPLEMENTATION.", "METHOD mine.", `WRITE 'mine ${mine}'.`, "ENDMETHOD.",
  "METHOD theirs.", `WRITE 'theirs ${theirs}'.`, "ENDMETHOD.", "ENDCLASS."].join("\n");
const TEXTS = { 5: source({ mine: 2, theirs: 2 }), 4: source({ theirs: 2 }), 3: source({}), 2: source({}) };
function api({ between = "OTHER", kind = "K" } = {}) {
  const heads = { REQ: ["K", "", "LEAD"], TME: ["S", "REQ", "ME"], TLEAD: ["S", "REQ", "LEAD"], OTHER: [kind, "", "COLLEAGUE"], OLD: ["K", "", "BEFORE"] };
  return {
    query: async sql => {
      const eq = (/trkorr = '([^']*)'/.exec(sql) || [])[1];
      if (/^SELECT trkorr, trstatus FROM e070 WHERE trkorr/.test(sql)) { return { values: [{ TRKORR: "REQ", TRSTATUS: "D" }] }; }
      if (/^SELECT trkorr, trstatus FROM e070 WHERE strkorr/.test(sql)) { return { values: [{ TRKORR: "TME", TRSTATUS: "D" }, { TRKORR: "TLEAD", TRSTATUS: "D" }] }; }
      if (/^SELECT pgmid, object, obj_name FROM e071/.test(sql)) { return { values: [{ PGMID: "R3TR", OBJECT: "CLAS", OBJ_NAME: "ZCL_W" }] }; }
      if (/^SELECT trkorr, trfunction, strkorr, as4user/.test(sql)) { const h = heads[eq]; return { values: h ? [{ TRKORR: eq, TRFUNCTION: h[0], STRKORR: h[1], AS4USER: h[2] }] : [] }; }
      if (/trfunction = 'T'/.test(sql)) { return { values: kind === "T" ? [{ TRKORR: "OTHER" }] : [] }; }
      return { values: [] };
    },
    classComponents: async () => ({ components: ["MINE", "THEIRS"].map(name => ({ "adtcore:type": "CLAS/OM", "adtcore:name": name, visibility: "public" })) }),
    currentSource: async (url, include) => { if (include && include !== "main") { throw new Error("404 not found"); } return TEXTS[5]; },
    revisions: async () => [["00000", "TME", "ME", 5], ["00005", "TME", "ME", 5], ["00004", between, "COLLEAGUE", 4], ["00003", "TLEAD", "LEAD", 3], ["00002", "OLD", "BEFORE", 2]]
      .map(([id, transport, author, n]) => ({ id, transport, author, uri: "v:" + n, time: "2026-12-0" + n + "T10:00:00Z" })),
    revisionSource: async uri => TEXTS[uri.slice(2)]
  };
}
const owners = payload => Object.fromEntries(payload.OBJ_STATS.map(s => [s.DISPLAY_NAME, s.BT_AUTHORS.map(a => a.AUTHOR).join(",")]));

const run = options => build(api(options), "REQ", () => {}, true, true);

test("what another request released inside the window is not reviewed", async () => {
  const payload = await run();
  assert.deepEqual(owners(payload), { MINE: "ME" });
  assert.ok(payload.DIAG.some(line => /OTHERS 00004 OTHER/.test(line)));
});
test("another request's transport of copies is no release: the lines it carries stay the request's", async () => {
  assert.deepEqual(owners(await run({ kind: "T" })), { MINE: "ME", THEIRS: "ME" });
});
test("in a method both requests changed only this request's lines are reviewed", async () => {
  const body = (...lines) => ["CLASS zcl_w DEFINITION.", "PUBLIC SECTION.", "METHODS mine.", "ENDCLASS.", "CLASS zcl_w IMPLEMENTATION.", "METHOD mine.",
    ...lines, "ENDMETHOD.", "ENDCLASS."].join("\n");
  const texts = { 2: body("a = 1.", "b = 1.", "c = 1.", "d = 1."), 3: body("a = 2.", "b = 1.", "c = 1.", "d = 1."),
    4: body("a = 2.", "theirs = 1.", "b = 1.", "d = 1."), 5: body("a = 2.", "theirs = 2.", "b = 1.", "mine = 1.") };
  const host = Object.assign(api(), { revisionSource: async uri => texts[uri.slice(2)],
    currentSource: async (url, include) => { if (include && include !== "main") { throw new Error("404 not found"); } return texts[5]; },
    classComponents: async () => ({ components: [{ "adtcore:type": "CLAS/OM", "adtcore:name": "MINE", visibility: "public" }] }) });
  const payload = await build(host, "REQ", () => {}, true, true);
  const diff = payload.DIFF_DATA[0], changed = op => diff.DIFF.filter(l => l.OP === op).map(l => l.TEXT);
  assert.deepEqual(changed("-"), ["a = 1.", "theirs = 1.", "d = 1."]);
  assert.deepEqual(changed("+"), ["a = 2.", "theirs = 2.", "mine = 1."]);
  assert.deepEqual(diff.BLAME_MAP.map(b => [b.TEXT, b.AUTHOR]), [["a = 2.", "LEAD"], ["theirs = 2.", "ME"], ["mine = 1.", "ME"]]);
});
test("a method left out as another request's does not make the saved review stale", async () => {
  const payload = await run(), { staleness } = require("../review-live");
  assert.deepEqual(await staleness(api(), "REQ", payload), { changed: [], unchecked: [] });
});
test("edits made after another request's release are reviewed, that release is not", async () => {
  const feed = active => async () => [["00000", active, "ME", 5], ["00004", "OTHER", "COLLEAGUE", 4], ["00003", "TLEAD", "LEAD", 3], ["00002", "OLD", "BEFORE", 2]]
    .map(([id, transport, author, n]) => ({ id, transport, author, uri: "v:" + n, time: "2026-12-0" + n + "T10:00:00Z" }));
  const mine = await build(Object.assign(api(), { revisions: feed("TME") }), "REQ", () => {}, true, true);
  assert.deepEqual(owners(mine), { MINE: "ME" });
  assert.equal(mine.OBJ_STATS[0].VERSNO_NEW, "99998");
  // The active state of another request is not this one's: the comparison stops at the request's own version.
  const theirs = await build(Object.assign(api(), { revisions: feed("OTHER") }), "REQ", () => {}, true, true);
  assert.deepEqual(owners(theirs), {});
});
