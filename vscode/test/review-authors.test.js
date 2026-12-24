"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { nameAuthors } = require("../review-authors");
const { build } = require("../review-live");
const { summarize, request } = require("../review-front");

// Lines of a version two developers' tasks went into; DEVB's was released last.
const blameOf = (ops, among = ["DEVA", "DEVB"]) => { const entry = o => Object.assign({ TEXT: o.text, AUTHOR: "DEVB" }, among ? { AMONG: among } : {});
  return { map: ops.filter(o => o.op === "+").map(entry), deleted: ops.filter(o => o.op === "-").map(entry) }; };
const opsOf = lines => lines.map(l => ({ op: l[0], text: l.slice(1) }));
const authors = blame => blame.map.concat(blame.deleted).map(b => b.AUTHOR + (b.BY_COMMENT ? "" : b.BY_LAST_TASK ? "?" : "!"));

test("a history line names its developer, the code marked with its request goes with it, and so does its block", async () => {
  const ops = opsOf(["+*27.11.2026| DEVA | A4HK900010 | INC1", "=x.", "+*10.12.2026| DEVB | B4HK900020 | DMND2", "=y.",
    "-IF old = 1.", "+*IF old = 1.", "+IF new = 1. \"ins A4HK900010", "=z.", "+b = 1. \"INS DMND2 B4HK900020", "=q.", "+unmarked = 1."]);
  const blame = blameOf(ops), said = await nameAuthors(ops, blame);
  assert.deepEqual(authors(blame), ["DEVA", "DEVB", "DEVA", "DEVA", "DEVB", "DEVB?", "DEVA"]);
  assert.deepEqual(said.requests, ["A4HK900010 = DEVA", "B4HK900020 = DEVB"]);
  assert.deepEqual([said.named, said.unnamed, [...said.blocks.values()]], [6, ["10: + unmarked = 1."], ["DEVA", "DEVB", "DEVA", "DEVB"]]);
  assert.ok(blame.map.every(b => !b.AMONG), "what is saved names one developer");
});
test("only a comment names, and only a history line the request added", async () => {
  const ops = opsOf(["=*01.01.2020| DEVA | A4HK900001 | old", "+a = 'DEVA A4HK900010'.", "=x.", "+c = 1. \"ins A4HK900001"]);
  const blame = blameOf(ops);
  await nameAuthors(ops, blame);
  assert.deepEqual(authors(blame), ["DEVB?", "DEVB?"]);
});
test("a number without a history line is its owner's, unless the old source has it", async () => {
  const ops = opsOf(["=old = 1. \"ins A4HK900001", "+a = 1. \"ins A4HK900030", "=x.", "+b = 1. \"ins A4HK900001", "=y.", "+c = 1. \"ins B4HK900099", "=z.", "+d = 1. \"A4HK900050"]);
  const blame = blameOf(ops), asked = [];
  const said = await nameAuthors(ops, blame, async numbers => { asked.push(...numbers); return new Map([["A4HK900030", "DEVA"], ["A4HK900050", "LEAD"]]); }, new Set(["A4HK900050"]));
  assert.deepEqual(asked, ["A4HK900030", "B4HK900099", "A4HK900050"]);
  assert.deepEqual(authors(blame), ["DEVA", "DEVB?", "DEVB", "DEVB?"]);
  assert.deepEqual([said.requests, said.unnamed.length], [["A4HK900030 = DEVA (its owner)", "B4HK900099 = DEVB (the only developer no other number names)"], 2]);
});
test("a change carried over by a developer its history line does not name is theirs", async () => {
  const ops = opsOf(["+*27.11.2026| FAR1 | B4HK900010 | INC1", "=x.", "+*10.12.2026| DEVB | A4HK900020 | DMND2", "=y.",
    "-IF old = 1.", "+*IF old = 1. \"del B4HK900010", "+IF new = 1. \"ins B4HK900010", "=z.", "+b = 1. \"INS DMND2 A4HK900020", "=q.", "+unmarked = 1."]);
  const own = new Set(["A4HK900020"]), blame = blameOf(ops), said = await nameAuthors(ops, blame, async () => new Map(), own);
  assert.deepEqual(authors(blame), ["DEVA", "DEVB", "DEVA", "DEVA", "DEVB", "DEVB?", "DEVA"]);
  assert.deepEqual(said.requests, ["A4HK900020 = DEVB", "B4HK900010 = DEVA (the only developer no other number names)"]);
  // Two developers are left for the number: nobody can be told.
  const three = blameOf(ops, ["DEVA", "DEVB", "DEVC"]); await nameAuthors(ops, three, async () => new Map(), own);
  assert.deepEqual(authors(three), ["DEVB?", "DEVB", "DEVB?", "DEVB?", "DEVB", "DEVB?", "DEVB?"]);
});
test("a line the versions already give to one developer stays theirs, and a stranger is not taken as its author", async () => {
  const ops = opsOf(["+*1| DEVA | A4HK900010", "=x.", "+*2| DEVC | A4HK900030", "=y.", "+a = 1. \"A4HK900030"]);
  const sure = blameOf(ops, null);
  assert.equal(await nameAuthors(ops, sure), null); assert.deepEqual(authors(sure), ["DEVB!", "DEVB!", "DEVB!"]);
  const blame = blameOf(ops); await nameAuthors(ops, blame);
  assert.deepEqual(authors(blame), ["DEVA", "DEVB", "DEVB"]);
});

/* The request's first version is a transport of copies made after two developers' tasks were released: it holds both
   changes. What came later is one developer's. */
const PART = "ZCL_U".padEnd(30, "=") + "CCIMP";
const old = ["* history", "FORM a.", "IF x = 1.", "ENDIF.", "ENDFORM.", "FORM b.", "ENDFORM."];
const first = ["* history", "*27.11.2026| DEVA | B4HK900010 | INC1", "*10.12.2026| DEVB | A4HK900020 | DMND2", "FORM a.", "IF x = 2. \"ins B4HK900010", "ENDIF.",
  "ENDFORM.", "FORM b.", "plain = 1.", "ENDFORM."];
const now = [...first, "later = 1."];
function api(author = "DEVA") {
  const tasks = [["TB3", "DEVB", "20261221", "143917"], ["TB1", "DEVB", "20261215", "092712"], ["TA1", "DEVA", "20261214", "102029"]]
    .map(([TRKORR, AS4USER, AS4DATE, AS4TIME]) => ({ TRKORR, AS4USER, AS4DATE, AS4TIME, TRSTATUS: "R", OBJECT: "CINC", OBJ_NAME: PART }));
  const feed = [["00000", "K1", now, "20261223", "140104"], ["00003", "TC2", now, "20261221", "155948"], ["00002", "TC1", first, "20261215", "133406"], ["00001", "K0", old, "20261125", "160024"]];
  const text = Object.fromEntries(feed.map(f => [f[0], f[2].join("\n").replace("| DEVA |", "| " + author + " |")]));
  return { user: async () => "DEVB", query: async sql => { const eq = (/trkorr = '([^']*)'/.exec(sql) || [])[1]; return { values:
      /INNER JOIN e071/.test(sql) ? tasks : /FROM usr21/.test(sql) ? [{ BNAME: "DEVA", NAME_TEXT: "Dev A" }, { BNAME: "DEVB", NAME_TEXT: "Dev B" }]
      : /SELECT trkorr, trfunction, strkorr/.test(sql) ? [{ TRKORR: eq, TRFUNCTION: /^TC/.test(eq) ? "T" : "K", STRKORR: "", AS4USER: "COPIER" }]
      : /trfunction = 'T'/.test(sql) ? [{ TRKORR: "TC1" }, { TRKORR: "TC2" }] : /obj_name LIKE 'K1%'/.test(sql) ? [{ TRKORR: "TC1", OBJ_NAME: "K1" }, { TRKORR: "TC2", OBJ_NAME: "K1" }]
      : /object = 'MERG'/.test(sql) ? [{ OBJ_NAME: "K1" }] : /FROM e070 WHERE trkorr = 'K1'/.test(sql) ? [{ TRKORR: "K1", TRSTATUS: "D" }]
      : /FROM e070 WHERE strkorr/.test(sql) ? tasks : /SELECT pgmid/.test(sql) ? [{ PGMID: "LIMU", OBJECT: "CINC", OBJ_NAME: PART }]
      : /FROM vrsd/.test(sql) ? feed.map(f => ({ VERSNO: f[0], DATUM: f[3], ZEIT: f[4] })) : [] }; },
    classComponents: async () => ({ components: [] }),
    currentSource: async (url, include) => { if (include === "implementations") { return text["00000"]; } if (include && include !== "main") { throw new Error("404 not found"); }
      return "CLASS zcl_u DEFINITION.\nPUBLIC SECTION.\nENDCLASS.\nCLASS zcl_u IMPLEMENTATION.\nENDCLASS."; },
    revisions: async () => feed.map(([id, transport]) => ({ id, transport, author: "COPIER", uri: "v:" + id, time: "" })), revisionSource: async uri => text[uri.slice(2)] };
}
test("the first version after both developers released is not one developer's", async () => {
  const payload = await build(api(), "K1", () => {}, true, true);
  assert.deepEqual(payload.DIFF_DATA[0].BLAME_MAP.map(b => [b.TEXT.slice(0, 11), b.AUTHOR]), [["*27.11.2026", "DEVA"], ["*10.12.2026", "DEVB"],
    ["IF x = 2. \"", "DEVA"], ["plain = 1.", "DEVB"], ["later = 1.", "DEVB"]]);
  assert.deepEqual(payload.DIFF_DATA[0].BLAME_MAP.map(b => b.BY_COMMENT ? "comment" : b.BY_LAST_TASK ? "last task" : "version"), ["comment", "comment", "comment", "last task", "version"]);
  assert.ok(payload.DIAG.some(l => /BLAME .*00002 TC1 = DEVB by TB1 at .*; it holds TA1 DEVA and TB1 DEVB/.test(l)));
  assert.ok(payload.DIAG.some(l => /COMMENTS B4HK900010 = DEVA, A4HK900020 = DEVB; 4 line\(s\) named by them$/.test(l)), payload.DIAG.join("\n"));
  const at = payload.DIAG.findIndex(l => /UNNAMED 1 line/.test(l));
  assert.equal(payload.DIAG[at + 1], "    9: + plain = 1.");
  const { developers } = summarize(payload);
  assert.deepEqual(developers.map(d => [d.author, d.author_name, d.inserted + d.modified + d.deleted]).sort(),
    [["DEVA", "Dev A", 2], ["DEVB", "Dev B", 3]].sort());
  assert.equal(developers.reduce((n, d) => n + d.hunks, 0), payload.HUNKS.length);
});
test("the build gives a carried-over change to the developer whose task brought it", async () => {
  const payload = await build(api("FAR1"), "K1", () => {}, true, true);
  assert.deepEqual(payload.DIFF_DATA[0].BLAME_MAP.map(b => [b.TEXT.slice(0, 11), b.AUTHOR]), [["*27.11.2026", "DEVA"], ["*10.12.2026", "DEVB"],
    ["IF x = 2. \"", "DEVA"], ["plain = 1.", "DEVB"], ["later = 1.", "DEVB"]]);
  assert.ok(payload.DIAG.some(l => /COMMENTS A4HK900020 = DEVB, B4HK900010 = DEVA \(the only developer no other number names\); 4 line\(s\) named by them$/.test(l)), payload.DIAG.join("\n"));
  assert.deepEqual(summarize(payload).developers.map(d => d.author).sort(), ["DEVA", "DEVB"]);
});
test("two history lines in one block keep their own developers on the page", async () => {
  const saved = Object.assign({}, await build(api(), "K1", () => {}, true, true), { LAST_SAVED_AT: "20261224060705", LAST_SAVED_BY: "DEVB" });
  const io = { mode: "file", wanted: "file", canStore: false, hasFolder: true, read: async () => JSON.stringify(saved), where: () => "K1.json" };
  const part = await request(api(), "/sap/bc/adt/vertex/review/K1?part=" + encodeURIComponent(PART) + "&ptype=CINC&blame=1", undefined, io);
  assert.deepEqual(part.ops.filter(o => /^\*\d/.test(o.text)).map(o => o.who.author_name), ["Dev A", "Dev B"]);
});
test("a repeated line without a mark goes with its block, not with the task released last", async () => {
  const ops = opsOf(["+IF a = 1. \"ins A4HK900010", "+ENDIF.", "+ENDIF.", "=x.", "+*27.11| DEVA | A4HK900010", "=y.", "+*10.12| DEVB | A4HK900020", "=z.", "+IF b = 1. \"ins A4HK900020", "+ENDIF."]);
  const blame = blameOf(ops), said = await nameAuthors(ops, blame);
  assert.equal(said.blocks.get(1), "DEVA");
  const saved = { LAST_SAVED_AT: "20261224060705", LAST_SAVED_BY: "X", OBJ_STATS: [{ OBJTYPE: "REPS", OBJ_NAME: "ZP", INS_COUNT: 1, HUNK_COUNT: 1 }],
    HUNKS: [{ HUNK_KEY: "REPS~ZP~1", OBJTYPE: "REPS", OBJ_NAME: "ZP", HUNK_NO: 1, START_LINE: 1, AUTHOR: said.blocks.get(1), VERSNO_OLD: "1", VERSNO_NEW: "2" }],
    DIFF_DATA: [{ KEY: { OBJTYPE: "REPS", OBJNAME: "ZP", VERSNO_O: "1", VERSNO_N: "2" }, DIFF: ops.map(o => ({ OP: o.op, TEXT: o.text })), BLAME_MAP: blame.map, BLAME_DELETED: [] }] };
  const io = { mode: "file", wanted: "file", canStore: false, hasFolder: true, read: async () => JSON.stringify(saved), where: () => "K1.json" };
  const part = await request(api(), "/sap/bc/adt/vertex/review/K1?part=ZP&ptype=REPS&blame=1", undefined, io);
  assert.deepEqual(part.ops.filter(o => o.op === "+").map(o => o.who.author), ["DEVA", "DEVA", "DEVA", "DEVA", "DEVB", "DEVB", "DEVB"]);
});
