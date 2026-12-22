"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const { write } = require("../review-front");
const { mark } = require("../saved-review-list");

const PATH = "/sap/bc/adt/vertex/review/K1";
const PAYLOAD = '{"TRKORR":"K1","LAST_SAVED_AT":20261009123456.1234567,"LAST_SAVED_BY":"REVIEWER","HUNK_ACTIONS":[{"HUNK_KEY":"x","ACTION":"A"}],'
  + '"THREADS":[{"HUNK_KEY":"x","MESSAGES":[{"TEXT":"a"},{"TEXT":"b"}]}]}';
function host({ table = true, file = true, canStore = true, agree = true, refuse } = {}) {
  const done = [], asked = [];
  const api = {
    query: async sql => ({ values: /FROM dd03l/.test(sql) ? [{ FIELDNAME: "REMOTE" }, { FIELDNAME: "PAYLOAD" }]
      : /FROM zave_review/.test(sql) && table ? [{ PAYLOAD }] : [] }),
    removeReview: async (...args) => { if (refuse) { throw new Error(refuse); } done.push(["table", ...args]); }
  };
  const io = { mode: "both", canStore, read: async () => file ? PAYLOAD : null, where: () => "/reviews/K1.json",
    confirmRemove: async (trkorr, copies) => { asked.push(copies); return agree; }, remove: async trkorr => { done.push(["file", trkorr]); } };
  return { done, asked, remove: () => write(api, PATH, '{"action":"X"}', io) };
}

test("deleting a saved review asks first, then removes both copies under the stamp it read", async () => {
  const h = host();
  assert.deepEqual(await h.remove(), { request: "K1", review_deleted: true });
  assert.deepEqual(h.done, [["table", "K1", "", "20261009123456.1234567"], ["file", "K1"]]);
  assert.deepEqual(h.asked[0].map(c => [c.from, c.saved_by, c.verdicts, c.comments]), [["table", "REVIEWER", 1, 2], ["file", "REVIEWER", 1, 2]]);
});
test("a cancelled question deletes nothing", async () => {
  const h = host({ agree: false });
  assert.deepEqual(await h.remove(), { request: "K1", review_deleted: false });
  assert.deepEqual(h.done, []);
});
test("a refused table delete keeps the file, and an older ABAP is named", async () => {
  const moved = host({ refuse: "OTHER saved the review of K1 while the page was open." });
  await assert.rejects(moved.remove(), /OTHER saved/); assert.deepEqual(moved.done, []);
  const old = host({ refuse: "A review to store is sent as its payload; the body was empty." });
  await assert.rejects(old.remove(), /Pull src\//); assert.deepEqual(old.done, []);
  const none = host({ canStore: false });
  await assert.rejects(none.remove(), /cannot be deleted from there/); assert.equal(none.asked.length, 0);
});
test("the request list offers deleting only where every copy can be deleted", async () => {
  const rows = () => ["K1", "K2", "K3"].map(request => ({ request }));
  const api = { query: async sql => ({ values: sql.includes("dd03l") ? [{ FIELDNAME: "REMOTE" }, { FIELDNAME: "PAYLOAD" }] : [{ TRKORR: "K1" }] }) };
  const io = canStore => ({ canStore, list: async () => ["K2"], remove() {} });
  const full = rows(), filesOnly = rows(), noHost = rows();
  await mark(api, full, io(true)); await mark(api, filesOnly, io(false)); await mark(api, noHost, { list: async () => ["K2"] });
  assert.deepEqual(full.map(r => r.review_deletable), [true, true, false]);
  assert.deepEqual(filesOnly.map(r => r.review_deletable), [false, true, false]);
  assert.deepEqual(noHost.map(r => r.review_deletable), [false, false, false]);
});
test("Find in log keeps matching lines and what stands under a matching part", () => {
  const page = require("./tools-page").toolsPage("versions.html");
  const c = vm.createContext({});
  vm.runInContext(page.slice(page.indexOf("function filterLog("), page.indexOf("function buildLog(")), c);
  const log = ["PART METH ZCL_A->ONE", "  VER 1", "  PAIR new=1", "PART METH ZCL_B->TWO", "  VER 2", "SKIP ZCL_B->TWO: no difference"];
  const find = query => [...c.filterLog(log, query)];
  assert.deepEqual(find(""), log);
  assert.deepEqual(find("zcl_a"), log.slice(0, 3));
  assert.deepEqual(find("skip zcl_b"), log.slice(5));
  assert.deepEqual(find("pair"), ["  PAIR new=1"]);
  assert.deepEqual(find("nothing"), []);
});
