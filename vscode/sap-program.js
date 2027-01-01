"use strict";
/* The sources a program consists of, read through ADT for sap-structure: a report with the includes it names, a function
   group with its includes and modules, a class with its local includes. */
const { programOf, unitOf, includesOf } = require("./sap-structure");
const { revision } = require("./sap-code");
const { fileName } = require("./abapgit-names");
const fugr = require("./sap-fugr");
const upper = value => String(value || "").toUpperCase().trim();
const LOCAL = ["definitions", "implementations", "macros", "testclasses"];
// abaplint knows the class of a local include by its file; fileName leaves the test classes out, for a run has none.
const classFile = (name, include) => include === "testclasses" ? fileName(name, "CLAS").replace(".clas.abap", ".clas.testclasses.abap") : fileName(name, "CLAS", include);
// More includes than this are named, not read: every one is a request.
const MAX_PARTS = 200;

async function readReport(api, data) {
  const { sourceUrl } = require("./debugger"), unread = [], seen = new Set([upper(data.object_name)]);
  const parts = [{ ...data, file: fileName(data.object_name, "PROG") }], queue = includesOf(data.source);
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    if (parts.length >= MAX_PARTS) { unread.push(name + ": more than " + MAX_PARTS + " includes"); continue; }
    try {
      const source = await api.sourceAt(sourceUrl("INCL", name));
      parts.push({ object_type: "INCL", object_name: name, source, revision: revision(source), file: fileName(name, "PROG") });
      // A nested include comes after the one that names it.
      queue.push(...includesOf(source));
    } catch (error) { unread.push(name + ": " + error.message); }
  }
  return programOf(data, parts, unread);
}
async function readGroup(api, query, name) {
  const { group, sources } = await fugr.readFunctionGroup({ sourceAt: api.sourceAt, query, modules: api.groupModules }, name);
  const parts = sources.map(({ kind, name: part, text, signature }) => ({ object_type: kind === "module" ? "FUNC" : "INCL", object_name: part, source: text, revision: revision(text),
    file: fileName(group, "FUGR", part), ...(signature ? { text: fugr.moduleBody(text, signature) } : {}) }));
  const program = programOf({ object_type: "FUGR", object_name: group }, parts);
  program.extra = [{ file: fileName(group, "FUGR", "x").replace(".fugr.x.abap", ".fugr.xml"), text: fugr.groupXml(group, sources) }];
  return program;
}
async function readClassParts(api, data) {
  const main = data.include === "main" ? data : await api.execute("read_sap_object", { object_type: "CLAS", object_name: data.object_name });
  const parts = [{ ...main, label: "main", file: classFile(data.object_name, "main") }];
  for (const include of LOCAL.filter(include => (main.includes || []).includes(include))) {
    const read = data.include === include ? data : await api.execute("read_sap_object", { object_type: "CLAS", object_name: data.object_name, include });
    if (read.source.trim()) parts.push({ ...read, label: include, file: classFile(data.object_name, include) });
  }
  return programOf(data, parts);
}

// Where a name was found last, by connection, so that a second read of a large program fetches one part and not all of them.
const found = new WeakMap();
/** The program to look a name up in, with as few reads as it takes; everything with args.whole. */
async function load(api, query, args) {
  const type = args.object_type || "CLAS", name = upper(args.object_name);
  const wanted = args.whole ? null : { method: args.method_name, owner: args.class_name }, key = [type, name, upper(wanted?.owner), upper(wanted?.method)].join("|");
  if (!found.has(api)) found.set(api, new Map());
  const places = found.get(api);
  const has = program => { try { return !!unitOf(program, wanted.method, wanted.owner); } catch { return false; } };
  if (wanted?.method && places.has(key)) {
    const known = places.get(key), part = { ...known, source: await api.sourceAt(known.url) };
    part.revision = revision(part.source);
    const program = programOf({ object_type: type, object_name: name }, [part]);
    if (has(program)) return program;
    places.delete(key);
  }
  let program;
  if (type === "FUGR") program = await readGroup(api, query, name);
  else {
    const data = await api.execute("read_sap_object", { object_type: type, object_name: args.object_name, ...(args.include ? { include: args.include } : {}) });
    program = programOf(data);
    if (type === "CLAS" && args.whole) program = await readClassParts(api, data);
    // One source is enough when it has what is asked for; a class can have its definition in another include.
    else if (type === "PROG" && program.parts[0].includes.length && (!wanted || (wanted.method ? !has(program) : !complete(program, wanted.owner)))) program = await readReport(api, data);
  }
  if (wanted?.method && program.parts.length > 1 && has(program)) remember(places, key, unitOf(program, wanted.method, wanted.owner).part, type, name);
  return program;
}
const complete = (program, owner) => program.classes.some(c => c.name === upper(owner) && c.definition && (c.implementation || !c.methods.length && !program.parts[0].includes.length));
function remember(places, key, part, type, name) {
  const { sourceUrl } = require("./debugger"), base = "/sap/bc/adt/functions/groups/" + encodeURIComponent(name.toLowerCase());
  const url = type !== "FUGR" ? sourceUrl("INCL", part.object_name) : part.object_type === "FUNC" ? base + "/fmodules/" + encodeURIComponent(part.object_name.toLowerCase()) + "/source/main"
    : part.object_name === fugr.mainProgram(name) ? base + "/source/main" : base + "/includes/" + encodeURIComponent(part.object_name.toLowerCase()) + "/source/main";
  if (places.size >= 500) places.delete(places.keys().next().value);
  if (part.object_type !== "PROG") places.set(key, { object_type: part.object_type, object_name: part.object_name, url });
}

module.exports = { load };
