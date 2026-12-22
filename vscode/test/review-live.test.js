"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { build, pairOf } = require("../review-live");

const FEED = [
  { id: "00000", uri: "/p/0", author: "DEV", transport: "" },
  { id: "00003", uri: "/p/3", author: "DEV", transport: "K2" },
  { id: "00002", uri: "/p/2", author: "DEV", transport: "K1T" },
  { id: "00001", uri: "/p/1", author: "OLD", transport: "K0" }];

test("the pair follows AVE: the request's newest version, the active one when it is the request's and nothing foreign is above", () => {
  const released = pairOf(FEED, new Set(["K1", "K1T"]), true);
  assert.deepStrictEqual([released.old.id, released.fresh.id], ["00001", "00002"]);
  const later = pairOf(FEED, new Set(["K2"]), true);
  assert.deepStrictEqual([later.old.id, later.fresh.id], ["00002", "00003"]);
  const open = pairOf([{ id: "00000", uri: "/p/0", author: "DEV", transport: "K2" }, ...FEED.slice(1)], new Set(["K2"]), true);
  assert.deepStrictEqual([open.old.id, open.fresh.id], ["00002", "00000"]);
  // The active state of another request above the request's own version is not the request's (E19K907280 on E19).
  const history = pairOf([{ id: "00000", uri: "/p/0", author: "DEV", transport: "K7" }, ...FEED.slice(1)], new Set(["K1T"]), true);
  assert.deepStrictEqual([history.old.id, history.fresh.id], ["00001", "00002"]);
  const none = pairOf(FEED, new Set(["K9"]), true);
  assert.deepStrictEqual([none.old.id, none.fresh.id], ["00003", "00000"]);
  // A released request with no version of a part does not claim the active state - it holds another request's work.
  assert.strictEqual(pairOf(FEED, new Set(["K9"]), false), null);
  // The request's own ToCs are skipped for the old side: the base is the version before the request (a class CCIMP).
  const copied = pairOf([{ id: "00000", uri: "/c/0", author: "DEV", transport: "K3" },
    { id: "00003", uri: "/c/3", author: "DEV", transport: "T2" }, { id: "00002", uri: "/c/2", author: "DEV", transport: "T1" },
    { id: "00001", uri: "/c/1", author: "OLD", transport: "K0" }], new Set(["K3", "T1", "T2"]), true);
  assert.deepStrictEqual([copied.old.id, copied.fresh.id], ["00001", "00000"]);
  assert.ok(require("../review-live").generated({ fresh: { author: "SAP" } }));
  assert.ok(!require("../review-live").generated({ fresh: { author: "DEV" } }));
  /* A method cut from the class's feed (History of a class, 734..728): another request's ToCs (732..730) copied the
     class with the request's edits and are out of scope; the boundary is the previous request's release, 729. */
  const CLASS = [{ id: "00000", uri: "/k/0", author: "DEV", transport: "Q9S" },
    { id: "00734", uri: "/k/734", author: "DEV", transport: "TPX" }, { id: "00733", uri: "/k/733", author: "DEV", transport: "TP6" },
    { id: "00732", uri: "/k/732", author: "DEV", transport: "TN7" }, { id: "00731", uri: "/k/731", author: "DEV", transport: "TGS" },
    { id: "00730", uri: "/k/730", author: "DEV", transport: "T53" }, { id: "00729", uri: "/k/729", author: "DEV", transport: "MYS" },
    { id: "00728", uri: "/k/728", author: "DEV", transport: "SUP" }];
  const mine = new Set(["SKR", "TPX", "TP6"]), copies = new Set(["TPX", "TP6", "TN7", "TGS", "T53", "SUP"]);
  const method = pairOf(CLASS, mine, false, copies);
  assert.deepStrictEqual([method.old.id, method.fresh.id], ["00729", "00734"]);
  const interleaved = pairOf(CLASS.map(e => e.id === "00730" ? { ...e, transport: "SKR" } : e), mine, false, new Set());
  assert.deepStrictEqual([interleaved.old.id, interleaved.fresh.id], ["00729", "00734"]);
  const onlyCopy = pairOf([{ id: "00000", transport: "SKR" }, CLASS[3]], mine, true, copies);
  assert.strictEqual(onlyCopy.old, CLASS[3]);
  const ownOnly = pairOf([{ id: "00000", transport: "SKR" }, { id: "00001", transport: "TPX" }], mine, true, copies);
  assert.strictEqual(ownOnly.old, null);
  const created = pairOf([{ id: "00001", uri: "/n/1", author: "DEV", transport: "K5" }], new Set(["K5"]), true);
  assert.deepStrictEqual([created.old, created.fresh.id], [null, "00001"]);
  // A first version with no request under the request's own ones (ZHRR_EMP_ALERTS: 1 without a request, 2..13 the
  // request's ToCs, 14 the request) is the part before it went into a request: the request created it.
  const local = pairOf([{ id: "00000", uri: "/e/0", author: "DEV", transport: "" },
    { id: "00003", uri: "/e/3", author: "DEV", transport: "K8" }, { id: "00002", uri: "/e/2", author: "DEV", transport: "K8T" },
    { id: "00001", uri: "/e/1", author: "DEV", transport: "" }], new Set(["K8", "K8T"]), true);
  assert.deepStrictEqual([local.old, local.fresh.id], [null, "00003"]);
});

test("a request's program is reviewed as the diff of its pair, cut into blocks, with its author named", async () => {
  const sources = { "/p/1": "a.\nb.\n", "/p/2": "a.\nx.\nb.\ny.\n" };
  const api = {
    query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) { return { values: [{ TRKORR: "K1", TRSTATUS: "R" }] }; }
      if (/FROM e070 WHERE strkorr/.test(sql)) { return { values: [{ TRKORR: "K1T" }] }; }
      if (/object = 'MERG'/.test(sql)) { return { values: [] }; }
      if (/FROM e071/.test(sql)) { return { values: [{ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME: "ZPROG" }] }; }
      if (/FROM usr21/.test(sql)) { return { values: [{ BNAME: "DEV", NAME_TEXT: "Dev One" }] }; }
      return { values: [] };
    },
    revisions: async () => FEED,
    revisionSource: async uri => sources[uri]
  };
  const payload = await build(api, "K1");
  assert.deepStrictEqual(payload.OBJ_STATS.map(s => [s.OBJTYPE, s.OBJ_NAME, s.VERSNO_OLD, s.VERSNO_NEW, s.INS_COUNT, s.HUNK_COUNT, s.AUTHOR_NAME]),
    [["REPS", "ZPROG", "00001", "00002", 2, 2, "Dev One"]]);
  assert.deepStrictEqual(payload.HUNKS.map(h => [h.HUNK_KEY, h.START_LINE, h.CHANGE_KIND]),
    [["REPS~ZPROG~1", 2, "added"], ["REPS~ZPROG~2", 4, "added"]]);
});

test("objects come from the request's own list and its open tasks, not from a released task they were taken out of", async () => {
  const lists = { K1: ["ZKEPT"], K1R: ["ZKEPT", "ZDROPPED"], K1O: ["ZOPEN"] };
  const asked = [];
  const api = {
    query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) { return { values: [{ TRKORR: "K1", TRSTATUS: "D" }] }; }
      if (/FROM e070 WHERE strkorr/.test(sql)) { return { values: [{ TRKORR: "K1R", TRSTATUS: "R" }, { TRKORR: "K1O", TRSTATUS: "D" }] }; }
      if (/object = 'MERG'/.test(sql)) { return { values: [] }; }
      if (/SELECT pgmid, object, obj_name FROM e071/.test(sql)) {
        asked.push(sql);
        return { values: Object.keys(lists).filter(k => sql.includes("'" + k + "'"))
          .flatMap(k => lists[k].map(name => ({ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME: name }))) };
      }
      return { values: [] };
    },
    revisions: async () => [], revisionSource: async () => ""
  };
  const payload = await build(api, "K1", null, true);
  const named = payload.DIAG.filter(l => /^PART /.test(l)).map(l => l.split(" ").pop()).sort();
  assert.deepStrictEqual(named, ["ZKEPT", "ZOPEN"]);
  assert.ok(asked.every(sql => !sql.includes("'K1R'")));
});

test("blame credits each line to the developer whose task it came from, a transport of copies included", async () => {
  // v1 before the request; v2 a ToC of K3 copied by COPIER; the active state under K3's task K3B.
  const feed = [
    { id: "00000", uri: "/b/0", author: "ACTIVATOR", transport: "K3B", time: "2026-10-06T10:00:00Z" },
    { id: "00002", uri: "/b/2", author: "COPIER", transport: "T1", time: "2026-10-02T10:00:00Z" },
    { id: "00001", uri: "/b/1", author: "OLD", transport: "K0", time: "2026-01-01T10:00:00Z" }];
  const sources = { "/b/0": "a.\nb.\nc.\n", "/b/2": "a.\nb.\n", "/b/1": "a.\n" };
  const heads = { K3: { TRKORR: "K3", TRSTATUS: "D", TRFUNCTION: "K" }, T1: { TRKORR: "T1", TRFUNCTION: "T" },
    K3B: { TRKORR: "K3B", TRFUNCTION: "S", AS4USER: "DEVB" }, K0: { TRKORR: "K0", TRFUNCTION: "K" } };
  const api = {
    query: async sql => {
      const t = (/WHERE trkorr = '([^']+)'/.exec(sql) || [])[1];
      if (/object = 'MERG' AND obj_name LIKE/.test(sql)) { return { values: [{ TRKORR: "T1", OBJ_NAME: "K3" }] }; }
      if (/object = 'MERG'/.test(sql)) { return { values: t === "T1" ? [{ OBJ_NAME: "K3" }] : [] }; }
      if (/INNER JOIN e071/.test(sql)) {
        return { values: /strkorr = 'K3'/.test(sql) ? [{ TRKORR: "K3A", AS4USER: "DEVA", AS4DATE: "20261001", AS4TIME: "090000" },
          { TRKORR: "K3B", AS4USER: "DEVB", AS4DATE: "20261005", AS4TIME: "090000" }] : [] };
      }
      if (/FROM e070 WHERE trkorr/.test(sql)) { return { values: heads[t] ? [heads[t]] : [] }; }
      if (/FROM e070 WHERE strkorr/.test(sql)) { return { values: [{ TRKORR: "K3A" }, { TRKORR: "K3B" }] }; }
      if (/FROM e071/.test(sql)) { return { values: [{ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME: "ZBLAME" }] }; }
      return { values: [] };
    },
    revisions: async () => feed,
    revisionSource: async uri => sources[uri]
  };
  // Off by default: no blame is read, and every block is the NEW version's author's.
  const plain = await build(api, "K3");
  assert.deepStrictEqual([plain.DIFF_DATA[0].BLAME_MAP, plain.OBJ_STATS[0].BT_AUTHORS], [[], []]);
  const payload = await build(api, "K3", undefined, false, true);
  const map = payload.DIFF_DATA[0].BLAME_MAP.map(b => [b.TEXT, b.AUTHOR]);
  assert.deepStrictEqual(map, [["b.", "DEVA"], ["c.", "DEVB"]]);
  assert.deepStrictEqual(payload.OBJ_STATS[0].BT_AUTHORS.map(a => [a.AUTHOR, a.INS_COUNT, a.HUNK_COUNT]), [["DEVA", 1, 1], ["DEVB", 1, 0]]);
});

test("developer totals include deletions by their removing author without counting modifications twice", async () => {
  const feed = [
    { id: "00000", uri: "/d/0", author: "DEVB", transport: "K3B" },
    { id: "00002", uri: "/d/2", author: "DEVA", transport: "K3A" },
    { id: "00001", uri: "/d/1", author: "OLD", transport: "K0" }];
  const sources = {
    "/d/1": "anchor.\ndrop_a.\nkeep.\ndrop_b.\ntail.\nwrite old.\nend.",
    "/d/2": "anchor.\nkeep.\ndrop_b.\ntail.\nwrite new.\nend.",
    "/d/0": "anchor.\nkeep.\ntail.\nwrite new.\nend.\nadded."
  };
  const api = {
    query: async sql => {
      if (/INNER JOIN e071/.test(sql)) { return { values: [] }; }
      if (/FROM e070 WHERE trkorr/.test(sql)) {
        const task = (/WHERE trkorr = '([^']+)'/.exec(sql) || [])[1];
        return { values: task === "K3" ? [{ TRKORR: "K3", TRSTATUS: "D" }]
          : task === "K3A" || task === "K3B" ? [{ TRFUNCTION: "S", AS4USER: task === "K3A" ? "DEVA" : "DEVB" }] : [] };
      }
      if (/FROM e070 WHERE strkorr/.test(sql)) { return { values: [{ TRKORR: "K3A" }, { TRKORR: "K3B" }] }; }
      if (/FROM e071/.test(sql) && !/object = 'MERG'/.test(sql)) {
        return { values: [{ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME: "ZDELETIONS" }] };
      }
      return { values: [] };
    },
    revisions: async () => feed,
    revisionSource: async uri => sources[uri]
  };
  const payload = await build(api, "K3", undefined, false, true);
  const stats = payload.OBJ_STATS[0];
  assert.ok(stats);
  assert.deepStrictEqual([stats.INS_COUNT, stats.DEL_COUNT, stats.MOD_COUNT], [1, 2, 1]);
  const counts = rows => rows.map(a => [a.AUTHOR, a.INS_COUNT, a.DEL_COUNT, a.MOD_COUNT]).sort();
  assert.deepStrictEqual(counts(stats.BT_AUTHORS), [["DEVA", 0, 1, 1], ["DEVB", 1, 1, 0]]);
  for (const field of ["INS_COUNT", "DEL_COUNT", "MOD_COUNT"]) {
    assert.strictEqual(stats.BT_AUTHORS.reduce((sum, a) => sum + a[field], 0), stats[field]);
  }
});

test("AVE's ignore rules: generator stamps, generated objects, comment-only objects, empty sections", () => {
  const { stripStamps, generatedObject, commentsOnly, emptySection, maintenanceGenerated } = require("../review-live");
  assert.strictEqual(maintenanceGenerated(["*---*", "*    program for:   TABLEFRAME_ZHR_FG", "*   generation date: 16.07.2019",
    "*   view maintenance generator version: #001407#", "FUNCTION TABLEFRAME_ZHR_FG ."]), true);
  assert.strictEqual(maintenanceGenerated(["FORM after_save.", "  \" view maintenance generator version is irrelevant here"]), false);
  assert.strictEqual(maintenanceGenerated(["FORM after_save.", "ENDFORM."]), false);
  const ops = stripStamps([{ op: "=", text: "*" }, { op: "-", text: "*   generation date: 12.02.2020 at 13:28:20" },
    { op: "+", text: "*   generation date: 28.09.2026 at 16:31:07" }, { op: "=", text: "FUNCTION X." }]);
  assert.deepStrictEqual(ops.map(o => o.op), ["=", "=", "="]);
  assert.strictEqual(ops[1].text, "*   generation date: 28.09.2026 at 16:31:07");
  assert.deepStrictEqual(stripStamps([{ op: "+", text: "* regenerated at 30.06.2026 16:56:30" }]).map(o => o.op), ["+"]);
  assert.strictEqual(generatedObject({ part: "ZCL_X_MPC_EXT=================CP" }), true);
  assert.strictEqual(generatedObject({ className: "ZCL_X_DPC" }), true);
  assert.strictEqual(generatedObject({ className: "ZCL_X_DPC_EXT", object: "ZCL_X_DPC_EXT" }), false);
  assert.strictEqual(generatedObject({ part: "SAPLZHR_X" }), true);
  assert.strictEqual(commentsOnly(["* header", ""]), true);
  assert.strictEqual(commentsOnly(["* header", "REPORT x."]), false);
  assert.strictEqual(emptySection(["  protected section.", ""]), true);
  assert.strictEqual(emptySection(["public section.", "  data a type i."]), false);
});

test("a LIMU METH entry names its class and method in the long form and in AVE's short ones", () => {
  const { methodOf } = require("../review-live");
  assert.deepStrictEqual(methodOf("ZCL_HR_EMP_ADJ_PROM_COMM      GET_TFC"), { owner: "ZCL_HR_EMP_ADJ_PROM_COMM", method: "GET_TFC" });
  assert.deepStrictEqual(methodOf("ZCL_A=>RUN"), { owner: "ZCL_A", method: "RUN" });
  assert.deepStrictEqual(methodOf("ZCL_A\\RUN"), { owner: "ZCL_A", method: "RUN" });
  assert.deepStrictEqual(methodOf("ZCL_A"), { owner: "ZCL_A", method: "" });
});

test("request discovery reads a class once for all named methods and reports progress", async () => {
  let structures = 0, includes = 0;
  const messages = [];
  let feeds = 0, active = 0, numbered = 0, classifications = 0, holders = 0;
  const name = "ZCL_DISCOVERY";
  const api = {
    query: async sql => {
      if (/trfunction = 'T'/.test(sql)) classifications++;
      if (/INNER JOIN e071/.test(sql)) holders++;
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: "K1", TRSTATUS: "D" }] };
      if (/SELECT pgmid, object, obj_name FROM e071/.test(sql)) return { values: ["ONE", "TWO", "ONE"].map(method =>
        ({ PGMID: "LIMU", OBJECT: "METH", OBJ_NAME: name.padEnd(30, " ") + method })) };
      return { values: [] };
    },
    classComponents: async () => { structures++; return { components: ["ONE", "TWO"].map(method =>
      ({ "adtcore:type": "CLAS/OM", "adtcore:name": method, visibility: "public" })) }; },
    currentSource: async () => { includes++; return ""; },
    revisions: async () => {
      feeds++;
      return [{ id: "00000", uri: "/active", transport: "K1" }, { id: "00001", uri: "/old", transport: "K0" }];
    },
    revisionSource: async uri => {
      if (uri === "/active") active++; else numbered++;
      return ["CLASS zcl_discovery DEFINITION.", "PUBLIC SECTION.", "METHODS one.", "METHODS two.", "ENDCLASS.",
        "CLASS zcl_discovery IMPLEMENTATION.", "METHOD one.", "WRITE 1.", "ENDMETHOD.", "METHOD two.", "WRITE 2.", "ENDMETHOD.", "ENDCLASS."].join("\n");
    }
  };
  const result = await build(api, "K1", text => messages.push(text));
  assert.deepStrictEqual(result.MISSING, []);
  assert.deepStrictEqual([feeds, active, numbered, classifications, holders], [1, 1, 1, 1, 0]);
  assert.equal(structures, 1);
  assert.equal(includes, 4, "the four optional includes are checked once per class");
  assert.ok(messages.some(text => /Reading request objects 3 of 3/.test(text)));
  await build(api, "K1", undefined, true);
  assert.deepStrictEqual([feeds, active, numbered, classifications, holders], [2, 2, 1, 2, 0]);
});

test("indentation-only edits create no review object or changed blocks", async () => {
  const api = {
    query: async sql => {
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: "K1", TRSTATUS: "R" }] };
      if (/SELECT pgmid, object, obj_name FROM e071/.test(sql)) return { values: [{ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME: "ZINDENT" }] };
      return { values: [] };
    },
    revisions: async () => [
      { id: "00002", uri: "/indent/2", transport: "K1", author: "DEV" },
      { id: "00001", uri: "/indent/1", transport: "K0", author: "DEV" }],
    revisionSource: async uri => uri.endsWith("2") ? "    CASE kind.  \n      WHEN 'A'.\n    ENDCASE.\n"
      : "  CASE kind.\n    WHEN 'A'.\n  ENDCASE.\n"
  };
  const payload = await build(api, "K1");
  assert.equal(payload.OBJ_STATS.length, 0);
  assert.equal(payload.HUNKS.length, 0);
});

test("a method's version is credited to the task that holds that method, not to another task of the class", async () => {
  const PART = "ZCL_X".padEnd(30, " ") + "RUN";
  const api = { query: async sql => {
    if (/FROM e070 WHERE trkorr = 'TPX'/.test(sql)) { return { values: [{ TRKORR: "TPX", TRFUNCTION: "T", STRKORR: "", AS4USER: "COPIER" }] }; }
    if (/object = 'MERG'/.test(sql)) { return { values: [{ OBJ_NAME: "SKR       " }] }; }
    if (/e071~object = 'METH'/.test(sql)) { return { values: [{ TRKORR: "SKS", AS4USER: "WRITER", AS4DATE: "20261020", AS4TIME: "100000" }] }; }
    if (/LIKE 'ZCL_X%'/.test(sql)) { return { values: [{ TRKORR: "T1J", AS4USER: "OTHER", AS4DATE: "20261027", AS4TIME: "100000" },
      { TRKORR: "SKS", AS4USER: "WRITER", AS4DATE: "20261020", AS4TIME: "100000" }] }; }
    return { values: [] };
  } };
  const { ownerResolver } = require("../review-live");
  const entry = { id: "00734", transport: "TPX", author: "COPIER", time: "2026-10-28T15:48:31" };
  assert.strictEqual(await ownerResolver(api, "ZCL_X", PART)(entry), "WRITER");
  assert.strictEqual(await ownerResolver(api, "ZCL_X", "")(entry), "OTHER");
});

test("an object that one developer's tasks of the request hold is that developer's, every changed line", async () => {
  const { soleHolder, wholeBlame } = require("../review-live");
  const PART = "ZCL_X".padEnd(30, " ") + "RUN";
  const fresh = { id: "00734", transport: "TPX", author: "COPIER", time: "2026-10-28T15:48:31" };
  let holders = [{ TRKORR: "SKS", AS4USER: "WRITER" }, { TRKORR: "SKT", AS4USER: "WRITER" }], asked = "";
  const api = { query: async sql => { asked = sql; return { values: holders }; } };
  const sole = await soleHolder(api, "SKR", { ptype: "METH", part: PART, object: "ZCL_X" }, fresh);
  assert.match(asked, /strkorr = 'SKR'/);
  assert.match(asked, /e071~object = 'METH' AND e071~obj_name = 'ZCL_X {25}RUN'/);
  assert.deepStrictEqual([sole.owner, sole.transport, sole.tasks, sole.id, fresh.owner], ["WRITER", "SKS", ["SKS", "SKT"], "00734", undefined]);
  const blame = wholeBlame([{ op: "=", text: "a." }, { op: "+", text: "b." }, { op: "-", text: "c." }], sole);
  assert.deepStrictEqual(blame.map.map(b => [b.TEXT, b.AUTHOR, b.TASK]), [["b.", "WRITER", "SKS"]]);
  assert.deepStrictEqual(blame.deleted.map(b => [b.TEXT, b.AUTHOR]), [["c.", "WRITER"]]);
  // Any other part by its name: an include.
  await soleHolder(api, "SKR", { ptype: "REPS", part: "ZXINC", object: "ZXINC" }, fresh);
  assert.match(asked, /e071~obj_name IN \('ZXINC'\)/);
  // Tasks of two developers, or none: the versions decide.
  holders = [{ TRKORR: "TY2", AS4USER: "SINEM" }, { TRKORR: "T1J", AS4USER: "VASYL" }];
  assert.strictEqual(await soleHolder(api, "SKR", { ptype: "REPS", part: "ZXINC", object: "ZXINC" }, fresh), null);
  holders = [];
  assert.strictEqual(await soleHolder(api, "SKR", { ptype: "REPS", part: "ZXINC", object: "ZXINC" }, fresh), null);
});

test("a copy of the request is credited to its released task, not to an open task dated before it", async () => {
  const { ownerResolver } = require("../review-live");
  const api = { query: async sql => {
    if (/FROM e070 WHERE trkorr = 'TPX'/.test(sql)) { return { values: [{ TRKORR: "TPX", TRFUNCTION: "T", AS4USER: "COPIER" }] }; }
    if (/object = 'MERG'/.test(sql)) { return { values: [{ OBJ_NAME: "SKR       " }] }; }
    if (/INNER JOIN e071/.test(sql)) { return { values: [
      { TRKORR: "T1J", AS4USER: "VASYL", AS4DATE: "20261025", AS4TIME: "100000", TRSTATUS: "R" },
      { TRKORR: "TY2", AS4USER: "SINEM", AS4DATE: "20261027", AS4TIME: "100000", TRSTATUS: "D" }] }; }
    return { values: [] };
  } };
  const entry = { id: "00520", transport: "TPX", author: "COPIER", time: "2026-10-28T15:48:31" };
  assert.strictEqual(await ownerResolver(api, "ZXINC", "")(entry), "VASYL");
});

test("a version's time is VRSD's, the system's like E070's, not the feed's in ADT's zone", async () => {
  const { ownerResolver } = require("../review-live");
  const api = { query: async sql => {
    if (/FROM vrsd/.test(sql)) { return { values: [{ VERSNO: "00518", DATUM: "20261028", ZEIT: "155507" }] }; }
    if (/FROM e070 WHERE trkorr = 'TP6'/.test(sql)) { return { values: [{ TRKORR: "TP6", TRFUNCTION: "T", AS4USER: "COPIER" }] }; }
    if (/object = 'MERG'/.test(sql)) { return { values: [{ OBJ_NAME: "SKR       " }] }; }
    if (/INNER JOIN e071/.test(sql)) { return { values: [
      { TRKORR: "T1J", AS4USER: "VASYL", AS4DATE: "20261028", AS4TIME: "150000", TRSTATUS: "R" },
      { TRKORR: "TY2", AS4USER: "SINEM", AS4DATE: "20261030", AS4TIME: "164932", TRSTATUS: "D" }] }; }
    return { values: [] };
  } };
  // ADT gives 13:55 for the copy SE80 shows at 15:55; T1J was released at 15:00 system time, before it.
  const entry = { id: "00518", transport: "TP6", author: "COPIER", time: "2026-10-28T13:55:07Z" };
  assert.strictEqual(await ownerResolver(api, "ZXINC", "", { type: "REPS", name: "ZXINC" })(entry), "VASYL");
  assert.strictEqual(await ownerResolver(api, "ZXINC", "")(Object.assign({}, entry)), "SINEM");
});

test("CINC and REPS compare active with the release before foreign copies", async t => {
  const versions = require("../versions-front");
  const owner = "ZCL_DLG_HR_UTILITY_APP", include = owner.padEnd(30, "=") + "CCIMP";
  t.mock.method(versions, "partsOf", async (_, type, name) => type === "CLAS"
    ? [{ name: include, part_type: "CINC" }] : [{ name, part_type: "REPS" }]);
  const api = {
    query: async sql => {
      if (/trfunction = 'T'/.test(sql)) return { values: [{ TRKORR: "COPY" }] };
      if (/FROM e070 WHERE trkorr/.test(sql)) return { values: [{ TRKORR: "K1", TRSTATUS: "D" }] };
      if (/SELECT pgmid, object, obj_name FROM e071/.test(sql)) return { values: [
        { PGMID: "LIMU", OBJECT: "CINC", OBJ_NAME: include }, { PGMID: "LIMU", OBJECT: "REPS", OBJ_NAME: "ZP" }] };
      return { values: [] };
    },
    revisions: async () => [
      { id: "00000", transport: "K1", author: "DEV", uri: "active" },
      { id: "00320", transport: "COPY", author: "OTHER", uri: "copy" },
      { id: "00313", transport: "K0", author: "OLD", uri: "old" }],
    revisionSource: async uri => uri === "old" ? ["WRITE 1."] : ["WRITE 2."]
  };
  const payload = await build(api, "K1");
  assert.deepStrictEqual(payload.OBJ_STATS.map(s => [s.OBJTYPE, s.VERSNO_OLD]), [["CINC", "00313"], ["REPS", "00313"]]);
  assert.ok(payload.DIAG.some(line => line.includes("00320 COPY OTHER [ToC]")));
});

test("one task lookup supplies distinct owners for changed parts, with scoped fallback at the row limit", async () => {
  for (const capped of [false, true]) {
    const names = ["ZFIRST", "ZSECOND"];
    const holders = names.map((OBJ_NAME, i) => ({ OBJ_NAME, OBJECT: "REPS", AS4USER: "DEV" + i, TRKORR: "KT" + i }));
    let joins = 0;
    const api = {
      query: async (sql, limit) => {
        if (sql.includes("INNER JOIN e071")) {
          joins++;
          if (sql.includes("e071~object, e071~obj_name")) return { values: capped ? Array(limit).fill(holders[0]) : holders };
          return { values: holders.filter(h => sql.includes(h.OBJ_NAME)) };
        }
        if (sql.includes("FROM e070 WHERE trkorr")) return { values: [{ TRKORR: "K1", TRSTATUS: "R" }] };
        if (sql.includes("FROM e070 WHERE strkorr")) return { values: [{ TRKORR: "K1T" }] };
        if (sql.includes("SELECT pgmid, object, obj_name FROM e071")) return { values: names.map(OBJ_NAME => ({ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME })) };
        return { values: [] };
      },
      revisions: async () => FEED,
      revisionSource: async uri => uri === "/p/1" ? "a." : "a.\nb.\nb."
    };
    const result = await build(api, "K1", undefined, true, true);
    assert.deepStrictEqual(result.MISSING, []);
    assert.deepStrictEqual(result.OBJ_STATS.map(s => s.AUTHOR), ["DEV0", "DEV1"]);
    assert.deepStrictEqual(result.DIFF_DATA.map(d => d.BLAME_MAP.map(r => r.AUTHOR)), [["DEV0","DEV0"],["DEV1","DEV1"]]);
    assert.strictEqual(joins, capped ? 3 : 1);
  }
});

test("large change runs keep AVE first-match ordering for duplicate, contained and structural lines", () => {
  const { countChanges } = require("../review-live"), { hasCommonChars } = require("../ave-diff");
  const adds = Array.from({length: 100}, (_, i) => ["ABC.", "XXXabc", "ENDIF.", "WRITE bar.", "xyz"][i % 5]);
  const dels = Array.from({length: 100}, (_, i) => ["* ABC.", "abc", "ENDDO.", "xyz xyz", "WRITE foo.", "XYZ"][i % 6]);
  const remaining = adds.slice();
  for (const text of dels) {
    const i = remaining.findIndex(a => hasCommonChars(text, a));
    if (i >= 0) remaining.splice(i, 1);
  }
  const ops = dels.map(text => ({op:"-", text})).concat(adds.map(text => ({op:"+", text})));
  const mod = adds.length - remaining.length;
  assert.deepStrictEqual(countChanges(ops), {ins: remaining.length, del: dels.length - mod, mod});
});

test("a class carried whole keeps its other changed methods when a task names one of them", async () => {
  const NAME = "ZCL_WHOLE";
  const source = (one, two) => ["CLASS zcl_whole DEFINITION.", "PUBLIC SECTION.", "METHODS one.", "METHODS two.", "ENDCLASS.",
    "CLASS zcl_whole IMPLEMENTATION.", "METHOD one.", "WRITE " + one + ".", "ENDMETHOD.",
    "METHOD two.", "WRITE " + two + ".", "ENDMETHOD.", "ENDCLASS."].join("\n");
  const whole = { PGMID: "R3TR", OBJECT: "CLAS", OBJ_NAME: NAME };
  const method = { PGMID: "LIMU", OBJECT: "METH", OBJ_NAME: NAME.padEnd(30, " ") + "ONE" };
  const alone = { PGMID: "LIMU", OBJECT: "METH", OBJ_NAME: NAME };
  const reviewed = async keys => {
    const payload = await build({
      query: async sql => ({ values: /FROM e070 WHERE trkorr = /.test(sql) ? [{ TRKORR: "REQ", TRSTATUS: "D" }]
        : /^SELECT pgmid, object, obj_name FROM e071/.test(sql) ? keys : [] }),
      revisions: async () => [{ id: "00000", transport: "REQ", author: "DEV", uri: "new", time: "" },
        { id: "00001", transport: "OLD", author: "DEV", uri: "whole-old", time: "" }],
      revisionSource: async uri => uri === "new" ? source(2, 2) : source(1, 1),
      currentSource: async (url, include) => { if (include && include !== "main") { throw new Error("404 not found"); } return source(2, 2); }
    }, "REQ", () => {}, true);
    return payload.OBJ_STATS.map(s => s.DISPLAY_NAME).sort();
  };
  assert.deepEqual(await reviewed([whole, method]), ["ONE", "TWO"]);
  assert.deepEqual(await reviewed([method, whole]), ["ONE", "TWO"]);
  assert.deepEqual(await reviewed([whole, alone]), ["ONE", "TWO"]);
  assert.deepEqual(await reviewed([method]), ["ONE"]);
});
