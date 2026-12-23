"use strict";
/* Open in 3D: ABAP code browsed as the glass plates of vertex-class3d.js, without a run. This module cuts a source into
   its routines and answers the page (pages/code-3d.html); the host gives the reading (code-workbench.js):
   - text(id) -> the source's text now;
   - definition(id, line, column) -> { document, line } of what the name there leads to, or null;
   - whereUsed(id, line, column) -> { places: [{ object, line, text, custom, load }], skipped: [names] };
   - describe(document) -> { id, name, type };
   - reveal(id, line, column) opens the editor there.
   Lines count from 1, columns from 0. */
const fs = require("fs"), path = require("path");

const U = value => String(value || "").toUpperCase();
const joined = tokens => U(tokens.map(token => token.value).join(""));
// What opens a plate, as abaplint names the statement; events have no closing statement and end where the next plate opens.
const ROUTINE = { MethodImplementation: "METHOD", Form: "FORM", FunctionModule: "FUNCTION", Module: "MODULE" };
const BLOCK = { ClassDefinition: "DEFINITION", Interface: "INTERFACE" };
const CLOSES = new Set(["EndMethod", "EndForm", "EndFunction", "EndModule", "EndInterface"]);
const EVENTS = new Set(["Initialization", "LoadOfProgram", "StartOfSelection", "EndOfSelection", "TopOfPage", "EndOfPage",
  "AtSelectionScreen", "AtLineSelection", "AtUserCommand", "AtPF"]);
const SECTIONS = { Public: "PUBLIC", Protected: "PROTECTED", Private: "PRIVATE" };

/* The plates of a parsed source: [{ key, owner, name, kind, access, first, last, column }]. Code outside every routine,
   event and class is a plate of its own, so no line of the source is left out. COLUMN is where the name stands in the
   first line, for where-used. */
function units(source) {
  const found = [], access = new Map(), main = U(source.objectName), columnOf = offset => offset - (source.text.lastIndexOf("\n", offset - 1) + 1);
  let current = null, implementing = "", section = "", block = "";
  const open = (statement, kind, owner, name, token) => {
    const own = owner && owner !== main ? main + "/" + owner : main;
    current = { owner: own, name, kind, access: "", first: statement.line, last: statement.line, column: token ? columnOf(token.offset) : 0, of: owner };
    found.push(current);
  };
  for (const statement of source.aceStatements) {
    const tokens = statement.tokens, first = U(tokens[0].value);
    const kind = statement.parserKind === "Unknown" && first === "FUNCTION" ? "FunctionModule" : statement.parserKind;
    const last = tokens[tokens.length - 1].line || statement.line;
    if (kind === "ClassImplementation") { implementing = U(tokens[1].value); current = null; continue; }
    if (kind === "EndClass") { if (current && current.kind === "DEFINITION") current.last = last; current = null; implementing = block = section = ""; continue; }
    if (ROUTINE[kind]) {
      // METHOD zif~run BY DATABASE PROCEDURE ...: the name ends before what follows it on the same statement.
      let end = 2; while (["~", "-", "/"].includes(tokens[end]?.value) && tokens[end + 1]) end += 2;
      open(statement, ROUTINE[kind], kind === "MethodImplementation" ? implementing : "", joined(tokens.slice(1, end)), tokens[end - 1]);
      current.last = last; continue;
    }
    if (BLOCK[kind]) { block = U(tokens[1].value); section = ""; open(statement, BLOCK[kind], block, "DEFINITION", tokens[1]); continue; }
    if (EVENTS.has(kind)) { open(statement, "EVENT", "", U(statement.text).replace(/\s*\.$/, "").replace(/\s+/g, " ")); current.last = last; continue; }
    if (SECTIONS[kind]) section = SECTIONS[kind];
    if (kind === "MethodDef" && section) { const at = first === "METHODS" ? 1 : 3; if (tokens[at]) access.set(block + "\n" + U(tokens[at].value), section); }
    if (!current) open(statement, "CODE", "", "DECLARATIONS");
    current.last = Math.max(current.last, last);
    if (CLOSES.has(kind)) current = null;
  }
  const seen = new Map();
  for (const unit of found) {
    if (unit.kind === "METHOD") unit.access = access.get(unit.of + "\n" + unit.name) || (unit.name.includes("~") ? "PUBLIC" : "");
    delete unit.of;
    const key = unit.owner + " → " + (unit.kind === "METHOD" ? "" : unit.kind + " ") + unit.name, n = (seen.get(key) || 0) + 1;
    seen.set(key, n); unit.key = n > 1 ? key + " " + n : key;
  }
  return found;
}

/* The plate a line stands in; a line between two - a comment above a method - belongs to the next one. */
function unitAt(list, line) {
  return list.find(unit => unit.first <= line && unit.last >= line) || list.find(unit => unit.first > line) || list[list.length - 1] || null;
}

/* The answers to one page. PARSE is value-origin-linter's parser; a source is parsed again only when its text changed. */
function session(host, parse) {
  const { customerObject } = require("./value-origin"), sources = new Map(); let places = [];
  async function load(document) {
    const about = host.describe(document), text = document.getText(), held = sources.get(about.id);
    if (held && held.text === text) return held;
    const { source } = await parse({ id: about.id, name: about.name, objectName: about.name, objectType: about.type, text });
    const next = { id: about.id, name: about.name, type: about.type, custom: customerObject(about.name) || !!about.local, text, lines: text.split(/\r?\n/), units: units(source) };
    if (!next.units.length) throw new Error(about.name + " holds no ABAP statement to show.");
    sources.set(about.id, next); return next;
  }
  /* What the page is given to stand at a line of a source. */
  async function arrive(document, line) {
    const source = await load(document), unit = unitAt(source.units, line);
    return { kind: "arrive", source: { id: source.id, name: source.name, type: source.type, custom: source.custom, lines: source.lines, units: source.units },
      key: unit.key, line: Math.max(unit.first, Math.min(unit.last, line)) };
  }
  // The page's lines are those it was given. A source changed since then is given again, and the click is not guessed at.
  async function unchanged(id) {
    const held = sources.get(id); if (!held) throw new Error("This plate's source is not open any more.");
    if (await host.text(id) !== held.text) throw Object.assign(new Error(held.name + " changed after it was read here. Open it in 3D again."), { changed: true });
    return held;
  }
  return {
    arrive,
    async answer(message) {
      if (message.call === "go") {
        const held = await unchanged(message.id), found = await host.definition(message.id, message.line, message.column);
        if (!found) return { kind: "said", text: "Nothing to open at " + wordAt(held.lines[message.line - 1], message.column) + ": SAP names no source for it. A call by a name known only at run time has none." };
        return arrive(found.document, found.line);
      }
      if (message.call === "whereUsed") {
        const held = await unchanged(message.id), name = wordAt(held.lines[message.line - 1], message.column);
        const answer = await host.whereUsed(message.id, message.line, message.column);
        // The user's own code first, then SAP's; within each as SAP gave it.
        places = [...answer.places.filter(place => place.custom), ...answer.places.filter(place => !place.custom)];
        return { kind: "places", name, total: places.length, own: places.filter(place => place.custom).length, skipped: answer.skipped,
          places: places.map(place => ({ object: place.object, line: place.line, text: place.text, custom: place.custom })) };
      }
      if (message.call === "place") {
        const place = places[message.index]; if (!place) throw new Error("This use is not in the last where-used list.");
        return { ...await arrive(await place.load(), place.line), use: true };
      }
      if (message.call === "open") { await host.reveal(message.id, message.line, message.column); return null; }
      throw new Error("Unknown request of the 3D page: " + message.call);
    }
  };
}

/* The ABAP name at a column: letters, digits, _ and /, or a field symbol's <...>. "" where there is none. */
function wordAt(text, column) {
  const part = ch => ch !== undefined && ((ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_" || ch === "/");
  const line = String(text || ""); let from = Math.min(column, line.length), to = from;
  while (from > 0 && part(line[from - 1])) from--;
  while (part(line[to])) to++;
  if (from < to && line[from - 1] === "<" && line[to] === ">") { from--; to++; }
  return line.slice(from, to);
}

function html(nonce, cspSource, script) {
  const controls = [path.join(__dirname, "resources", "vertex-controls.css"), path.join(__dirname, "..", "org.vertex.abap.ui", "resources", "vertex-controls.css")].find(file => fs.existsSync(file));
  return fs.readFileSync(path.join(__dirname, "pages", "code-3d.html"), "utf8")
    .replace("/*CONTROLS*/", () => require("./vertex-logo").fill(fs.readFileSync(controls, "utf8")))
    .replace(/\{\{NONCE\}\}/g, nonce).replace(/\{\{CSP\}\}/g, () => cspSource)
    .replace("{{THREE}}", () => script("three.min.js")).replace("{{CLASS3D}}", () => script("vertex-class3d.js"));
}

module.exports = { units, unitAt, wordAt, session, html };
