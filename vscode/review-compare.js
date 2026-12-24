"use strict";
/* What moving a request would overwrite in another SAP system: AVE's retrofit check (ZCL_AVE_ACR_PRECOMPUTE), read
   from both systems over ADT. Two change scripts are compared: our old side to NEW, which is the request's change, and
   the other system's source to NEW, which is what the move does there. What the second has beyond the first is the
   difference between the systems that the move would wipe out or bring back. Nothing is written anywhere. */
const versions = require("./versions-front");
const live = require("./review-live");
const { hunkRanges } = require("./review-hunks");
const { inLists, quote: sqlText } = require("./selector-table");
const { spacingKey } = versions;

// A method read as a version of its own is its body; cut from its class it stands in METHOD ... ENDMETHOD.
function bare(lines) {
  const first = lines.findIndex(l => l.trim()), last = lines.length - 1 - [...lines].reverse().findIndex(l => l.trim());
  if (first < 0 || !/^METHOD\s/i.test(lines[first].trim()) || !/^ENDMETHOD\s*\.?$/i.test(lines[last].trim())) { return lines; }
  return lines.filter((l, i) => i !== first && i !== last);
}

const TRIVIAL = /^(ENDIF|ELSE|ENDLOOP|ENDDO|ENDWHILE|ENDCASE|ENDTRY|TRY|ENDSELECT|ENDMETHOD|ENDFORM|ENDFUNCTION|\)|\]|\}|WHEN OTHERS)\s*\.?$/;
// A line removed in one place and added in another only moved: it stays, where it now stands (FILTER_MOVED_LINES).
function withoutMoves(ops) {
  const removed = new Map(), drop = new Set();
  ops.forEach((o, i) => {
    const key = spacingKey(o.text);
    if (o.op !== "-" || !key || TRIVIAL.test(key)) { return; }
    if (!removed.has(key)) { removed.set(key, []); }
    removed.get(key).push(i);
  });
  const moved = ops.map(o => {
    const at = o.op === "+" && removed.get(spacingKey(o.text));
    if (!at || !at.length) { return o; }
    drop.add(at.shift());
    return { op: "=", text: o.text };
  });
  return moved.filter((o, i) => !drop.has(i));
}

/* The blocks of the difference to the other system the request does not account for. OLD, NEW and THEIRS are lines.
   Each changed line of the request's own script explains one such line of the other (MARK_EXPECTED_OPS). A block whose
   every line stands on the other side as well is the comparison's misalignment, not a difference. Answers null when the
   two sources have no line in common. */
function overwritten(oldLines, newLines, theirLines, cleaned = ops => ops) {
  const [old, now, theirs] = [oldLines, newLines, theirLines].map(bare);
  const script = from => withoutMoves(cleaned(require("./line-diff").diffLines(from, now, spacingKey)));
  const ops = script(theirs);
  if (theirs.some(l => l.trim()) && !ops.some(o => o.op === "=" && o.text.trim())) { return null; }
  const budget = new Map(), sign = o => o.op + spacingKey(o.text);
  script(old).forEach(o => { if (o.op !== "=" && o.text.trim()) { budget.set(sign(o), (budget.get(sign(o)) || 0) + 1); } });
  const marked = ops.map(o => {
    if (o.op === "=" || !o.text.trim()) { return { op: o.op, text: o.text }; }
    const left = budget.get(sign(o)) || 0;
    if (left) { budget.set(sign(o), left - 1); return { op: o.op, text: o.text }; }
    return { op: o.op, text: o.text, unexplained: true };
  });
  const side = op => new Set(ops.filter(o => o.op !== op && o.text.trim()).map(o => spacingKey(o.text)));
  const inTheirs = side("+"), inOurs = side("-");
  const blocks = [];
  for (const r of hunkRanges(marked)) {
    const lines = marked.slice(r.op_from - 1, r.op_to), changed = lines.filter(o => o.op !== "=" && o.text.trim());
    if (!changed.some(o => o.unexplained)) { continue; }
    if (changed.every(o => (o.op === "+" ? inTheirs : inOurs).has(spacingKey(o.text)))) { continue; }
    let from = r.op_from - 1, to = r.op_to;
    while (from > 0 && r.op_from - 1 - from < 3 && marked[from - 1].op === "=") { from--; }
    while (to < marked.length && to - r.op_to < 3 && marked[to].op === "=") { to++; }
    blocks.push({ start_line: r.start_line, first_line: marked.slice(0, from).filter(o => o.op !== "-").length, ops: marked.slice(from, to),
      lost: changed.filter(o => o.unexplained && o.op === "-").length, restored: changed.filter(o => o.unexplained && o.op === "+").length });
  }
  return blocks;
}

// Whether the object is in the other system. An include has no TADIR entry of its own.
async function isThere(api, p) {
  const sql = p.type === "PROG" || p.type === "INCL" ? "SELECT name FROM trdir WHERE name = " + sqlText(p.object) : null;
  return sql ? (await api.query(sql, 1)).values.length > 0 : live.exists(api, p.type, p.object);
}

// The requests a transport number stands for: itself, and for a transport of copies those it was merged from.
function requestNames(api) {
  const known = new Map();
  return async numbers => {
    const open = [...new Set(numbers.filter(n => n && !known.has(n)))];
    open.forEach(n => known.set(n, [n]));
    if (open.length) {
      for (const r of await inLists(api, "SELECT trkorr, obj_name FROM e071 WHERE pgmid = 'CORR' AND object = 'MERG' AND trkorr", open, 10000)) {
        known.get(r.TRKORR).push(String(r.OBJ_NAME).slice(0, 10).trim());
      }
    }
    return n => known.get(n) || [n];
  };
}

const numbered = feed => feed.filter(e => e.id !== "00000").sort((a, b) => Number(b.id) - Number(a.id));

/* Every part the request names, compared with the other system. SAVED, a review built for chosen objects, narrows it to
   those. Answers { parts: [{ name, objtype, obj_name, against, blocks }], same, absent: [name], unchecked: [{ name, reason }] }.
   A part that cannot be compared is listed with its reason. */
async function compare(api, other, request, saved, progress, keepGenerated, cancelled) {
  api = live.reviewReads(api); other = live.reviewReads(other);
  const say = progress || (() => {}), skip = live.rules(keepGenerated);
  const chosen = saved && saved.VERTEX_BUILD && Array.isArray(saved.VERTEX_BUILD.OBJECTS) ? saved.VERTEX_BUILD.OBJECTS : [];
  say("reading what " + request + " holds ...");
  const { numbers, open, parts, missing } = await live.requestParts(api, request, undefined, undefined, chosen.length ? chosen : undefined, skip.object);
  const answer = { parts: [], same: 0, absent: [], unchecked: missing.map(m => ({ name: m.name, reason: m.reason })) };
  const namesHere = requestNames(api), namesThere = requestNames(other), there = new Map();
  for (const [at, p] of parts.entries()) {
    if (cancelled && cancelled()) { throw new Error("The comparison was cancelled."); }
    const name = live.labelOf(p);
    say("comparing " + (at + 1) + " of " + parts.length + ": " + name + " ...");
    if (skip.object(p)) { continue; }
    try {
      if (versions.DICTIONARY.has(p.ptype)) { throw new Error("tables, domains and data elements are not compared with another system"); }
      const where = await versions.partOf(api, p.type, p.object, p.part, p.ptype);
      if (!where) { throw new Error("no version history for this kind of part"); }
      const history = await versions.historyOf(api, p.ptype, p.part, where);
      const pair = live.pairOf(history.feed, numbers, open, await api.reviewCopies(history.feed));
      if (!pair) { throw new Error(live.noPair(open)); }
      if (skip.pair(pair)) { continue; }

      const key = p.type + "|" + p.object;
      if (!there.has(key)) { there.set(key, await isThere(other, p)); }
      if (!there.get(key)) { answer.absent.push(name); continue; }
      const theirs = await versions.partOf(other, p.type, p.object, p.part, p.ptype);
      const theirFeed = numbered(await other.revisions(theirs.url, theirs.include || undefined));
      const nameThere = await namesThere(theirFeed.map(e => e.transport));
      /* The request already there: what it met is the version below its first. Otherwise the active state, which the move
         replaces. */
      let first = theirFeed.length;
      while (first && !nameThere(theirFeed[first - 1].transport).some(n => numbers.has(n))) { first--; }
      const before = first ? theirFeed[first] : null;
      if (first && !before) { answer.absent.push(name); continue; }
      const text = before ? await versions.sourceAt(other, before.uri) : await other.currentSource(theirs.url, theirs.include || undefined);
      const theirLines = theirs.cut ? theirs.cut(text) : versions.lines(text);
      if (!theirLines) { answer.absent.push(name); continue; }

      /* Our old side starts where the other system stands: requests before this one that are not there yet are not its
         differences (RETRO_OLD_VERSION). None of ours found there leaves the review's own old version - as it is, with
         other requests' releases, which the review takes out of it. */
      const known = new Set(theirFeed.slice(first).flatMap(e => nameThere(e.transport)));
      const here = numbered(history.feed), nameHere = await namesHere(here.map(e => e.transport));
      const below = pair.fresh.id === "00000" ? here : here.filter(e => Number(e.id) < Number(pair.fresh.id));
      const base = below.find(e => e.transport && !numbers.has(e.transport) && nameHere(e.transport).some(n => known.has(n))) || pair.old;
      const textOf = history.textOf || (async entry => {
        if (!entry) { return []; }
        const source = await api.reviewText(entry, where.cut);
        return (where.cut ? where.cut(source) : versions.lines(source)) || [];
      });
      const [oldLines, newLines] = await Promise.all([base ? textOf(base) : [], textOf(pair.fresh)]);
      const blocks = overwritten(oldLines, newLines, theirLines, skip.ops);
      if (!blocks) { throw new Error("no line in common with the other system's source"); }
      if (!blocks.length) { answer.same++; continue; }
      answer.parts.push({ name, objtype: p.ptype, obj_name: p.part, against: before ? "version " + Number(before.id) + " (" + before.transport + ")" : "active version", blocks });
    } catch (error) {
      answer.unchecked.push({ name, reason: String(error && error.message || error) });
    }
  }
  return answer;
}

module.exports = { compare, overwritten };
