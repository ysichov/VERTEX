"use strict";
/* The class a CREATE OBJECT builds, as abaplint's syntax check types it over the sources an analysis has loaded - the
   order old ACE took (zcl_ace_parse_calls, CREATE OBJECT): the class after TYPE, else the declared reference type of
   the target. The target's type is abaplint's, so a component of a field symbol whose row comes from another class's
   table (CREATE OBJECT <obj>-viewer) is typed as SAP types it, once that class's source is loaded.
   Per statement: { target, owner } - the class, or for TYPE (dynamic) none; { target, voided } - the target's type
   ends at a class whose source is not loaded (its name: load it and ask again); { target, missing } - no class named,
   and these superclasses of loaded classes are not loaded (load them and ask again); { target } - not typed. Sources with
   no abapGit name here (a function module) are not read: their CREATE OBJECT is { target } with no class. */
const { fileName } = require("./abapgit-names");
const upper = s => String(s || "").toUpperCase();
const PARTS = { "": "main", definitions: "definitions", implementations: "implementations", macros: "macros" };
function sourceFile(source) {
  const type = source.objectType, object = upper(source.objectName);
  if (type === "PROG") return fileName(source.programInclude || object, "PROG");
  if (type === "INTF") return fileName(object, "INTF");
  if (type !== "CLAS") return null;
  const name = upper(source.name), part = name === object ? "" : name.startsWith(object + ".") ? name.slice(object.length + 1).toLowerCase() : null;
  return part !== null && PARTS[part] ? fileName(object, "CLAS", PARTS[part]) : null;
}
function constructed(sources) {
  let registry, files, runs;
  function build() {
    const lint = require("@abaplint/core");
    // An unknown type is void, as reach-path reads it: a class not loaded names itself instead of failing the statement.
    const config = lint.Config.getDefault().get();
    config.syntax.errorNamespace = "^(?!)";
    registry = new lint.Registry(new lint.Config(JSON.stringify(config)));
    files = new Map(); runs = new Map();
    for (const source of sources) {
      const name = sourceFile(source);
      if (!name || files.has(name)) continue;
      files.set(name, source);
      registry.addFile(new lint.MemoryFile(name, String(source.text || "")));
    }
    registry.parse();
  }
  function superclassesMissing() {
    const found = new Set();
    for (const object of registry.getObjectsByType("CLAS")) {
      const parent = upper(object.getClassDefinition?.()?.superClassName);
      if (parent && !registry.getObject("CLAS", parent)) found.add(parent);
    }
    return [...found];
  }
  // Every CREATE OBJECT of the object the source belongs to, by file and the offset of its first token.
  function run(source) {
    const lint = require("@abaplint/core");
    const type = source.objectType === "PROG" ? "PROG" : source.objectType, key = type + ":" + upper(source.objectName);
    if (runs.has(key)) return runs.get(key);
    const result = new Map();
    runs.set(key, result);
    const object = registry.getObject(type, upper(source.objectName));
    if (!object) return result;
    const refs = [], walk = node => { node.getData().references.forEach(ref => refs.push(ref)); node.getChildren().forEach(walk); };
    walk(new lint.SyntaxLogic(registry, object).run().spaghetti.getTop());
    const at = (file, row, col) => file + ":" + row + ":" + col;
    const constructors = new Map(refs.filter(ref => ref.referenceType === lint.ReferenceType.ConstructorReference && ref.position)
      .map(ref => [at(ref.position.getFilename(), ref.position.getStart().getRow(), ref.position.getStart().getCol()), ref]));
    for (const file of object.getABAPFiles()) {
      const own = files.get(file.getFilename());
      if (!own) continue;
      const text = String(own.text || ""), starts = [0];
      for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
      for (const node of file.getStatements()) {
        if (!(node.get() instanceof lint.Statements.CreateObject)) continue;
        const first = node.getFirstToken(), offset = starts[first.getRow() - 1] + first.getCol() - 1;
        const target = node.findDirectExpression(lint.Expressions.Target);
        const made = { target: upper(target?.concatTokens()) };
        const typed = node.findExpressionAfterToken("TYPE");
        if (typed && typed.get() instanceof lint.Expressions.ClassName) made.owner = upper(typed.getFirstToken().getStr());
        else if (!typed && target) {
          const start = target.getFirstToken().getStart();
          const ref = constructors.get(at(file.getFilename(), start.getRow(), start.getCol()));
          if (ref?.resolved) made.owner = upper(ref.resolved.getName());
          else if (ref?.extra?.ooName) made.voided = upper(ref.extra.ooName);
          // A loaded class whose superclass is not loaded has no definition for abaplint, so the reference names no
          // class at all: the superclasses missing from the sources are what is to be read before asking again.
          else made.missing = superclassesMissing();
        }
        result.set(file.getFilename() + ":" + offset, made);
      }
    }
    return result;
  }
  return (source, statement) => {
    const name = sourceFile(source);
    if (!name) return { target: "" };
    if (!registry) build();
    return run(source).get(name + ":" + statement.offset) || { target: "" };
  };
}
module.exports = { constructed, sourceFile };
