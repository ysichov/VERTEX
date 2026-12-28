"use strict";

/* The versions of a source as a stack of plates (pages/version-stack.html): what each version changed against the one
   shown before it, and where the lines selected in the editor stand in each. Reading the versions is code-blame.js's. */
const versions = require("./versions-front");
const { versionsOf, describe, when } = require("./code-blame");

/* All versions, oldest first, with their texts. A tab whose text is not SAP's newest version stands last as its own. */
async function read(api, data, source, from, to, step = () => {}) {
  const found = await versionsOf(api, data, source, from, to);
  let done = 0;
  const texts = await Promise.all(found.feed.map(async entry => { const text = await found.textOf(entry); step(++done, found.feed.length); return text; }));
  const { texts: descriptions, names } = await describe(api, [...new Set(found.feed.map(e => e.transport).filter(Boolean))],
    [...new Set(found.feed.map(e => e.author).filter(Boolean))]);
  // Null: the method was not there yet.
  const list = found.feed.map((entry, i) => ({ id: entry.id === "00000" ? "active" : entry.id, author: entry.author, name: names.get(entry.author) || "", ...when(entry.time),
    request: entry.transport || "", description: descriptions.get(entry.transport) || "", copy: found.copies.has(entry.transport), lines: texts[i] }))
    .filter(version => version.lines).reverse();
  if (!list.length || key(list.at(-1).lines) !== key(found.text)) {
    list.push({ id: "tab", author: "", name: "", date: "", time: "", request: "", description: "Text of the editor, not active in SAP", copy: false, lines: found.text });
  }
  const picked = [];
  for (let line = from; line <= to; line++) { if (line - found.first < found.text.length) { picked.push(line - found.first); } }
  return { title: found.method ? data.object_name + "=>" + found.method.slice(30).trim() : data.object_name, notice: found.history.notice || "", list, picked };
}
// As the comparison sees a text: case and indentation aside.
const key = lines => lines.map(versions.spacingKey).join("\n");

/* The versions to show. IDENTICAL and COPIES say what is skipped: a version equal to the one before it, and those of transports
   of copies. PICK is the lines to follow: { id, lines } of one version, else the selection in the editor. Each version gets
   ADDED, its lines that the version before it lacks, REMOVED, what that one had more, as { at, text } with the line it stood before, PICKED, the followed lines in it, BORN, how many of them came in with it, and the LINE to look at first.
   lost: the picked version is one of the skipped. */
async function select({ list, picked }, { identical, copies, pick }) {
  const chain = list.filter(version => !copies || !version.copy);
  if (!chain.length) { throw new Error("Every version is of a transport of copies. Show them to see the stack."); }
  const steps = [];
  for (const [index, version] of chain.entries()) {
    const step = { version, same: false, added: [], removed: [], back: new Map(), first: 0, picked: [], born: 0 };
    if (index) {
      const older = chain[index - 1].lines;
      let a = 0, b = 0;
      for (const { op, text } of await versions.diff(older, version.lines, "indentation")) {
        if (op === "=") { step.back.set(b++, a++); continue; }
        if (!step.first) { step.first = Math.max(1, Math.min(b + 1, version.lines.length)); }
        if (op === "-") { a++; step.removed.push({ at: b, text }); } else { step.added.push(b++); }
      }
      step.same = !step.added.length && !step.removed.length;
    }
    steps.push(step);
  }
  // The lines are followed from their version back, as in Blame.
  const from = pick ? chain.findIndex(version => version.id === pick.id) : chain.length - 1;
  let lines = from < 0 ? [] : (pick ? pick.lines : chain[from] === list.at(-1) || key(chain[from].lines) === key(list.at(-1).lines) ? picked : [])
    .filter(line => line < chain[from].lines.length);
  const lost = from < 0 || !pick && picked.length > 0 && !lines.length;
  for (let at = from; at >= 0 && lines.length; at--) {
    const step = steps[at], kept = lines.filter(line => step.back.has(line));
    step.picked = lines; step.born = lines.length - kept.length;
    lines = kept.map(line => step.back.get(line));
  }
  return { lost, versions: steps.filter(step => !identical || !step.same).map(({ version, added, removed, first, picked: here, born }) => ({
    id: version.id, author: version.author, name: version.name, date: version.date, time: version.time, request: version.request, description: version.description,
    lines: version.lines, added, removed, picked: here, born, line: here.length ? (here.find(line => added.includes(line)) ?? here[0]) + 1 : first })) };
}

module.exports = { read, select };
