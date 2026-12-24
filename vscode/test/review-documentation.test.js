"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const { markOthers } = require("../review-authors");
const { hunkRanges } = require("../review-hunks");
const { request } = require("../review-front");

const page = require("./tools-page").toolsPage("versions.html");
const cut = (from, to) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));
const OWN = "A4HK900020", TASK = "A4HK900021", OTHER = "B4HK900010";
const opsOf = lines => lines.map(l => ({ op: l[0], text: l.slice(1) }));
const LINES = ["=* history", "=*01.01.2020| DEVA | A4HK900001 | old", "+*27.11.2026| DEVA | " + OTHER + " | INC1", "=x.", "+*10.12.2026| DEVB | " + OWN + " | DMND2", "=y.",
  "-IF a = 1.", "+IF a = 2. \"ins " + OTHER, "=z.", "+b = 1. \"ins " + TASK, "=q.", "-c = 1. \"ins A4HK900001", "+*c = 1. \"ins A4HK900001", "=r.", "+plain = 1."];
function marked(lines, own = [OWN, TASK]) {
  const ops = opsOf(lines), blocks = hunkRanges(ops).map((r, i) => Object.assign({ hunk_no: i + 1, change_kind: "changed" }, r));
  markOthers(ops, blocks, new Set(own));
  return { ops, blocks };
}
function context() {
  const said = [], asked = [], state = { objectName: () => OWN, status: t => said.push(t), sdeReviewAsk: j => asked.push(JSON.parse(j)), document: { createElement: () => ({ style: {} }) }, said, asked };
  vm.runInNewContext(cut("var review_ops = []", "function askReview(") + cut("function askReview(", "/* ASK AI beside") + cut("var REVIEW_PROMPT =", "function copyText(")
    + cut("var personView = null;", "function renderPersonParts(") + "\nfunction askWithPrompt(c, k) { c.prompt_kind = k; sdeReviewAsk(JSON.stringify(c)); }", state);
  return state;
}

test("a block marked with another request only is that request's; old marks and blocks without a mark are not", () => {
  const { blocks } = marked(LINES);
  assert.deepEqual(blocks.map(b => b.other_requests || null), [[OTHER], null, [OTHER], null, null, null]);
});
test("the technical documentation leaves the other request's changes out, the review keeps them", () => {
  const body = marked(LINES), state = context(), scope = { object: { display_name: "ZP", obj_name: "ZP", objtype: "REPS" }, body };
  for (const full of [false, true]) {
    const text = state.reviewPrompt(full, scope, "technical");
    assert.doesNotMatch(text, /[+-] .*(INC1|a = [12])/); assert.match(text, /\+ b = 1\./); assert.match(text, /\+ plain = 1\./); assert.match(text, /- c = 1\./);
    assert.match(state.reviewPrompt(full, scope, "review"), /\+ IF a = 2\./);
  }
  assert.match(state.reviewPrompt(true, scope, "technical"), /\n  IF a = 2\./, "in the whole source it stands as it is now");
  assert.match(state.reviewPrompt(false, scope, "technical"), /@@ #4 L\d+ @@/, "the blocks keep their numbers");
  assert.equal(state.documentationLeft([scope]).text, "Technical documentation leaves out 2 blocks marked with other requests: " + OTHER + ".");
});
test("in a block naming both requests only the other's own line goes", () => {
  const body = marked(["=* history", "+*27.11.2026| DEVA | " + OTHER + " | INC1", "+*10.12.2026| DEVB | " + OWN + " | DMND2", "=x."]);
  const text = context().reviewPrompt(false, { object: { display_name: "ZP" }, body }, "technical");
  assert.match(text, /\n {2}\*27\.11\.2026/); assert.match(text, /\+ \*10\.12\.2026/);
});
test("a created object is documented whole, whatever its copied header names", () => {
  const body = marked(["+REPORT zp.", "+*27.11.2026| DEVA | " + OTHER, "+a = 1."]), scope = { object: { display_name: "ZP", is_created: true }, body }, state = context();
  assert.match(state.reviewPrompt(false, scope, "technical"), /NEW object ZP[\s\S]*\+ a = 1\./); assert.equal(state.documentationLeft([scope]).text, "");
});
test("all changed objects: one changed by the other request alone is not named, and ASK AI sends the same blocks", () => {
  const state = context();
  state.personView = { title: "Review: K", selector: "A:", filter: "all", parts: [
    { object: { display_name: "ZMINE", obj_name: "ZMINE", objtype: "REPS" }, body: marked(LINES) },
    { object: { display_name: "ZTHEIRS", obj_name: "ZTHEIRS", objtype: "REPS" }, body: marked(["=x.", "+a = 1. \"ins " + OTHER]) }] };
  vm.runInContext("promptKind = 'technical'", state);
  assert.doesNotMatch(state.personPrompt(false), /ZTHEIRS|[+-] .*INC1/); assert.match(state.personPrompt(false, "review"), /ZTHEIRS/);
  state.askPersonReview();
  assert.deepEqual(state.asked[0].blocks.map(b => [b.object, b.block]), [["ZMINE", 2], ["ZMINE", 4], ["ZMINE", 5], ["ZMINE", 6]]);
  assert.match(state.said[0], /leaves out 3 blocks/);
  const only = state.personView.parts[1];
  state.askReview(null, only, "technical");
  assert.equal(state.asked.length, 1); assert.match(state.said.at(-1), /Nothing is left to document/);
});
test("a saved review is marked when it is read: the request's tasks are its own", async () => {
  const ops = opsOf(LINES), ranges = hunkRanges(ops);
  const saved = { LAST_SAVED_AT: "20261224060705", LAST_SAVED_BY: "X", OBJ_STATS: [{ OBJTYPE: "REPS", OBJ_NAME: "ZP", INS_COUNT: 1, HUNK_COUNT: ranges.length }],
    HUNKS: ranges.map((r, i) => ({ HUNK_KEY: "REPS~ZP~" + (i + 1), OBJTYPE: "REPS", OBJ_NAME: "ZP", HUNK_NO: i + 1, START_LINE: r.start_line, AUTHOR: "DEVB", VERSNO_OLD: "1", VERSNO_NEW: "2" })),
    DIFF_DATA: [{ KEY: { OBJTYPE: "REPS", OBJNAME: "ZP", VERSNO_O: "1", VERSNO_N: "2" }, DIFF: ops.map(o => ({ OP: o.op, TEXT: o.text })) }] };
  const io = { mode: "file", wanted: "file", canStore: false, hasFolder: true, read: async () => JSON.stringify(saved), where: () => "K.json" };
  const api = { user: async () => "DEV", query: async sql => ({ values: /strkorr = /.test(sql) ? [{ TRKORR: OWN, STRKORR: "" }, { TRKORR: TASK, STRKORR: OWN }] : [] }) };
  for (const query of ["part=ZP&ptype=REPS", "person=A%3A"]) {
    const answer = await request(api, "/sap/bc/adt/vertex/review/" + OWN + "?" + query, undefined, io), blocks = answer.parts ? answer.parts[0].body.blocks : answer.blocks;
    assert.deepEqual(blocks.map(b => Boolean(b.other_requests)), [true, false, true, false, false, false], query);
  }
});
