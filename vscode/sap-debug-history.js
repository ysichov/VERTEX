"use strict";

const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

/* MCP replays repeat the same stack frames at thousands of stops. Store those
   frames once so checkpoints and privacy filtering handle a compact record. */
function packMcpStacks(record) {
  if (!Number.isInteger(record.meta?.mcpRevision) || record.stackFrames) return record;
  const stackFrames = [], ids = new Map(), byObject = new WeakMap();
  const timeline = record.timeline.map(step => {
    if (!Array.isArray(step.stack)) return step;
    const { stack, ...rest } = step;
    const stackRefs = stack.map(frame => {
      if (!frame || typeof frame !== "object") throw new Error("Invalid SAP debug stack frame.");
      if (byObject.has(frame)) return byObject.get(frame);
      const key = JSON.stringify(frame);
      if (!ids.has(key)) {
        ids.set(key, stackFrames.length);
        stackFrames.push(frame);
      }
      const id = ids.get(key);
      byObject.set(frame, id);
      return id;
    }).join(",");
    return { ...rest, stackRefs };
  });
  return { ...record, timeline, stackFrames };
}

function unpackMcpStacks(record) {
  if (!Array.isArray(record.stackFrames)) return record;
  const { stackFrames, ...rest } = record;
  return { ...rest, timeline: record.timeline.map(step => {
    if (typeof step.stackRefs !== "string") return step;
    const { stackRefs, ...fields } = step;
    const stack = stackRefs ? stackRefs.split(",").map(ref => {
      const index = Number(ref);
      if (!Number.isInteger(index) || index < 0 || index >= stackFrames.length)
        throw new Error("Invalid SAP debug stack reference.");
      return stackFrames[index];
    }) : [];
    return { ...fields, stack };
  }) };
}

function save(file, record) {
  if (!record || record.format !== 1 || !Array.isArray(record.timeline) || !record.timeline.length)
    throw new Error("There are no recorded SAP debug steps to save.");
  record.session_id = record.session_id || randomUUID();
  fs.writeFileSync(file, JSON.stringify(require("./context-protection").protect(record), null, 2) + "\n", { encoding: "utf8", flag: "wx" });
  return file;
}

function checkpoint(folder, record) {
  if (!record || record.format !== 1 || !Array.isArray(record.timeline) || !record.timeline.length
    || !record.meta || !record.sources || typeof record.sources !== "object"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.session_id || ""))
    throw new Error("Invalid SAP debug checkpoint.");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, record.session_id + ".vertex-debug.json");
  const temporary = file + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(require("./context-protection").protect(packMcpStacks(record))) + "\n", "utf8");
  fs.renameSync(temporary, file);
  return file;
}

function readProtected(file) {
  let record;
  try { record = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (error) { throw new Error("Cannot read SAP debug recording: " + error.message); }
  if (!record || record.format !== 1 || !record.meta || !Array.isArray(record.timeline) || !record.timeline.length
    || !record.sources || typeof record.sources !== "object")
    throw new Error("This is not a VERTEX SAP debug recording.");
  record = require("./context-protection").protect(packMcpStacks(record));
  if (!record.session_id) {
    record.session_id = randomUUID();
    const temporary = file + ".tmp";
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2) + "\n", { encoding: "utf8", flag: "w" });
    fs.renameSync(temporary, file);
  }
  return record;
}

function load(file) {
  return unpackMcpStacks(readProtected(file));
}

/* The list entry of each recording file, kept while the file's size and times stay the same: a recording is read
   whole (tens of MB in all), and the list is asked for at every restored conversation. */
const listCache = new Map();
function list(folder) {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.endsWith(".vertex-debug.json"))
    .map(entry => {
      const file = path.join(folder, entry.name);
      try {
        const stat = fs.statSync(file), signature = stat.size + ":" + stat.mtimeMs + ":" + stat.ctimeMs;
        const kept = listCache.get(file);
        if (kept && kept.signature === signature) return { ...kept.item };
        const record = readProtected(file);
        const item = { file, session_id: record.session_id, name: String(record.meta.name || "Unknown"), type: String(record.meta.type || ""),
          created: String(record.meta.created || stat.mtime.toISOString()), steps: record.timeline.length };
        listCache.set(file, { signature, item });
        return { ...item };
      } catch (_) { listCache.delete(file); return null; }
    }).filter(Boolean).sort((a, b) => b.created.localeCompare(a.created));
}

function containedFile(folder, file) {
  const root = path.resolve(folder), target = path.resolve(file);
  if (path.dirname(target) !== root || !target.endsWith(".vertex-debug.json"))
    throw new Error("This SAP debug recording is outside the configured log folder.");
  return target;
}

function rename(folder, file, name) {
  const target = containedFile(folder, file), record = load(target);
  record.meta.name = String(name || "").trim();
  if (!record.meta.name) throw new Error("Enter a name for this recording.");
  const temporary = target + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(packMcpStacks(record), null, 2) + "\n", { encoding: "utf8", flag: "w" });
  fs.renameSync(temporary, target);
}

function remove(folder, file) {
  fs.unlinkSync(containedFile(folder, file));
}

const replayFrame = ({ program, include, line, event, level }) => ({
  url: "vertex-source:/mcp/" + encodeURIComponent(include || program), line, label: event, unit: event, program, include, level });

/* The ADT address of an include SAP names in a stack. A class include carries the class in its first 30 characters and
   its part after them: CMnnn is one method, which ADT reads only as part of the class. */
const CLASS_PARTS = { CCDEF: "definitions", CCIMP: "implementations", CCMAC: "macros", CCAU: "testclasses" };
function adtSource({ program, include, event }) {
  const { sourceUrl } = require("./debugger"), name = include.slice(0, 30).replace(/=+$/, ""), part = include.slice(30);
  if (include.length > 30 && /^CM\w{3}$/.test(part)) return { url: sourceUrl("CLAS", name), method: event };
  if (include.length > 30 && CLASS_PARTS[part]) return { url: sourceUrl("CLAS", name).replace(/source\/main$/, "includes/" + CLASS_PARTS[part]) };
  return { url: sourceUrl(include === program ? "PROG" : "INCL", include) };
}

async function readAdtSource(step, readSource, cache) {
  const { url, method } = adtSource(step);
  if (!cache.has(url)) cache.set(url, Promise.resolve().then(() => readSource(url)));
  const text = await cache.get(url);
  if (!method) return text;
  const { extract } = require("./sap-method"), lines = [];
  for (let from = 1; from; ) {
    const part = extract(text, method, from, 250);
    if (!part.found) throw new Error("Method " + method + " was not found in the class source.");
    lines.push(part.source); from = part.next_line;
  }
  return lines.join("\n");
}

/* A report recorded to its end through SAP GUI as one replay. Its steps keep their numbers and the session ID is the
   run ID, so a step cited from the run's history is the step that opens here.
   READSOURCE(url) reads a source through ADT; without it the sources are those the recording took along. */
async function importMcpRun(folder, file, readSource) {
  const run = JSON.parse(fs.readFileSync(file, "utf8"));
  if (run.format !== "sap-gui-run/1" || !run.steps?.length) throw new Error("No recorded report run to replay.");
  const values = new Map(), frames = [];
  const timeline = run.steps.map((step, index) => {
    const position = replayFrame(step);
    while (frames.length && frames.at(-1).level >= position.level) frames.pop();
    frames.push(position);
    if (!values.has(step.call)) values.set(step.call, new Map());
    const scope = values.get(step.call);
    for (const change of step.changes) {
      if (!change.rows) { scope.set(change.name, { name: change.name, value: change.value }); continue; }
      const rows = (scope.get(change.name)?.rows || []).slice();
      rows.splice(change.from - 1, change.deleted, ...change.rows);
      scope.set(change.name, { name: change.name, rows, value: JSON.stringify(rows) });
    }
    return { upto: 0, cur: { owner: position.include || position.program, name: position.unit },
      at: { url: position.url, line: position.line, ord: index, name: position.label }, stack: frames.slice().reverse(),
      vars: [{ name: "Recorded values", children: [...scope.values()].map(({ rows, ...item }) => item) }] };
  });
  const sources = {}, unread = [], read = new Map();
  for (const step of new Map(run.steps.map(step => [step.include, step])).values()) {
    const key = replayFrame(step).url;
    if (!readSource) { if (run.sources?.[step.include]?.length) sources[key] = run.sources[step.include].join("\n"); else unread.push(step.include); continue; }
    try {
      sources[key] = await readAdtSource(step, readSource, read);
    } catch (error) { unread.push(step.include + ": " + error.message); }
  }
  checkpoint(folder, { format: 1, session_id: run.run_id, meta: { name: run.program, type: "PROG", created: run.created, system: run.system,
    recording: "SAP GUI report run", selection: run.selection, complete: run.complete, historyTruncated: run.values_truncated, sourceRecording: file },
    timeline, sources, flow: { nodes: {}, edges: {}, order: [] } });
  return { session_id: run.run_id, steps: timeline.length, ...(unread.length ? { sources_not_read: unread } : {}) };
}

function flowTimeline(block, prior, toFrame, firstStep) {
  let stack = (block.initial_stack || block.state.FLOW_BASE).map(toFrame);
  const timeline = [];
  const append = () => {
    const head = stack[0];
    timeline.push({ upto: 0, cur: head ? { owner: head.include || head.program, name: head.unit } : {},
      at: { url: head?.url, line: head?.line, ord: firstStep + timeline.length, name: head?.unit },
      stack, stepsOnly: true, stackFlow: true });
  };
  if (!prior || stack.length !== prior.stack?.length || stack.some((frame, i) => {
    const previous = prior.stack[i];
    return frame.level !== previous.level || frame.program !== previous.program
      || frame.include !== previous.include || frame.unit !== previous.unit;
  })) append();
  for (const { REMOVED, PUSHED } of block.state.FLOW_CHANGES || []) {
    if (!Number.isInteger(REMOVED) || REMOVED < 0 || REMOVED > stack.length || !Array.isArray(PUSHED))
      throw new Error("Invalid Smart Debugger stack change.");
    stack = PUSHED.map(toFrame).concat(stack.slice(REMOVED));
    append();
  }
  return timeline;
}

function importMcpBlock(folder, block, created = new Date().toISOString(), { useAdt = false } = {}) {
  const { state } = block;
  if (state?.PROTOCOL !== "smd-mcp/1" || (block.stack_flow ? !(block.initial_stack || state.FLOW_BASE)?.length : !state.MCP_TRACE?.length))
    throw new Error("No Smart Debugger trace to replay.");
  const sessionId = block.recording_id || randomUUID();
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionId))
    throw new Error("Invalid Smart Debugger recording ID.");
  const file = path.join(folder, sessionId + ".vertex-debug.json");
  const previous = fs.existsSync(file) ? load(file) : null;
  if (previous && Number.isInteger(state.REVISION) && state.REVISION <= previous.meta.mcpRevision) return file;
  const firstStep = previous?.timeline.length || 0;
  const first = state.MCP_TRACE?.[0] || (block.initial_stack || state.FLOW_BASE)[0];
  const last = state.STACK?.[0] || state.MCP_TRACE?.at(-1);
  const toFrame = frame => ({
    url: "vertex-source:/mcp/" + encodeURIComponent(frame.INCLUDE || frame.PROGRAM),
    line: frame.LINE, label: frame.EVENTNAME, unit: frame.EVENTNAME,
    program: frame.PROGRAM, include: frame.INCLUDE, level: frame.STACKLEVEL
  });
  const modern = Object.hasOwn(state, "INITIAL_VALUES");
  const changes = new Map();
  function queue(step, activation, name, value, table) {
    if (!changes.has(step)) changes.set(step, []);
    changes.get(step).push({ activation, name, value, table });
  }
  for (const item of state.INITIAL_VALUES || []) queue(Math.max(1, item.STEP), item.ACTIVATION, item.NAME, item.VALUE);
  for (const item of state.CHANGES || []) queue(Math.max(1, item.STEP - (modern ? 0 : 1)),
    item.LOCATION?.ACTIVATION, item.NAME, item.NEW_VALUE);
  for (const table of state.TABLES || []) queue(Math.max(1, table.STEP), table.ACTIVATION, table.NAME, null, table);
  const values = new Map(), frames = block.initial_stack?.length
    ? block.initial_stack.slice().reverse().map(toFrame)
    : previous?.timeline.at(-1)?.stack?.slice().reverse() || [];
  const timeline = block.stack_flow ? flowTimeline(block, previous?.timeline.at(-1), toFrame, firstStep)
    : state.MCP_TRACE.map((stop, index) => {
    const position = toFrame(stop);
    while (frames.length && frames.at(-1).level >= position.level) frames.pop();
    frames.push(position);
    for (const change of changes.get(index + 1) || []) {
      if (!values.has(change.activation)) values.set(change.activation, new Map());
      const scope = values.get(change.activation);
      if (!change.table) { scope.set(change.name, { name: change.name, value: change.value }); continue; }
      const table = change.table;
      const rows = table.IS_DELTA === "X" || table.IS_DELTA === true ? (scope.get(change.name)?.rows || []).slice() : [];
      const offset = rows.length ? table.DELTA_FROM - 1 : 0;
      const updated = rows.slice(0, offset).concat(table.ROWS_JSON || [], rows.slice(offset + (table.DELTA_DEL || 0)));
      scope.set(change.name, { name: change.name, rows: updated, value: JSON.stringify(updated.map(row => {
        try { return JSON.parse(row); } catch (_) { return row; }
      })) });
    }
    const visible = new Map(values.get(stop.ACTIVATION));
    if (index + 1 === state.MCP_TRACE.length) {
      for (const item of state.VARIABLES || []) {
        if (item.AVAILABLE === false || visible.has(item.NAME) && visible.get(item.NAME).rows) continue;
        visible.set(item.NAME, { name: item.NAME, value: item.VALUE, type: item.TYPE_NAME });
      }
    }
    return { upto: 0, cur: { owner: position.include || position.program, name: position.unit },
      at: { url: position.url, line: position.line, ord: firstStep + index, name: position.label },
      stack: frames.slice().reverse(),
      ...(block.steps_only ? { stepsOnly: true } : {
        vars: [{ name: "Recorded values", children: [...visible.values()].map(({ rows, ...item }) => item) }]
      }) };
  });
  const sources = { ...previous?.sources };
  for (const snapshot of useAdt ? [] : [block.initial_state, state]) {
    if (!snapshot?.SOURCE?.length || !Number.isInteger(snapshot.SOURCE_START) || snapshot.SOURCE_START < 1 || snapshot.SOURCE_START > 100000) continue;
    const frame = snapshot.STACK?.[0] || (snapshot === state ? last : null);
    if (!frame) continue;
    const url = toFrame(frame).url;
    if (previous?.meta.adtSources?.[url] === true) continue;
    const lines = sources[url]?.split("\n") || [];
    while (lines.length < snapshot.SOURCE_START - 1) lines.push("");
    lines.splice(snapshot.SOURCE_START - 1, snapshot.SOURCE.length, ...snapshot.SOURCE);
    sources[url] = lines.join("\n");
  }
  if (!useAdt) for (const item of state.TRACE_SOURCES || []) {
    if (item.INCLUDE && item.LINES?.length)
      sources["vertex-source:/mcp/" + encodeURIComponent(item.INCLUDE)] = item.LINES.join("\n");
  }
  const record = { format: 1, session_id: sessionId, meta: { name: block.program || first.PROGRAM,
    type: "PROG", created, recording: block.stack_flow ? "Smart Debugger Flow" : "Smart Debugger F8", ...previous?.meta, mcpRevision: state.REVISION,
    historyTruncated: previous?.meta.historyTruncated || state.HISTORY_TRUNCATED,
    sourceRecording: previous?.meta.sourceRecording || block.recording },
    timeline: (previous?.timeline || []).concat(timeline), sources, flow: { nodes: {}, edges: {}, order: [] } };
  return checkpoint(folder, record);
}

async function hydrateMcpSources(folder, file, block, readSource) {
  const previous = load(file);
  const attempted = previous.meta.adtSources || {};
  const positions = [...(block.initial_stack || block.state.FLOW_BASE || []), ...(block.state.MCP_TRACE || []),
    ...(block.state.FLOW_CHANGES || []).flatMap(change => change.PUSHED)];
  const includes = new Map(positions.filter(frame => frame.INCLUDE && !frame.INCLUDE.startsWith("<"))
    .map(frame => ["vertex-source:/mcp/" + encodeURIComponent(frame.INCLUDE), frame]));
  const cache = new Map(), sources = {}, status = {};
  const pending = [...includes].filter(([key]) => !Object.hasOwn(attempted, key));
  for (let index = 0; index < pending.length; index += 4) {
    await Promise.all(pending.slice(index, index + 4).map(async ([key, frame]) => {
      try {
        const text = await readAdtSource({ program: frame.PROGRAM, include: frame.INCLUDE, event: frame.EVENTNAME }, readSource, cache);
        if (typeof text !== "string" || !text.trim()) throw new Error("ADT returned no source.");
        sources[key] = text;
        status[key] = true;
      } catch (_) { status[key] = false; }
    }));
  }
  if (pending.length) {
    const current = load(file);
    checkpoint(folder, { ...current, meta: { ...current.meta, adtSources: { ...current.meta.adtSources, ...status } },
      sources: { ...current.sources, ...sources } });
  }
}

module.exports = { save, checkpoint, load, list, rename, remove, importMcpBlock, importMcpRun, hydrateMcpSources, replayFrame, readAdtSource };
