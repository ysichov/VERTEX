"use strict";

// The saved code review on the front end: what GET /sap/bc/adt/vertex/review/<request> (ZCL_VX_ADT_RES_REVIEW)
// answers, read from the ZAVE_REVIEW table through ADT's data preview. The table is the one AVE and VERTEX's ABAP
// share; its PAYLOAD is the review as /ui2/cl_json wrote it. Reviews can also be kept in files (vertex.review.storage),
// one payload per file. Writing - approving, declining, commenting, saving a review built from ADT - is WRITE below:
// the change is made here, as AVE makes it (review-state.js), and the whole payload is stored, in the table through
// VERTEX's ZCL_VX_ADT_RES_STORE (the data preview only reads) or in the file.
//
// The summary keeps AVE's order and grouping (ZCL_VX_REVIEW_REPORT); a part's blocks are located in the stored diff
// by AVE's own walk (ZCL_VX_REVIEW_HUNKS=>HUNK_RANGES with ZCL_VX_REVIEW_PREPARE=>UPDATE_STMT_OPEN), because the
// block keys are numbered by that walk and a different one would put verdicts on the wrong blocks.

const NAME = /^[A-Z0-9_/$]{1,20}$/;
const { quote: sqlText } = require("./selector-table");

// /ui2/cl_json writes a TIMESTAMPL as a number of 21 digits, more than a double holds; the page writes the stamp back
// to say which state it built on, so stamps are kept as the text they were written as.
function parsePayload(text) {
  const safe = String(text).replace(/("(?:[^"\\]|\\.)*")|(-?\d+\.\d+|-?\d{16,})/g, (all, string, number) => string || '"' + number + '"');
  return JSON.parse(safe);
}

const up = value => String(value == null ? "" : value);
const list = value => Array.isArray(value) ? value : [];

// ZCL_VX_REVIEW_REPORT: class parts under their class, other objects in sections by kind, objects with no changed
// line left out.
const TYPE_ORDER = { CLSD: 1, CPUB: 2, CPRO: 3, CPRI: 4, CINC: 5, CDEF: 6, METH: 7 };
const CLASS_PARTS = ["CLSD", "CPUB", "CPRO", "CPRI", "CINC", "CDEF"];
const catOrder = type => ({ TABD: 2, DOMD: 3, DTED: 3, DDLS: 4 })[type] || 1;
const catLabel = type => ({ TABD: "Tables / Structures", DOMD: "Domains / Data Elements", DTED: "Domains / Data Elements", DDLS: "CDS Views", FUNC: "Function Modules" })[type] || "Programs";
function reportObjects(stats) {
  const keyed = list(stats).map((s, idx) => {
    let className = up(s.CLASS_NAME).trim();
    if (!className && CLASS_PARTS.includes(up(s.OBJTYPE))) {
      const name = up(s.OBJ_NAME), eq = name.indexOf("=");
      className = eq >= 0 ? name.slice(0, eq) : name;
    }
    return { s: Object.assign({}, s, { CLASS_NAME: className }), className, cat: className ? 0 : catOrder(up(s.OBJTYPE)),
      type: TYPE_ORDER[up(s.OBJTYPE)] || 0, name: up(s.OBJ_NAME), idx };
  });
  keyed.sort((a, b) => a.className.localeCompare(b.className) || a.cat - b.cat || a.type - b.type || a.name.localeCompare(b.name) || a.idx - b.idx);
  return keyed.map(k => k.s).filter(s => Number(s.INS_COUNT) || Number(s.DEL_COUNT) || Number(s.MOD_COUNT));
}

const { hunkRanges, stmtOpen } = require("./review-hunks");

// Whether the system has the table, and REMOTE in it - AVE's has_review_table / has_remote_field.
async function hasTable(api) {
  const rows = (await api.query("SELECT fieldname FROM dd03l WHERE tabname = 'ZAVE_REVIEW' AND as4local = 'A'", 100)).values;
  return rows.some(r => r.FIELDNAME === "REMOTE") && rows.some(r => r.FIELDNAME === "PAYLOAD");
}

/* A dictionary object AVE reviewed keeps no line diff in the payload, only AVE's own html. Where VERTEX's ABAP is on the
   system, the pair the review was cut from is read again as text (ZCL_VX_ADT_RES_DDIC) and diffed, and the saved blocks -
   their verdicts and comments - are laid on it in order. Without it the body says what is missing. */
async function dictionaryDiff(api, body, part, ptype) {
  const versions = require("./versions-front");
  if (typeof api.ddicVersions !== "function" || !await api.ddicVersions()) { body.ddic_needs = versions.NEEDS_BACKEND; return; }
  const textOf = number => /^0*$/.test(number) ? [] : api.ddicVersion(ptype, part, number === "99998" ? "" : number);
  const ops = await versions.diff(await textOf(body.versno_old || ""), await textOf(body.versno_new || "99998"), false, api);
  body.ops = ops;
  body.added = ops.filter(o => o.op === "+").length;
  body.deleted = ops.filter(o => o.op === "-").length;
  const ranges = hunkRanges(ops);
  body.blocks.forEach((b, i) => {
    // AVE cut a dictionary object into its own blocks; the line diff's are laid on them in order, the last taking the rest.
    const range = ranges[i] && (i < body.blocks.length - 1 ? ranges[i]
      : { op_from: ranges[i].op_from, op_to: ranges[ranges.length - 1].op_to });
    if (range) { b.op_from = range.op_from; b.op_to = range.op_to; }
  });
  body.ddic = false;
}

// The numbers a change of the request may be marked with: its own, its tasks', and of a task its request's.
async function ownNumbers(api, trkorr) {
  const rows = (await api.query("SELECT trkorr, strkorr FROM e070 WHERE trkorr = " + sqlText(trkorr) + " OR strkorr = " + sqlText(trkorr), 1000)).values;
  return new Set([trkorr, ...rows.map(r => up(r.TRKORR)), ...rows.filter(r => up(r.TRKORR) === trkorr).map(r => up(r.STRKORR))].filter(Boolean));
}

// OWN: the request's numbers (ownNumbers), to tell the blocks other requests brought into it.
function partBody(payload, request, part, ptype, table, own) {
  const saved = Boolean(payload);
  let blocks = [], ops = [], old = "", fresh = "", added = 0, deleted = 0, ddic = false;
  if (saved) {
    list(payload.HUNKS).filter(h => up(h.OBJTYPE) === ptype && up(h.OBJ_NAME) === part).forEach(h => {
      old = up(h.VERSNO_OLD); fresh = up(h.VERSNO_NEW);
      blocks.push({ hunk_key: up(h.HUNK_KEY), hunk_no: Number(h.HUNK_NO), start_line: Number(h.START_LINE),
        change_count: Number(h.CHANGE_COUNT), change_kind: up(h.CHANGE_KIND), author: up(h.AUTHOR), author_name: up(h.AUTHOR_NAME),
        op_from: 0, op_to: 0, action: "", reviewer: "", reviewer_name: "", changed_at: "", note: "", messages: [] });
    });
    blocks.sort((a, b) => a.hunk_no - b.hunk_no);
    blocks.forEach(b => {
      list(payload.HUNK_ACTIONS).filter(a => up(a.HUNK_KEY) === b.hunk_key).forEach(a => {
        b.action = up(a.ACTION); b.reviewer = up(a.REVIEWER); b.reviewer_name = up(a.REVIEWER_NAME); b.changed_at = up(a.CHANGED_AT);
      });
      list(payload.USER_STATES).forEach(u => list(u.NOTES).filter(n => up(n.HUNK_KEY) === b.hunk_key).forEach(n => { b.note = up(n.NOTE); }));
      list(payload.THREADS).filter(t => up(t.HUNK_KEY) === b.hunk_key).forEach(t => list(t.MESSAGES).forEach(m => b.messages.push({
        author: up(m.AUTHOR), author_name: up(m.AUTHOR_NAME), created_at: up(m.CREATED_AT), is_decline: m.IS_DECLINE === true || m.IS_DECLINE === "X",
        text: up(m.TEXT) })));
    });
    // The stored diff of the pair the blocks were cut from; a comparison against another system is another row.
    let pick = null;
    for (const d of list(payload.DIFF_DATA)) {
      const key = d.KEY || {};
      if (up(key.OBJTYPE) !== ptype || up(key.OBJNAME) !== part || d.RETROFIT === true || d.RETROFIT === "X") { continue; }
      if (!pick) { pick = d; }
      if (up(key.VERSNO_O) === old && up(key.VERSNO_N) === fresh) { pick = d; break; }
    }
    if (pick) {
      if (!blocks.length) { old = up(pick.KEY.VERSNO_O); fresh = up(pick.KEY.VERSNO_N); }
      // Who wrote each changed line, when the review keeps a blame map (AVE's "Who is Blame"): an added line is looked
      // up in BLAME_MAP, a deleted one in BLAME_DELETED, by its text, as AVE looks them up.
      const whoOf = (map, text) => {
        const b = list(map).find(m => up(m.TEXT) === text);
        return b ? { author: up(b.AUTHOR), author_name: up(b.AUTHOR_NAME), date: up(b.DATUM), version: up(b.VERSNO_TEXT),
          request: up(b.TASK) || up(b.KORRNUM), ...(b.BY_COMMENT ? { by_comment: true } : {}), ...(b.BY_LAST_TASK ? { by_last_task: true } : {}) } : null;
      };
      const diff = list(pick.DIFF).map(l => {
        const op = up(l.OP), text = up(l.TEXT);
        const who = op === "+" ? whoOf(pick.BLAME_MAP, text) : op === "-" ? whoOf(pick.BLAME_DELETED, text) : null;
        return who ? { op, text, who } : { op, text };
      });
      ops = diff;
      added = diff.filter(l => l.op === "+").length;
      deleted = diff.filter(l => l.op === "-").length;
      // A dictionary object has no line diff, only AVE's own html, which VERTEX does not render.
      ddic = !diff.length && Boolean(pick.HTML);
      const ranges = hunkRanges(diff);
      blocks.forEach(b => {
        const range = ranges.find(r => r.start_line === b.start_line);
        if (range) { b.op_from = range.op_from; b.op_to = range.op_to; }
      });
      require("./review-authors").markOthers(diff, blocks, own);
      /* A block has one author: whoever wrote most of its lines. Blame finds a line by its text, so a line repeated across
         the source ("*}   INSERT") is everywhere the work of whoever wrote it last; inside a block the majority decides. */
      ranges.forEach(r => {
        const lines = diff.slice(r.op_from - 1, r.op_to).filter(l => l.who);
        // The one developer the block's change comments name takes its lines nothing else settles.
        const said = lines.filter(l => l.who.by_comment), one = new Set(said.map(l => l.who.author)).size === 1 ? said[0].who : null;
        if (one) { lines.forEach(l => { if (l.who.by_last_task) { l.who = one; } }); }
        const count = new Map();
        lines.forEach(l => count.set(l.who.author, (count.get(l.who.author) || 0) + 1));
        let top = null, most = 0;
        lines.forEach(l => { if (count.get(l.who.author) > most) { most = count.get(l.who.author); top = l.who; } });
        // A line whose own change comment names its developer keeps them.
        if (top) { lines.forEach(l => { if (!l.who.by_comment) { l.who = top; } }); }
      });
    }
  }
  return { request: request.toLowerCase(), part: part.toLowerCase(), part_type: ptype.toLowerCase(), table, saved, ddic,
    saved_at: saved ? up(payload.LAST_SAVED_AT) : "", versno_old: !old || /^0+$/.test(old) ? "" : old, versno_new: fresh || "",
    added, deleted, blocks, ops };
}

// The stored review's text and where it came from. IO is the host's storage (code-workbench reviewIo); without it only
// the table is read. Both places are read: a review can be kept in both, and the two copies can differ. FROM names the
// copy to show (table, file); without it, files first when files are what is written, the table first otherwise.
// Answers { pick, copies: { table, file } }; a copy asked for by name that is not there is an error, not the other one.
async function loadStored(api, trkorr, remote, io, table, from) {
  const fromTable = async () => {
    if (!table) { return null; }
    const row = (await api.query("SELECT payload FROM zave_review WHERE trkorr = " + sqlText(trkorr)
      + " AND remote = " + sqlText(remote || " "), 1)).values[0];
    return row && row.PAYLOAD ? { text: row.PAYLOAD, from: "table" } : null;
  };
  const fromFile = async () => {
    if (!io) { return null; }
    const text = await io.read(trkorr, remote);
    return text ? { text, from: "file", file: io.where(trkorr, remote) } : null;
  };
  const copies = { table: await fromTable(), file: await fromFile() };
  if (from === "table" || from === "file") {
    if (!copies[from]) { throw new Error("No copy of the review of " + trkorr + " is kept in the " + from + "."); }
    return { pick: copies[from], copies };
  }
  return { pick: io && io.mode === "file" ? copies.file || copies.table : copies.table || copies.file, copies };
}

// Who saved a copy and when, for the page to name both when there are two.
function copyInfo(copy) {
  if (!copy) { return null; }
  let saved = {};
  try { saved = parsePayload(copy.text); } catch (error) { return { saved_at: "", saved_by: "", file: copy.file || "", unreadable: true }; }
  return { saved_at: up(saved.LAST_SAVED_AT), saved_by: up(saved.LAST_SAVED_BY), file: copy.file || "" };
}

const storage = (io, stored) => io ? { mode: io.mode, wanted: io.wanted, can_store: io.canStore, can_delete: Boolean(io.remove), from: stored ? stored.from : "",
  file: stored && stored.file ? stored.file : "" } : null;

// What a build sends on after each part, when there is a progress line to send it on: the review so far.
const partialTo = (progress, trkorr) => progress ? payloadSoFar => progress(PARTIAL_MARK + JSON.stringify(Object.assign(
  { request: trkorr.toLowerCase(), live: true, partial: true, saved: true, table: true }, summarize(payloadSoFar)))) : undefined;

// The line of progress that carries a review built so far, as a summary.
const PARTIAL_MARK = "VERTEX-REVIEW-PARTIAL ";

/* The summary of a review - its objects, developers, reviewers and saves - from its payload; also what a review being
   built shows of the parts done so far. */
function summarize(payload) {
  const objects = [], reviewers = [], history = [], developers = [];
  if (payload) {
    // Looked up by object and by block: a build summarizes again after every part, and a large request has thousands of blocks.
    const grouped = (rows, keyOf) => { const found = new Map(); list(rows).forEach(row => { const key = keyOf(row); if (found.has(key)) { found.get(key).push(row); } else { found.set(key, [row]); } }); return found; };
    const objectKey = row => up(row.OBJTYPE) + "\n" + up(row.OBJ_NAME), actionKey = row => up(row.HUNK_KEY);
    const byObject = grouped(payload.HUNKS, objectKey), byHunk = grouped(payload.HUNK_ACTIONS, actionKey);
    const hunksOf = s => byObject.get(objectKey(s)) || [], actionsOf = h => byHunk.get(actionKey(h)) || [];
    reportObjects(payload.OBJ_STATS).forEach(s => {
      let approved = 0, declined = 0;
      hunksOf(s).forEach(h => {
        actionsOf(h).forEach(a => {
          if (up(a.ACTION) === "A") { approved++; } else if (up(a.ACTION) === "D") { declined++; }
        });
      });
      // Who wrote the object's blocks, and its blame breakdown's authors: a developer's own view lists it.
      /* Whose change it is: with a blame breakdown, those who wrote its changed rows, most rows first. The author of the
         new version is only who saved last - for a method cut from its class, whoever last saved any part of the class. */
      const rowsOf = a => (Number(a.INS_COUNT) || 0) + (Number(a.MOD_COUNT) || 0) + (Number(a.DEL_COUNT) || 0);
      const blamed = list(s.BT_AUTHORS).filter(a => up(a.AUTHOR) && up(a.AUTHOR) !== "SAP*" && rowsOf(a)).sort((a, b) => rowsOf(b) - rowsOf(a));
      const owners = blamed.length ? blamed : [s];
      const writers = [...new Set(hunksOf(s)
        .map(h => up(h.AUTHOR) || up(s.AUTHOR)).concat(list(s.BT_AUTHORS).map(a => up(a.AUTHOR)), blamed.length ? [] : [up(s.AUTHOR)]))];
      /* An interface's part is its section include, ZIF_X=====...IU, versioned as REPS: it is shown as the interface
         it is, among Interfaces, not as a program. */
      const intf = up(s.OBJTYPE) === "REPS" ? /^(.+?)=+IU$/.exec(up(s.OBJ_NAME).trim()) : null;
      objects.push({ authors: writers, objtype: up(s.OBJTYPE), obj_name: up(s.OBJ_NAME), class_name: up(s.CLASS_NAME),
        kind: intf ? "INTF" : up(s.OBJTYPE),
        group: up(s.CLASS_NAME) ? "" : intf ? "Interfaces" : catLabel(up(s.OBJTYPE)),
        display_name: intf ? intf[1] : up(s.DISPLAY_NAME), author: up(owners[0].AUTHOR),
        author_name: up(owners[0].AUTHOR_NAME), owners: owners.map(a => up(a.AUTHOR_NAME) || up(a.AUTHOR)).filter(Boolean), is_created: s.IS_CREATED === true || s.IS_CREATED === "X", hunks: Number(s.HUNK_COUNT),
        inserted: Number(s.INS_COUNT), deleted: Number(s.DEL_COUNT), modified: Number(s.MOD_COUNT), approved, declined,
        open: Number(s.HUNK_COUNT) - approved - declined });
    });
    /* Developers, as AVE counts them: from each object's blame breakdown (BT_AUTHORS) when the review has one - an
       object written by two developers is under both, each with their own rows and blocks - and from the object's
       author when it has none. A developer's blocks are the blocks whose author they are. SAP* is not a developer:
       lines and blocks credited to it are SAP's own code and are left out of the table. */
    const devs = new Map();
    const sink = { inserted: 0, modified: 0, deleted: 0, hunks: 0, approved: 0, declined: 0 };
    const dev = (author, name) => {
      if (author === "SAP*") { return sink; }
      if (!devs.has(author)) { devs.set(author, { author, author_name: name, inserted: 0, modified: 0, deleted: 0, hunks: 0, approved: 0, declined: 0 }); }
      const d = devs.get(author);
      if (!d.author_name && name) { d.author_name = name; }
      return d;
    };
    reportObjects(payload.OBJ_STATS).forEach(s => {
      const hunks = hunksOf(s);
      const verdict = h => (actionsOf(h)[0] || {}).ACTION;
      const authors = list(s.BT_AUTHORS);
      if (authors.length) {
        authors.forEach(a => { const d = dev(up(a.AUTHOR), up(a.AUTHOR_NAME));
          d.inserted += Number(a.INS_COUNT) || 0; d.modified += Number(a.MOD_COUNT) || 0; d.deleted += Number(a.DEL_COUNT) || 0; });
      } else {
        const d = dev(up(s.AUTHOR), up(s.AUTHOR_NAME));
        d.inserted += Number(s.INS_COUNT) || 0; d.modified += Number(s.MOD_COUNT) || 0; d.deleted += Number(s.DEL_COUNT) || 0;
      }
      hunks.forEach(h => {
        const d = dev(up(h.AUTHOR) || up(s.AUTHOR), up(h.AUTHOR_NAME));
        d.hunks++;
        const v = up(verdict(h));
        if (v === "A") { d.approved++; } else if (v === "D") { d.declined++; }
      });
    });
    devs.forEach(d => developers.push(d));
    /* Reviewers as AVE lists them: approved, declined and their total - a reviewer who only commented counts one - and
       only those with something to show. OBJECTS are the objects of the blocks they acted on, for their own view. */
    list(payload.USER_STATES).forEach(u => {
      const approved = list(u.APPROVED).length, declined = list(u.DECLINED).length, notes = list(u.NOTES).length;
      const total = approved + declined || (notes ? 1 : 0);
      if (!total) { return; }
      const keys = list(u.APPROVED).concat(list(u.DECLINED), list(u.NOTES)).map(k => up(k.HUNK_KEY)).filter(Boolean)
        .map(k => k.split("~").slice(0, 2).join("~"));
      reviewers.push({ reviewer: up(u.REVIEWER), reviewer_name: up(u.REVIEWER_NAME), approved, declined, total,
        objects: [...new Set(keys)] });
    });
    list(payload.HISTORY).forEach(h => history.push({ saved_at: up(h.SAVED_AT), saved_by: up(h.SAVED_BY), saved_by_name: up(h.SAVED_BY_NAME),
      approved: Number(h.APPROVED_COUNT), declined: Number(h.DECLINED_COUNT), notes: Number(h.NOTE_COUNT) }));
  }
  return { objects, reviewers, history, developers };
}

/* Which objects of the request's list a saved review holds: those it was built for, when they were chosen; else those
   its changed objects belong to - a class part to its class entry or its own, an interface's include to the interface,
   an include of a function group to the group. */
function heldEntries(payload, overview) {
  const chosen = list((payload.VERTEX_BUILD || {}).OBJECTS);
  if (chosen.length) { return new Set(chosen); }
  const held = new Set(), groups = overview.filter(o => o.type === "FUGR").map(o => up(o.name).toUpperCase());
  reportObjects(payload.OBJ_STATS).forEach(s => {
    const type = up(s.OBJTYPE).toUpperCase(), name = up(s.OBJ_NAME).trim().toUpperCase();
    held.add(type + "~" + name);
    if (up(s.CLASS_NAME)) { held.add("CLAS~" + up(s.CLASS_NAME).toUpperCase()); }
    const root = { TABD: "TABL", DOMD: "DOMA", DTED: "DTEL" }[type];
    if (root) { held.add(root + "~" + name); }
    if (type === "REPS") {
      held.add("PROG~" + name);
      const intf = /^(.+?)=+IU$/.exec(name);
      if (intf) { held.add("INTF~" + intf[1]); }
      groups.filter(g => name.startsWith("L" + g) || name === "SAPL" + g).forEach(g => held.add("FUGR~" + g));
    }
    if (type === "METH") { held.add("METH~" + name.slice(0, 30).trim() + "=>" + name.slice(30).trim()); }
  });
  return held;
}

// CANCELLED, when given, says the page has moved on; the check of a saved review stops at its next part.
const NO_FOLDER_WARNING = "No folder is set for code reviews (vertex.review.folder): a built review is not saved, and it has to be built again every time.";
// Whether this review is to be kept in files where no folder is set for them.
function noFolder(io) { return Boolean(io) && io.hasFolder === false && io.mode !== "table"; }

async function request(api, resource, progress, io, cancelled) {
  const url = new URL(resource, "https://sap.invalid"), params = url.searchParams;
  const match = /^\/sap\/bc\/adt\/vertex\/review\/([^/]+)$/.exec(url.pathname);
  if (!match) { return null; }
  const trkorr = decodeURIComponent(match[1]).toUpperCase();
  if (!NAME.test(trkorr)) { throw new Error(trkorr + " is not a transport request."); }
  const remote = String(params.get("remote") || "").toUpperCase();
  const part = String(params.get("part") || "").toUpperCase(), ptype = String(params.get("ptype") || "").toUpperCase();
  if (part && !ptype) { throw new Error("Reading the blocks of " + part + " needs its type in ptype."); }

  const table = await hasTable(api);
  const loaded = await loadStored(api, trkorr, remote, io, table, String(params.get("from") || ""));
  const stored = loaded.pick;
  const copies = { table: copyInfo(loaded.copies.table), file: copyInfo(loaded.copies.file) };
  // A payload that does not parse is no review, as /ui2/cl_json's failure is in ZCL_VX_REVIEW_STORE.
  let payload = null;
  if (stored) { try { payload = parsePayload(stored.text); } catch (error) { payload = null; } }
  // Nothing saved: the review is built from ADT, to look at - live, and not written anywhere.
  // Opening a review only reads it; it is built from ADT when the page asks (build=1).
  const keep = params.get("generated") === "1";
  const live = !payload && !remote && params.get("build") === "1";
  /* Each part done is sent on with the progress, as a summary of the review so far: the page draws it while the rest is
     read. A line that starts with PARTIAL_MARK carries it; any other line is what the build is doing. */
  const partial = progress && !part ? payloadSoFar => progress(PARTIAL_MARK + JSON.stringify(Object.assign(
    { request: trkorr.toLowerCase(), live: true, partial: true, saved: true, table }, summarize(payloadSoFar)))) : undefined;
  if (live) { payload = await require("./review-live").build(api, trkorr, progress, params.get("fresh") === "1", params.get("blame") === "1", keep, partial); }
  /* A saved review is checked against the request as it is now; the page offers to build it again when it is not.
     A check that fails says so - it is not taken for "up to date". It reads every part's versions, so it runs only when
     asked: check=1 adds it to the summary, check=only answers with it alone - the page shows the saved review at once
     and asks for the check beside it. */
  const check = params.get("check");
  let stale = null;
  if (payload && !live && !remote && !part && check) {
    try { stale = await require("./review-live").staleness(api, trkorr, payload, progress, keep, cancelled); }
    catch (error) { stale = { error: String(error && error.message || error) }; }
  }
  /* Nothing saved and nothing built: the request's overview stands under Build review, as AVE's report shows its objects
     before the review is prepared. */
  let overview = null;
  const scope = params.get("scope") === "1";
  if ((!payload || scope) && !remote && !part && !check) {
    const tasks = (await api.query("SELECT trkorr FROM e070 WHERE strkorr = " + sqlText(trkorr), 1000)).values.map(r => r.TRKORR);
    overview = await require("./versions-front").requestOverview(api, trkorr, tasks);
  }
  // Before a rebuild: the request's objects, those the saved review holds marked, and nothing of the versions read.
  if (scope && overview) {
    const held = payload ? heldEntries(payload, overview) : new Set();
    return { rebuild_scope: true, request: trkorr.toLowerCase(), overview: overview.map(o => Object.assign({}, o, { held: held.has(o.key) })),
      overview_kinds_error: overview.kinds_error || "" };
  }
  if (check === "only") { return { stale_check: true, request: trkorr.toLowerCase(), saved_at: payload ? up(payload.LAST_SAVED_AT) : "", stale }; }
  // What moving the request would overwrite in another system, read from it now. A failure is the comparison's, not the page's.
  const against = params.get("compare");
  if (against) {
    const answer = { system_compare: true, request: trkorr.toLowerCase(), system: against };
    try {
      if (!io || !io.otherSystem) { throw new Error("This host cannot read a second SAP system."); }
      if (progress) { progress("connecting to " + against + " ..."); }
      return Object.assign(answer, await require("./review-compare").compare(api, await io.otherSystem(against), trkorr, payload, progress, keep, cancelled));
    } catch (error) { return Object.assign(answer, { error: String(error && error.message || error) }); }
  }
  /* A whole class, as AVE's "Class:" link opens it: each of its parts in the review's order, with its own blocks - a
     section a part - so a verdict still goes to the part its block belongs to. */
  if (part && ptype === "CLASS") {
    const sections = [], own = await ownNumbers(api, trkorr);
    for (const s of reportObjects(payload ? payload.OBJ_STATS : []).filter(s => up(s.CLASS_NAME) === part)) {
      const body = partBody(payload, trkorr, up(s.OBJ_NAME), up(s.OBJTYPE), table, own);
      if (body.ddic) { await dictionaryDiff(api, body, up(s.OBJ_NAME), up(s.OBJTYPE)); }
      sections.push(Object.assign(body, { obj_name: up(s.OBJ_NAME), objtype: up(s.OBJTYPE), display_name: up(s.DISPLAY_NAME) }));
    }
    return { request: trkorr.toLowerCase(), class_name: part, sections, saved: Boolean(payload), live, table,
      saved_at: payload ? up(payload.LAST_SAVED_AT) : "", storage: storage(io, stored), copies };
  }
  if (part) {
    const body = partBody(payload, trkorr, part, ptype, table, await ownNumbers(api, trkorr));
    if (body.ddic) { await dictionaryDiff(api, body, part, ptype); }
    return Object.assign(body, { live, storage: storage(io, stored), copies });
  }

  if (params.has("person")) {
    if (!payload) throw new Error("No saved review is available for " + trkorr + ".");
    const selector = params.get("person"), role = selector.slice(0, 2), person = selector.slice(2);
    if (!["D:", "R:", "A:"].includes(role)) throw new Error("Unknown review person selector.");
    const summary = summarize(payload);
    const reviewer = summary.reviewers.find(r => r.reviewer === person);
    const objects = summary.objects.filter(o => role === "A:" || (role === "D:" ? o.authors.includes(person)
      : reviewer && reviewer.objects.includes(o.objtype + "~" + o.obj_name)));
    const reviewerState = list(payload.USER_STATES).find(s => up(s.REVIEWER) === person) || {};
    const reviewerKeys = new Set(list(reviewerState.APPROVED).concat(list(reviewerState.DECLINED), list(reviewerState.NOTES)).map(h => up(h.HUNK_KEY)));
    const parts = [], own = await ownNumbers(api, trkorr);
    for (const object of objects) {
      const body = partBody(payload, trkorr, object.obj_name, object.objtype, table, own);
      if (body.ddic) await dictionaryDiff(api, body, object.obj_name, object.objtype);
      body.blocks = body.blocks.filter(b => role === "A:" || (role === "D:" ? (b.author || object.author) === person
        : b.reviewer === person || b.messages.some(m => m.author === person) || reviewerKeys.has(b.hunk_key)));
      if (body.blocks.length) parts.push({ object, body });
    }
    return { person_view: true, request: trkorr.toLowerCase(), selector, saved_at: up(payload.LAST_SAVED_AT), parts };
  }
  if (params.get("context") === "1") {
    if (!payload) throw new Error("No saved review is available for " + trkorr + ".");
    if (params.get("saved_at") && params.get("saved_at") !== up(payload.LAST_SAVED_AT))
      throw new Error("The saved review changed since it was shown. Read it again before asking about it.");
    return { review_context: require("./review-chat-context").format(payload, summarize(payload)) };
  }
  return summaryAnswer(trkorr, remote, payload, live, table, io, stored, copies, stale, overview);
}

function summaryAnswer(trkorr, remote, payload, live, table, io, stored, copies, stale, overview) {
  const { objects, reviewers, history, developers } = summarize(payload);
  return { request: trkorr.toLowerCase(), remote: remote.toLowerCase(), table, saved: Boolean(payload), live,
    storage_warning: noFolder(io) ? NO_FOLDER_WARNING : "",
    can_build: !payload && !remote,
    saved_at: payload ? up(payload.LAST_SAVED_AT) : "", saved_by: payload ? up(payload.LAST_SAVED_BY) : "", objects, reviewers, history,
    developers,
    // Objects the request names that the system no longer has, found while building it from ADT.
    missing: payload ? list(payload.MISSING || (payload.VERTEX_BUILD || {}).MISSING) : [],
    // How many objects of the request the review was built for, when they were chosen; 0 for the whole request.
    chosen: payload ? list((payload.VERTEX_BUILD || {}).OBJECTS).length : 0,
    // AVE's Code Review diagnostics: the build's own when built now, else this session's last build of the request.
    build_log: payload && Array.isArray(payload.DIAG) ? payload.DIAG
      : payload && payload.VERTEX_BUILD ? list(payload.VERTEX_BUILD.LOG) : require("./review-live").lastLog(trkorr),
    // The other systems the review can be compared with.
    systems: io && io.otherSystems ? io.otherSystems() : [],
    storage: storage(io, stored), copies, stale, overview, overview_kinds_error: overview && overview.kinds_error || "" };
}

/* Deletes the saved review of a request, every copy of it: the row of ZAVE_REVIEW and the file. The host asks the user
   first (io.confirmRemove), told what goes with it. The table goes first and is refused when somebody saved the review
   meanwhile, so a refusal leaves the file too. READY is called once the user agreed, before anything is deleted. */
async function removeReview(api, trkorr, remote, io, table, ready) {
  if (!io || !io.remove || !io.confirmRemove) { throw new Error("This host cannot delete a saved review."); }
  const { copies } = await loadStored(api, trkorr, remote, io, table, "");
  if (!copies.table && !copies.file) { throw new Error("No review is saved for " + trkorr + "; there is nothing to delete."); }
  if (copies.table && !io.canStore) {
    throw new Error("The review of " + trkorr + " is in ZAVE_REVIEW, and VERTEX's ABAP is not on this system, so it cannot be deleted from there.");
  }
  const kept = ["table", "file"].filter(name => copies[name]).map(name => {
    let saved = {};
    try { saved = parsePayload(copies[name].text); } catch (error) { /* An unreadable copy can still be deleted. */ }
    return { from: name, file: copies[name].file || "", saved_at: up(saved.LAST_SAVED_AT), saved_by: up(saved.LAST_SAVED_BY),
      verdicts: list(saved.HUNK_ACTIONS).length, comments: list(saved.THREADS).reduce((n, t) => n + list(t.MESSAGES).length, 0) };
  });
  if (!await io.confirmRemove(trkorr, kept)) { return { request: trkorr, review_deleted: false }; }
  ready();
  if (copies.table) {
    const stamp = kept.find(copy => copy.from === "table").saved_at;
    try { await api.removeReview(trkorr, remote, stamp ? require("./review-state").plain(stamp) : ""); }
    catch (error) {
      // An ABAP half older than the delete takes the call for a save without a payload.
      if (/the body was empty/i.test(String(error && error.message || error))) {
        throw new Error("VERTEX's ABAP on this system is older and cannot delete a review. Pull src/ with abapGit and activate it (ZCL_VX_ADT_RES_STORE).");
      }
      throw error;
    }
  }
  if (copies.file) { await io.remove(trkorr, remote); }
  return { request: trkorr, review_deleted: true };
}

// A write to a review: a reviewer's action on one block - A approve, D decline, C comment, U take a verdict back - or
// S, saving the review built from ADT when none is stored, or R, replacing a saved review with one built from ADT
// again - its verdicts and comments go with the old blocks - or X, deleting the saved review. The body is the page's command: hunk_key, action, note and
// saved_at, the stamp the page read. The answer is what a read would answer now: the part, or the summary.
// PROGRESS, when given, hears what a save or a rebuild that builds the review is doing, and the review so far.
async function write(api, resource, body, io, progress, cancelled) {
  let committing = false;
  const checkStopped = () => { if (!committing && cancelled && cancelled()) throw new Error("Review build stopped; nothing was saved."); };
  // Stop before the next SAP/file operation, including before committing the built review.
  if (cancelled) api = new Proxy(api, { get(target, key) {
    const value = target[key];
    return typeof value === "function" ? async (...args) => {
      checkStopped();
      const result = await value.apply(target, args);
      checkStopped();
      return result;
    } : value;
  } });
  checkStopped();
  if (progress) progress("Preparing review: checking the saved copy and storage ...");
  const url = new URL(resource, "https://sap.invalid"), params = url.searchParams;
  const match = /^\/sap\/bc\/adt\/vertex\/review\/([^/]+)$/.exec(url.pathname);
  if (!match) { return null; }
  const trkorr = decodeURIComponent(match[1]).toUpperCase();
  if (!NAME.test(trkorr)) { throw new Error(trkorr + " is not a transport request."); }
  const remote = String(params.get("remote") || "").toUpperCase();
  const state = require("./review-state");
  let cmd;
  try { cmd = JSON.parse(String(body || "{}")); } catch (error) { throw new Error("The command for " + trkorr + " is not JSON."); }
  const action = up(cmd.action).toUpperCase(), key = up(cmd.hunk_key), note = up(cmd.note);
  if (!["A", "D", "C", "U", "S", "R", "X"].includes(action)) {
    throw new Error('"' + action + '" is not a reviewer action. A approves, D declines, C comments, U takes a verdict back, S saves, R rebuilds, X deletes.');
  }
  if (action !== "S" && action !== "R" && action !== "X" && !key) { throw new Error("A reviewer action has to name the block it is about."); }
  if ((action === "D" || action === "C") && !note) { throw new Error("A decline and a comment are the words that go with them."); }

  const table = await hasTable(api);
  if (action === "X") {
    const answer = await removeReview(api, trkorr, remote, io, table, () => { checkStopped(); committing = true; });
    if (answer.review_deleted && progress) { progress("VERTEX-REVIEW-SAVING"); }
    return answer;
  }
  const from = String(params.get("from") || "");
  const stored = (await loadStored(api, trkorr, remote, io, table, from)).pick;
  // A host may know the user at once (VS Code) or ask its project for it (Eclipse).
  const user = String(await api.user()).toUpperCase();
  const nameRow = (await api.query("SELECT a~name_text FROM usr21 AS u INNER JOIN adrp AS a ON a~persnumber = u~persnumber"
    + " WHERE u~bname = " + sqlText(user), 1)).values[0];
  const who = { user, name: nameRow ? up(nameRow.NAME_TEXT) : user };

  let existing, current, built, entries;
  if (action === "S") {
    if (stored) { throw new Error("A review of " + trkorr + " is already saved (" + stored.from + "). Read it again."); }
    if (remote) { throw new Error("A review against another system is built by AVE; only the plain review is built from ADT."); }
    existing = {};
    // OBJECTS: the entries of the request's list ticked before the first build; without it, all of them.
    if (Array.isArray(cmd.objects)) {
      entries = [...new Set(cmd.objects.map(String))];
      if (!entries.length) { throw new Error("Select at least one object to build."); }
    }
    built = await require("./review-live").build(api, trkorr, progress, false, params.get("blame") === "1",
      params.get("generated") === "1", partialTo(progress, trkorr), undefined, entries);
    current = state.applySaved(built, who.user);
  } else if (action === "R") {
    if (!stored) { throw new Error("No review is saved for " + trkorr + "; there is nothing to rebuild."); }
    if (remote) { throw new Error("A review against another system is built by AVE; only the plain review is built from ADT."); }
    const old = state.parseForWrite(stored.text);
    if (cmd.saved_at && state.plain(cmd.saved_at) !== state.plain(old.LAST_SAVED_AT)) {
      throw new Error(up(old.LAST_SAVED_BY) + " saved this review while the page was open. Read it again, then rebuild.");
    }
    // Only the record of earlier saves is kept; the stamp the store compares against is the old one.
    existing = { HISTORY: old.HISTORY, LAST_SAVED_AT: old.LAST_SAVED_AT };
    const live = require("./review-live");
    const selectedKeys = Array.isArray(cmd.objects) ? cmd.objects.map(k => {
      const bits = String(k).split("~");
      return bits[0].toUpperCase() + "~" + bits.slice(1).join("~").trim().toUpperCase();
    }) : null;
    if (selectedKeys && !selectedKeys.length) { throw new Error("Select at least one object to rebuild."); }
    // ENTRIES: the review becomes the one of these objects of the request; without it, of all of them.
    if (Array.isArray(cmd.entries)) {
      entries = [...new Set(cmd.entries.map(String))];
      if (!entries.length) { throw new Error("Select at least one object to rebuild."); }
    }
    // Recomputing some objects keeps what the review was built for; a whole rebuild takes the whole request.
    const chosen = selectedKeys ? list((old.VERTEX_BUILD || {}).OBJECTS) : [];
    if (chosen.length) { entries = chosen; }
    built = await live.build(api, trkorr, progress, true, params.get("blame") === "1",
      params.get("generated") === "1", partialTo(progress, trkorr), selectedKeys, entries);
    if (selectedKeys) {
      const selected = new Set(selectedKeys);
      const objectKey = item => up(item.OBJTYPE).toUpperCase() + "~" + up(item.OBJ_NAME).trim().toUpperCase();
      const chosenHunk = item => selected.has(objectKey(item));
      const keepHunk = item => !chosenHunk(item);
      // A hunk key is the object's type, its name - which may hold a ~ - and the block's number.
      const keepState = states => list(states).filter(k => { const parts = up(k.HUNK_KEY).split("~"); return keepHunk({ OBJTYPE: parts[0], OBJ_NAME: parts.slice(1, -1).join("~") }); });
      const oldStates = list(old.USER_STATES).map(u => Object.assign({}, u, {
        APPROVED: keepState(u.APPROVED),
        DECLINED: keepState(u.DECLINED),
        NOTES: keepState(u.NOTES)
      }));
      const keepDiff = d => keepHunk({ OBJTYPE: d.KEY && d.KEY.OBJTYPE, OBJ_NAME: d.KEY && d.KEY.OBJNAME });
      const merged = Object.assign({}, old, built, {
        OBJ_STATS: list(old.OBJ_STATS).filter(keepHunk).concat(list(built.OBJ_STATS)),
        HUNKS: list(old.HUNKS).filter(keepHunk).concat(list(built.HUNKS)),
        DIFF_DATA: list(old.DIFF_DATA).filter(keepDiff).concat(list(built.DIFF_DATA)),
        HUNK_ACTIONS: list(old.HUNK_ACTIONS).filter(a => {
          const bits = up(a.HUNK_KEY).split("~");
          return keepHunk({ OBJTYPE: bits[0], OBJ_NAME: bits.slice(1, -1).join("~") });
        }).concat(list(built.HUNK_ACTIONS)),
        THREADS: list(old.THREADS).filter(t => keepHunk(t)).concat(list(built.THREADS)),
        USER_STATES: oldStates.concat(list(built.USER_STATES)),
        HISTORY: list(old.HISTORY)
      });
      built = merged;
    }
    current = state.applySaved(live.carryUnread(built, old), who.user);
  } else {
    if (!stored) { throw new Error("No review is saved for " + trkorr + ". Save the review built from ADT first."); }
    existing = state.parseForWrite(stored.text);
    // A review is written by more than one person, and a save writes the whole payload: a state that moved since the
    // page read it is refused, loudly - there is no merge here.
    if (cmd.saved_at && state.plain(cmd.saved_at) !== state.plain(existing.LAST_SAVED_AT)) {
      throw new Error(up(existing.LAST_SAVED_BY) + " saved this review while the page was open. Read it again, then write.");
    }
    current = state.applySaved(existing, who.user);
    const hunk = current.hunks.find(h => up(h.HUNK_KEY) === key);
    if (!hunk) { throw new Error(key + " is not a block of this review."); }
    state.applyAction(current, key, action, hunk, note, who);
  }
  const next = state.buildSave(existing, trkorr, current, who);
  // AVE ignores this optional diagnostic field; retaining it keeps unread parts visible after saving/reopening.
  if (built) next.VERTEX_BUILD = { MISSING: list(built.MISSING), LOG: list(built.DIAG), ...(entries ? { OBJECTS: entries } : {}) };
  const text = state.stringify(next);
  const expect = stored ? state.plain(existing.LAST_SAVED_AT) : "";

  /* A copy is written back where it was read from. A copy read from the table on a system VERTEX cannot write it on
     goes to a file - the page said so before the write. A new review (S) goes where the storage setting says. The
     table, when it is to be written and cannot be, fails the write rather than landing elsewhere. */
  const target = stored ? stored.from : "";
  const toTable = target ? target === "table" && (!io || io.canStore) : !io || io.mode !== "file";
  const toFile = Boolean(io) && (target ? target === "file" || !toTable || io.mode === "both" : io.mode !== "table");
  checkStopped();
  committing = true;
  if (progress) progress("VERTEX-REVIEW-SAVING");
  if (toTable) {
    if (!table) { throw new Error("This system has no ZAVE_REVIEW table with REMOTE and PAYLOAD; the review cannot be saved there."); }
    await api.storeReview(trkorr, remote, target === "table" || !target ? expect : "", text);
  }
  // Without a folder the built review is shown, not saved: the page warned before the build.
  if (toFile && noFolder(io)) {
    if (!toTable) { return summaryAnswer(trkorr, remote, next, true, table, io, null, {}, null, null); }
  } else if (toFile) { await io.write(trkorr, remote, text); }

  const part = up(params.get("part")), ptype = up(params.get("ptype"));
  const again = "/sap/bc/adt/vertex/review/" + encodeURIComponent(trkorr) + "?remote=" + encodeURIComponent(remote)
    + (part ? "&part=" + encodeURIComponent(part) + "&ptype=" + encodeURIComponent(ptype) : "")
    + (params.get("blame") === "1" ? "&blame=1" : "") + (from ? "&from=" + encodeURIComponent(from) : "");
  return request(api, again, undefined, io);
}

module.exports = { reviewScope: heldEntries, PARTIAL_MARK, summarize, request, write, hunkRanges, reportObjects, parsePayload, stmtOpen };
