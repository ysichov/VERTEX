"use strict";
/* Potential problems of a package, found on the calls between its routines: what one routine cannot show - a SELECT three
   calls below a LOOP - is read off the call graph. No model and no text patterns: statements are abaplint's (parserKind),
   calls are call-graph.js's.

   Facts first: per routine its loops, database statements, RFCs, COMMITs, handlers and calls. Then the rules, over the
   facts of the whole package. Every finding carries its evidence - the statements that lead to it, each with its place.

   confidence: 'certain' - every call on the way has one known target and nothing before the statement can skip it;
   'possible' - a branch, an early exit or a call with several possible targets is on the way.
   A call that may run one of several implementations leads to an operation only when every one of them does: followed into
   each, one RENDER( ) of an interface with sixty implementations would lead everywhere. What is filled once - inside
   IF attribute IS INITIAL - is no work of every pass. */
const model = require("./value-origin-model");
const callGraph = require("./call-graph");
const U = value => String(value || "").toUpperCase();

// In the order the list shows them: by severity.
const RULES = [
  { id: "rfc-in-loop", title: "Remote call in a loop", severity: "high",
    fix: "Call the remote function once with a table of all rows, or run the calls in parallel (STARTING NEW TASK).",
    legit: "The remote function takes one object only and the loop has a few passes." },
  { id: "commit-in-loop", title: "COMMIT or ROLLBACK in a loop", severity: "high",
    fix: "Collect the changes and commit once after the loop, or commit per package of rows with a restart point.",
    legit: "Each row is a unit of work of its own, and a failure in the middle leaves consistent data." },
  { id: "db-in-loop", title: "Database access in a loop", severity: "medium",
    fix: "Read or write the data of all rows at once, before or after the loop (a join, FOR ALL ENTRIES, INSERT/UPDATE ... FROM TABLE), and use an internal table inside it.",
    legit: "The loop always has only a few passes, the table is buffered, or the rows are read in packages on purpose." },
  { id: "commit-below", title: "COMMIT or ROLLBACK below another object", severity: "low",
    fix: "Leave the end of the transaction to the entry point: return the result and let the caller commit.",
    legit: "The routine is documented to end the transaction, and no caller has changes of its own open." },
  { id: "swallowed-exception", title: "Exception swallowed", severity: "medium",
    fix: "Pass the exception on, return the failure to the caller, or handle it.",
    legit: "Going on after this failure is intended: say why in a comment in the CATCH, or add the pragma ##NO_HANDLER." },
  { id: "previous-lost", title: "Original exception lost", severity: "low",
    fix: "Catch INTO a variable and pass it on: RAISE EXCEPTION TYPE ... EXPORTING previous = lx.",
    legit: "The cause must not reach the caller, such as at the boundary of a public service." }
];

// What SAP's own modules do, which their names alone do not tell the analysis: their sources are not read.
const COMMIT_MODULES = new Set(["BAPI_TRANSACTION_COMMIT", "BAPI_TRANSACTION_ROLLBACK", "DB_COMMIT", "DB_ROLLBACK"]);
const LOG_MODULES = new Set(["BAL_LOG_CREATE", "BAL_LOG_MSG_ADD", "BAL_LOG_MSG_ADD_FREE_TEXT", "BAL_LOG_EXCEPTION_ADD", "BAL_DB_SAVE"]);
// A table expression with no row: the exception is the answer to the read, not a failure.
const EXPECTED = new Set(["CX_SY_ITAB_LINE_NOT_FOUND"]);

const DATABASE = new Set(["Select", "SelectLoop", "With", "WithLoop", "OpenCursor", "FetchNextCursor", "InsertDatabase", "UpdateDatabase",
  "ModifyDatabase", "DeleteDatabase", "MergeDatabase", "ExecSQL"]);
// INSERT/MODIFY name FROM wa reads the same for a table of the database and an internal one: the declarations decide.
const AMBIGUOUS = new Set(["InsertDatabase", "ModifyDatabase", "DeleteDatabase"]);
const LOOPS = { Loop: "EndLoop", LoopAtScreen: "EndLoop", Do: "EndDo", While: "EndWhile", SelectLoop: "EndSelect", WithLoop: "EndWith", Provide: "EndProvide" };
const BLOCKS = { If: "EndIf", Case: "EndCase", CaseType: "EndCase", Try: "EndTry", ...LOOPS };
const CLOSES = new Set(Object.values(BLOCKS));
const HANDLED = new Set(["GET_TEXT", "GET_LONGTEXT", "GET_SOURCE_POSITION"]);

const short = text => { const flat = String(text || "").replace(/\s+/g, " ").trim(); return flat.length > 140 ? flat.slice(0, 137) + "..." : flat; };
const label = unit => unit.unitType === "METHOD" ? unit.owner + "=>" + unit.name : unit.unitType === "FORM" ? unit.source.objectName + " FORM " + unit.name
  : unit.unitType === "FUNCTION" ? unit.name : unit.source.objectName + " " + unit.name;
const placeOf = (unit, line) => unit.source.programInclude ? { name: unit.source.programInclude, type: "PROG", line }
  // A class's part of a local folder - its local classes - is named CLASS.INCLUDE.
  : { name: unit.source.objectType === "CLAS" ? unit.source.name : unit.source.objectName, type: unit.source.objectType, line };

/* The classes of the package: superclass, interfaces, reference attributes and whether they are test classes. A class local to
   a program is known by the program, since two programs may each have an LCL_APP. */
function classesOf(sources) {
  const classes = new Map();
  const globals = new Map();
  for (const source of sources) {
    let current = null;
    for (const s of source.aceStatements) {
      const t = s.tokens.map(x => U(x.value));
      if (s.parserKind === "ClassDefinition" || s.parserKind === "Interface") {
        const from = t.indexOf("INHERITING");
        current = { name: t[1], object: source.objectName, parent: from > 0 ? t[from + 2] : "", interfaces: new Set(), attributes: new Map(),
          testing: t.includes("TESTING"), isInterface: s.parserKind === "Interface" };
        classes.set(source.objectName + ":" + t[1], current);
      } else if (s.parserKind === "EndClass" || s.parserKind === "EndInterface" || s.parserKind === "ClassImplementation") current = null;
      else if (current && s.parserKind === "InterfaceDef") { for (const name of t.slice(1)) current.interfaces.add(name); }
      else if (["Data", "ClassData", "Tables", "Parameter", "SelectOption"].includes(s.parserKind)) {
        // A routine's own DATA is read with the routine; here only a class's or a program's.
        const at = s.parserKind === "ClassData" ? 3 : 1, ref = t.indexOf("REF");
        const target = current ? current.attributes : globals.get(source.objectName) || globals.set(source.objectName, new Map()).get(source.objectName);
        target.set(t[at], ref > 0 && t[ref + 1] === "TO" ? t[ref + 2] : "");
      }
    }
  }
  const find = (name, object) => classes.get(object + ":" + name) || classes.get(name + ":" + name);
  // The class itself and its superclasses, as far as the package has them.
  const line = (name, object) => {
    const result = [];
    for (let at = find(name, object); at && !result.includes(at); at = find(at.parent, at.object)) result.push(at);
    return result;
  };
  return { all: [...classes.values()], find, line, globals };
}

async function facts(sources, options) {
  const { cancelled = () => false } = options;
  const { analysisUnits } = require("./frontend-analysis");
  const classes = classesOf(sources);
  // Each object's routines from an index of its own: the shared index keeps one routine of a name, and two programs may
  // both have a FORM INIT.
  const byObject = new Map();
  for (const source of sources) {
    const key = source.objectType + ":" + source.objectName;
    if (!byObject.has(key)) byObject.set(key, []);
    byObject.get(key).push(source);
  }
  const units = [];
  for (const [key, own] of byObject) for (const unit of analysisUnits(model.buildIndex(own))) units.push({ ...unit, id: key + "|" + unit.id });
  const index = model.buildIndex(sources), graph = callGraph.create(index, units);

  const methods = new Map();
  for (const unit of units) if (unit.unitType === "METHOD") {
    const key = unit.owner + "~" + unit.name.split("~").pop();
    if (!methods.has(key)) methods.set(key, []);
    methods.get(key).push(unit);
  }
  const methodsOf = (name, method, object) => {
    const plain = method.split("~").pop(), found = (methods.get(name + "~" + plain) || []).filter(u => !method.includes("~") || u.name === method);
    const local = found.filter(u => u.source.objectName === object);
    return local.length ? local : found.filter(u => u.source.objectName === name);
  };
  // The routines a method call on an OWNER may run: its own, an inherited one, or the implementations of an interface.
  const targetsOf = (owner, method, object) => {
    for (const at of classes.line(owner, object)) {
      const found = methodsOf(at.name, method, at.object);
      if (found.length) return found;
    }
    if (!classes.find(owner, object)?.isInterface) return [];
    return classes.all.filter(c => !c.testing && c.interfaces.has(owner)).flatMap(c => methodsOf(c.name, method, c.object));
  };

  // The class a receiver refers to, where the routine's own statements do not say: an attribute, a program's global.
  const attributeType = (unit, receiver) => {
    for (const at of classes.line(unit.owner, unit.source.objectName)) if (at.attributes.get(receiver)) return at.attributes.get(receiver);
    return classes.globals.get(unit.source.objectName)?.get(receiver) || "";
  };
  const returned = (owner, method, object) => {
    for (const target of targetsOf(owner, method, object)) {
      const type = U(index.signature(target).find(p => p.mode === "RETURNING")?.type);
      if (type.startsWith("REF TO ")) return type.slice(7);
    }
    // An interface's method is declared there whether or not the package has an implementation.
    const declared = U((index.signatures.get(owner + "~" + method) || []).find(p => p.mode === "RETURNING")?.type);
    return declared.startsWith("REF TO ") ? declared.slice(7) : "";
  };
  const resolve = require("./value-origin-model").resolver(index);
  const receiverType = (unit, s, receiver) => {
    if (!receiver || receiver === "ME") return unit.owner;
    if (receiver === "SUPER") return classes.find(unit.owner, unit.source.objectName)?.parent || "";
    const types = resolve.owners({ method: "", receiver, arrow: "->" }, unit, s.offset).filter(Boolean);
    return types.length === 1 ? types[0] : types.length ? types : attributeType(unit, receiver);
  };
  /* a=>get( )->save( ): the call graph has SAVE as a call with no receiver. Its class is what GET returns; read here from
     the parenthesis before the arrow back to the call it closes. */
  const chained = (unit, s) => {
    const ts = s.tokens, found = [], value = i => U(ts[i]?.value);
    const typeOfCallEndingAt = end => {
      let depth = 0, open = end;
      for (; open >= 0; open--) { if (ts[open].value === ")") depth++; if (ts[open].value === "(" && --depth === 0) break; }
      if (open < 1) return "";
      const method = value(open - 1), arrow = ts[open - 2]?.value;
      if (value(open - 2) === "NEW") return method;
      if (arrow === "=>") return returned(value(open - 3), method, unit.source.objectName);
      if (arrow === "->") {
        const owner = ts[open - 3]?.value === ")" ? typeOfCallEndingAt(open - 3) : receiverType(unit, s, value(open - 3));
        return typeof owner === "string" && owner ? returned(owner, method, unit.source.objectName) : "";
      }
      return returned(unit.owner, method, unit.source.objectName);
    };
    for (let i = 1; i < ts.length - 2; i++) {
      if (ts[i].value !== "->" || ts[i - 1].value !== ")" || ts[i + 2].value !== "(" || !ts[i + 2].call) continue;
      let depth = 0, open = i - 1;
      for (; open >= 0; open--) { if (ts[open].value === ")") depth++; if (ts[open].value === "(" && --depth === 0) break; }
      // NEW x( )->m( ) comes from the call graph with its class.
      if (value(open - 2) === "NEW") continue;
      found.push({ method: value(i + 1), owner: typeOfCallEndingAt(i - 1) });
    }
    return found;
  };

  const coverage = { objects: byObject.size, routines: 0, test_routines: 0, calls: 0, resolved: 0, several: 0, standard: 0, unresolved: [] };
  const known = new Map();
  let since = Date.now();
  for (const unit of units) {
    // The host's thread is let go between routines, so its window stays alive and a cancel can arrive.
    if (Date.now() - since > 100) { await new Promise(done => setTimeout(done, 0)); since = Date.now(); }
    if (cancelled()) throw new Error("Analysis cancelled.");
    if (unit.unitType === "METHOD" && classes.line(unit.owner, unit.source.objectName).some(c => c.testing)) { coverage.test_routines++; continue; }
    known.set(unit.id, readUnit(unit));
    coverage.routines++;
  }

  function callsOf(unit, s) {
    const object = unit.source.objectName, result = [], chain = chained(unit, s);
    if (s.parserKind === "CreateObject") {
      // The class after TYPE, or the one its target is declared with. call-graph.js would run abaplint's syntax check over
      // every source for it: seconds on a package, for what the declarations say here.
      const t = s.tokens.map(x => U(x.value)), type = t.indexOf("TYPE"), self = t[2] === "ME" && t[3] === "->" ? 4 : 2;
      const owner = type > 0 ? t[type + 1] : receiverType(unit, s, t[self]), name = Array.isArray(owner) ? "" : owner;
      result.push({ name: (name || "?[" + t[self] + "]") + "=>CONSTRUCTOR", method: "CONSTRUCTOR", owner: name, targets: name ? targetsOf(name, "CONSTRUCTOR", object) : [] });
    }
    for (const { call, targets, owners } of graph.calls(unit, s.parserKind === "CreateObject" ? { ...s, parserKind: "Call" } : s)) {
      if (call.kind === "FUNCTION") {
        const t = s.tokens.map(x => U(x.value));
        result.push({ name: "CALL FUNCTION " + call.method, module: call.method, destination: call.destination, targets, owner: call.method,
          // Another session or a later moment runs it: what it does is not done here.
          later: t.includes("STARTING") || (t.includes("BACKGROUND") && (t.includes("TASK") || t.includes("UNIT"))) || (t.includes("UPDATE") && t.includes("TASK")) });
        continue;
      }
      if (call.kind === "FORM") {
        const t = s.tokens.map(x => U(x.value));
        result.push({ name: "PERFORM " + call.method, targets, owner: owners[0], later: t.includes("COMMIT") || t.includes("ROLLBACK") });
        continue;
      }
      const at = !call.owner && !call.receiver && !call.arrow ? chain.findIndex(c => c.method === call.method) : -1;
      const type = at >= 0 ? chain.splice(at, 1)[0].owner : call.owner || (call.receiver && call.receiver !== "ME" ? receiverType(unit, s, call.receiver) : unit.owner);
      const types = Array.isArray(type) ? type : type ? [type] : [];
      result.push({ name: (types[0] || "?" + (call.receiver ? "[" + call.receiver + "]" : "")) + "=>" + call.method, method: call.method, owner: types[0] || "",
        targets: [...new Set(types.flatMap(name => targetsOf(name, call.method, object)))] });
    }
    return result;
  }

  function readUnit(unit) {
    const fields = new Set([...(classes.globals.get(unit.source.objectName)?.keys() || []),
      ...classes.line(unit.owner, unit.source.objectName).flatMap(c => [...c.attributes.keys()])]);
    const declared = new Set([...fields,
      ...(index.signature(unit) || []).map(p => p.name), ...model.declaredIn(unit.body).map(d => U(d.name)),
      ...(unit.declaration ? model.formParameters(unit.declaration).map(p => U(p.name)) : [])]);
    const fact = { unit, operations: [], calls: [], handlers: [], raises: [], statements: 0 };
    // Open blocks; a loop's frame, and the routine's, tell whether something before the statement may have left them.
    const stack = [{ kind: "Routine", guarded: false }];
    const comments = (unit.source.lexColors || []).filter(c => c.kind === "comment").map(c => c.line);
    let handler = null;
    const closeHandler = s => { if (handler && handler.depth === stack.length) { handler.endLine = s.line; handler.end = s; handler = handler.outer; } };
    for (const s of unit.body) {
      const kind = s.parserKind, top = stack[stack.length - 1];
      if (kind === "Catch" || kind === "Cleanup" || CLOSES.has(kind)) closeHandler(s);
      if (CLOSES.has(kind)) { if (stack.length > 1) stack.pop(); continue; }
      if (kind === "Catch") {
        const t = s.tokens.map(x => U(x.value)).slice(1), into = t.indexOf("INTO");
        handler = { s, depth: stack.length, outer: handler, statements: [], classes: (into >= 0 ? t.slice(0, into) : t).filter(x => !["BEFORE", "UNWIND"].includes(x)) };
        fact.handlers.push(handler);
        top.branch = true;
        continue;
      }
      if (["Else", "ElseIf"].includes(kind)) top.once = false;
      if (["Else", "ElseIf", "When", "WhenOthers", "WhenType", "Cleanup"].includes(kind)) continue;
      fact.statements++;
      for (let at = handler; at; at = at.outer) at.statements.push(s);
      // The innermost loop and what may skip the statement on a pass; the same for the routine as a whole.
      const context = pushed => {
        const frames = pushed ? [...stack, pushed] : stack;
        let from = 0;
        for (let i = frames.length - 1; i > 0; i--) if (LOOPS[frames[i].kind]) { from = i; break; }
        const branch = f => f.kind === "If" || f.kind.startsWith("Case") || !!f.branch;
        return { loop: from ? frames[from].s : null, conditional: frames[from].guarded || frames.slice(from + 1).some(branch),
          routineConditional: frames.some(f => f.guarded || branch(f)), once: frames.some(f => f.once) };
      };
      // WHILE tests its condition on every pass; LOOP AT and DO n TIMES read what they run over once.
      const context_ = context(kind === "While" ? { kind, s } : null);
      const add = (type, more) => fact.operations.push({ type, s, ...context_, ...more });
      const internal = AMBIGUOUS.has(kind) && internalTable(s, declared);
      if (DATABASE.has(kind) && !internal) add("database");
      if (kind === "Commit" || kind === "Rollback") add("commit");
      for (const call of callsOf(unit, s)) {
        if (call.module && COMMIT_MODULES.has(call.module) && !call.destination) { add("commit"); continue; }
        if (call.module && LOG_MODULES.has(call.module)) { add("log"); continue; }
        if (call.destination && !call.later) { add("rfc"); continue; }
        count(unit, s, call);
        if (call.later || call.destination || !call.targets.length) { fact.calls.push({ ...call, s, ...context_, targets: [] }); continue; }
        fact.calls.push({ ...call, s, ...context_ });
      }
      if (kind === "Raise" && U(s.tokens[1]?.value) === "EXCEPTION" && handler) fact.raises.push({ s, handler });
      // An exit inside a branch: what follows may not run. In a loop it is the pass that is left, RETURN leaves both.
      if (["Return", "Exit", "Continue", "Check"].includes(kind)) {
        for (let i = stack.length - 1; i >= 0; i--) {
          if (i && !LOOPS[stack[i].kind]) continue;
          stack[i].guarded = true;
          if (kind !== "Return") break;
        }
        // IF attribute IS NOT INITIAL. RETURN. ENDIF: the rest of the routine fills the attribute, once.
        if (kind === "Return" && stack.length === 2 && top.kind === "If" && filled(top.s, fields) === true) stack[0].once = true;
      }
      if (BLOCKS[kind]) stack.push({ kind, s, guarded: false, branch: false, once: kind === "If" && filled(s, fields) === false });
    }
    for (const h of fact.handlers) h.commented = comments.some(line => line >= h.s.line && line <= (h.endLine ?? unit.endLine ?? Infinity));
    return fact;
  }

  function count(unit, s, call) {
    coverage.calls++;
    if (call.targets.length) { coverage.resolved++; if (call.targets.length > 1) coverage.several++; return; }
    const customer = call.owner && model.customerObject(call.owner);
    const loaded = call.owner && !!classes.find(call.owner, unit.source.objectName);
    // A class of the package with no constructor of its own has nothing to follow.
    if (call.method === "CONSTRUCTOR" && loaded) { coverage.resolved++; return; }
    if (call.owner && !customer && !loaded) { coverage.standard++; return; }
    coverage.unresolved.push({ call: call.name, unit: label(unit), open: placeOf(unit, s.line) });
  }
  return { known, coverage };
}

// A statement that names an internal table declared in the routine, its class or its program.
function internalTable(s, declared) {
  const t = s.tokens.map(x => U(x.value));
  const at = t[1] === "FROM" ? 2 : t[1] === "INTO" ? 2 : 1;
  return declared.has(t[at]) || /^</.test(t[at] || "") || (t[at] === "ME" && t[at + 1] === "->");
}

/* What IF asks of one attribute and nothing else: false - it is not filled yet (IS INITIAL, IS NOT BOUND); true - it is;
   null - another condition. */
function filled(s, fields) {
  const t = s.tokens.map(x => U(x.value)).slice(1);
  if (t[0] === "ME" && t[1] === "->") t.splice(0, 2);
  if (!fields.has(t[0])) return null;
  const rest = t.slice(1).join(" ");
  if (rest === "IS INITIAL" || rest === "IS NOT BOUND") return false;
  return rest === "IS NOT INITIAL" || rest === "IS BOUND" ? true : null;
}

/* For each routine the way to the nearest operation of a type: { op } where the routine has it itself, or { call, to }.
   The certain ways first, so one marked certain is taken before one that is not. */
function waysTo(known, type) {
  const ways = new Map(), callers = new Map();
  for (const fact of known.values()) for (const call of fact.calls) {
    if (call.once) continue;
    for (const target of call.targets) {
      if (!callers.has(target.id)) callers.set(target.id, []);
      callers.get(target.id).push({ from: fact.unit.id, call, certain: call.targets.length === 1 && !call.routineConditional });
    }
  }
  for (const fact of known.values()) {
    const own = fact.operations.filter(o => o.type === type && !o.once), op = own.find(o => !o.routineConditional) || own[0];
    if (op) ways.set(fact.unit.id, { op, certain: !op.routineConditional });
  }
  for (const pass of [true, false]) {
    const queue = [...ways].filter(([, way]) => !pass || way.certain).map(([id]) => id);
    for (let i = 0; i < queue.length; i++) for (const edge of callers.get(queue[i]) || []) {
      const certain = edge.certain && ways.get(queue[i]).certain, way = ways.get(edge.from);
      if (way && (way.certain || !certain)) continue;
      if (pass && !certain) continue;
      if (!edge.call.targets.every(t => ways.has(t.id))) continue;
      ways.set(edge.from, { call: edge.call, to: queue[i], certain });
      queue.push(edge.from);
    }
  }
  return ways;
}

function follow(known, ways, id) {
  const steps = [];
  for (let at = id; ;) {
    const way = ways.get(at), unit = known.get(at).unit, s = (way.op || way.call).s;
    steps.push({ unit: label(unit), text: short(s.text), open: placeOf(unit, s.line) });
    if (way.op) return steps;
    at = way.to;
  }
}

async function analyze(sources, options = {}) {
  const { known, coverage } = await facts(sources, options);
  const findings = [];
  const add = (rule, unit, s, confidence, message, evidence) => findings.push({ rule, severity: RULES.find(r => r.id === rule).severity, confidence,
    object: unit.source.objectName, object_type: unit.source.objectType, unit: label(unit), line: s.line, open: placeOf(unit, s.line), message, evidence });
  const step = (unit, s) => ({ unit: label(unit), text: short(s.text), open: placeOf(unit, s.line) });

  const LOOP_RULES = [["db-in-loop", "database", "The database is accessed"], ["rfc-in-loop", "rfc", "A remote function is called"], ["commit-in-loop", "commit", "The transaction is ended"]];
  for (const [rule, type, what] of LOOP_RULES) {
    const ways = waysTo(known, type);
    for (const { unit, operations, calls } of known.values()) {
      for (const op of operations) if (op.type === type && op.loop && !op.once)
        add(rule, unit, op.s, op.conditional ? "possible" : "certain", what + " on every pass of the loop.", [step(unit, op.loop), step(unit, op.s)]);
      for (const call of calls) {
        if (!call.loop) continue;
        if (call.once || !call.targets.length || !call.targets.every(t => ways.has(t.id))) continue;
        const target = call.targets.find(t => ways.get(t.id).certain) || call.targets[0], way = follow(known, ways, target.id);
        const certain = !call.conditional && call.targets.length === 1 && ways.get(target.id).certain;
        add(rule, unit, call.s, certain ? "certain" : "possible", what + " " + way.length + (way.length === 1 ? " call" : " calls") + " below the loop, in " + way[way.length - 1].unit + ".",
          [step(unit, call.loop), step(unit, call.s), ...way]);
      }
    }
  }

  // Who calls a routine: for the way from an entry point down to a COMMIT.
  const callers = new Map();
  for (const { unit, calls } of known.values()) for (const call of calls) for (const target of call.targets) {
    if (!callers.has(target.id)) callers.set(target.id, []);
    callers.get(target.id).push({ unit, call });
  }
  for (const { unit, operations, statements } of known.values()) {
    // A routine that only commits is COMMIT WORK by another name: its caller is the one that decides.
    if (statements <= 1) continue;
    const foreign = (callers.get(unit.id) || []).find(c => c.unit.source.objectName !== unit.source.objectName);
    if (!foreign) continue;
    // The shortest way down from a routine nothing in the package calls.
    const met = new Set([unit.id, foreign.unit.id]), queue = [{ at: foreign, way: [step(foreign.unit, foreign.call.s)] }];
    let way = queue[0].way;
    for (let i = 0; i < queue.length; i++) {
      const above = (callers.get(queue[i].at.unit.id) || []).filter(c => !met.has(c.unit.id));
      if (!callers.has(queue[i].at.unit.id)) { way = queue[i].way; break; }
      for (const at of above) if (!met.has(at.unit.id)) { met.add(at.unit.id); queue.push({ at, way: [step(at.unit, at.call.s), ...queue[i].way] }); }
    }
    for (const op of operations) if (op.type === "commit")
      add("commit-below", unit, op.s, "possible", label(unit) + " ends the transaction of its caller " + label(foreign.unit) + ".", [...way, step(unit, op.s)]);
  }

  const logs = waysTo(known, "log");
  for (const fact of known.values()) {
    const { unit } = fact;
    for (const h of fact.handlers) {
      if (h.commented || (h.s.pragmas || []).some(p => U(p) === "##NO_HANDLER") || h.classes.every(c => EXPECTED.has(c))) continue;
      const caught = h.classes.join(", ");
      if (!h.statements.length) { add("swallowed-exception", unit, h.s, "certain", caught + " is caught and nothing is done: the caller is not told.", [step(unit, h.s)]); continue; }
      const kept = loggedOnly(fact, h, logs);
      if (kept) add("swallowed-exception", unit, h.s, "possible", caught + " is only written to the log: the caller goes on as if it had succeeded.", [step(unit, h.s), step(unit, kept)]);
    }
    for (const { s, handler } of fact.raises) {
      const t = s.tokens.map(x => U(x.value));
      // RAISE EXCEPTION lx passes on an object made elsewhere: whether it knows its cause is not written here.
      if (!["TYPE", "NEW"].includes(t[2]) || t.some((x, i) => x === "PREVIOUS" && t[i + 1] === "=")) continue;
      const raised = t[3];
      add("previous-lost", unit, s, "certain", raised + " is raised without PREVIOUS: the cause, " + handler.classes.join(", ") + ", is lost.", [step(unit, handler.s), step(unit, s)]);
    }
  }

  const order = { high: 0, medium: 1, low: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.confidence.localeCompare(b.confidence)
    || a.object.localeCompare(b.object) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { rules: RULES, findings, coverage };
}

/* The statement that writes the log, when a handler does nothing else: a log module, or a routine of the package that
   reaches one. Reading the exception's text is part of logging; anything else is a reaction. */
function loggedOnly(fact, handler, logs) {
  let log = null;
  for (const s of handler.statements) {
    if (s.parserKind === "Data") continue;
    if (fact.operations.some(o => o.s === s && o.type === "log")) { log ||= s; continue; }
    const calls = fact.calls.filter(c => c.s === s);
    if (calls.length && calls.some(c => c.targets.some(t => logs.has(t.id))) && calls.every(c => HANDLED.has(c.method) || c.targets.some(t => logs.has(t.id)))) { log ||= s; continue; }
    if (calls.length && calls.every(c => HANDLED.has(c.method))) continue;
    return null;
  }
  return log;
}

module.exports = { analyze, RULES };
