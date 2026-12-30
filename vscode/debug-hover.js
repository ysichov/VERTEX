"use strict";

// The value of the variable under the mouse, while a debugger stands at a line of that source.

const lint = () => require("@abaplint/core");
const parsed = new WeakMap();
/* The statements of a source, read again only when its text changed. */
function statementsOf(document) {
  const kept = parsed.get(document);
  if (kept && kept.version === document.version) return kept.statements;
  const abaplint = lint();
  const registry = new abaplint.Registry().addFile(new abaplint.MemoryFile("source.prog.abap", document.getText()));
  registry.parse();
  const statements = registry.getFirstObject()?.getABAPFiles()[0]?.getStatements() || [];
  parsed.set(document, { version: document.version, statements });
  return statements;
}

const NAMES = ["Field", "SourceField", "TargetField", "FieldSymbol", "SourceFieldSymbol", "TargetFieldSymbol", "FieldSub",
  "ComponentName", "AttributeName", "SQLFieldName", "DefinitionName", "NamespaceSimpleName", "MethodParamName"];
/* The variables a source names, each with its line (from 0), its parts - ["LS_CONTEXT", "AMOUNT"] - and its name as SAP writes it.
   A keyword, a literal, a comment, the name of a method or of its formal parameter and a column of a table are none. */
const named = new WeakMap();
function variablesOf(document) {
  const kept = named.get(document);
  if (kept && kept.version === document.version) return kept.found;
  const found = [];
  for (const statement of statementsOf(document)) {
    const leaves = [];
    (function walk(node) {
      for (const child of node.getChildren())
        if (child.getChildren().length) walk(child); else leaves.push({ token: child.getFirstToken(), kind: node.get().constructor.name });
    })(statement);
    const touches = (left, right) => left.getRow() === right.getRow() && left.getCol() + left.getStr().length === right.getCol();
    const str = index => leaves[index].token.getStr(), identifier = index => leaves[index].token.constructor.name === "Identifier";
    leaves.forEach((leaf, at) => {
      if (!identifier(at) || !NAMES.includes(leaf.kind)) return;
      let from = at;
      while (from > 0 && ["-", "->", "=>"].includes(str(from - 1)) && touches(leaves[from - 1].token, leaves[from].token)) {
        if (from < 2 || !identifier(from - 2) || !touches(leaves[from - 2].token, leaves[from - 1].token)) return;
        from -= 2;
      }
      if (from === at && leaf.kind === "SQLFieldName") return;
      const parts = [];
      for (let i = from; i <= at; i += 2) parts.push(str(i).toUpperCase());
      const text = leaves.slice(from, at + 1).map(one => one.token.getStr()).join("");
      found.push({ line: leaf.token.getRow() - 1, parts, text, name: text.toUpperCase(), from: leaves[from].token.getCol() - 1,
        at: leaf.token.getCol() - 1, to: leaf.token.getCol() - 1 + leaf.token.getStr().length });
    });
  }
  named.set(document, { version: document.version, found });
  return found;
}
/* The variable at a place, line and character from 0; null when none is there. */
function variableAt(document, line, character) {
  return variablesOf(document).find(one => one.line === line && one.at <= character && character < one.to) || null;
}

/* The methods, forms and function modules of a source, each from its first line to its last (from 0). */
const bounds = new WeakMap();
function routinesOf(document) {
  const kept = bounds.get(document);
  if (kept && kept.version === document.version) return kept.routines;
  const { Statements } = lint(), opens = [Statements.MethodImplementation, Statements.Form, Statements.FunctionModule],
    closes = [Statements.EndMethod, Statements.EndForm, Statements.EndFunction];
  const is = (statement, kinds) => kinds.some(kind => statement.get() instanceof kind);
  const routines = [];
  let first = null;
  for (const statement of statementsOf(document)) {
    if (is(statement, opens)) first = statement.getStart().getRow() - 1;
    else if (is(statement, closes) && first !== null) { routines.push({ first, last: statement.getEnd().getRow() - 1 }); first = null; }
  }
  bounds.set(document, { version: document.version, routines });
  return routines;
}
const routineAt = (document, line) => routinesOf(document).find(one => line >= one.first && line <= one.last);
/* Whether two lines (from 0) stand in the same routine, or both in none. */
function sameRoutine(document, one, other) { return routineAt(document, one) === routineAt(document, other); }
/* The variables of the routine a line stands in. */
function routineVariables(document, line) {
  const routine = routineAt(document, line);
  return variablesOf(document).filter(one => routineAt(document, one.line) === routine);
}

const keyOf = (object, name) => Object.keys(object).find(key => key.toUpperCase() === name);
/* An object of the transpiler's runtime as its attributes; everything else as it is. */
function attributes(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("INTERNAL_ID" in value)) return value;
  const { me, INTERNAL_ID, CONSTRUCTING, FRIENDS_ACCESS_INSTANCE, ...shown } = value;
  return { ...shown, ...(FRIENDS_ACCESS_INSTANCE || {}) };
}
/* The value of a variable among those of the routine, by its parts; undefined when it is not among them. */
function valueOf(values, parts) {
  const path = parts[0] === "ME" ? parts.slice(1) : parts;
  if (!path.length) return undefined;
  return path.reduce((value, part) => {
    const object = attributes(value);
    if (!object || typeof object !== "object" || Array.isArray(object)) return undefined;
    const key = keyOf(object, part);
    return key === undefined ? undefined : attributes(object[key]);
  }, values);
}

const ROWS = 10, FIELDS = 40, WIDTH = 120;
const short = text => text.length > WIDTH ? text.slice(0, WIDTH - 1) + "…" : text;
function inline(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return "[" + value.length + " rows]";
  if (typeof value === "object") return "(" + Object.entries(attributes(value)).map(([key, item]) => key + " = " + inline(item)).join(", ") + ")";
  return String(value).trimEnd() || "''";
}
/* A variable and its value as the hover writes it: a structure one component a line, a table its first rows. */
function hoverText(name, value) {
  const lines = Array.isArray(value) ? value.slice(0, ROWS).map((row, i) => "  " + (i + 1) + "  " + inline(row))
    : value && typeof value === "object" ? Object.entries(value).slice(0, FIELDS).map(([key, item]) => "  " + key + " = " + inline(item)) : null;
  if (lines && !lines.length && !Array.isArray(value)) return name + " = object without attributes";
  if (!lines) return short(name + " = " + inline(value));
  const all = Array.isArray(value) ? value.length : Object.keys(value).length;
  return [name + (Array.isArray(value) ? " = [" + all + " rows]" : ""), ...lines.map(short), ...(all > lines.length ? ["  … " + (all - lines.length) + " more"] : [])].join("\n");
}

/* What stands beside the lines of the routine: [{ line, text }], each variable of the line that holds a single value, once.
   Structures, tables and objects are left to the hover. value(variable) gives a variable's value. */
const SHOWN = 40;
function inlineTexts(document, line, value) {
  const lines = new Map();
  for (const one of routineVariables(document, line)) {
    const found = value(one);
    if (found === undefined || found === null || typeof found === "object") continue;
    const texts = lines.get(one.line) || lines.set(one.line, new Map()).get(one.line), shown = inline(found);
    if (!texts.has(one.name)) texts.set(one.name, one.text + " = " + (shown.length > SHOWN ? shown.slice(0, SHOWN - 1) + "…" : shown));
  }
  return [...lines].map(([at, texts]) => ({ line: at, text: [...texts.values()].join(", ") }));
}

module.exports = { variableAt, sameRoutine, routineVariables, inlineTexts, valueOf, hoverText };
