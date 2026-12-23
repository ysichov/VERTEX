"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const history = require("../sap-debug-history");

test("MCP blocks append to one replay, with continuous steps and the source Smart Debugger sent", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-mcp-blocks-"));
  const recording_id = "48647647-1234-4567-8901-123456789abc";
  const root = { PROGRAM: "ZSDE2", INCLUDE: "ZSDE2", EVENTNAME: "%_SEL_SCREEN", STACKLEVEL: 3, LINE: 110 };
  // A block of the DIAG server names its system and client: that no longer sends the source to ADT.
  const block = { recording_id, program: "ZSDE2", steps_only: true, initial_stack: [root], system: "ALC", client: "200" };
  const z = "vertex-source:/mcp/ZSDE2";
  try {
    const first = { ...block, state: { PROTOCOL: "smd-mcp/1", REVISION: 2, MCP_TRACE: [root],
      SOURCE_START: 110, SOURCE: ["snippet"], TRACE_SOURCES: [{ INCLUDE: "ZSDE2", LINES: ["REPORT zsde2.", "* sent by Smart Debugger"] }] } };
    const file = history.importMcpBlock(folder, first);
    assert.equal(history.load(file).sources[z], "REPORT zsde2.\n* sent by Smart Debugger");
    // Smart Debugger sends an include once per recording: a later block without it keeps the source.
    const second = { ...block, state: { PROTOCOL: "smd-mcp/1", REVISION: 3, MCP_TRACE: [{ ...root, LINE: 111 }] } };
    assert.equal(history.importMcpBlock(folder, second), file);
    assert.equal(history.importMcpBlock(folder, second), file);
    const replay = history.load(file);
    assert.equal(history.list(folder).length, 1);
    const stored = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.ok(stored.timeline.every(step => typeof step.stackRefs === "string" && !step.stack));
    assert.deepEqual(replay.timeline[1].stack.map(frame => frame.line), [111]);
    assert.deepEqual(replay.timeline.map(step => [step.at.ord, step.at.line, step.stepsOnly]), [[0, 110, true], [1, 111, true]]);
    assert.equal(replay.sources[z], "REPORT zsde2.\n* sent by Smart Debugger");
    assert.deepEqual(history.missingSources(replay), []);
    assert.equal(replay.meta.name, "ZSDE2");
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("a replay names the includes it steps through without a source", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-mcp-missing-"));
  const main = { PROGRAM: "ZSDE2", INCLUDE: "ZSDE2", EVENTNAME: "START-OF-SELECTION", STACKLEVEL: 1, LINE: 228 };
  const method = { PROGRAM: "ZCL_SDE_TABLE_VIEWER==========CP", INCLUDE: "ZCL_SDE_TABLE_VIEWER==========CM002",
    EVENTNAME: "CONSTRUCTOR", STACKLEVEL: 4, LINE: 27 };
  try {
    // ZSDE2 of 12/20/2026 13:22:24: recorded with ADT, every ADT read failed, nothing Smart Debugger sent was kept.
    const file = history.importMcpBlock(folder, { recording_id: "48647647-1234-4567-8901-123456789abe", program: "ZSDE2",
      initial_stack: [main], state: { PROTOCOL: "smd-mcp/1", REVISION: 2, MCP_TRACE: [main, method],
        TRACE_SOURCES: [{ INCLUDE: "ZSDE2", LINES: ["REPORT zsde2."] }] } });
    const replay = history.load(file);
    assert.deepEqual(history.missingSources(replay), ["ZCL_SDE_TABLE_VIEWER==========CM002"]);
    assert.deepEqual(history.missingSources({ ...replay, sources: {} }), ["ZSDE2", "ZCL_SDE_TABLE_VIEWER==========CM002"]);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("live SAP page checkpoints immediately, updates late values and deduplicates unchanged state", () => {
  const vm=require('vm');
  const page=fs.readFileSync(path.join(__dirname,'../pages/visual-debug.html'),'utf8');
  const source=page.slice(page.indexOf('var recordCreated=null'),page.indexOf('$("saveRecord").onclick='));
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-sap-page-save-'));
  try {
    let writes=0;
    const context={INITIAL:{autoSaveSapRecording:true,local:false},sessionId:'48647647-1234-4567-8901-123456789abc',
      object:{name:'ZREP',type:'PROG'},flow:{timeline:[{at:{line:10}}]},texts:{'/source':['REPORT zrep.']},
      $:()=>({getAttribute:()=> 'values'}),notice:message=>assert.fail(message),
      sdeSaveDebugRecord:payload=>{writes++;history.checkpoint(folder,JSON.parse(payload));}};
    vm.createContext(context);vm.runInContext(source,context);
    context.autoSaveRecord();assert.equal(writes,1,'no timer or debugger command queue before saving');
    context.autoSaveRecord();assert.equal(writes,1);
    context.flow.timeline[0].watch={read:[{name:'LV',value:'2'}]};
    context.autoSaveRecord();assert.equal(writes,2);
    const saved=history.load(history.list(folder)[0].file);assert.equal(saved.timeline[0].watch.read[0].value,'2');
    assert.equal(saved.sources['/source'],'REPORT zrep.');
    context.INITIAL.local=true;context.autoSaveRecord();assert.equal(writes,2);
    context.INITIAL.local=false;context.INITIAL.savedRecord=saved;context.autoSaveRecord();assert.equal(writes,2,'offline replay is read-only');
  } finally {fs.rmSync(folder,{recursive:true,force:true});}
});

test("automatic SAP checkpoints persist the latest steps and values under one stable recording", () => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-sap-checkpoint-'));
  try {
    const record={format:1,session_id:'48647647-1234-4567-8901-123456789abc',meta:{name:'ZREP',type:'PROG',created:'2026-11-11T20:00:00Z'},timeline:[{at:{line:10}}],sources:{'/sap/source':'REPORT zrep.'}};
    const file=history.checkpoint(folder,record);
    assert.equal(history.list(folder)[0].steps,1);
    record.timeline[0].watch={read:[{name:'LV',value:'2'}]};
    record.timeline.push({at:{line:11}});
    assert.equal(history.checkpoint(folder,record),file);
    assert.equal(history.list(folder).length,1);
    const replay=history.load(file);
    assert.equal(replay.timeline.length,2);assert.equal(replay.timeline[0].watch.read[0].value,'2');
    assert.equal(replay.meta.created,'2026-11-11T20:00:00Z');
    assert.equal(replay.sources['/sap/source'],'REPORT zrep.');
    assert.throws(()=>history.checkpoint(folder,{...record,session_id:'../escape'}),/Invalid/);
    assert.equal(history.load(file).timeline.length,2);
  } finally {fs.rmSync(folder,{recursive:true,force:true});}
});

test("saved SAP debug recordings have stable session IDs, including legacy files", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-debug-history-"));
  const record = { format: 1, meta: { name: "ZTEST", type: "PROG", created: "2026-10-20T00:00:00.000Z" },
    timeline: [{}, {}], sources: {} };
  const file = path.join(folder, "saved.vertex-debug.json");
  history.save(file, record);
  const first = history.load(file).session_id;
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f-]{27}$/);
  assert.equal(history.load(file).session_id, first);
  assert.equal(history.list(folder)[0].session_id, first);

  const liveId = "a1b2c3d4-0000-4000-8000-000000000000";
  const liveFile = path.join(folder, "live.vertex-debug.json");
  history.save(liveFile, { ...record, session_id: liveId });
  assert.equal(history.load(liveFile).session_id, liveId, "saving keeps the ID already published for the live session");

  const legacyFile = path.join(folder, "legacy.vertex-debug.json");
  fs.writeFileSync(legacyFile, JSON.stringify({ ...record, session_id: undefined }));
  const migrated = history.load(legacyFile).session_id;
  assert.ok(migrated);
  assert.equal(history.load(legacyFile).session_id, migrated);
  fs.rmSync(folder, { recursive: true, force: true });
});

const recordedRun = () => {
  const method = "ZCL_PRICE".padEnd(30, "=") + "CM001";
  const at = (step, call, level, include, line, event, changes = []) => ({ step, call, level, include, line, event, event_type: "METHOD",
    program: include === "ZREP" ? "ZREP" : "ZCL_PRICE".padEnd(30, "=") + "CP", changes });
  return { method, run: { format: "sap-gui-run/1", run_id: "a1b2c3d4-0000-4000-8000-000000000001", created: "2026-12-12T10:00:00Z", system: "A4H",
    program: "ZREP", selection: { P_A: true }, complete: true, values_truncated: false, steps: [
      at(1, 1, 1, "ZREP", 5, "START-OF-SELECTION"),
      at(2, 2, 2, method, 1, "GET", [{ name: "LT", from: 1, deleted: 0, rows: [{ ID: "1" }, { ID: "2" }], count: 2 }]),
      at(3, 2, 2, method, 2, "GET", [{ name: "LV", value: "7" }, { name: "LT", from: 2, deleted: 1, rows: [{ ID: "3" }], count: 2 }]),
      at(4, 1, 1, "ZREP", 6, "START-OF-SELECTION", [{ name: "RES", value: "7" }])
    ] } };
};

test("a report recorded through SAP GUI becomes one replay whose step numbers and ID are those of its history", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-gui-run-"));
  try {
    const { run, method } = recordedRun(), file = path.join(folder, "run.json"), asked = [];
    fs.writeFileSync(file, JSON.stringify(run));
    const answer = await history.importMcpRun(folder, file, async url => {
      asked.push(url);
      if (url.includes("/oo/classes/")) return "CLASS zcl_price IMPLEMENTATION.\n  METHOD other.\n  ENDMETHOD.\n  METHOD get.\n    lv = 7.\n  ENDMETHOD.\nENDCLASS.";
      throw new Error("HTTP 403");
    });
    assert.deepEqual(asked, ["/sap/bc/adt/programs/programs/zrep/source/main", "/sap/bc/adt/oo/classes/zcl_price/source/main"]);
    assert.deepEqual(answer, { session_id: run.run_id, steps: 4, sources_not_read: ["ZREP: HTTP 403"] });
    const record = history.load(history.list(folder)[0].file), values = index => Object.fromEntries(record.timeline[index].vars[0].children.map(v => [v.name, v.value]));
    assert.equal(record.session_id, run.run_id);
    assert.deepEqual(values(2), { LT: '[{"ID":"1"},{"ID":"3"}]', LV: "7" });
    assert.deepEqual(values(3), { RES: "7" }, "the caller shows its own values again");
    assert.deepEqual(record.timeline[2].stack.map(frame => frame.include), [method, "ZREP"]);
    // The lines of a method's include count from METHOD, so the replay needs only the method.
    assert.equal(record.sources[record.timeline[2].at.url].split("\n")[record.timeline[2].at.line - 1], "    lv = 7.");
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("without ADT a recorded report replays with the sources Smart Debugger took along", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-gui-run-"));
  try {
    const { run, method } = recordedRun(), file = path.join(folder, "run.json");
    run.sources = { ZREP: ["REPORT zrep.", "DATA a."], [method]: [] };
    fs.writeFileSync(file, JSON.stringify(run));
    assert.deepEqual((await history.importMcpRun(folder, file, null)).sources_not_read, [method]);
    assert.equal(history.load(history.list(folder)[0].file).sources["vertex-source:/mcp/ZREP"], "REPORT zrep.\nDATA a.");
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("flow replays stack changes across scanned blocks and preserves call graph edges", () => {
  const {callSpace} = require("../../org.vertex.abap.ui/resources/vertex-flow-graph.js");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-flow-blocks-"));
  const frame = (program, level, line = 1) => ({
    PROGRAM: program, INCLUDE: program, EVENTNAME: "RUN", STACKLEVEL: level, LINE: line
  });
  const root = frame("ZMAIN", 1), child = frame("ZCALLEE", 2), next = frame("ZNEXT", 2);
  const block = { recording_id: "48647647-1234-4567-8901-123456789abc", stack_flow: true };
  const append = (revision, initial_stack, changes) => history.importMcpBlock(folder, {
    ...block, initial_stack, state: { PROTOCOL: "smd-mcp/1", REVISION: revision, FLOW_CHANGES: changes }
  });
  try {
    const file = append(2, [root], [{ REMOVED: 0, PUSHED: [child] }]);
    append(3, [{ ...child, LINE: 14 }, root], []);
    const second = [{ REMOVED: 1, PUSHED: [next] }, { REMOVED: 2, PUSHED: [] }];
    append(4, [child, root], second);
    append(4, [child, root], second);
    const replay = history.load(file);
    assert.deepEqual(replay.timeline.map(step => step.stack.map(item => item.program)), [
      ["ZMAIN"], ["ZCALLEE", "ZMAIN"], ["ZNEXT", "ZMAIN"], []
    ]);
    assert.ok(replay.timeline.every(step => step.stackFlow && !step.vars));
    assert.equal(replay.meta.mcpRevision, 4);
    assert.deepEqual(callSpace(replay.timeline, name => name).edges.map(edge => [edge.from.owner, edge.to.owner]), [
      ["ZMAIN", "ZCALLEE"], ["ZMAIN", "ZNEXT"]
    ]);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("the list filters only what its entries show, not the whole recording", () => {
  const nodeFs = require("node:fs"), nodePath = require("node:path"), root = nodeFs.mkdtempSync(nodePath.join(require("node:os").tmpdir(), "vertex-sap-list-"));
  const protection = require("../context-protection"), protect = protection.protect, seen = [];
  try {
    const history = require("../sap-debug-history");
    history.save(nodePath.join(root, "one.vertex-debug.json"), { format: 1, meta: { name: "Z_ONE", type: "PROG", created: "2026-12-23T10:00:00.000Z" }, timeline: [{}, {}], sources: {} });
    protection.protect = value => { seen.push(value); return protect(value); };
    const [row] = history.list(root);
    assert.deepEqual([row.name, row.type, row.created, row.steps], ["Z_ONE", "PROG", "2026-12-23T10:00:00.000Z", 2]);
    assert.deepEqual(seen, [{ name: "Z_ONE", type: "PROG", created: "2026-12-23T10:00:00.000Z" }]);
  } finally { protection.protect = protect; nodeFs.rmSync(root, { recursive: true, force: true }); }
});
