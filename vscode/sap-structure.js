"use strict";
/* What a large class or program is made of, for the model: it gets this instead of the whole source, then reads the
   methods it needs. In two steps, because a program of several megabytes takes half a minute to parse:
   - outline: the lines of every class, method, form and event block, from abaplint's tokens alone - at once;
   - callers: which methods call which, from its full parse and syntax check - in a worker, when a class is asked for. */
const { isMainThread, parentPort, Worker, workerData } = require("worker_threads");
const { TEXT_BYTES } = require("./tool-result");
const upper = value => String(value || "").toUpperCase();
const normal = text => String(text == null ? "" : text).replace(/\r\n/g, "\n");

const EVENTS = new Set(["LOAD-OF-PROGRAM", "INITIALIZATION", "START-OF-SELECTION", "END-OF-SELECTION", "TOP-OF-PAGE", "END-OF-PAGE"]);
const AT_EVENTS = new Set(["SELECTION-SCREEN", "LINE-SELECTION", "USER-COMMAND"]);
const UNITS = { METHOD: "ENDMETHOD", FORM: "ENDFORM", MODULE: "ENDMODULE", FUNCTION: "ENDFUNCTION" };

// The statements as words: tokens that stand together, such as START-OF-SELECTION or ZIF_A~RUN, are one word.
function statementsOf(text) {
  const { MemoryFile } = require("@abaplint/core"), { Lexer } = require("@abaplint/core/build/src/abap/1_lexer/lexer");
  const found = [];
  let words = [], end = null, from = 0;
  for (const token of new Lexer().run(new MemoryFile("source.prog.abap", text)).tokens) {
    const kind = token.constructor.name, value = token.getStr(), start = token.getStart();
    if (kind === "Comment" || kind === "Pragma") continue;
    if (kind === "Punctuation" && value === ".") {
      if (words.length) found.push({ words: words.map(upper), from, to: start.getRow() });
      words = []; end = null;
      continue;
    }
    if (!words.length) from = start.getRow();
    if (end && end.getRow() === start.getRow() && end.getCol() === start.getCol()) words[words.length - 1] += value; else words.push(value);
    end = token.getEnd();
  }
  return found;
}
function outline(text) {
  const classes = new Map(), forms = [], blocks = [], units = [], covered = [], includes = [], statements = statementsOf(text);
  const entry = name => { if (!classes.has(name)) classes.set(name, { name, inherits: "", definition: null, implementation: null, methods: [] }); return classes.get(name); };
  const total = text.split("\n").length;
  let open = null, owner = null, unit = null, event = null;
  const endEvent = before => { if (event) { event.to = before; covered.push([event.from, event.to]); event = null; } };
  for (const { words, from, to } of statements) {
    const [first, second, third] = words;
    // INCLUDE TYPE and INCLUDE STRUCTURE are parts of a type; <ICON> and the like are SAP's own type pools.
    if (first === "INCLUDE" && second && !["TYPE", "STRUCTURE"].includes(second) && !second.startsWith("<")) includes.push(second);
    if (unit) {
      // The end may share its statement with what stands before it: a method in SQLScript ends its lines with a semicolon.
      if (words.at(-1) !== unit.end) continue;
      unit.to = to; delete unit.end;
      if (!unit.owner) covered.push([unit.from, to]);
      unit = null;
    } else if (open) {
      if (first === "ENDCLASS") { open[1] = to; covered.push(open); open = owner = null; }
      else if (owner && first === "METHOD" && second) { unit = { owner: owner.name, name: second, from, to: 0, end: UNITS.METHOD }; owner.methods.push(unit); units.push(unit); }
    } else if (first === "CLASS" && (third === "DEFINITION" && !["DEFERRED", "LOAD", "LOCAL"].includes(words[3]) || third === "IMPLEMENTATION")) {
      endEvent(from - 1);
      const found = entry(second);
      if (third === "IMPLEMENTATION") { open = found.implementation = [from, 0]; owner = found; }
      else {
        open = found.definition = [from, 0];
        const at = words.indexOf("INHERITING");
        if (at > 0 && words[at + 1] === "FROM") found.inherits = words[at + 2];
      }
    } else if (second && ["FORM", "MODULE", "FUNCTION"].includes(first)) {
      endEvent(from - 1);
      unit = { owner: "", name: first === "FORM" ? second : first + " " + second, from, to: 0, end: UNITS[first] };
      (first === "FORM" ? forms : blocks).push(unit); units.push(unit);
    } else if (words.length === 1 && EVENTS.has(first) || first === "TOP-OF-PAGE" || first === "AT" && (AT_EVENTS.has(second) || second?.startsWith("PF"))) {
      endEvent(from - 1);
      event = { owner: "", name: words.join(" "), from, to: 0 };
      blocks.push(event); units.push(event);
    }
  }
  if (unit || open) throw new Error("a class, method or form that starts in line " + (unit ? unit.from : open[0]) + " has no end.");
  endEvent(total);
  // What stands outside all of these: global data, types and the selection screen.
  const inside = new Uint8Array(total + 2), other = [];
  for (const [from, to] of covered) inside.fill(1, from, to + 1);
  let at = null;
  for (const { from, to } of statements) {
    if (inside[from]) { at = null; continue; }
    if (at) at[1] = to; else other.push(at = [from, to]);
  }
  return { total_lines: total, classes: [...classes.values()], forms, blocks, units, other, includes };
}

/** Who calls what in a program: { "ZCL_A=>RUN": ["ZCL_B=>GO", "FORM_NAME"] }, and the number of calls not resolved.
    files: [{ file, text, lines }] - lines is the text whose lines the model knows, where the two differ. */
function callers({ type, name, files, extra = [] }) {
  const lint = require("@abaplint/core"), S = lint.Statements, E = lint.Expressions, { fileName } = require("./abapgit-names");
  const config = lint.Config.getDefault().get();
  // A type that is not in this source is void, as in abap-constructed: it stands for itself instead of failing the statement.
  config.syntax.errorNamespace = "^(?!)";
  const registry = new lint.Registry(new lint.Config(JSON.stringify(config)));
  for (const { file, text } of [...files, ...extra]) registry.addFile(new lint.MemoryFile(file, text));
  registry.parse();
  const object = registry.getObject(type, upper(name));
  if (!object) throw new Error("abaplint did not parse " + name + ".");
  const parts = files.map(part => ({ ...part, ...outline(part.lines ?? part.text) })), known = new Map();
  for (const c of parts.flatMap(part => part.classes)) known.set(c.name, { inherits: known.get(c.name)?.inherits || c.inherits });
  // A class whose superclass is not in this source has no definition for abaplint and stops its syntax check. An empty
  // class stands in for such a superclass.
  for (const parent of new Set([...known.values()].map(c => c.inherits))) {
    if (!parent || known.has(parent)) continue;
    registry.addFile(new lint.MemoryFile(fileName(parent, "CLAS"), "CLASS " + parent + " DEFINITION PUBLIC.\nENDCLASS.\nCLASS " + parent + " IMPLEMENTATION.\nENDCLASS."));
  }
  registry.parse();

  const key = unit => unit.owner ? unit.owner + "=>" + unit.name : unit.name;
  const methods = new Map(), found = new Map(), unitOfLine = new Map();
  for (const part of parts) {
    const at = [];
    for (const unit of part.units) { for (let line = unit.from; line <= unit.to; line++) at[line] = unit; methods.set(key(unit), unit); found.set(unit, new Set()); }
    unitOfLine.set(part.file, at);
  }
  // The implementation a call reaches: of the class itself or of the nearest superclass in this source.
  const reached = (owner, method) => {
    for (let c = upper(owner), met = new Set(); c && !met.has(c); c = known.get(c)?.inherits) { met.add(c); const hit = methods.get(c + "=>" + upper(method)); if (hit) return hit; }
    return null;
  };
  const called = (target, file, line) => { const from = unitOfLine.get(file)?.[line]; if (target && from && from !== target) found.get(target).add(key(from)); };
  const check = new lint.SyntaxLogic(registry, object).run();
  (function walk(node) {
    for (const ref of node.getData().references) {
      const line = ref.position?.getStart().getRow(), file = ref.position?.getFilename();
      if (!line || !ref.resolved) continue;
      if (ref.referenceType === lint.ReferenceType.MethodReference) called(reached(ref.extra?.ooName || unitOfLine.get(file)?.[line]?.owner, ref.resolved.getName()), file, line);
      else if (ref.referenceType === lint.ReferenceType.ConstructorReference) called(reached(ref.resolved.getName(), "CONSTRUCTOR"), file, line);
    }
    node.getChildren().forEach(walk);
  })(check.spaghetti.getTop());
  /* The check leaves out a statement it could not finish, mostly for an icon or a component of a type that is not here.
     Calls in it are read from its expressions: a call of the class's own method or of a named class is certain, a call
     through an object reference is not and is counted as not resolved. */
  const failed = new Set(check.issues.map(issue => issue.getFilename() + ":" + issue.getStart().getRow()));
  let unresolved = 0;
  const parsed = new Map([...registry.getObjects()].flatMap(o => o.getABAPFiles?.() || []).map(f => [f.getFilename(), f]));
  for (const { file } of parts) for (const s of parsed.get(file)?.getStatements() || []) {
    const from = s.getStart().getRow(), to = s.getEnd().getRow();
    if (s.get() instanceof S.Perform) called(methods.get(upper(s.findFirstExpression(E.FormName)?.concatTokens())), file, from);
    // A module of the same group, named by a literal.
    if (s.get() instanceof S.CallFunction) called(methods.get("FUNCTION " + upper(s.findFirstExpression(E.FunctionName)?.concatTokens()).split("'").join("")), file, from);
    let broken = false;
    for (let line = from; line <= to && !broken; line++) broken = failed.has(file + ":" + line);
    if (!broken) continue;
    const tokens = s.getTokens(), own = unitOfLine.get(file)?.[from]?.owner;
    const places = s.findAllExpressionsRecursive(E.MethodCall).map(n => n.getFirstToken());
    if (s.get() instanceof S.Call) { const named = s.findFirstExpression(E.MethodSource)?.getLastToken(); if (named) places.push(named); }
    for (const t of places) {
      const i = tokens.findIndex(x => x.getStart().equals(t.getStart())), before = tokens[i - 1]?.getStr(), receiver = upper(tokens[i - 2]?.getStr());
      const owner = before !== "->" && before !== "=>" ? own : receiver === "ME" ? own : receiver === "SUPER" ? known.get(own)?.inherits : before === "=>" ? receiver : null;
      if (owner === null) { unresolved++; continue; }
      if (owner) called(reached(owner, t.getStr()), file, t.getRow());
    }
  }
  return { callers: Object.fromEntries([...found].filter(([, from]) => from.size).map(([unit, from]) => [key(unit), [...from]])), unresolved };
}

if (!isMainThread && workerData === "vertex-sap-structure") {
  parentPort.on("message", ({ id, program }) => {
    try { parentPort.postMessage({ id, result: callers(program) }); }
    catch (error) { parentPort.postMessage({ id, error: error.message }); }
  });
}

const IDLE = 120000, LIMIT = 120000;
let worker = null, idle = null, serial = 0;
const waiting = new Map();
function drop(error) {
  const gone = worker;
  worker = null; clearTimeout(idle);
  for (const request of waiting.values()) { clearTimeout(request.timer); request.reject(error || new Error("The ABAP parser stopped.")); }
  waiting.clear();
  void gone?.terminate();
}
function ask(message) {
  clearTimeout(idle);
  if (!worker) {
    const started = worker = new Worker(__filename, { workerData: "vertex-sap-structure" });
    started.on("message", reply => {
      const request = waiting.get(reply.id);
      if (!request) return;
      waiting.delete(reply.id); clearTimeout(request.timer);
      // The grammar takes over a second to load, so the thread stays for the next object, but not for long.
      if (!waiting.size) { started.unref(); idle = setTimeout(() => drop(), IDLE); idle.unref(); }
      reply.error ? request.reject(new Error(reply.error)) : request.resolve(reply.result);
    });
    started.on("error", error => { if (worker === started) drop(error); });
    started.on("exit", () => { if (worker === started) drop(); });
  }
  worker.ref();
  return new Promise((resolve, reject) => {
    const id = ++serial;
    waiting.set(id, { resolve, reject, timer: setTimeout(() => drop(new Error("The ABAP parser exceeded its time limit.")), LIMIT) });
    worker.postMessage({ id, ...message });
  });
}
// Kept for the next question about the same text: the outlines, and the callers while they are still being worked out too.
const digest = value => require("crypto").createHash("sha1").update(value).digest("hex");
function kept(cache, key, limit, make) {
  if (!cache.has(key)) {
    while (cache.size >= limit) cache.delete(cache.keys().next().value);
    cache.set(key, make());
  }
  return cache.get(key);
}
const outlines = new Map(), called = new Map();

/* A program as the model sees it: one source, or several - a report with its includes, a function group, a class with its
   local includes. Every method, form and block knows its part; names are looked up over all of them.
   parts: [{ object_type, object_name, include, label, source, file, text }]; see sap-program.js for the ones of several. */
function programOf(data, parts = [data], unread = []) {
  const program = { object_type: data.object_type, object_name: data.object_name, data, unread: [...unread], parts: [], classes: [], forms: [], blocks: [] }, classes = new Map();
  for (const source of parts) {
    const text = normal(source.source);
    let found;
    try { found = kept(outlines, digest(text), 200, () => outline(text)); }
    catch (error) {
      const message = (source.label || source.object_name) + " could not be read as ABAP: " + error.message;
      if (parts.length === 1) throw new Error(message + " Read the source by lines with from_line.");
      program.unread.push(message);
      continue;
    }
    const part = { ...source, label: source.label || source.object_name, normal: text, total_lines: found.total_lines, other: found.other, includes: found.includes };
    program.parts.push(part);
    const own = unit => ({ ...unit, part });
    for (const c of found.classes) {
      if (!classes.has(c.name)) classes.set(c.name, { name: c.name, inherits: "", definition: null, implementation: null, methods: [] });
      const merged = classes.get(c.name), place = at => at && { part, from: at[0], to: at[1] };
      merged.inherits ||= c.inherits; merged.definition ||= place(c.definition); merged.implementation ||= place(c.implementation);
      merged.methods.push(...c.methods.map(own));
    }
    program.forms.push(...found.forms.map(own));
    program.blocks.push(...found.blocks.map(own));
  }
  program.classes = [...classes.values()];
  return program;
}
async function callersOf(program) {
  const { fileName } = require("./abapgit-names"), type = program.object_type === "FUGR" || program.object_type === "CLAS" ? program.object_type : "PROG";
  const files = program.parts.map(part => ({ file: part.file || fileName(part.object_name, type), text: normal(part.text ?? part.source), ...(part.text !== undefined ? { lines: part.normal } : {}) }));
  // An include that was not read stands empty: abaplint would leave out its INCLUDE statement and say nothing.
  const message = { type, name: program.object_name, files, extra: program.extra || [] }, key = digest(JSON.stringify(message));
  const result = kept(called, key, 8, () => ask({ program: message }));
  try { return await result; }
  catch (error) { called.delete(key); throw new Error("The callers in " + program.object_name + " could not be worked out: " + error.message); }
}

const size = value => Buffer.byteLength(JSON.stringify(value), "utf8");
const lines = at => at.from + "-" + at.to;
// With several sources a place names its own: ZREPORT_F01 10-30.
const place = (program, at) => (program.parts.length > 1 ? at.part.label + " " : "") + lines(at);
// "NAME 120-180, called by 2: A, ZCL_B=>C" - one line of text costs the model less than an object.
function unitLine(program, unit, known) {
  const own = unit.owner + "=>", from = (known[own + unit.name] || []).map(name => name.startsWith(own) ? name.slice(own.length) : name);
  return unit.name + " " + place(program, unit) + (from.length ? ", called by " + from.length + ": " + from.join(", ") : "");
}
function facts(program) {
  const { source: _source, includes: _includes, ...rest } = program.data;
  return { ...rest, view: "structure", source_bytes: program.parts.reduce((sum, part) => sum + Buffer.byteLength(part.source, "utf8"), 0),
    ...(program.parts.length === 1 ? { total_lines: program.parts[0].total_lines } : { parts: program.parts.map(part => part.label + " " + part.total_lines + " lines") }),
    ...(program.unread.length ? { not_read: program.unread } : {}) };
}
const CALLERS = "called by lists the calling methods found in this source, without dynamic calls and event handlers; calls from other objects are not in it.";
const OWN = "The source is too large to send whole. Read a method with read_sap_method, or lines with from_line of read_sap_object. To change it, send only the changed parts as edits of modify_sap_object.";
const OWN_PROGRAM = OWN + " For the definition and the method lines of one local class give its class_name to read_sap_object; give it to read_sap_method too.";
const OWN_PARTS = " The places name their part: an include is read and changed with object_type INCL, a function module with FUNC.";
const ADT_SERVER = "The source is too large to send whole. Read a named method, search with grep, or read a range of lines.";
const advice = program => OWN_PROGRAM + (program.parts.length > 1 && program.object_type !== "CLAS" ? OWN_PARTS : "");

async function classView(program, found, how, wanted) {
  const known = wanted ? await callersOf(program) : { callers: {} };
  const view = { ...facts(program), class: found.name, ...(found.inherits ? { inherits: found.inherits } : {}),
    methods: found.methods.map(m => unitLine(program, m, known.callers)), ...(known.unresolved ? { unresolved_calls: known.unresolved } : {}),
    definition_lines: found.definition ? place(program, found.definition) : null, note: how + " " + (wanted ? CALLERS : "For the callers of its methods set callers.") };
  // The definition takes what is left of one result: the list of methods must not be the part that is cut.
  const text = found.definition ? found.definition.part.normal.split("\n").slice(found.definition.from - 1, found.definition.to) : [];
  let taken = 0, bytes = size(view) + 200;
  while (taken < text.length && bytes + size(text[taken]) < TEXT_BYTES) bytes += size(text[taken++]);
  return { ...view, definition: text.slice(0, taken).join("\n"),
    ...(taken < text.length ? { definition_truncated: "The definition continues at line " + (found.definition.from + taken) + "." } : {}) };
}
/** The map of a program. It has to fit one result itself: first the names of the methods go, then the lines, then the
    names of the forms - and it says what was left out. */
function mapView(program, how) {
  const counted = c => c.name + " " + c.methods.length;
  const classes = named => program.classes.map(c => c.name + (c.inherits ? " inherits " + c.inherits : "") + (c.definition ? ", definition " + place(program, c.definition) : "")
    + (c.implementation ? ", implementation " + place(program, c.implementation) : "") + ", " + c.methods.length + " methods" + (named && c.methods.length ? ": " + c.methods.map(m => m.name).join(", ") : ""));
  // Under the name of their part the places need not repeat it.
  const byPart = (units, line) => {
    if (program.parts.length === 1) return units.map(line);
    const groups = {};
    for (const unit of units) (groups[unit.part.label] ||= []).push(line(unit));
    return groups;
  };
  const named = unit => unit.name + " " + lines(unit);
  const view = rest => ({ ...facts(program), ...rest, note: how });
  const full = { classes: classes(true), forms: byPart(program.forms, named), blocks: byPart(program.blocks, named),
    other_lines: program.parts.length === 1 ? program.parts[0].other.map(([from, to]) => from + "-" + to) : Object.fromEntries(program.parts.filter(part => part.other.length).map(part => [part.label, part.other.map(([from, to]) => from + "-" + to).join(", ")])) };
  const steps = [full, { ...full, classes: classes(false), left_out: "The names of the methods: read one class with class_name." },
    { classes: program.classes.map(counted).join(", "), forms: byPart(program.forms, unit => unit.name), blocks: byPart(program.blocks, unit => unit.name),
      left_out: "All lines, and the names of the methods: read one class with class_name, a form with read_sap_method." },
    { classes: program.classes.map(counted).join(", "), forms: program.parts.map(part => [part.label, program.forms.filter(form => form.part === part).length]).filter(([, count]) => count).map(([label, count]) => label + " " + count).join(", "),
      left_out: "Everything but the number of methods in each class and of forms in each part: read a class with class_name, or one part." }];
  for (const step of steps) { const result = view(step); if (size(result) < TEXT_BYTES) return result; }
  throw new Error(program.object_name + " has " + program.classes.length + " classes and " + program.forms.length + " forms; even their list is too large for one result. Name the class with class_name, or read one part.");
}
/** A program of several sources: all of them when they fit one result, else the map. */
function showProgram(program) {
  const { source: _source, includes: _includes, ...rest } = program.data;
  const whole = { ...rest, parts: program.parts.map(part => ({ object_type: part.object_type, object_name: part.object_name, revision: part.revision, source: part.source })), ...(program.unread.length ? { not_read: program.unread } : {}) };
  return size(whole) < TEXT_BYTES ? whole : mapView(program, advice(program));
}

/** What the model gets for a read: the source of a small object as it is, the structure of a large one. A report with
    includes is read with them, through load(args). */
async function forModel(tool, args, result, orchestrated, load) {
  if (!["read_sap_object", "SAPRead"].includes(tool)) return result;
  const own = tool === "read_sap_object", type = upper(own ? args?.object_type : args?.type), include = String(args?.include || "main").toLowerCase();
  if (!["CLAS", "PROG", "INCL", "FUNC", "FUGR"].includes(type)) return result;
  // A read that is already narrow, or of another version, is what was asked for.
  if (["method", "grep", "lineStart", "lineEnd", "action", "format", "version", "from_line", "class_name"].some(key => args[key] != null && args[key] !== false)) return result;
  const source = typeof result === "string" ? result : typeof result?.source === "string" ? result.source : null;
  if (source === null) return result;
  const name = upper(args.object_name || args.name), data = { ...(typeof result === "string" ? { include } : result), object_type: result.object_type || type, object_name: result.object_name || name, source };
  const large = Buffer.byteLength(source, "utf8") > (orchestrated && type === "CLAS" && include === "main" ? 1024 : TEXT_BYTES);
  if (own && type === "PROG" && load && includesOf(source).length) return showProgram(await load(args));
  if (!large) return result;
  const program = programOf(data), found = program.classes.find(c => c.name === name);
  return type === "CLAS" && include === "main" && found ? classView(program, found, own ? OWN : ADT_SERVER, true) : mapView(program, own ? advice(program) : ADT_SERVER);
}
/** The includes a source names. One that is no complete ABAP of its own has none to follow. */
function includesOf(source) { try { return programOf({ object_name: "", source }).parts[0].includes.slice(); } catch { return []; } }

function classOf(program, name) {
  const found = program.classes.find(c => c.name === upper(name).trim());
  if (!found) throw new Error("There is no class " + upper(name) + " in " + program.object_name + ". Its classes: " + (program.classes.slice(0, 200).map(c => c.name).join(", ") || "none") + ".");
  return found;
}
/** read_sap_object with class_name: one class of a program, as a global class is shown. Its callers only when they are
    asked for: they take the full parse of the program. */
async function readClass(program, className, wanted = false) {
  return classView(program, classOf(program, className), advice(program), wanted);
}
function slice(text, from, count, end) {
  const all = text.split("\n"), stop = Math.min(end, from + count - 1);
  let last = from - 1, bytes = 0;
  // One result holds TEXT_BYTES; a longer part is read on from next_line. A single longer line still goes out.
  while (last < stop && (last < from || bytes + size(all[last]) < TEXT_BYTES - 2000)) bytes += size(all[last++]);
  return { source: all.slice(from - 1, last).join("\n"), last };
}
/** read_sap_object with from_line: that many lines of the source as it is. */
function readLines(data, from, limit = 200) {
  const text = normal(data.source), total = text.split("\n").length;
  if (!Number.isInteger(from) || from < 1 || from > total) throw new Error("from_line must be 1.." + total + ".");
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("limit must be 1..500.");
  const { includes: _includes, ...rest } = data, part = slice(text, from, limit, total);
  return { ...rest, source: part.source, from_line: from, to_line: part.last, total_lines: total, next_line: part.last < total ? part.last + 1 : null };
}
// A method by its name, in the class given or in the only one that has it; without a class also a FORM, a function
// module or a dialog module.
function unitOf(program, name, className) {
  const wanted = upper(name).trim();
  if (!wanted) throw new Error("Specify an exact ABAP method name.");
  const classes = className ? [classOf(program, className)] : program.classes;
  const hits = classes.flatMap(c => c.methods.filter(m => m.name === wanted));
  if (!className) hits.push(...program.forms.filter(f => f.name === wanted), ...program.blocks.filter(b => b.name === "FUNCTION " + wanted || b.name === "MODULE " + wanted));
  if (hits.length > 1) throw new Error(wanted + " is in several places: " + hits.map(h => h.owner || place(program, h)).join(", ") + ". Give class_name.");
  return hits[0] || null;
}
async function readMethod(program, { method_name, class_name, from_line = 1, limit = 120, callers: wanted = false }) {
  if (!Number.isInteger(from_line) || from_line < 1) throw new Error("from_line must be positive.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 250) throw new Error("limit must be 1..250.");
  const unit = unitOf(program, method_name, class_name);
  if (!unit) return { object_type: program.object_type, object_name: program.object_name, found: false, method_name: upper(method_name).trim(),
    available_methods: (class_name ? [classOf(program, class_name)] : program.classes).flatMap(c => c.methods.map(m => m.name)).concat(class_name ? [] : program.forms.map(f => f.name)).slice(0, 50) };
  const total = unit.to - unit.from + 1, { part } = unit;
  if (from_line > total) throw new Error("from_line is beyond the end of method " + upper(method_name) + " (" + total + " lines).");
  const text = slice(part.normal, unit.from + from_line - 1, limit, unit.to);
  // The object named here is the one to change: the include or the function module, not the program it belongs to.
  return { object_type: part.object_type, object_name: part.object_name, ...(part.include && part.object_type === "CLAS" ? { include: part.include } : {}),
    ...(part.object_name !== program.object_name ? { program: program.object_name } : {}), revision: part.revision, found: true, method_name: upper(method_name).trim(), ...(unit.owner ? { class_name: unit.owner } : {}),
    source: text.source, start_line: unit.from + from_line - 1, end_line: text.last, total_lines: total, next_line: text.last < unit.to ? text.last - unit.from + 2 : null,
    ...(wanted ? { called_by: (await callersOf(program)).callers[(unit.owner ? unit.owner + "=>" : "") + unit.name] || [] } : {}) };
}
/** The text of one method of a global class, whole: for the host, not for the model. */
async function methodText(source, className, method) {
  const unit = unitOf(programOf({ source, object_type: "CLAS", object_name: upper(className) }), method);
  return unit && unit.part.normal.split("\n").slice(unit.from - 1, unit.to).join("\n");
}

/** The whole source with only the given parts changed; everything else stays as it is, character by character. */
async function applyEdits(data, edits) {
  if (!Array.isArray(edits) || !edits.length) throw new Error("edits must be a list of changes.");
  const text = normal(data.source), starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  const lineEnd = line => line < starts.length ? starts[line] - 1 : text.length;
  const before = programOf(data);
  const changes = [], added = [];
  edits.forEach((edit, index) => {
    const at = "Edit " + (index + 1) + ": ";
    if (typeof edit?.new_text !== "string") throw new Error(at + "new_text is required.");
    const fresh = normal(edit.new_text), unit = edit.method_name ? unitOf(before, edit.method_name, edit.class_name) : null;
    let from, to;
    if (edit.add_method) {
      if (!edit.method_name || unit) throw new Error(at + (unit ? unit.name + " already exists; leave add_method out to replace it." : "add_method needs method_name."));
      const owner = edit.class_name ? classOf(before, edit.class_name) : before.classes.length === 1 ? before.classes[0] : null;
      if (!owner?.implementation) throw new Error(at + "give the class_name of a class that has an implementation.");
      from = to = starts[owner.implementation.to - 1];
      changes.push({ from, to, text: fresh.trimEnd() + "\n\n", at });
      added.push(owner.name + "=>" + upper(edit.method_name).trim());
      return;
    }
    if (edit.method_name && !unit) throw new Error(at + "there is no method " + upper(edit.method_name) + " in this source. " + (before.parts[0].includes.length ? "A method in an include is changed there, with object_type INCL. " : "") + "To add one set add_method.");
    if (!unit && edit.old_text === undefined) throw new Error(at + "give method_name to replace a whole method, or old_text to replace a piece of text.");
    const low = unit ? starts[unit.from - 1] : 0, high = unit ? lineEnd(unit.to) : text.length;
    if (edit.old_text === undefined) { from = low; to = high; }
    else {
      const old = normal(edit.old_text), scope = text.slice(low, high), first = old ? scope.indexOf(old) : -1;
      if (first < 0) throw new Error(at + "old_text was not found" + (unit ? " in " + unit.name : "") + ". It must match the source exactly.");
      if (scope.indexOf(old, first + 1) >= 0) throw new Error(at + "old_text occurs more than once. Add the lines around it, or give method_name.");
      from = low + first; to = from + old.length;
    }
    changes.push({ from, to, text: edit.old_text === undefined ? fresh.trimEnd() : fresh, at });
  });
  changes.sort((a, b) => a.from - b.from || a.to - b.to);
  changes.forEach((change, i) => { if (i && change.from < changes[i - 1].to) throw new Error(change.at + "overlaps another edit."); });
  let result = "", position = 0;
  for (const change of changes) { result += text.slice(position, change.from) + change.text; position = change.to; }
  result += text.slice(position);
  // No method may get lost or appear by accident: an edit that swallows an ENDMETHOD still looks like ABAP.
  const names = parts => parts.classes.flatMap(c => c.methods.map(m => c.name + "=>" + m.name)).concat(parts.forms.map(f => "FORM " + f.name)).sort();
  let after;
  try { after = programOf({ ...data, source: result }); } catch (error) { throw new Error("The change was not applied: afterwards " + error.message); }
  const wanted = names(before).concat(added).sort(), got = names(after);
  const lost = wanted.filter(name => !got.includes(name)), extra = got.filter((name, i) => !wanted.includes(name) || got.indexOf(name) !== i);
  if (lost.length || extra.length) throw new Error("The change was not applied: afterwards " + [lost.length ? "these are missing: " + lost.join(", ") : "", extra.length ? "these are new or double: " + extra.join(", ") : ""].filter(Boolean).join("; ")
    + ". A new method needs add_method; to remove one, send the whole source.");
  return String(data.source).includes("\r\n") ? result.replace(/\n/g, "\r\n") : result;
}

module.exports = { outline, callers, programOf, forModel, showProgram, includesOf, readClass, readLines, readMethod, methodText, applyEdits, unitOf };
