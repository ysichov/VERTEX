"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { overwritten } = require("../review-compare");
const { request } = require("../review-front");
const { SERVICES } = require("../../org.vertex.abap.ui/resources/tool-routes.js");

const l = text => text.split("|");
const seen = blocks => blocks.map(b => b.ops.filter(o => o.unexplained).map(o => o.op + o.text).join("|"));

test("the request's own change is no difference, formatting is none either", () => {
  assert.deepEqual(overwritten(l("a = 1.|b = 1."), l("a = 2.|b = 1.|c = 1."), l("a = 1.|b = 1.")), []);
  assert.deepEqual(overwritten(l("a = 1.|b = 1."), l("a = 2.|b = 1."), l("  A  =  1.|B = 1.")), []);
});
test("a line only the other system has is lost, one deleted there comes back", () => {
  const lost = overwritten(l("a = 1.|b = 1."), l("a = 2.|b = 1."), l("a = 1.|theirs = 1.|b = 1."));
  assert.deepEqual(seen(lost), ["-theirs = 1."]); assert.deepEqual([lost[0].lost, lost[0].restored], [1, 0]);
  const back = overwritten(l("a = 1.|gone = 1.|b = 1."), l("a = 1.|gone = 1.|b = 2."), l("a = 1.|b = 1."));
  assert.deepEqual(seen(back), ["+gone = 1."]); assert.equal(back[0].restored, 1);
});
test("one changed line of the request explains one line there, not every equal one", () => {
  assert.deepEqual(seen(overwritten(l("x.|dup.|y."), l("x.|y."), l("x.|dup.|y.|dup.|z.|y."))).join("|").match(/-dup\./g).length, 1);
});
test("literals count, a moved line does not, METHOD around the body does not", () => {
  assert.equal(overwritten(l("w 'a'.|b."), l("w 'a'.|b."), l("w 'A'.|b.")).length, 1);
  assert.deepEqual(overwritten(l("a.|b.|c."), l("a.|b.|c."), l("c.|a.|b.")), []);
  assert.deepEqual(overwritten(l("a = 1."), l("METHOD m.|a = 1.|ENDMETHOD."), l("a = 1.")), []);
});
test("sources without a common line are not compared", () => assert.equal(overwritten(l("a."), l("b."), l("c.")), null));

// Two systems: the request changed ZREP here; the other one has a line of its own.
function system({ feed, texts, trdir = ["ZREP"], request: known = true, merged = [] }) {
  return { user: async () => "DEV", query: async sql => ({ values:
      /FROM e070 WHERE trkorr = /.test(sql) ? (known ? [{ TRKORR: "K1", TRSTATUS: "D" }] : [])
      : /object = 'MERG' AND trkorr/.test(sql) ? merged.filter(m => sql.includes("'" + m.TRKORR + "'"))
      : /FROM e071 WHERE trkorr/.test(sql) ? [{ PGMID: "R3TR", OBJECT: "PROG", OBJ_NAME: "ZREP" }]
      : /SELECT name FROM trdir/.test(sql) ? trdir.map(NAME => ({ NAME }))
      : /SELECT subc FROM trdir/.test(sql) ? [{ SUBC: "1" }] : [] }),
    revisions: async () => feed.map(([id, transport]) => ({ id, transport, author: "DEV", uri: "v:" + id, time: "" })),
    revisionSource: async uri => texts[uri.slice(2)], currentSource: async () => texts["00000"] };
}
const here = (extra = {}) => system({ feed: [["00000", "K1"], ["00002", "K0"], ["00001", "K9"]],
  texts: { "00000": "a = 3.\nb = 1.\n", "00002": "a = 2.\nb = 1.\n", "00001": "a = 1.\nb = 1.\n" }, ...extra });
const ask = (local, other) => request(local, SERVICES.versions.review(["K1", "", "", "", "", "", "", "", "", "ER4"]), undefined,
  { mode: "file", wanted: "file", read: async () => null, where: () => "", otherSystems: () => ["ER4"],
    otherSystem: async name => { assert.equal(name, "ER4"); if (!other) { throw new Error("logon failed"); } return other; } });

test("the other system's own line is reported, against its active version", async () => {
  const answer = await ask(here(), system({ known: false, feed: [["00000", "X1"], ["00001", "K0"]],
    texts: { "00000": "a = 2.\ntheirs = 1.\nb = 1.\n" } }));
  assert.equal(answer.error, undefined);
  assert.deepEqual(answer.parts.map(p => [p.name, p.against, seen(p.blocks)]), [["ZREP", "active version", ["-theirs = 1."]]]);
});
test("requests before this one that are not there yet are not its differences", async () => {
  const other = system({ feed: [["00000", ""], ["00001", "K9"]], texts: { "00000": "a = 1.\nb = 1.\n" } });
  const answer = await ask(here(), other);
  assert.deepEqual([answer.parts.length, answer.same], [0, 1]);
  // The same, recorded there under a transport of copies.
  const copied = await ask(here(), system({ feed: [["00000", ""], ["00001", "T9"]], texts: { "00000": "a = 1.\nb = 1.\n" },
    merged: [{ TRKORR: "T9", OBJ_NAME: "K9        20261201" }] }));
  assert.equal(copied.same, 1);
});
test("already moved, the request is compared with the version it met there", async () => {
  const answer = await ask(here(), system({ feed: [["00000", "K1"], ["00002", "K1"], ["00001", "X1"]],
    texts: { "00000": "a = 3.\nb = 1.\n", "00001": "a = 2.\ntheirs = 1.\nb = 1.\n" } }));
  assert.equal(answer.parts[0].against, "version 1 (X1)"); assert.deepEqual(seen(answer.parts[0].blocks), ["-theirs = 1."]);
});
test("an object not there yet and a failed logon are said", async () => {
  assert.deepEqual((await ask(here(), system({ trdir: [], feed: [], texts: {} }))).absent, ["ZREP"]);
  assert.match((await ask(here(), null)).error, /logon failed/);
});
