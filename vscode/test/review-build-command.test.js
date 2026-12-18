"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("Build review builds and saves in one request, without a preliminary read/build", () => {
  const page = require("./tools-page").toolsPage("versions.html");
  const calls = [];
  const context = vm.createContext({
    objectName: () => "DEVK900001", review_blame: true, review_from: "file",
    reviewFlags: build => { assert.equal(build, false); return "generated=1"; },
    status() {}, note() {}, reviewStopControl() {},
    sdeReview() { assert.fail("A read before Save would build the review twice across API instances"); },
    sdeAct: (...args) => calls.push(args)
  });
  vm.runInContext(page.slice(page.indexOf("function buildReview("), page.indexOf("/* The build options")) + "\nbuildReview();", context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "DEVK900001");
  assert.deepEqual(JSON.parse(calls[0][4]), { action: "S", saved_at: "" });
  assert.deepEqual(calls[0].slice(5), ["1", "file", "generated=1"]);
  assert.equal(context.review_building, "devk900001");
  assert.equal(context.review_fresh, "devk900001");
});

test("review timer measures elapsed time through saving and estimates only completed parts", () => {
  const page = require("./tools-page").toolsPage("versions.html");
  let now = 0, tick, starts = 0;
  const time = {}, scene = { firstChild: true }, stop = {}, line = { classList: { add() {} } };
  const elements = { "review-time": time, "review-scene": scene, "review-stop": stop, status: line };
  const c = vm.createContext({
    Date: { now: () => now }, document: { getElementById: id => elements[id] },
    setInterval(fn, ms) { assert.equal(ms, 1000); starts++; tick = fn; return 1; },
    clearInterval() { tick = null; }, sdeStopReview() {}, status() {}, review_part: null,
    renderReview() { c.reviewStopControl(); }
  });
  vm.runInContext(page.slice(page.indexOf("var PARTIAL_MARK ="), page.indexOf("/* A message that ends")), c);
  c.review_building = "k1"; c.reviewStopControl();
  now = 3600000; c.vertexProgress("Reading request objects 2 of 3: X"); tick();
  assert.match(time.textContent, /Elapsed 01:00:00 .*Time left/);
  c.vertexProgress("1 of 10: A - reading its versions ...");
  now += 5000; c.vertexProgress("2 of 10: B - reading its versions ...");
  assert.match(time.textContent, /Time left ~00:00:45/);
  now += 2000; c.vertexProgress("2 of 10: B - who wrote which line ...");
  c.vertexProgress(c.PARTIAL_MARK + JSON.stringify({ request: "k1" })); tick();
  assert.match(time.textContent, /Time left ~00:00:43/);
  assert.equal(starts, 1);
  c.vertexProgress("VERTEX-REVIEW-SAVING"); now += 3000; tick();
  assert.equal(time.textContent, "Elapsed 01:00:10"); assert.equal(stop.hidden, true);
  c.reviewStopControl(); assert.equal(tick, null);
  c.review_building = "k2"; c.reviewStopControl();
  assert.match(time.textContent, /^Elapsed 00:00:00/);
  c.review_building = ""; c.reviewStopControl(); assert.equal(tick, null);
});
