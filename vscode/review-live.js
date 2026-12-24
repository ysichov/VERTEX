"use strict";

// A review built from ADT, when none is saved: what a transport request changed, part by part, in the shape of the
// payload AVE stores (OBJ_STATS, HUNKS, DIFF_DATA), so the same reading code shows it. Nothing here writes: a review
// built this way is for looking at the change; approving it is the saved review's business.
//
// For each part the request touched, the pair of versions is chosen by AVE's rule (see pairOf). A class part (a section, a method) is cut out of the versions of
// its class. The diff is the line diff of the Versions window; blocks are cut by AVE's own walk.

const versions = require("./versions-front");
const { nameAuthors } = require("./review-authors");
const aveDiff = require("./ave-diff");

// ZCL_VX_REVIEW_STATS=>FROM_DIFF: in each run of changes a deleted line pairs with the first unpaired inserted one it
// has common characters with - a modified line; the rest are inserted or deleted; a run of blank lines counts for nothing.
// Each run that counts is handed to `run` with, per deleted line, the index of the inserted line it pairs with (-1 for
// none), and per inserted line whether it was paired.
const blank = list => list.every(line => String(line).replace(/\s/g, "") === "");
// AVE accepts containment, a common prefix of at least three characters,
// and special cases for short or empty lines. Reject only impossible pairs.
// A repeated deletion can resume after its last match: used lines never return.
function lineMatcher(adds, dels) {
  const next = new Map(), prefixes = new Set(), triples = new Set();
  let first = 0;
  const indexed = adds.length * dels.length >= 4096 && adds.every(a => a.trim().length >= 3);
  if (indexed) for (const text of adds) {
    const a = text.trim();
    prefixes.add(a.slice(0, 3));
    for (let i = 0; i <= a.length - 3; i++) triples.add(a.slice(i, i + 3));
  }
  return (text, used) => {
    while (used?.[first]) first++;
    let i = Math.max(first, next.get(text) || 0);
    if (i >= adds.length) return -1;
    if (indexed) {
      const d = text.trim();
      if (d.length >= 3 && !triples.has(d.slice(0, 3))) {
        let possible = false;
        for (let k = 0; k <= d.length - 3; k++) if (prefixes.has(d.slice(k, k + 3))) { possible = true; break; }
        if (!possible) i = adds.length;
      }
    }
    for (; i < adds.length; i++) {
      if (used?.[i] || !aveDiff.hasCommonChars(text, adds[i])) continue;
      if (used) used[i] = true;
      next.set(text, i + 1);
      return i;
    }
    next.set(text, adds.length);
    return -1;
  };
}
function changeRuns(ops, run) {
  let dels = [], adds = [];
  const flush = () => {
    if ((dels.length || adds.length) && !blank(dels.concat(adds))) {
      const used = adds.map(() => false);
      const match = lineMatcher(adds, dels);
      const pairs = dels.map(d => match(d, used));
      run(adds, pairs, used, dels);
    }
    dels = []; adds = [];
  };
  ops.forEach(o => { if (o.op === "-") { dels.push(o.text); } else if (o.op === "+") { adds.push(o.text); } else { flush(); } });
  flush();
}
function countChanges(ops, runs) {
  let ins = 0, del = 0, mod = 0;
  changeRuns(ops, (adds, pairs, used, dels) => {
    if (runs) runs.push({ adds, pairs, used, dels });
    pairs.forEach(at => { if (at >= 0) { mod++; } else { del++; } });
    ins += used.filter(u => !u).length;
  });
  return { ins, del, mod };
}
// ZCL_VX_REVIEW_STATS=>CLASSIFY_HUNK: a block is changed when any of its deleted lines pairs with an inserted one,
// otherwise added or deleted by whichever side is larger.
function classify(adds, dels) {
  if (!dels.length) { return "added"; }
  if (!adds.length) { return "deleted"; }
  const match = lineMatcher(adds, dels);
  if (dels.some(d => match(d) >= 0)) { return "changed"; }
  return adds.length >= dels.length ? "added" : "deleted";
}
// Who wrote which line - AVE's "Who is Blame" (ZCL_VX_POPUP_DIFF=>BUILD_BLAME_MAP). The versions from OLD to NEW are
// replayed in order: a line takes the author of the version that added it, a removed line the author of the version
// that removed it. A line is known by its text, as in AVE. When one author wrote every version of the range the replay
// is skipped (SINGLE_RANGE_AUTHOR): every changed line is theirs. A created part's first version is its author's.
// A line is credited to the version's OWNER, as AVE credits OBJ_OWNER, not to whoever released or copied the version.
const num = e => e.id === "00000" ? 99999 : Number(e.id);
const blameEntry = (e, text) => ({ TEXT: text, AUTHOR: e.owner || e.author, AUTHOR_NAME: "", DATUM: String(e.time || "").slice(0, 10),
  ZEIT: String(e.time || "").slice(11, 19), VERSNO_TEXT: e.id === "00000" ? "Active" : String(Number(e.id)),
  KORRNUM: e.transport || "", TASK: e.transport || "", TASK_TEXT: "", ...(e.among ? { AMONG: e.among } : {}) });
// Preserve every initial occurrence, and move a replacement to the end.
function blameList() {
  const entries = [], positions = new Map();
  const drop = text => {
    for (const at of positions.get(text) || []) entries[at] = null;
    positions.delete(text);
  };
  const append = (version, text) => {
    if (!positions.has(text)) positions.set(text, []);
    positions.get(text).push(entries.length);
    entries.push(blameEntry(version, text));
  };
  return { drop, append, rows: () => entries.filter(Boolean) };
}
// ZCL_VX_VERSION_LIST=>LOAD, OBJ_OWNER: a version is the work of the developer whose task it came from. A task's
// version (S, R) is its owner's. A request's version (K), or a transport of copies (T, read back to its K through its
// CORR/MERG entry), is the owner's of the K's S/R task that carries the object and is the nearest before the version,
// or the newest such task when none is before it (an R task carries a date past its own versions). A version no task
// answers for stays its author's. OBJECT is the name the part is read through; a task carries it when an E071 entry
// of the task starts with it (a class, its methods, its includes). Times are compared as the feed and E070 give them.
// METHOD (a class's method part, "<class padded to 30><method>"): the tasks that hold that very method (LIMU METH) answer
// first - a request's tasks may each change other methods of the class; only when none holds it, the class's do.
// STAMP ({ type, name }, the part's VRSD key, when the feed's numbers are VRSD's for it): a version's time is taken from
// VRSD, in the system's time as E070's is, as AVE takes it. The feed's time is ADT's, in its own zone, and compared
// with E070 it put a task released an hour before a copy after it.
function ownerResolver(api, object, method, stamp) {
  const heads = new Map(), tasksOfK = new Map(), owners = new Map(), copied = new Map();
  const digits = value => String(value || "").replace(/\D/g, "");
  let stamps = null;
  const timeOf = async entry => {
    if (stamp && !stamps) {
      stamps = new Map((await api.query("SELECT versno, datum, zeit FROM vrsd WHERE objtype = " + sqlText(stamp.type)
        + " AND objname = " + sqlText(stamp.name), 10000)).values.map(r => [String(r.VERSNO).padStart(5, "0"), digits(r.DATUM) + digits(r.ZEIT)]));
    }
    const kept = stamps && stamps.get(String(entry.id).padStart(5, "0"));
    return kept && kept.length >= 14 ? kept.slice(0, 14) : digits(entry.time).slice(0, 14);
  };
  const head = async t => {
    if (!heads.has(t)) {
      heads.set(t, (await api.query("SELECT trkorr, trfunction, strkorr, as4user FROM e070 WHERE trkorr = " + sqlText(t), 1)).values[0] || null);
    }
    return heads.get(t);
  };
  const carrying = (k, where) => api.query("SELECT e070~trkorr, e070~as4user, e070~as4date, e070~as4time, e070~trstatus FROM e070"
    + " INNER JOIN e071 ON e071~trkorr = e070~trkorr WHERE e070~strkorr = " + sqlText(k)
    + " AND e070~trfunction IN ('S', 'R') AND " + where, 1000).then(r => r.values);
  const tasks = async k => {
    if (!tasksOfK.has(k)) {
      let rows = method ? await carrying(k, "e071~object = 'METH' AND e071~obj_name = " + sqlText(method)) : [];
      if (!rows.length) { rows = await carrying(k, "e071~obj_name LIKE " + sqlText(object + "%")); }
      const seen = new Set();
      tasksOfK.set(k, rows.filter(r => !seen.has(r.TRKORR) && seen.add(r.TRKORR))
        .map(r => ({ task: r.TRKORR, user: r.AS4USER, released: r.TRSTATUS === "R" || r.TRSTATUS === "N", at: digits(r.AS4DATE) + digits(r.AS4TIME) })).sort((a, b) => b.at.localeCompare(a.at)));
    }
    return tasksOfK.get(k);
  };
  // The request a version was written under: a transport of copies read back to the one it copies; "" for a task.
  const requestOf = async t => {
    const h = await head(t);
    if (!h || h.TRFUNCTION === "K") { return h ? t : ""; }
    if (h.TRFUNCTION !== "T") { return ""; }
    if (!copied.has(t)) {
      const merg = (await api.query("SELECT obj_name FROM e071 WHERE trkorr = " + sqlText(t)
        + " AND pgmid = 'CORR' AND object = 'MERG'", 1)).values[0];
      copied.set(t, merg ? String(merg.OBJ_NAME).slice(0, 10) : "");
    }
    return copied.get(t);
  };
  const ownerOf = async entry => {
    const t = entry.transport;
    if (!t) { return entry.author; }
    const key = t + "|" + entry.time;
    if (!owners.has(key)) {
      let owner = entry.author, by = "";
      const h = await head(t);
      if (h && (h.TRFUNCTION === "S" || h.TRFUNCTION === "R") && h.AS4USER) { owner = h.AS4USER; by = t; }
      else if (h && (h.TRFUNCTION === "K" || h.TRFUNCTION === "T")) {
        const k = await requestOf(t);
        if (k) {
          const list = await tasks(k), at = await timeOf(entry);
          // A version of the request or a copy of it holds what its released tasks hand over: an open task's work is
          // in the active state, under that task. So a released task released before the version answers first.
          const pick = list.find(c => c.released && c.at <= at) || list.find(c => c.at <= at) || list[0];
          if (pick && pick.user) { owner = pick.user; by = pick.task + " at " + at + " from " + list.map(c => c.task + (c.released ? " R " : " D ") + c.at).join(" / "); }
        }
      }
      owners.set(key, { owner, by });
    }
    entry.ownerBy = owners.get(key).by;
    return owners.get(key).owner;
  };
  // The tasks holding the object that were released after BEFORE, the request's version below ENTRY, and by ENTRY: whose
  // work ENTRY brings, first released first.
  ownerOf.handedOver = async (before, entry) => {
    const k = entry.transport ? await requestOf(entry.transport) : "";
    if (!k) { return []; }
    const from = before ? await timeOf(before) : "", to = await timeOf(entry);
    return (await tasks(k)).filter(c => c.released && c.user && c.at > from && c.at <= to).reverse();
  };
  return ownerOf;
}

// An object that only one developer's S/R tasks of the request hold (E071) is that developer's, every changed line of
// it: no version is read for blame. A method is matched by its own LIMU METH entry; any other part by its name or its
// object's. Tasks of several developers, or none, answer null and the versions are walked.
async function soleHolder(api, request, p, fresh) {
  const which = p.ptype === "METH" ? "e071~object = 'METH' AND e071~obj_name = " + sqlText(p.part)
    : "e071~obj_name IN (" + [...new Set([p.part, p.object])].map(sqlText).join(", ") + ")";
  const holders = (await api.query("SELECT e070~trkorr, e070~as4user FROM e070"
    + " INNER JOIN e071 ON e071~trkorr = e070~trkorr WHERE e070~strkorr = " + sqlText(request)
    + " AND e070~trfunction IN ('S', 'R') AND " + which, 1000)).values;
  return singleOwner(holders, fresh);
}
function singleOwner(holders, fresh) {
  const users = [...new Set(holders.map(h => h.AS4USER).filter(Boolean))];
  return users.length === 1 ? Object.assign({}, fresh, { owner: users[0], transport: holders.find(h => h.AS4USER === users[0]).TRKORR,
    tasks: [...new Set(holders.map(h => h.TRKORR))] }) : null;
}
// Read tasks once on the first changed part. An incomplete result cannot
// prove sole ownership, so retain the original scoped lookup as fallback.
function requestHolders(api, request, parts) {
  let byName;
  return async (p, fresh) => {
    if (byName === undefined && parts.length > 1) {
      byName = null;
      try {
        const rows = (await api.query("SELECT e070~trkorr, e070~as4user, e071~object, e071~obj_name FROM e070"
          + " INNER JOIN e071 ON e071~trkorr = e070~trkorr WHERE e070~strkorr = " + sqlText(request)
          + " AND e070~trfunction IN ('S', 'R')", 10000)).values;
        if (rows.length < 10000 && rows.every(r => r.OBJ_NAME && r.OBJECT)) {
          byName = new Map();
          for (const [order, row] of rows.entries()) {
            const name = row.OBJ_NAME.trimEnd();
            if (!byName.has(name)) byName.set(name, []);
            byName.get(name).push({ ...row, order });
          }
        }
      } catch { byName = null; }
    }
    if (!byName) return soleHolder(api, request, p, fresh);
    const rows = byName.get(p.part.trimEnd()) || [];
    if (p.ptype === "METH") return singleOwner(rows.filter(r => r.OBJECT === "METH"), fresh);
    const other = p.object.trimEnd();
    return singleOwner(other === p.part.trimEnd() ? rows :
      rows.concat(byName.get(other) || []).sort((a, b) => a.order - b.order), fresh);
  };
}
const wholeBlame = (ops, sole) => ({ map: ops.filter(o => o.op === "+").map(o => blameEntry(sole, o.text)),
  deleted: ops.filter(o => o.op === "-").map(o => blameEntry(sole, o.text)) });

// Another request's release between OLD and NEW: its changes are not this request's, and are not reviewed with it.
// Its transports of copies are not releases: one takes the whole object, this request's unreleased lines included.
// COPIES names the feed's transports of copies.
const releasedBetween = (feed, pair, numbers, copies) => feed.filter(e => e.id !== "00000" && e !== pair.old && e !== pair.fresh
  && num(e) > (pair.old ? num(pair.old) : 0) && num(e) < num(pair.fresh) && e.transport && !numbers.has(e.transport) && !copies.has(e.transport));
/* The old side without what other requests released between the pair (OTHERS): OLD with those releases' own changes
   applied to it, so that the difference to NEW is this request's alone. The versions are walked from OLD to NEW and each
   line remembers whether this request wrote it; a line this request deleted is kept for the old side. */
async function ownBase(api, feed, pair, numbers, others, textOf, oldLines, newLines) {
  const foreign = new Set(others), lo = pair.old ? num(pair.old) : 0, hi = num(pair.fresh);
  const steps = feed.filter(e => e !== pair.old && num(e) > lo && num(e) <= hi && (e === pair.fresh || numbers.has(e.transport) || foreign.has(e)))
    .sort((a, b) => num(a) - num(b));
  let items = oldLines.map(text => ({ text, own: false, gone: false }));
  for (const e of steps) {
    const cur = e === pair.fresh ? newLines : await textOf(e), theirs = foreign.has(e), next = [];
    let at = 0;
    const kept = () => { while (at < items.length && items[at].gone) { next.push(items[at++]); } };
    for (const d of await versions.diff(items.filter(i => !i.gone).map(i => i.text), cur, "indentation", api)) {
      if (d.op === "+") { next.push({ text: d.text, own: !theirs, gone: false }); continue; }
      kept();
      const line = items[at++];
      if (d.op === "=") { next.push(Object.assign(line, { text: d.text })); }
      else if (!theirs && !line.own) { next.push(Object.assign(line, { gone: true })); }
    }
    kept();
    items = next;
  }
  return items.filter(i => !i.own).map(i => i.text);
}
async function blameOf(api, feed, pair, ops, textOf, ownerOf, numbers, copies) {
  const lo = pair.old ? num(pair.old) : 0, hi = num(pair.fresh);
  // OLD and the request's own versions. What other requests released between them is stepped over: OPS does not hold it.
  const foreign = new Set(numbers && copies ? releasedBetween(feed, pair, numbers, copies) : []);
  const range = feed.filter(e => num(e) >= lo && num(e) <= hi && (e === pair.old || !numbers || numbers.has(e.transport) || foreign.has(e)))
    .sort((a, b) => num(a) - num(b));
  const map = [], deleted = [];
  /* A version that brings the released tasks of several developers holds the work of all of them: its lines say whose
     they may be (AMONG), and nameAuthors settles them. */
  let before = null;
  for (const e of range) {
    if (foreign.has(e)) { continue; }
    e.owner = await ownerOf(e);
    if (e !== pair.old && ownerOf.handedOver) {
      const handed = await ownerOf.handedOver(before, e), users = [...new Set(handed.map(c => c.user))];
      if (users.length > 1) { e.among = users; e.ownerBy += "; it holds " + handed.map(c => c.task + " " + c.user).join(" and "); }
    }
    before = e;
  }
  if (!range.some(e => e.among) && new Set(range.slice(pair.old ? 1 : 0).filter(e => !foreign.has(e)).map(e => e.owner)).size <= 1) {
    ops.forEach(o => { if (o.op === "+") { map.push(blameEntry(pair.fresh, o.text)); } else if (o.op === "-") { deleted.push(blameEntry(pair.fresh, o.text)); } });
    return { map, deleted };
  }
  const inserted = blameList(), removed = blameList();
  let prev = await textOf(range[0]);
  if (!pair.old) { prev.forEach(text => inserted.append(range[0], text)); }
  for (const e of range.slice(1)) {
    const cur = await textOf(e);
    if (foreign.has(e)) { prev = cur; continue; }
    for (const d of await versions.diff(prev, cur, "indentation", api)) {
      if (d.op === "+") { inserted.drop(d.text); inserted.append(e, d.text); }
      else if (d.op === "-") { removed.drop(d.text); removed.append(e, d.text); inserted.drop(d.text); }
    }
    prev = cur;
  }
  return { map: inserted.rows(), deleted: removed.rows() };
}
function authorsByText(entries) {
  const authors = new Map();
  for (const row of entries) if (!authors.has(row.TEXT)) authors.set(row.TEXT, row.AUTHOR);
  return authors;
}

// Per author, inserted and modified lines use the new text's blame; unpaired deleted lines use the deletion map.
// A line its map does not know is booked on DEF. Blocks are counted from the review's own blocks, so an author's
// blocks are the blocks the page lists under them.
function blameAuthors(runs, map, deleted, def, hunks) {
  const by = new Map();
  const at = author => {
    if (!by.has(author)) { by.set(author, { AUTHOR: author, AUTHOR_NAME: "", INS_COUNT: 0, DEL_COUNT: 0, MOD_COUNT: 0,
      HUNK_COUNT: 0, HUNK_INS: 0, HUNK_MOD: 0, HUNK_DEL: 0 }); }
    return by.get(author);
  };
  for (const { adds, pairs, used, dels } of runs) {
    pairs.forEach((i, k) => {
      if (i >= 0) { at(map.get(adds[i]) || def).MOD_COUNT++; }
      else { at(deleted.get(dels[k]) || def).DEL_COUNT++; }
    });
    adds.forEach((a, k) => { if (!used[k]) { at(map.get(a) || def).INS_COUNT++; } });
  }
  hunks.forEach(h => {
    const a = at(h.AUTHOR);
    a.HUNK_COUNT++;
    if (h.CHANGE_KIND === "added") { a.HUNK_INS++; } else if (h.CHANGE_KIND === "changed") { a.HUNK_MOD++; } else { a.HUNK_DEL++; }
  });
  return [...by.values()].filter(a => a.AUTHOR);
}
// ZCL_VX_ACR_HUNK_INFO: whoever wrote most of a block's inserted lines owns it; DEF when the map knows none of them.
function blockAuthor(adds, map, def) {
  const count = new Map();
  adds.forEach(text => { const a = map.get(text); if (a) { count.set(a, (count.get(a) || 0) + 1); } });
  let top = "", most = 0;
  count.forEach((n, a) => { if (n > most) { most = n; top = a; } });
  return top || def;
}

const { inLists, quote: sqlText } = require("./selector-table");
const { hunkRanges } = require("./review-hunks");

const { CLASS_PART_TYPES, REVIEW_ROOTS, reviewableKey, entryKey } = versions;


// The parts a request names, each with the object it is read through (type, name) - a class's parts from the class.
/* An object a request names may be gone from the system since: deleted, it has no parts to read. Whether it exists is
   asked of TADIR (a function module of TFDIR), not read from SAP's message. Neither stops the review: each is listed
   with its reason - deleted since, or SAP's own words - [{ object, name, reason }]. */
// PROG for a program, INCL for an include (TRDIR SUBC I), as versions-front's partInScope tells them apart.
async function programKind(api, name) {
  const row = (await api.query("SELECT subc FROM trdir WHERE name = " + sqlText(name), 1)).values[0];
  return row && row.SUBC === "I" ? "INCL" : "PROG";
}

async function exists(api, type, name) {
  if (type === "INCL") { type = "PROG"; }
  const sql = type === "FUNC" ? "SELECT funcname FROM tfdir WHERE funcname = " + sqlText(name)
    // A deleted object keeps its TADIR entry, marked for deletion (DELFLAG X), as AVE's overview reads it.
    : "SELECT obj_name FROM tadir WHERE pgmid = 'R3TR' AND object = " + sqlText(type) + " AND obj_name = " + sqlText(name)
      + " AND delflag <> 'X'";
  return (await api.query(sql, 1)).values.length > 0;
}

const methodOf = versions.methodOf;

async function partsOfRequest(api, keys, numbers, log, progress) {
  const say = log || (() => {});
  const parts = [], seen = new Set(), missing = [], layouts = new Map();
  const add = async (type, name, filter) => {
    let found;
    try {
      const key = type + "|" + name;
      if (!layouts.has(key)) layouts.set(key, versions.partsOf(api, type, name));
      found = await layouts.get(key);
    }
    catch (error) {
      const reason = await exists(api, type, name).catch(() => true) ? String(error && error.message || error) : "deleted since";
      if (!missing.some(m => m.object === type && m.name === name)) { missing.push({ object: type, name, reason }); }
      say("SKIP " + type + " " + name + ": " + reason);
      return;
    }
    say(type + " " + name + ": " + found.length + " part(s) " + found.map(p => p.part_type + " " + (p.unit || p.name)).join(", "));
    const before = parts.length;
    for (const p of found) {
      if (filter && !filter(p)) { continue; }
      const key = p.part_type + "|" + p.name;
      if (seen.has(key)) { continue; }
      seen.add(key);
      parts.push({ type, object: name, part: p.name, ptype: p.part_type, unit: p.unit, className: type === "CLAS" ? name : "" });
    }
    return parts.length - before;
  };
  // A transport often lists the same program on the request and several tasks.
  const programs = [...new Set(keys.filter(k => k.OBJECT === "REPS" || k.OBJECT === "PROG")
    .map(k => String(k.OBJ_NAME).trim()).filter(name => name && name.length <= 40))];
  const kinds = new Map();
  if (programs.length > 1) {
    try {
      for (const row of await inLists(api, "SELECT name, subc FROM trdir WHERE name", programs, 10000)) {
        kinds.set(row.NAME, row.SUBC === "I" ? "INCL" : "PROG");
      }
    } catch (error) { say("TRDIR batch failed, reading individually: " + error.message); }
  }
  for (const [index, k] of keys.entries()) {
    if (progress) progress("Reading request objects " + (index + 1) + " of " + keys.length + ": " + k.OBJECT + " " + String(k.OBJ_NAME).trim());
    const object = String(k.OBJECT), name = String(k.OBJ_NAME).trim();
    try {
      /* A class the request carries whole is opened whole, also when METH entries stand beside it: a task that names one
         method later does not take the class's other changes out of the request. SEEN keeps a method from coming twice.
         It is opened without its technical includes - local types, test classes, macros - as AVE expands it
         for review; a request that names such an include (LIMU CINC) still has it. */
      if (k.PGMID === "R3TR" && object === "CLAS") { await add(object, name, p => p.part_type !== "CINC"); continue; }
      // A program's source may be an include - a user exit's ZX..., a program's _F01 - which ADT keeps under its own address.
      if (object === "REPS" || (k.PGMID === "R3TR" && object === "PROG")) {
        if (!kinds.has(name)) { kinds.set(name, await programKind(api, name)); }
        await add(kinds.get(name), name);
        continue;
      }
      if (k.PGMID === "R3TR" && REVIEW_ROOTS.includes(object)) { await add(object, name); continue; }
      if (object === "FUNC") { await add("FUNC", name); continue; }
      if (object === "METH") {
        const { owner, method } = methodOf(k.OBJ_NAME);
        if (!owner) { continue; }
        // The class alone: its methods are the ones the request and its tasks hold versions of (VRSD).
        let methods = method ? [method] : [];
        if (!method && numbers && numbers.size) {
          const rows = await inLists(api, "SELECT objname FROM vrsd WHERE objtype = 'METH' AND objname LIKE "
            + sqlText(owner.padEnd(30, " ") + "%") + " AND korrnum", [...numbers], 10000);
          methods = rows.map(r => String(r.OBJNAME).slice(30).trim()).filter(Boolean);
        }
        const wanted = new Set(methods.map(m => m.toUpperCase()));
        // E071 names the method in capitals; the class layout as it is written in the source.
        say("METH " + owner + " " + (method || "(class alone)") + ": wanted " + ([...wanted].join(", ") || "nothing"));
        // A method the class entry already took is reviewed there; only one the class does not list is skipped.
        const taken = [...wanted].filter(m => seen.has("METH|" + owner.padEnd(30, " ") + m));
        taken.forEach(m => wanted.delete(m));
        if (taken.length) { say("METH " + owner + "->" + taken.join(", ") + ": already taken with the class"); }
        if (wanted.size && !await add("CLAS", owner, p => p.part_type === "METH" && wanted.has(String(p.unit).toUpperCase()))) {
          say("SKIP METH " + owner + "->" + [...wanted].join(", ") + ": not among the methods ADT lists for the class");
        }
        continue;
      }
      if (CLASS_PART_TYPES.includes(object)) {
        const owner = String(k.OBJ_NAME).slice(0, 30).replace(/=+$/, "").trim();
        await add("CLAS", owner, p => p.part_type === object);
      }
    } catch (error) {
      const reason = String(error && error.message || error);
      missing.push({ object, name, reason });
      say("SKIP " + object + " " + name + ": " + reason);
    }
  }
  return { parts, missing };
}

/* A dictionary object ADT keeps no versions of on this release (DTEL, DOMA, TABL: "Request version ... is not supported")
   cannot be built here; AVE builds it on the SAP side (SVRS_GET_VERSION_DTED_40 and the like). A rebuild takes such a part
   from the saved review as AVE left it - its blocks and diff, not its verdicts, which a rebuild drops - so it is not lost
   to "Not reviewed". BUILT is not changed: it may be the session's kept build. */
const DDIC_PART = { TABL: "TABD", DOMA: "DOMD", DTEL: "DTED" };
function carryUnread(built, saved) {
  const list = value => Array.isArray(value) ? value : [];
  const missing = list(built.MISSING);
  const unread = new Set(missing.filter(m => DDIC_PART[m.object]).map(m => DDIC_PART[m.object] + "|" + String(m.name).toUpperCase()));
  const key = (type, name) => String(type).toUpperCase() + "|" + String(name).trim().toUpperCase();
  const stats = list(saved.OBJ_STATS).filter(s => unread.has(key(s.OBJTYPE, s.OBJ_NAME)));
  const taken = new Set(stats.map(s => key(s.OBJTYPE, s.OBJ_NAME)));
  const payload = Object.assign({}, built, {
    OBJ_STATS: list(built.OBJ_STATS).concat(stats),
    HUNKS: list(built.HUNKS).concat(list(saved.HUNKS).filter(h => taken.has(key(h.OBJTYPE, h.OBJ_NAME)))),
    DIFF_DATA: list(built.DIFF_DATA).concat(list(saved.DIFF_DATA).filter(d => d.KEY && taken.has(key(d.KEY.OBJTYPE, d.KEY.OBJNAME))))
  });
  Object.defineProperty(payload, "MISSING", { value: missing.filter(m => !(DDIC_PART[m.object] && taken.has(DDIC_PART[m.object] + "|" + String(m.name).toUpperCase()))),
    enumerable: false });
  if (built.DIAG) {
    const diag = built.DIAG.concat([...taken].map(k => "CARRIED " + k.replace("|", " ") + ": from the saved review, as AVE built it"));
    Object.defineProperty(payload, "DIAG", { value: diag, enumerable: false });
  }
  return payload;
}

// The log of the last build of each request (AVE's Code Review diagnostics), kept for the session: a review built and
// then saved keeps no place for it in its payload.
const lastLogs = new Map();
const lastLog = request => lastLogs.get(String(request).toUpperCase()) || null;

// The pair of versions the request's change is, read from the part's feed, by AVE's rule (ZCL_VX_VERSION_LIST=>LOAD
// with a request scope). NEW: the active state when it belongs to the request - also with another request's version
// under it, where AVE stops at the request's newest numbered version: what the others released is taken out of the
// difference (ownBase). Otherwise the newest numbered version of the request; with none at all, the active state. OLD: the first version below the earliest request version
// from another request that is not a transport of copies. Whose the active state is comes from ADT's feed, not from VRSD: VRSD keeps naming the request
// that last released it while later, unreleased work of another request already sits in it.
// NUMBERS holds the request, its tasks and its own transports of copies (see requestParts).
// OPEN: the active state stands in for a missing version of the request only while the request is not released. A
// released request is history - every part it changed has a version of its own - and the active state of a part it has
// none of holds another request's work (AVE: IS_RELEASED_KORR); such a part has no pair.
// COPIES applies to every history source. A foreign copy can already contain the open request's edits.
function pairOf(feed, numbers, open, copies) {
  const ordered = feed.filter(e => e.id !== "00000").sort((a, b) => Number(b.id) - Number(a.id));
  const active = feed.find(e => e.id === "00000") || null;
  const at = ordered.findIndex(e => numbers.has(e.transport));
  const own = at >= 0 ? ordered[at] : null;
  const fresh = active && numbers.has(active.transport) ? active : own || (open ? active : null);
  if (!fresh) { return null; }
  // An unrelated release between two saves of this request is already inside its change window.
  let start = ordered.length;
  while (start && !numbers.has(ordered[start - 1].transport)) { start--; }
  // Prefer the preceding release. Truncated histories sometimes retain only copies.
  const below = ordered.slice(start).filter(e => e.transport);
  const old = below.find(e => !copies || !copies.has(e.transport)) || below[0] || null;
  return { fresh, old };
}

/* A program part the pair takes for created by the request - no older version to compare with - may be older than its
   history: a function group include created years ago whose first version was written only when another request's
   transports of copies passed through. TRDIR's creation date settles it (as ACE checks it): a part created before its
   oldest version was not created by the request. If the request holds no version of it, the request did not change it
   and it is not reviewed (SKIP); if it does, it is compared with the part's first version. Returns what was found, for
   the log, or null when the pair stands as it is. */
async function olderThanHistory(api, p, feed, pair, numbers) {
  if (pair.old || pair.fresh.id === "00001" || p.ptype !== "REPS") { return null; }
  const head = (await api.query("SELECT cdat FROM trdir WHERE name = " + sqlText(p.part), 1)).values[0];
  const earliest = (await api.query("SELECT MIN( datum ) AS datum FROM vrsd WHERE objtype = 'REPS' AND objname = "
    + sqlText(p.part), 1)).values[0];
  const created = String(head && head.CDAT || "").replace(/\D/g, ""), oldest = String(earliest && earliest.DATUM || "").replace(/\D/g, "");
  if (!created || !oldest || created >= oldest) { return null; }
  const ordered = feed.filter(e => e.id !== "00000").sort((x, y) => Number(y.id) - Number(x.id));
  const own = ordered.some(e => numbers.has(e.transport));
  const first = ordered[ordered.length - 1];
  pair.old = own && first && first !== pair.fresh && !first.transport ? first : null;
  return { created, oldest, own };
}

// Limit mutable data to this build or staleness check. Only numbered sources survive a rebuild.
function reviewReads(host) {
  const feeds = new Map(), active = new Map(), classified = new Set(), copies = new Set();
  const api = Object.create(host);
  api.reviewLayouts = new Map();
  api.revisions = async (url, include) => {
    if (include !== "main") { return host.revisions(url, include); }
    if (!feeds.has(url)) {
      if (feeds.size >= 16) { feeds.delete(feeds.keys().next().value); }
      feeds.set(url, await host.revisions(url, include));
    }
    // Blame annotates individual entries with the owner of this method.
    return feeds.get(url).map(entry => ({ ...entry }));
  };
  api.currentSource = async (url, include) => {
    if (include !== "main") { return host.currentSource(url, include); }
    if (!active.has(url)) {
      if (active.size >= 16) { active.delete(active.keys().next().value); }
      active.set(url, await host.currentSource(url, include));
    }
    return active.get(url);
  };
  api.reviewText = (entry, shared) => entry.id === "00000" && !shared
    ? host.revisionSource(entry.uri) : versions.sourceAt(entry.id === "00000" ? api : host, entry.uri);
  api.reviewCopies = async feed => {
    const named = [...new Set(feed.map(e => e.transport).filter(t => t && !classified.has(t)))];
    if (named.length) {
      const rows = await inLists(host, "SELECT trkorr FROM e070 WHERE trfunction = 'T' AND trkorr", named, 10000);
      for (const row of rows) { copies.add(row.TRKORR); }
      for (const name of named) { classified.add(name); }
    }
    return copies;
  };
  return api;
}

// Code SAP wrote, not a developer - function group framework includes and the like, whose new version is authored by
// SAP* - is not a change to review (ZCL_VX_ACR_PREPARE=>IS_SAP_GENERATED_AUTHOR, AVE's "Ignore SAP generated").
const generated = pair => /^SAP/i.test(String(pair.fresh.author || ""));

// Objects SAP generates (ZCL_AVE_ACR_PREPARE=>IS_GENERATED_CLASS): the Gateway classes <name>_MPC, <name>_MPC_EXT and
// <name>_DPC, regenerated from the OData model - <name>_DPC_EXT is written by hand and stays - and the function group
// main program SAPL<area>, whose include list SAP rewrites under the name of whoever added a function module.
const generatedObject = p => [p.className, p.object, p.part].some(name => {
  const n = String(name || "").toUpperCase().split(/[= ]/)[0];
  return /_MPC$|_MPC_EXT$|_DPC$/.test(n) || /^SAPL/.test(n);
});

// A header line a generator rewrites on every run (ZCL_AVE_ACR_PREPARE=>IS_GENERATED_TS_LINE): the SEGW stamp, a
// function group's regeneration stamp, the table maintenance generator's date and version.
const stampLine = text => {
  const t = String(text || "").toUpperCase().replace(/\s+/g, " ");
  return (t.includes("HAS BEEN GENERATED ON") && t.includes("IN CLIENT")) || t.includes("REGENERATED AT")
    || t.includes("GENERATION DATE:") || t.includes("MAINTENANCE GENERATOR VERSION");
};

// In each run of changes a removed stamp line and an inserted one make an unchanged line with the new text
// (STRIP_GENERATED_TS_DIFF); a stamp line only added or only removed stays a change.
function stripStamps(ops) {
  const out = [];
  let run = [];
  const flush = () => {
    let removed = run.filter(o => o.op === "-" && stampLine(o.text)).length;
    let paired = Math.min(removed, run.filter(o => o.op === "+" && stampLine(o.text)).length);
    let drop = paired;
    run.forEach(o => {
      if (o.op === "-" && drop && stampLine(o.text)) { drop--; return; }
      if (o.op === "+" && paired && stampLine(o.text)) { paired--; out.push({ op: "=", text: o.text }); return; }
      out.push(o);
    });
    run = [];
  };
  ops.forEach(o => { if (o.op === "=") { flush(); out.push(o); } else { run.push(o); } });
  flush();
  return out;
}

// A created object of comment lines only (IS_COMMENTS_ONLY), and a class section that holds nothing but its own header
// on both sides (IS_EMPTY_SECTION) - a new class gets all three, used or not - are not changes to review.
const commentsOnly = lines => lines.every(l => { const t = String(l).trim(); return !t || t[0] === "*"; });
const emptySection = lines => lines.every(l => {
  const t = String(l).trim().toUpperCase().replace(/\s+/g, " ");
  return !t || t[0] === "*" || t[0] === '"' || /^(PUBLIC|PROTECTED|PRIVATE) SECTION\.$/.test(t);
});

// An include the table maintenance generator (SE54, for SM30) writes whole - TABLEFRAME_<group>, TABLEPROC_<group>
// and the rest - opens with its header, naming the generator version. Hand-written event routines carry no such header.
const maintenanceGenerated = lines => lines.slice(0, 10).some(l => {
  const t = String(l).trim().toUpperCase();
  return t[0] === "*" && t.includes("MAINTENANCE GENERATOR VERSION");
});

// The rules together, as the build applies them while "Ignore SAP generated" is on.
const ignored = { object: generatedObject, pair: generated, ops: stripStamps,
  text: (p, pair, oldLines, newLines) => (!pair.old && commentsOnly(newLines)) || maintenanceGenerated(newLines)
    || (["CPUB", "CPRO", "CPRI"].includes(p.ptype) && emptySection(newLines) && emptySection(oldLines)) };

const everything = { object: () => false, pair: () => false, text: () => false, ops: ops => ops };
const rules = keepGenerated => keepGenerated ? everything : ignored;

// A part without a pair is listed, never dropped without a word.
const noPair = open => open ? "no version of this part, and no active state"
  : "the request is released and holds no version of this part; the active state belongs to later work";

const cache = new WeakMap();

// The review of a request, built; kept for a few minutes per session, since the page asks for the summary and then
// for each part.
// PROGRESS, when given, is told what the build is doing, a line at a time. FRESH builds it again whatever is kept.
// BLAME adds who wrote each changed line (AVE's "Who is Blame"); off, every block is the NEW version's author's.
// KEEP_GENERATED keeps the code SAP generated (AVE's "Ignore SAP generated" off). ON_PART, when given, is handed the
// payload as it stands after each part is done - the review so far - while the rest is read.
// SELECTED_KEYS takes only those parts (TYPE~NAME), ENTRIES only those objects of the request's list (entryKey).
async function build(api, request, progress, fresh, blame, keepGenerated, onPart, selectedKeys, entries) {
  const key = request + (blame ? "|blame" : "") + (keepGenerated ? "|generated" : "") + (selectedKeys ? "|selected:" + selectedKeys.slice().sort().join(",") : "");
  if (!cache.has(api)) { cache.set(api, new Map()); }
  const kept = selectedKeys || entries ? null : cache.get(api).get(key);
  if (!fresh && kept && Date.now() - kept.at < 5 * 60 * 1000) { return kept.payload; }
  const promise = buildNow(api, request, progress || (() => {}), Boolean(blame), Boolean(keepGenerated), onPart || (() => {}), selectedKeys, entries);
  // A build of chosen objects is not the request's review, and is not kept as one.
  if (entries) { return promise; }
  cache.get(api).set(key, { at: Date.now(), payload: promise });
  promise.catch(() => cache.get(api).delete(key));
  return promise;
}

// The request with its tasks, and the parts they name.
// SKIP, when given, says of an entry that its code is generated: its parts are then not read at all.
async function requestParts(api, request, log, progress, entries, skip) {
  const head = (await api.query("SELECT trkorr, trstatus FROM e070 WHERE trkorr = " + sqlText(request), 1)).values[0];
  if (!head) { throw new Error("Transport request " + request + " does not exist."); }
  const taskRows = (await api.query("SELECT trkorr, trstatus FROM e070 WHERE strkorr = " + sqlText(request), 1000)).values;
  const tasks = taskRows.map(r => r.TRKORR);
  /* Which objects the request carries: its own object list, and the lists of tasks not yet released. A released task's
     objects went into the request's list on release, so one missing there was taken out of the request - tried in a
     task, moved on as a ToC, and meant to go no further - and is not reviewed. Its versions still count as the request's. */
  const carriers = [request].concat(taskRows.filter(r => r.TRSTATUS !== "R" && r.TRSTATUS !== "N").map(r => r.TRKORR));
  // The request's own transports of copies are the request too (ZCL_VX_REQUEST=>RESOLVE_PARENT_K): a ToC names the
  // request it copies in its CORR/MERG entry. Without them the newest ToC of the request became the old side, and the
  // review showed only what changed since the last copy.
  const copies = (await api.query("SELECT trkorr, obj_name FROM e071 WHERE pgmid = 'CORR' AND object = 'MERG'"
    + " AND obj_name LIKE " + sqlText(request + "%"), 10000)).values
    .filter(r => String(r.OBJ_NAME || "").slice(0, 10) === request).map(r => r.TRKORR);
  const numbers = new Set([request, ...tasks, ...copies]);
  const keys = await inLists(api, "SELECT pgmid, object, obj_name FROM e071 WHERE trkorr", carriers, 10000);
  const open = head.TRSTATUS !== "R" && head.TRSTATUS !== "N";
  let named = keys.filter(reviewableKey);
  const absent = [];
  if (entries) {
    const wanted = new Set(entries), found = new Set(named.map(entryKey));
    named = named.filter(k => wanted.has(entryKey(k)));
    for (const entry of wanted) {
      if (found.has(entry)) { continue; }
      const [object, name] = [entry.slice(0, entry.indexOf("~")), entry.slice(entry.indexOf("~") + 1)];
      absent.push({ object, name, reason: "chosen, but no longer on the request's object list" });
      if (log) { log("SKIP " + object + " " + name + ": chosen, but no longer on the request's object list"); }
    }
    if (log) { log("CHOSEN " + wanted.size + " object(s) of the request"); }
  }
  if (skip) {
    const told = new Set();
    named = named.filter(k => {
      if (!skip({ part: k.OBJ_NAME })) { return true; }
      const key = entryKey(k);
      if (log && !told.has(key)) { told.add(key); log("SKIP " + key.replace("~", " ") + ": generated class or function group main program"); }
      return false;
    });
  }
  const result = await partsOfRequest(api, named, numbers, log, progress);
  return Object.assign({ numbers, open }, result, { missing: absent.concat(result.missing) });
}

const labelOf = p => p.ptype === "METH" ? p.object + "->" + p.unit : p.part;
const versnos = pair => ({ fresh: pair.fresh.id === "00000" ? "99998" : pair.fresh.id, old: pair.old ? pair.old.id : "00000" });

async function buildNow(api, request, progress, withBlame, keepGenerated, onPart, selectedKeys, entries) {
  api = reviewReads(api);
  const skip = rules(keepGenerated);
  progress("reading what " + request + " holds ...");
  const payload = { TRKORR: request, OBJ_STATS: [], HUNKS: [], DIFF_DATA: [], HUNK_ACTIONS: [], USER_STATES: [], THREADS: [], HISTORY: [] };

  const diag = [], log = text => diag.push(text);
  lastLogs.set(String(request).toUpperCase(), diag);
  Object.defineProperty(payload, "DIAG", { value: diag, enumerable: false });
  const { numbers, open, parts: requestPartsList, missing } = await requestParts(api, request, log, progress, entries, skip.object);
  const selected = selectedKeys && new Set(selectedKeys.map(k => String(k).toUpperCase()));
  const parts = selected ? requestPartsList.filter(p => selected.has(p.ptype + "~" + p.part.trim().toUpperCase())) : requestPartsList;
  const holder = requestHolders(api, request, parts);
  log("REQUEST " + request + ": " + [...numbers].join(", ") + (open ? ", open" : ", released") + "; " + parts.length + " part(s)");
  // One resolver per object read through, so its tasks and requests are asked once for all its parts.
  const resolvers = new Map();
  const ownerOf = (object, method, stamp) => {
    const key = object + "|" + (method || "") + "|" + (stamp ? stamp.type + " " + stamp.name : "");
    if (!resolvers.has(key)) { resolvers.set(key, ownerResolver(api, object, method, stamp)); }
    return resolvers.get(key);
  };
  // Kept beside the payload, not in it: a saved review is AVE's format, which has no place for them.
  Object.defineProperty(payload, "MISSING", { value: missing, enumerable: false });
  for (const [at, p] of parts.entries()) {
    progress((at + 1) + " of " + parts.length + ": " + (p.ptype === "METH" ? p.object + " " + p.unit : p.part) + " - reading its versions ...");
    /* One part that cannot be read - ADT keeps no versions of its type on this release ("Request version for DTEL is
       not supported"), a version that will not open - does not end the review: it is listed with SAP's own words, and
       the rest is reviewed. */
    const label = labelOf(p);
    log("PART " + p.ptype + " " + label);
    if (skip.object(p)) { log("SKIP " + label + ": generated class or function group main program"); continue; }
    let where, pair, ops, blame, stampKey = null, named = new Map();
    try {
      // A data element, domain or table: VRSD's history and VERTEX's ABAP for the text, where ADT keeps none.
      where = await versions.partOf(api, p.type, p.object, p.part, p.ptype);
      if (!where) { log("SKIP " + label + ": no version history for this kind of part"); continue; }
      const history = await versions.historyOf(api, p.ptype, p.part, where);
      const dictionary = history.textOf ? history : null;
      // The feed's numbers are VRSD's for the part itself unless it is cut out of the class include's feed.
      stampKey = !where.cut || history.method ? { type: p.ptype, name: p.part } : null;
      if (history.notice) { log("  NOTE " + history.notice); }
      if (history.method) { log("  VRSD: the method's own versions, their text from VERTEX's ABAP"); }
      else if (dictionary) { log("  VRSD: ADT keeps no versions of " + p.ptype + " here; VERTEX's ABAP gives their text"); }
      /* A dictionary object VRSD holds no version of was never versioned: it exists only as its active state, and the
         request names it, so that state is the request's - a new object, as AVE reviews it (99998 against nothing). */
      const feed = dictionary && !history.feed.length ? [{ id: "00000", transport: request, author: "", uri: "ddic:00000", time: "" }]
        : history.feed;
      const copies = await api.reviewCopies(feed);
      pair = pairOf(feed, numbers, open, copies);
      // The versions down to OLD, the release the search stopped at; those below it say nothing about the pair.
      const floor = pair && pair.old ? Number(pair.old.id) : 0;
      feed.filter(e => e.id === "00000" || Number(e.id) >= floor)
        .forEach(e => log("  VER " + e.id + " " + (e.transport || "-") + " " + (e.author || "") + (copies.has(e.transport) ? " [ToC]" : "")));
      if (!pair) { throw new Error(noPair(open)); }
      if (pair.old && copies.has(pair.old.transport)) {
        log("  NOTE No earlier release in history; using ToC " + pair.old.transport + " as the baseline. It may already contain changes.");
      }
      const older = await olderThanHistory(api, p, feed, pair, numbers);
      if (older) {
        log("  CREATED " + older.created + ", before the oldest version (" + older.oldest + "): not created by the request");
        if (!older.own) { log("SKIP " + label + ": older than its versions, and the request holds no version of it"); continue; }
        if (!pair.old) { log("SKIP " + label + ": older than its versions, and no first version to compare with"); continue; }
        log("  compared with the first version " + pair.old.id);
      }
      log("  PAIR new=" + pair.fresh.id + " (" + (pair.fresh.transport || "-") + ") old=" + (pair.old ? pair.old.id + " (" + (pair.old.transport || "-") + ")" : "none"));
      if (skip.pair(pair)) { log("SKIP " + label + ": SAP auto-generated code (author " + pair.fresh.author + ")"); continue; }
      const textOf = dictionary ? dictionary.textOf : async entry => {
        if (!entry) { return []; }
        const text = await api.reviewText(entry, where.cut);
        return (where.cut ? where.cut(text) : versions.lines(text)) || [];
      };
      let [oldLines, newLines] = await Promise.all([textOf(pair.old), textOf(pair.fresh)]);
      const others = releasedBetween(feed, pair, numbers, copies);
      if (others.length) {
        log("  OTHERS " + others.map(e => e.id + " " + e.transport).join(", ") + ": released by other requests between the two versions; their changes are left out");
        oldLines = await ownBase(api, feed, pair, numbers, others, textOf, oldLines, newLines);
      }
      log("  TEXT old=" + oldLines.length + " line(s), new=" + newLines.length + " line(s)");
      if (skip.text(p, pair, oldLines, newLines)) { log("SKIP " + label + ": " + (maintenanceGenerated(newLines) ? "written by the table maintenance generator (SE54)"
        : "new object of comments only, or an empty class section")); continue; }
      ops = skip.ops(await versions.diff(oldLines, newLines, "indentation", api));
      if (!ops.some(o => o.op !== "=")) {
        log("SKIP " + label + ": no difference between the two versions; OLD=" + (pair.old ? pair.old.id + " " + (pair.old.transport || "-") : "none")
          + "; NEW=" + pair.fresh.id + " " + (pair.fresh.transport || "-") + "; compared " + ops.length + " line(s)");
        continue;
      }
      blame = { map: [], deleted: [] };
      const sole = await holder(p, pair.fresh);
      if (sole) {
        pair.fresh.owner = sole.owner;
        log("  OWNER " + sole.owner + ": the only developer whose tasks hold it (" + sole.tasks.join(", ") + ")");
        if (withBlame) { blame = wholeBlame(ops, sole); }
      } else if (withBlame) {
        progress((at + 1) + " of " + parts.length + ": " + labelOf(p) + " - who wrote which line ...");
        blame = await blameOf(api, feed, pair, ops, textOf, ownerOf(p.object, p.ptype === "METH" ? p.part : "", stampKey), numbers, copies);
        log("  BLAME " + feed.filter(e => e.owner).map(e => e.id + " " + (e.transport || "-") + " = " + e.owner + (e.ownerBy ? " by " + e.ownerBy : "")).join(", "));
        const said = await nameAuthors(ops, blame, async names => new Map((await inLists(api, "SELECT trkorr, as4user FROM e070 WHERE trkorr", names, 1000))
          .map(r => [String(r.TRKORR), String(r.AS4USER)])), numbers);
        if (said) {
          named = said.blocks;
          log("  COMMENTS " + (said.requests.join(", ") || "name no developer") + "; "
            + said.named + " line(s) named by them");
          if (said.unnamed.length) { log("  UNNAMED " + said.unnamed.length + " line(s) no change comment names, given to the task released last:"); }
          said.unnamed.slice(0, 20).forEach(text => log("    " + text));
          if (said.unnamed.length > 20) { log("    ... and " + (said.unnamed.length - 20) + " more"); }
        }
      }
      if (!pair.fresh.owner) { pair.fresh.owner = await ownerOf(p.object, p.ptype === "METH" ? p.part : "", stampKey)(pair.fresh); }
    } catch (error) {
      missing.push({ object: p.ptype === "METH" ? "METH" : p.type, name: p.ptype === "METH" ? p.object + "->" + p.unit : p.part,
        reason: String(error && error.message || error) });
      log("SKIP " + label + ": " + String(error && error.message || error));
      continue;
    }
    const ranges = hunkRanges(ops);
    if (!ranges.length) { log("SKIP " + label + ": only blank lines changed"); }
    else { log("  BLOCKS " + ranges.length); }
    const { fresh: versnoNew, old: versnoOld } = versnos(pair);
    const display = p.ptype === "METH" ? p.unit : p.part;
    const runs = withBlame ? [] : null, authors = authorsByText(blame.map);
    const { ins, del, mod } = countChanges(ops, runs);
    const firstHunk = payload.HUNKS.length;
    let hIns = 0, hMod = 0, hDel = 0;
    ranges.forEach((r, i) => {
      const block = ops.slice(r.op_from - 1, r.op_to);
      const adds = block.filter(o => o.op === "+").map(o => o.text), dels = block.filter(o => o.op === "-").map(o => o.text);
      const plus = adds.length, minus = dels.length;
      const kind = classify(adds, dels);
      const hunkAuthor = named.get(r.op_from) || blockAuthor(adds, authors, pair.fresh.owner || pair.fresh.author);
      if (kind === "changed") { hMod++; } else if (kind === "added") { hIns++; } else { hDel++; }
      payload.HUNKS.push({ HUNK_KEY: p.ptype + "~" + p.part + "~" + (i + 1), OBJTYPE: p.ptype, OBJ_NAME: p.part, CLASS_NAME: p.className,
        DISPLAY_NAME: display, HUNK_NO: i + 1, START_LINE: r.start_line, CHANGE_COUNT: plus + minus, CHANGE_KIND: kind,
        AUTHOR: hunkAuthor, AUTHOR_NAME: "", VERSNO_NEW: versnoNew, VERSNO_OLD: versnoOld });
    });
    const partHunks = payload.HUNKS.slice(firstHunk);
    payload.DIFF_DATA.push({ KEY: { OBJTYPE: p.ptype, OBJNAME: p.part, VERSNO_O: versnoOld, VERSNO_N: versnoNew, BLAME: withBlame },
      RETROFIT: false, DIFF: ops.map(o => ({ OP: o.op, TEXT: o.text })), BLAME_MAP: blame.map, BLAME_DELETED: blame.deleted });
    payload.OBJ_STATS.push({ OBJTYPE: p.ptype, CLASS_NAME: p.className, OBJ_NAME: p.part, VERSNO_NEW: versnoNew, VERSNO_OLD: versnoOld,
      AUTHOR: pair.fresh.owner || pair.fresh.author, AUTHOR_NAME: "", INS_COUNT: ins, DEL_COUNT: del, MOD_COUNT: mod, HUNK_COUNT: ranges.length,
      HUNK_INS: hIns, HUNK_MOD: hMod, HUNK_DEL: hDel, DISPLAY_NAME: display, IS_CREATED: !pair.old,
      BT_AUTHORS: withBlame ? blameAuthors(runs, authors, authorsByText(blame.deleted), pair.fresh.owner || pair.fresh.author, partHunks) : [] });
    onPart(payload);
  }

  // Names to the authors, as the saved review carries them.
  progress("reading the authors' names ...");
  const blames = payload.DIFF_DATA.flatMap(d => d.BLAME_MAP.concat(d.BLAME_DELETED));
  const authors = [...new Set(payload.OBJ_STATS.map(s => s.AUTHOR).concat(payload.HUNKS.map(h => h.AUTHOR), blames.map(b => b.AUTHOR))
    .filter(Boolean))];
  if (authors.length) {
    const names = new Map((await inLists(api, "SELECT u~bname, a~name_text FROM usr21 AS u INNER JOIN adrp AS a"
      + " ON a~persnumber = u~persnumber WHERE u~bname", authors, 1000).catch(error => { log("Author names: " + error); return []; })).map(r => [r.BNAME, r.NAME_TEXT]));
    payload.OBJ_STATS.forEach(s => { s.AUTHOR_NAME = names.get(s.AUTHOR) || ""; });
    payload.HUNKS.forEach(h => { h.AUTHOR_NAME = names.get(h.AUTHOR) || ""; });
    payload.OBJ_STATS.forEach(s => s.BT_AUTHORS.forEach(a => { a.AUTHOR_NAME = names.get(a.AUTHOR) || ""; }));
    blames.forEach(b => { b.AUTHOR_NAME = names.get(b.AUTHOR) || ""; });
  }
  log("RESULT " + request + ": " + parts.length + " part(s) examined, " + payload.OBJ_STATS.length
    + " included, " + missing.length + " unread or missing");
  return payload;
}

/* Whether a saved review still is the request's change, without building it again: each part's pair of versions is
   chosen as a build would choose it and compared with the pair the review was cut from. Only sources that numbers
   cannot settle are read - a part whose new side is the active state (99998), whose text may move without a new
   version, and a part the request names that the review does not hold, which counts only when it differs. Answers
   { changed: [{ name, reason }], unchecked: [{ name, reason }] }; a part that cannot be read is unchecked, not fine. */
async function staleness(api, request, saved, progress, keepGenerated, cancelled) {
  api = reviewReads(api);
  const skip = rules(keepGenerated);
  const say = progress || (() => {});
  /* A released request is history: its versions no longer change, and its pair is taken from its own versions only, so
     later work of other requests cannot move it. Nothing to check - and checking cost a read of every part's feed. */
  const head = (await api.query("SELECT trstatus FROM e070 WHERE trkorr = " + sqlText(request), 1)).values[0];
  if (head && (head.TRSTATUS === "R" || head.TRSTATUS === "N")) { return { changed: [], unchecked: [] }; }
  say("checking whether " + request + " changed since its review was saved: reading what it holds ...");
  const list = value => Array.isArray(value) ? value : [];
  // A review built for chosen objects is checked for those: the rest was left out on purpose.
  const chosen = list(saved.VERTEX_BUILD && saved.VERTEX_BUILD.OBJECTS);
  const { numbers, open, parts, missing } = await requestParts(api, request, undefined, undefined, chosen.length ? chosen : undefined, skip.object);
  const key = (type, name) => String(type) + "|" + String(name);
  const held = new Map(list(saved.OBJ_STATS).map(s => [key(s.OBJTYPE, s.OBJ_NAME), s]));
  const changed = [], unchecked = missing.map(m => ({ name: m.name, reason: m.reason }));
  for (const [at, p] of parts.entries()) {
    const name = labelOf(p), stats = held.get(key(p.ptype, p.part));
    // The window answers one request at a time: a check the page left must not hold up what it asks next.
    if (cancelled && cancelled()) { throw new Error("The check was cancelled."); }
    say("checking whether " + request + " changed since its review was saved: " + (at + 1) + " of " + parts.length + ", " + name + " ...");
    held.delete(key(p.ptype, p.part));
    if (skip.object(p)) { continue; }
    try {
      /* A dictionary object ADT keeps no versions of (DTEL, DOMA, TABL) is checked by VRSD, which the data preview
         reads: the pair is chosen from its version directory by the same rule, and compared with the review's. Its
         text cannot be read here, so an active state is judged by the day VRSD says it was last activated. */
      if (Object.values(DDIC_PART).includes(p.ptype)) {
        const rows = (await api.query("SELECT versno, korrnum, author, datum FROM vrsd WHERE objtype = " + sqlText(p.ptype)
          + " AND objname = " + sqlText(p.part), 1000)).values;
        // Never versioned: the object exists only as its active state, which the request created - AVE's 99998 : 0.
        const feed = rows.map(r => ({ id: String(r.VERSNO), transport: String(r.KORRNUM || ""), author: String(r.AUTHOR || "") }));
        const pair = rows.length ? pairOf(feed, numbers, open, await api.reviewCopies(feed)) : { fresh: { id: "00000", transport: request }, old: null };
        // Not in the saved review: AVE found nothing to review in it, and nothing here can say otherwise.
        if (!stats) { continue; }
        if (!pair) { changed.push({ name, reason: noPair(open) }); continue; }
        const now = versnos(pair);
        if (Number(stats.VERSNO_NEW) !== Number(now.fresh) || Number(stats.VERSNO_OLD) !== Number(now.old)) {
          changed.push({ name, reason: "versions " + stats.VERSNO_OLD + " : " + stats.VERSNO_NEW + " in the review, " + now.old + " : " + now.fresh + " now" });
          continue;
        }
        const active = rows.find(r => String(r.VERSNO) === "00000");
        if (now.fresh === "99998" && active && String(active.DATUM).replace(/-/g, "") > String(saved.LAST_SAVED_AT || "").slice(0, 8)) {
          changed.push({ name, reason: "activated again after the review was saved" });
        }
        continue;
      }
      const where = await versions.partOf(api, p.type, p.object, p.part, p.ptype);
      if (!where) { continue; }
      const history = await versions.historyOf(api, p.ptype, p.part, where);
      const feed = history.feed;
      const copies = await api.reviewCopies(feed);
      const pair = pairOf(feed, numbers, open, copies);
      if (!pair) { throw new Error(noPair(open)); }
      if (await olderThanHistory(api, p, feed, pair, numbers) && !pair.old) { continue; }
      if (skip.pair(pair)) { continue; }
      const now = versnos(pair);
      const textOf = history.textOf || async function (entry) {
        if (!entry) { return []; }
        const text = await api.reviewText(entry, where.cut);
        return (where.cut ? where.cut(text) : versions.lines(text)) || [];
      };
      if (!stats) {
        let [oldLines, newLines] = await Promise.all([textOf(pair.old), textOf(pair.fresh)]);
        const others = releasedBetween(feed, pair, numbers, copies);
        if (others.length) { oldLines = await ownBase(api, feed, pair, numbers, others, textOf, oldLines, newLines); }
        if (skip.text(p, pair, oldLines, newLines)) { continue; }
        const ops = skip.ops(await versions.diff(oldLines, newLines, "indentation", api));
        if (ops.some(o => o.op !== "=")) { changed.push({ name, reason: "changed by the request, not in the review" }); }
        continue;
      }
      if (Number(stats.VERSNO_NEW) !== Number(now.fresh) || Number(stats.VERSNO_OLD) !== Number(now.old)) {
        changed.push({ name, reason: "versions " + stats.VERSNO_OLD + " : " + stats.VERSNO_NEW + " in the review, " + now.old + " : " + now.fresh + " now" });
        continue;
      }
      if (now.fresh !== "99998") { continue; }
      const diff = list(saved.DIFF_DATA).find(d => d.KEY && key(d.KEY.OBJTYPE, d.KEY.OBJNAME) === key(p.ptype, p.part)
        && Number(d.KEY.VERSNO_N) === 99998 && !(d.RETROFIT === true || d.RETROFIT === "X"));
      if (!diff || !list(diff.DIFF).length) { unchecked.push({ name, reason: "the review keeps no text of its active state" }); continue; }
      const then = list(diff.DIFF).filter(l => l.OP !== "-").map(l => String(l.TEXT));
      const current = await textOf(pair.fresh);
      if (then.length !== current.length || then.some((line, i) => line !== String(current[i]))) {
        changed.push({ name, reason: "its active state changed" });
      }
    } catch (error) {
      unchecked.push({ name, reason: String(error && error.message || error) });
    }
  }
  held.forEach(s => changed.push({ name: s.OBJTYPE === "METH" && s.CLASS_NAME ? s.CLASS_NAME + "->" + s.OBJ_NAME : String(s.OBJ_NAME),
    reason: "no longer changed by the request" }));
  return { changed, unchecked };
}

module.exports = { soleHolder, wholeBlame, ownerResolver, carryUnread, methodOf, lastLog, build, pairOf, generated, generatedObject, stampLine, stripStamps, commentsOnly, emptySection, maintenanceGenerated, countChanges, staleness,
  // For the comparison with another system (review-compare.js).
  reviewReads, requestParts, rules, noPair, labelOf, exists };
