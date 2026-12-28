"use strict";
/* Blame of selected lines: the walk back through an object's versions, and what it says about each line. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { blame, follow, label } = require("../code-blame");

const entry = (id, author, transport) => ({ id, uri: "/v/" + id, author, transport, time: "2025-01-" + (id === "00000" ? "09" : id.slice(-2)) + "T10:00:00Z" });

/* A system with a feed and its texts; TASKS are rows of E070/E071 for one request. */
function system(sources, feed, { copies = [], tasks = [], functions = {} } = {}) {
  const read = [];
  return { read, revisions: async () => feed, revisionSource: async uri => { read.push(uri.slice(-5)); return sources[uri.slice(-5)]; },
    query: async sql => {
      if (/trfunction = 'T'/.test(sql)) { return { values: copies.map(TRKORR => ({ TRKORR })) }; }
      if (/FROM e07t/.test(sql)) { return { values: [{ TRKORR: "A4HK900002", LANGU: "D", AS4TEXT: "Steuer" }, { TRKORR: "A4HK900002", LANGU: "E", AS4TEXT: "TAX-7 Tax rounding" }] }; }
      if (/FROM usr21/.test(sql)) { return { values: [{ BNAME: "ANNA", NAME_TEXT: "Anna K" }] }; }
      if (/INNER JOIN e071/.test(sql)) { return { values: tasks }; }
      const one = /FROM e070 WHERE trkorr = '([^']+)'/.exec(sql);
      if (one && functions[one[1]]) { return { values: [{ TRKORR: one[1], TRFUNCTION: functions[one[1]], STRKORR: "", AS4USER: "LEAD" }] }; }
      return { values: [] };
    } };
}
const PROG = { object_name: "ZPROG", object_type: "PROG", object_url: "/sap/bc/adt/programs/programs/zprog", include: "main" };

test("each line gets the version it came in with, equal lines are told apart by their place", async () => {
  const api = system({ "00001": "IF a.\n  x.\nENDIF.", "00002": "IF b.\n  y.\nENDIF.\nIF a.\n  x.\nENDIF.", "00000": "IF b.\n  y.\nENDIF.\nIF a.\n  x.\nENDIF." },
    [entry("00001", "BOB", "A4HK900001"), entry("00000", "BOB", ""), entry("00002", "ANNA", "A4HK900002")]);
  const { rows } = await blame(api, PROG, "IF b.\n  y.\nENDIF.\nIF a.\n  x.\nENDIF.\n", 0, 5);
  assert.deepEqual(rows.map(r => [r.line, r.version, r.users[0], r.oldest]), [
    [0, "00002", "ANNA", false], [1, "00002", "ANNA", false], [2, "00002", "ANNA", false],
    [3, "00001", "BOB", true], [4, "00001", "BOB", true], [5, "00001", "BOB", true]]);
  assert.deepEqual(rows[0].names, ["Anna K"]);
  assert.match(label(rows[0]), /^ANNA · 2025-01-02 · A4HK900002 · TAX-7 Tax rounding$/);
  assert.match(label(rows[3]), /oldest version kept, may be older/);
});

test("the walk ends once every selected line has its version", async () => {
  const sources = { "00000": "a\nb\nnew", "00005": "a\nb\nnew", "00004": "a\nb", "00003": "a", "00002": "a", "00001": "a" };
  const api = system(sources, Object.keys(sources).map(id => entry(id, "U" + id.slice(-1), id === "00000" ? "" : "K" + id)));
  assert.equal((await blame(api, PROG, "a\nb\nnew", 2, 2)).rows[0].version, "00005");
  assert.deepEqual(api.read, ["00000", "00005", "00004"]);
});

test("a change of case or indentation is no authorship; a line changed in the tab is not in SAP yet", async () => {
  const api = system({ "00001": "write a.\nwrite b.", "00002": "  WRITE a.\n  WRITE b.", "00000": "  WRITE a.\n  WRITE b." },
    [entry("00000", "BOB", ""), entry("00002", "ANNA", "A4HK900002"), entry("00001", "BOB", "A4HK900001")]);
  const { rows } = await blame(api, PROG, "  WRITE a.\n  WRITE c.", 0, 1);
  assert.equal(rows[0].version, "00001");
  assert.equal(rows[1].entry, null);
  assert.equal(label(rows[1]), "Not in an active version yet");
});

test("a transport of copies names no line: the version of the request itself does", async () => {
  const api = system({ "00001": "a", "00002": "a\nb", "00003": "a\nb", "00000": "a\nb" },
    [entry("00000", "BOB", ""), entry("00003", "ANNA", "A4HK900002"), entry("00002", "ADMIN", "A4HK900009"), entry("00001", "BOB", "A4HK900001")],
    { copies: ["A4HK900009"] });
  assert.equal((await blame(api, PROG, "a\nb", 1, 1)).rows[0].request, "A4HK900002");
});

test("the developer of the released task is named, and all of them when one version brings several", async () => {
  const task = (TRKORR, AS4USER, time) => ({ TRKORR, AS4USER, AS4DATE: "20250102", AS4TIME: time, TRSTATUS: "R" });
  const feed = () => [entry("00002", "LEAD", "A4HK900002"), entry("00001", "BOB", "")].map(e => ({ ...e, time: e.time.replace("Z", "") }));
  const sources = { "00001": "a", "00002": "a\nb" };
  const one = system(sources, feed(), { functions: { A4HK900002: "K" }, tasks: [task("A4HK900003", "ANNA", "090000")] });
  assert.deepEqual((await blame(one, PROG, "a\nb", 1, 1)).rows[0].users, ["ANNA"]);
  const two = system(sources, feed(), { functions: { A4HK900002: "K" }, tasks: [task("A4HK900003", "ANNA", "090000"), task("A4HK900004", "CARL", "080000")] });
  assert.deepEqual((await blame(two, PROG, "a\nb", 1, 1)).rows[0].users.sort(), ["ANNA", "CARL"]);
});

test("a selection inside one method follows the method, also where it moved in the class", async () => {
  const klass = (...methods) => "CLASS zcl_x DEFINITION.\n  PUBLIC SECTION.\n    METHODS a.\n    METHODS b.\nENDCLASS.\nCLASS zcl_x IMPLEMENTATION.\n"
    + methods.map(([name, body]) => "  METHOD " + name + ".\n    " + body + "\n  ENDMETHOD.").join("\n") + "\nENDCLASS.";
  const now = klass(["b", "y = 2."], ["a", "x = 1."]);
  const api = system({ "00001": klass(["a", "x = 1."], ["b", "y = 1."]), "00002": now, "00000": now },
    [entry("00000", "BOB", ""), entry("00002", "ANNA", "A4HK900002"), entry("00001", "BOB", "A4HK900001")]);
  const at = now.split("\n").findIndex(line => /x = 1/.test(line));
  const { rows } = await blame(api, { object_name: "ZCL_X", object_type: "CLAS", object_url: "/sap/bc/adt/oo/classes/zcl_x", include: "main" }, now, at, at);
  assert.deepEqual([rows[0].line, rows[0].version], [at, "00001"]);
});

test("an object without versions is an error, not an empty blame", async () => {
  await assert.rejects(blame(system({}, []), PROG, "a", 0, 0), /SAP keeps no versions of ZPROG/);
});

test("a long random history: every line is credited to the version that inserted it", async () => {
  let seed = 7, next = 0;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  let lines = Array.from({ length: 20 }, () => ({ text: "L" + next++, by: "00001" }));
  const feed = [], sources = {};
  for (let v = 1; v <= 25; v++) {
    const id = String(v).padStart(5, "0");
    if (v > 1) {
      lines = lines.filter(() => random(12) > 0);
      lines.splice(random(lines.length + 1), 0, ...Array.from({ length: 1 + random(3) }, () => ({ text: "L" + next++, by: id })));
    }
    sources[id] = lines.map(l => l.text); feed.unshift({ id });
  }
  const items = await follow(lines.map(l => l.text), lines.map((_, i) => i), feed, async e => sources[e.id]);
  assert.deepEqual(items.map(i => i.entry.id), lines.map(l => l.by));
});
