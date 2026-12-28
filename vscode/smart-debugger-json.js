"use strict";

const { createHash } = require("crypto");
const fs = require("fs");
const path = require("path");
const history = require("./sap-debug-history");

/* Smart Debugger's "Save ACE JSON" / "Copy JSON" (ace-session/1) as one replay of VERTEX Smart Debugger.
   The export holds the stops and, at each, only the values that differ from the stop before. */

const key = name => String(name).toUpperCase();

function parse(text) {
  const read = value => {
    try { return JSON.parse(value); }
    catch (error) { throw new Error("This is not a complete Smart Debugger JSON export: " + error.message); }
  };
  let data = read(String(text || "").replace(/^\uFEFF/, "").trim());
  // Copy JSON cuts a text with a very long value into parts, which the clipboard can hold.
  if (Array.isArray(data?.parts)) data = read(data.parts.join(""));
  const session = data?.SESSION;
  if (session?.FORMAT !== "ace-session/1" || !Array.isArray(session.STEPS) || !session.STEPS.length || !Array.isArray(session.CHANGES))
    throw new Error("This is not a Smart Debugger JSON export with recorded steps.");
  for (const step of session.STEPS)
    if (!step || !Number.isInteger(step.STEP) || !Number.isInteger(step.STACKLEVEL) || !Number.isInteger(step.LINE) || !(step.INCLUDE || step.PROGRAM))
      throw new Error("The Smart Debugger JSON export has an invalid step.");
  return session;
}

// The export writes a value as JSON text. Numbers stay as SAP wrote them: a packed number can exceed what a JS number holds.
function valueOf(text) {
  const raw = String(text ?? "");
  try {
    return JSON.parse(raw.replace(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, part => part[0] === '"' ? part : '"' + part + '"'));
  } catch (_) { return raw; }
}

const isStructure = value => !!value && typeof value === "object" && !Array.isArray(value);
// A structure is exported whole and field by field; the replay keeps it as one value and finds its fields inside.
function withField(value, parts, field) {
  const copy = isStructure(value) ? { ...value } : {};
  const [first, ...rest] = parts, name = Object.keys(copy).find(item => key(item) === key(first)) || first;
  if (rest.length) copy[name] = withField(copy[name], rest, field);
  else if (field === undefined) delete copy[name];
  else copy[name] = field;
  return copy;
}

const GROUPS = { IMP: "Parameters", EXP: "Parameters", LOCAL: "Locals", SYST: "SY" };

function timelineOf(session) {
  const changes = new Map();
  for (const change of session.CHANGES) {
    if (!change?.NAME) continue;
    if (!changes.has(change.STEP)) changes.set(change.STEP, []);
    changes.get(change.STEP).push(change);
  }
  // Smart Debugger adds the ELSE and ENDIF lines SAP did not stop at and reads the values only at the real stop after
  // them. These lines change nothing, so a value new after one was already there at it.
  for (let index = session.STEPS.length - 2; index >= 0; index--) {
    const step = session.STEPS[index], next = session.STEPS[index + 1];
    if (!/^\s*(?:ELSE|ENDIF|ENDCASE)\s*\.\s*(?:".*)?$/i.test(step.CODE || "") || !changes.has(next.STEP)
      || step.ACTIVATION !== next.ACTIVATION || step.STACKLEVEL !== next.STACKLEVEL || step.INCLUDE !== next.INCLUDE) continue;
    changes.set(step.STEP, (changes.get(step.STEP) || []).concat(changes.get(next.STEP)));
    changes.delete(next.STEP);
  }
  const scopes = new Map(), frames = [];
  const scopeOf = id => { if (!scopes.has(id)) scopes.set(id, new Map()); return scopes.get(id); };
  let previousCall;
  const timeline = session.STEPS.map((step, index) => {
    const position = history.replayFrame({ program: step.PROGRAM, include: step.INCLUDE, line: step.LINE, event: step.EVENTNAME, level: step.STACKLEVEL });
    while (frames.length && frames.at(-1).level >= position.level) frames.pop();
    frames.push(position);
    const call = step.ACTIVATION || step.STACKLEVEL + "|" + position.url + "|" + step.EVENTNAME;
    const scopeIds = ["call|" + call, "program|" + step.PROGRAM, "system"], touched = new Map();
    for (const change of changes.get(step.STEP) || []) {
      const group = GROUPS[change.SCOPE] || "Globals";
      const scope = scopeOf(group === "SY" ? scopeIds[2] : group === "Globals" ? scopeIds[1] : scopeIds[0]);
      const name = group === "SY" ? String(change.NAME).replace(/^SYST(?=-|$)/i, "SY") : String(change.NAME);
      const parts = /^[\w\/]+(?:-[\w\/]+)+$/.test(name) ? name.split("-") : [name], id = group + "|" + key(parts[0]);
      const held = scope.get(id), removed = change.REMOVED === "X", value = removed ? undefined : valueOf(change.VALUE);
      if (!touched.has(id)) touched.set(id, { scope, before: held?.value });
      if (parts.length > 1) scope.set(id, { group, name: parts[0], value: withField(held?.value, parts.slice(1), value) });
      else if (removed) { scope.delete(id); touched.get(id).gone = { group, name: parts[0] }; }
      else scope.set(id, { group, name: parts[0], value });
    }
    // Entering or returning to a call shows all it can see; a value only seen there again is marked as no change.
    const full = call !== previousCall, groups = new Map();
    previousCall = call;
    const show = (group, child) => { if (!groups.has(group)) groups.set(group, []); groups.get(group).push(child); };
    for (const scopeId of scopeIds) for (const [id, item] of scopeOf(scopeId)) {
      const touch = touched.get(id), changed = !!touch && JSON.stringify(touch.before) !== JSON.stringify(item.value);
      if (full || changed) show(item.group, { name: item.name, value: item.value, ...(changed ? {} : { same: true }) });
    }
    for (const [id, touch] of touched) if (touch.gone && !touch.scope.has(id)) show(touch.gone.group, { name: touch.gone.name, deleted: true });
    return { upto: 0, cur: { owner: position.include || position.program, name: position.unit },
      at: { url: position.url, line: position.line, ord: index, name: position.label }, stack: frames.slice().reverse(),
      ...(full ? {} : { varsDelta: true }), vars: [...groups].map(([name, children]) => ({ name, children })) };
  });
  return timeline;
}

/* What SY-SUBRC was after the statement of a stop: its value at the next stop of the same call. */
function addSubrc(session, timeline) {
  let subrc;
  const before = timeline.map(step => {
    const sy = step.vars.find(group => group.name === "SY")?.children[0]?.value;
    if (sy?.SUBRC !== undefined) subrc = sy.SUBRC;
    return subrc;
  });
  const later = new Map();
  for (let index = timeline.length - 1; index >= 0; index--) {
    const call = session.STEPS[index].ACTIVATION, next = later.get(call);
    if (call && next !== undefined && before[next] !== undefined) timeline[index].subrc = before[next];
    if (call) later.set(call, index);
  }
}

const squeeze = line => String(line || "").replace(/\s+/g, " ").trim();

/* readSource(url) reads through ADT; without it, or where it fails, the replay shows the executed lines the export took along. */
async function sourcesOf(session, readSource, wanted = () => true) {
  const includes = new Map(), sources = {}, unread = [], changed = [], supplemented = [], cache = new Map();
  for (const step of session.STEPS) {
    const include = step.INCLUDE || step.PROGRAM;
    if (!includes.has(include)) includes.set(include, []);
    includes.get(include).push(step);
  }
  const list = [...includes];
  for (let index = 0; index < list.length; index += 4) await Promise.all(list.slice(index, index + 4).map(async ([include, steps]) => {
    const { url } = history.replayFrame({ program: steps[0].PROGRAM, include });
    const recorded = steps.filter(step => step.LINE > 0 && step.LINE <= 100000 && step.CODE);
    if (wanted(steps[0].PROGRAM)) try {
      if (!readSource) throw new Error("no SAP connection");
      const text = await history.readAdtSource({ program: steps[0].PROGRAM, include, event: steps[0].EVENTNAME }, readSource, cache);
      if (typeof text !== "string" || !text.trim()) throw new Error("ADT returned no source");
      const lines = text.split(/\r?\n/);
      // A method's include can hold comment lines above METHOD, which the method read through ADT does not have.
      const stops = [...new Map(recorded.map(step => [step.LINE, step])).values()].sort((a, b) => a.LINE - b.LINE);
      const matches = (step, offset) => squeeze(lines[step.LINE - 1 - offset]) === squeeze(step.CODE);
      const offsets = new Set([0]);
      // A class include can have a long header. Locate it using recorded statements at either end.
      for (const step of [stops[0], stops.at(-1)]) {
        if (!step) continue;
        const code = squeeze(step.CODE);
        for (let i = 0; i < Math.min(lines.length, step.LINE); i++)
          if (squeeze(lines[i]) === code) offsets.add(step.LINE - i - 1);
      }
      for (const offset of offsets) {
        if (stops.every(step => matches(step, offset))) {
          sources[url] = "\n".repeat(offset) + text;
          return;
        }
      }
      // Keep recorded statements authoritative. Fill gaps only when the first and last stops
      // agree on one offset and the intervening stops independently confirm the alignment.
      const aligned = [...offsets].filter(offset => stops.length >= 3 && matches(stops[0], offset)
        && matches(stops.at(-1), offset) && stops.filter(step => matches(step, offset)).length >= stops.length * 0.75);
      if (aligned.length === 1 && stops.at(-1).LINE - stops[0].LINE + 1 > stops.length) {
        const offset = aligned[0];
        for (const step of stops) lines[step.LINE - 1 - offset] = step.CODE;
        sources[url] = "\n".repeat(offset) + lines.join("\n");
        supplemented.push(include);
        return;
      }
      changed.push(include);
    } catch (error) { unread.push(include + ": " + error.message); }
    const lines = [];
    for (const step of recorded) lines[step.LINE - 1] = step.CODE;
    sources[url] = Array.from(lines, line => line || "").join("\n");
  }));
  return { sources, unread, changed, supplemented };
}

/* The same export imported again refreshes its replay: the session ID comes from the content. */
async function importSession(folder, session, readSource) {
  const hash = createHash("sha256").update(JSON.stringify(session)).digest("hex");
  const id = [hash.slice(0, 8), hash.slice(8, 12), "8" + hash.slice(13, 16), "8" + hash.slice(17, 20), hash.slice(20, 32)].join("-");
  const timeline = timelineOf(session);
  addSubrc(session, timeline);
  const { sources, unread, changed, supplemented } = await sourcesOf(session, readSource, history.customer);
  const file = path.join(folder, id + ".vertex-debug.json"), previous = fs.existsSync(file) ? history.load(file) : null;
  const first = session.STEPS[0], owner = String(first.PROGRAM || first.INCLUDE);
  const name = /=*CP$/.test(owner) && owner.length === 32 ? owner.slice(0, 30).replace(/=+$/, "") : owner;
  history.checkpoint(folder, { format: 1, session_id: id, meta: { name: previous?.meta.name || name, type: "PROG",
    created: previous?.meta.created || new Date().toISOString(), system: session.SYSTEM, client: session.CLIENT, recording: "Smart Debugger JSON", offline: !readSource, supplemented },
    timeline, sources, flow: { nodes: {}, edges: {}, order: [] } });
  return { session_id: id, name, steps: timeline.length, unread, changed, supplemented };
}

/* The includes whose code a replay lacks: a stepped line is empty, or only the executed lines were recorded. */
function sourceGaps(record) {
  const groups = new Map();
  for (const { at, stack } of record.timeline) {
    const frame = stack?.[0];
    if (!frame?.include || frame.include.startsWith("<") || !at?.line || at.line > 100000 || frame.url !== at.url || !at.url.startsWith("vertex-source:/mcp/")) continue;
    if (!groups.has(at.url)) groups.set(at.url, new Map());
    groups.get(at.url).set(at.line, frame);
  }
  const gaps = [];
  for (const [url, frames] of groups) {
    const lines = String(record.sources[url] || "").split(/\r?\n/), held = lines.flatMap((line, i) => line.trim() ? [i + 1] : []);
    const unseen = [...frames.keys()].filter(line => !lines[line - 1]?.trim());
    if (!unseen.length && held.some(line => !frames.has(line))) continue;
    const [frame] = frames.values();
    gaps.push({ url, include: frame.include, program: frame.program, unseen, steps: [...new Set([...frames.keys(), ...held])].map(LINE => ({ LINE, CODE: lines[LINE - 1] || "",
      PROGRAM: frame.program, INCLUDE: frame.include, EVENTNAME: frame.unit })) });
  }
  return gaps;
}

/* What was recorded is what ran: it stays, and the code read now goes only where it agrees with it. */
async function completeReplay(record, readSource, gaps = sourceGaps(record)) {
  if (!gaps.length) return;
  const { sources, unread, changed, supplemented: mixed } = await sourcesOf({ STEPS: gaps.flatMap(gap => gap.steps) }, readSource);
  const failed = new Set([...changed, ...unread.map(item => item.split(": ")[0])]), supplemented = [];
  for (const { url, include, unseen } of gaps) {
    if (failed.has(include)) continue;
    const lines = sources[url].split(/\r?\n/);
    if (unseen.some(line => !lines[line - 1]?.trim())) { changed.push(include); continue; }
    record.sources[url] = sources[url];
    if (unseen.length || mixed.includes(include)) supplemented.push(include);
  }
  record.meta.supplemented = [...new Set([...(record.meta.supplemented || []), ...supplemented])];
  return { unread, changed, supplemented };
}

/* A recording being opened gets the code it lacks through ADT: from the system it was made on, or from the selected
   one when it names none. The file stays as it was recorded. STANDARD: the code of SAP standard, asked for when it is
   switched on; else own code only. HOST: vscode, systems(), active(), read(system, url). */
async function readMissingSources(record, { vscode, systems, active, read }, standard = false) {
  const gaps = record.meta.offline ? [] : sourceGaps(record).filter(gap => history.customer(gap.program) !== standard);
  if (!gaps.length) return;
  const few = names => names.slice(0, 5).join(", ") + (names.length > 5 ? " and " + (names.length - 5) + " more" : "");
  const warn = text => void vscode.window.showWarningMessage("VERTEX: " + text);
  const recorded = String(record.meta.system || ""), selected = recorded ? null : active();
  const system = recorded ? systems().map(item => item.name).find(name => key(name) === key(recorded)) : selected.system?.name;
  if (!system) {
    warn("the recording lacks code of " + few(gaps.map(gap => gap.include)) + ", and it cannot be read through ADT: "
      + (recorded ? recorded + " is not among the systems configured in VERTEX." : selected.error));
    return;
  }
  const { unread, changed, supplemented } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
    title: "VERTEX: reading the code the recording lacks from " + system }, () => completeReplay(record, url => read(system, url), gaps));
  if (supplemented.length) record.meta.sourceSystem = system;
  if (unread.length) warn("not read from " + system + ": " + few(unread.map(item => item.split(": ")[0])) + ". " + unread[0]);
  if (changed.length) warn("the code in " + system + " no longer matches the recording: " + few(changed) + ". Only the recorded lines are shown there.");
}

module.exports = { parse, importSession, completeReplay, readMissingSources };
