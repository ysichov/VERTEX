"use strict";

/* Blame of selected lines in the editor: which version of the object each line came in with, who wrote it and under which
   transport. The walk goes from the text in the editor back through the versions and ends as soon as every
   selected line has its version, so a recent change costs two versions and not the whole history. Lines are followed
   by their place, through the line diff of each pair of versions: two equal lines (ENDIF.) are never mixed up.
   The Blame of a transport review is another one (review-live.js) and knows the request's own versions only. */
const versions = require("./versions-front");
const { inLists, quote } = require("./selector-table");
const { ownerResolver } = require("./review-live");

/* The history that holds the selection. A selection inside one method takes the method's own history where VERTEX's
   ABAP reads it; anything else, the include's. FIRST is the line of the editor the history's text starts at. */
async function historyFor(api, data, source, from, to) {
  const name = String(data.object_name).toUpperCase(), include = data.include || "main";
  if (data.object_type === "CLAS" && include === "main") {
    const method = versions.classLayout(source).methods.find(m => from >= m.from && to <= m.to);
    if (method) {
      const part = versions.padded(name, " ") + method.name;
      const where = await versions.partOf(api, "CLAS", name, part, "METH");
      const history = await versions.historyOf(api, "METH", part, where);
      const text = versions.lines(source).slice(method.from, method.to + 1);
      return { history, where, first: method.from, text, method: part, stamp: history.method ? { type: "METH", name: part } : null };
    }
  }
  const where = { url: data.object_url, include: data.object_type === "CLAS" ? include : "", cut: null };
  return { history: { feed: await api.revisions(where.url, where.include || undefined), textOf: null }, where, first: 0,
    text: versions.lines(source), method: "", stamp: null };
}

const number = entry => entry.id === "00000" ? 99999 : Number(entry.id);

/* Follows LINES (indexes into TEXT) back through FEED, newest first. Answers one item per line: { line, entry, before } -
   the version it came in with and the one below it. entry null: the line is not in SAP's newest version; oldest true: it
   stands in the oldest version kept, so it may be older still. */
async function follow(text, lines, feed, textOf, step = () => {}) {
  const found = new Map();
  let open = lines.map(line => ({ line, at: line })), newer = null, current = text;
  for (const [index, entry] of feed.entries()) {
    if (!open.length) { break; }
    step(index + 1, feed.length, open.length);
    // Null: the method was not there yet.
    const older = await textOf(entry) || [];
    const kept = new Map();
    let a = 0, b = 0;
    for (const { op } of await versions.diff(older, current, "indentation")) {
      if (op === "=") { kept.set(b++, a++); } else if (op === "-") { a++; } else { b++; }
    }
    const still = [];
    for (const item of open) {
      if (kept.has(item.at)) { still.push({ line: item.line, at: kept.get(item.at) }); }
      else { found.set(item.line, { line: item.line, entry: newer, before: entry }); }
    }
    open = still; newer = entry; current = older;
  }
  for (const item of open) { found.set(item.line, { line: item.line, entry: newer, before: null, oldest: true }); }
  return lines.map(line => found.get(line));
}

/* The versions that hold the selection, newest first, those of transports of copies among them (COPIES names their
   requests), and the text of each. */
async function versionsOf(api, data, source, from, to) {
  const found = await historyFor(api, data, source, from, to), { history, where } = found;
  const feed = history.feed.slice().sort((a, b) => number(b) - number(a));
  if (!feed.length) { throw new Error("SAP keeps no versions of " + data.object_name + "."); }
  const requests = [...new Set(feed.map(e => e.transport).filter(Boolean))];
  const copies = new Set(requests.length ? (await inLists(api, "SELECT trkorr FROM e070 WHERE trfunction = 'T' AND trkorr", requests, 1000)).map(r => r.TRKORR) : []);
  return { ...found, feed, copies, textOf: async entry => {
    if (history.textOf) { return history.textOf(entry); }
    const whole = await versions.sourceAt(api, entry.uri);
    return where.cut ? where.cut(whole) : versions.lines(whole);
  } };
}

// The descriptions of requests and the full names of users.
async function describe(api, requests, users) {
  const texts = new Map(), names = new Map();
  if (requests.length) {
    // A description may stand in several languages: English first, else the one there is.
    for (const row of await inLists(api, "SELECT trkorr, langu, as4text FROM e07t WHERE trkorr", requests, 1000)) {
      if (!texts.has(row.TRKORR) || row.LANGU === "E" || row.LANGU === "EN") { texts.set(row.TRKORR, String(row.AS4TEXT || "").trim()); }
    }
  }
  if (users.length) {
    for (const row of await inLists(api, "SELECT u~bname, a~name_text FROM usr21 AS u INNER JOIN adrp AS a ON a~persnumber = u~persnumber WHERE u~bname", users, 1000)) {
      names.set(row.BNAME, row.NAME_TEXT);
    }
  }
  return { texts, names };
}

/* FROM and TO are lines of the editor, counted from 0. Answers { rows, notice, sourceOf }: a row per line with version,
   users, date, time, request and its description; sourceOf gives a version's text for a comparison. */
async function blame(api, data, source, from, to, step = () => {}) {
  const { history, first, text, method, stamp, feed: all, copies, textOf } = await versionsOf(api, data, source, from, to);
  // A transport of copies carries a state of another request: its lines are named by that request's version, as in Versions.
  const feed = all.filter(e => !copies.has(e.transport));
  if (!feed.length) { throw new Error("SAP keeps no versions of " + data.object_name + "."); }
  const chosen = [];
  for (let line = from; line <= to; line++) { if (line - first < text.length) { chosen.push(line - first); } }
  const items = await follow(text, chosen, feed, textOf, step);

  const ownerOf = ownerResolver(api, String(data.object_name).toUpperCase(), method, stamp);
  const details = new Map();
  for (const { entry, before } of items) {
    if (!entry || details.has(entry)) { continue; }
    let users = [await ownerOf(entry)];
    // One version may bring the released tasks of several developers: each may have written the line.
    const handed = before ? [...new Set((await ownerOf.handedOver(before, entry)).map(c => c.user))] : [];
    if (handed.length > 1) { users = handed; }
    details.set(entry, { version: entry.id === "00000" ? "active" : entry.id, users: users.filter(Boolean), time: entry.time, request: entry.transport || "" });
  }
  const used = [...new Set([...details.values()].map(d => d.request).filter(Boolean))];
  const people = [...new Set([...details.values()].flatMap(d => d.users))];
  const { texts, names } = await describe(api, used, people);
  const rows = items.map(({ line, entry, before, oldest }) => entry
    ? { line: line + first, entry, before, oldest: !!oldest, ...details.get(entry), description: texts.get(entry.transport) || "",
      names: details.get(entry).users.map(user => names.get(user) || "") }
    : { line: line + first, entry: null, before, oldest: false });
  return { rows, notice: history.notice || "", sourceOf: async entry => (await textOf(entry) || []).join("\n") };
}

// The version's day in the reader's zone, YYYY-MM-DD, and the time.
function when(iso) {
  const at = new Date(iso);
  if (isNaN(at)) { return { date: "", time: "" }; }
  const two = n => String(n).padStart(2, "0");
  return { date: at.getFullYear() + "-" + two(at.getMonth() + 1) + "-" + two(at.getDate()), time: two(at.getHours()) + ":" + two(at.getMinutes()) };
}

// The text beside a line: author, date, transport, its description.
function label(row) {
  if (!row.entry) { return "Not in an active version yet"; }
  const text = [row.users.join(" / "), when(row.time).date, row.request, row.description].filter(Boolean).join(" · ");
  return row.oldest ? text + " (oldest version kept, may be older)" : text;
}

module.exports = { blame, follow, label, when, versionsOf, describe };
