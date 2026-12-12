"use strict";

const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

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
  fs.writeFileSync(temporary, JSON.stringify(require("./context-protection").protect(record)) + "\n", "utf8");
  fs.renameSync(temporary, file);
  return file;
}

function load(file) {
  let record;
  try { record = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (error) { throw new Error("Cannot read SAP debug recording: " + error.message); }
  if (!record || record.format !== 1 || !record.meta || !Array.isArray(record.timeline) || !record.timeline.length
    || !record.sources || typeof record.sources !== "object")
    throw new Error("This is not a VERTEX SAP debug recording.");
  record = require("./context-protection").protect(record);
  if (!record.session_id) {
    record.session_id = randomUUID();
    const temporary = file + ".tmp";
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2) + "\n", { encoding: "utf8", flag: "w" });
    fs.renameSync(temporary, file);
  }
  return record;
}

function list(folder) {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.endsWith(".vertex-debug.json"))
    .map(entry => {
      const file = path.join(folder, entry.name);
      try {
        const record = load(file);
        return { file, session_id: record.session_id, name: String(record.meta.name || "Unknown"), type: String(record.meta.type || ""),
          created: String(record.meta.created || fs.statSync(file).mtime.toISOString()), steps: record.timeline.length };
      } catch (_) { return null; }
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
  fs.writeFileSync(temporary, JSON.stringify(record, null, 2) + "\n", { encoding: "utf8", flag: "w" });
  fs.renameSync(temporary, target);
}

function remove(folder, file) {
  fs.unlinkSync(containedFile(folder, file));
}

function importMcpBlock(folder, block, created = new Date().toISOString()) {
  const { state } = block;
  if (state?.PROTOCOL !== "smd-mcp/1" || !state.MCP_TRACE?.length)
    throw new Error("No Smart Debugger trace to replay.");
  const first = state.MCP_TRACE[0], last = state.STACK?.[0] || state.MCP_TRACE.at(-1);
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
  const values = new Map(), frames = [];
  const timeline = state.MCP_TRACE.map((stop, index) => {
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
      at: { url: position.url, line: position.line, ord: index, name: position.label },
      stack: frames.slice().reverse(),
      vars: [{ name: "Recorded values", children: [...visible.values()].map(({ rows, ...item }) => item) }] };
  });
  const sources = {};
  if (state.SOURCE?.length && Number.isInteger(state.SOURCE_START) && state.SOURCE_START > 0 && state.SOURCE_START <= 100000) {
    sources[toFrame(last).url] = "\n".repeat(state.SOURCE_START - 1) + state.SOURCE.join("\n");
  }
  const record = { format: 1, session_id: randomUUID(), meta: { name: first.PROGRAM === last.PROGRAM ? first.PROGRAM : last.PROGRAM,
    type: "PROG", created, recording: "Smart Debugger F8", historyTruncated: state.HISTORY_TRUNCATED,
    sourceRecording: block.recording }, timeline, sources, flow: { nodes: {}, edges: {}, order: [] } };
  return checkpoint(folder, record);
}

module.exports = { save, checkpoint, load, list, rename, remove, importMcpBlock };
