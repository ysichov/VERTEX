"use strict";
/* Whose a line is when the versions cannot tell: a version that brings the released tasks of several developers holds the
   work of all of them. The request number in the change comments names the one: a history line gives the number to a user -
   also a number of another system - and without such a line the number is its owner's. A number that leads to none of
   them, as a change carried over from another system does, was brought by the one developer no other number names. */
const { hunkRanges } = require("./review-hunks");

// The comment of an ABAP line: all of it after a * in the first column, else what follows the first " outside a literal.
function commentOf(line) {
  const text = String(line);
  if (text[0] === "*") { return text; }
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote) { quote = ""; } continue; }
    if (c === "\"") { return text.slice(i + 1); }
    if (c === "'" || c === "`" || c === "|") { quote = c; }
  }
  return "";
}
const wordsOf = text => text.toUpperCase().match(/[A-Z0-9_]+/g) || [];
const isRequest = word => /^[A-Z0-9]{3}K[A-Z0-9]{6}$/.test(word);
const only = values => { const all = [...new Set(values.filter(Boolean))]; return all.length === 1 ? all[0] : ""; };

/* Settles the lines of BLAME ({ map, deleted }) that have AMONG, the developers they may be of; AUTHOR is then the one
   whose task was released last. OWNERSOF answers the owners of request numbers on the system, as a Map; OWN has the
   request's own numbers, which any of its developers may write. A line is its own comment's; without one it goes with its
   block, when the block names one developer only (BY_COMMENT). A blame entry stands for every line of its text, so blocks that disagree name nobody.
   A line nothing names stays with AUTHOR and says so (BY_LAST_TASK). OPS is the review's difference.
   Answers what was found for the log - blocks by the operation they open on - or null when no line has AMONG. */
async function nameAuthors(ops, blame, ownersOf, own = new Set()) {
  const entries = blame.map.concat(blame.deleted).filter(b => b.AMONG);
  if (!entries.length) { return null; }
  const users = new Set(entries.flatMap(b => b.AMONG));
  const requests = new Map(), marks = new Set(), before = new Set();
  for (const o of ops) {
    const words = wordsOf(commentOf(o.text)), numbers = words.filter(isRequest);
    // A changed line can still carry the mark of an earlier change: a number the old side has says nothing of this one.
    if (o.op !== "+") { numbers.forEach(r => before.add(r)); continue; }
    numbers.forEach(r => marks.add(r));
    const user = only(words.filter(w => users.has(w)));
    if (user) { numbers.forEach(r => requests.set(r, requests.has(r) && requests.get(r) !== user ? "" : user)); }
  }
  const open = [...marks].filter(r => !requests.has(r) && !before.has(r)), owned = new Set();
  if (open.length && ownersOf) {
    (await ownersOf(open)).forEach((user, r) => { if (users.has(user)) { requests.set(r, user); owned.add(r); } });
  }
  const known = new Set(requests.values()), rest = [...users].filter(u => !known.has(u)), brought = new Set();
  if (rest.length === 1) { open.filter(r => !requests.has(r) && !own.has(r)).forEach(r => { requests.set(r, rest[0]); brought.add(r); }); }
  const named = text => { const words = wordsOf(commentOf(text));
    return only(words.filter(w => users.has(w))) || only(words.filter(isRequest).map(r => requests.get(r))); };
  const unsettled = new Set(blame.map.filter(b => b.AMONG).map(b => "+" + b.TEXT).concat(blame.deleted.filter(b => b.AMONG).map(b => "-" + b.TEXT)));
  const found = new Map(), blocks = new Map();
  for (const r of hunkRanges(ops)) {
    const lines = ops.slice(r.op_from - 1, r.op_to).filter(o => o.op !== "="), said = lines.map(o => named(o.text)), block = only(said);
    if (block && lines.some(o => unsettled.has(o.op + o.text))) { blocks.set(r.op_from, block); }
    lines.forEach((o, i) => {
      const key = o.op + o.text;
      if (!found.has(key)) { found.set(key, new Set()); }
      found.get(key).add(said[i] || block);
    });
  }
  let count = 0;
  const unnamed = new Set();
  const settle = (list, op) => list.filter(b => b.AMONG).forEach(b => {
    const answers = [...found.get(op + b.TEXT) || []], user = answers.length === 1 ? answers[0] : "";
    if (user && b.AMONG.includes(user)) { b.AUTHOR = user; b.BY_COMMENT = true; count++; }
    else { b.BY_LAST_TASK = true; if (answers.length) { unnamed.add(op + b.TEXT); } }
    delete b.AMONG;
  });
  settle(blame.map, "+");
  settle(blame.deleted, "-");
  let line = 0;
  const left = [];
  ops.forEach(o => { if (o.op !== "-") { line++; } if (o.text.trim() && unnamed.has(o.op + o.text)) { left.push((o.op === "-" ? "after " : "") + line + ": " + o.op + " " + o.text.trim()); } });
  return { requests: [...requests].filter(([, user]) => user).map(([r, user]) => r + " = " + user + (owned.has(r) ? " (its owner)" : brought.has(r) ? " (the only developer no other number names)" : "")), named: count, unnamed: left, blocks };
}

/* Marks what of the difference OPS other requests brought into this one, for the technical documentation, which describes
   the request alone. A block is another request's when the comments of its added lines bring request numbers the old side
   does not have and none of them is in OWN, this request's numbers: it gets OTHER_REQUESTS, and its changed lines OTHER. In a block
   that names both, only the lines marked with nothing but other numbers get OTHER. A block without a number is this
   request's. */
function markOthers(ops, blocks, own) {
  const numbersOf = o => wordsOf(commentOf(o.text)).filter(isRequest);
  const before = new Set(ops.filter(o => o.op !== "+").flatMap(numbersOf));
  for (const b of blocks) {
    if (!(b.op_from > 0)) { continue; }
    const changed = ops.slice(b.op_from - 1, b.op_to).filter(o => o.op !== "=");
    const marks = changed.map(o => o.op === "+" ? numbersOf(o).filter(r => own.has(r) || !before.has(r)) : []);
    const others = [...new Set(marks.flat().filter(r => !own.has(r)))];
    if (!others.length) { continue; }
    if (!marks.flat().some(r => own.has(r))) { b.other_requests = others; changed.forEach(o => { o.other = true; }); continue; }
    changed.forEach((o, i) => { if (marks[i].length && !marks[i].some(r => own.has(r))) { o.other = true; } });
  }
}

module.exports = { nameAuthors, markOthers };
