"use strict";

// JSON-facing repository operations. No VS Code, model, MCP or credentials here.
const { createHash, randomUUID } = require("crypto");
const TYPES = Object.freeze({ PROG: "PROG/P", INCL: "PROG/I", CLAS: "CLAS/OC", FUNC: "FUGR/FF", INTF: "INTF/OI" });
const PACKAGE_TYPE = "DEVC/K";
const MAX_ANALYSED_LINES = 50000;
const ANALYSIS_BUDGET_MS = 20000;
const DOCU_RADIUS = 400;
const INCLUDES =["main", "definitions", "implementations", "macros", "testclasses"];
// ADT may trim blank lines at the end of a source unit after PUT. Those lines
// do not change ABAP code and must not make a successful write look divergent.
const revision = source => createHash("sha256").update(source.replace(/\r\n/g, "\n").replace(/[ \t\n]+$/, "")).digest("hex");

function name(value, label = "object_name") {
  if (typeof value !== "string" || !/^[A-Z0-9_/$]+$/i.test(value) || value.length > 40) {
    throw new Error("Invalid " + label + ". Use an exact SAP technical name.");
  }
  return value.toUpperCase();
}
function type(value) {
  if (!Object.hasOwn(TYPES, value)) { throw new Error("Supported object_type values: PROG, INCL, CLAS, FUNC, INTF."); }
  return value;
}
function sourceText(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Source must be non-empty.");
  }
  return value;
}
function adtPath(value, base = "/sap/bc/adt/") {
  if (typeof value !== "string" || !value || /[\\<>"\s]/.test(value)) {
    throw new Error("SAP returned an invalid ADT source URI.");
  }
  const url = new URL(value, "https://sap.invalid" + base.replace(/\/$/, "") + "/");
  if (url.origin !== "https://sap.invalid" || !url.pathname.startsWith("/sap/bc/adt/")) {
    throw new Error("SAP returned an ADT URI outside the connected system.");
  }
  if (url.search) { throw new Error("Unexpected query in ADT object URI."); }
  return url.pathname;
}
function sourcePath(structure, objectUrl, include = "main") {
  if (!INCLUDES.includes(include)) { throw new Error("Unknown class include."); }
  const part = (structure.includes || []).find(i => i["class:includeType"] === include);
  const raw = part && part["abapsource:sourceUri"]
    || (include === "main" && structure.metaData["abapsource:sourceUri"]);
  if (!raw) { throw new Error("SAP did not expose source for include " + include + "."); }
  return adtPath(raw, objectUrl);
}
function row(item) {
  return {
    object_name: item["adtcore:name"],
    // Some ADT backends expose a function module as its generated include
    // (`FUGR/I`) rather than the usual module reference (`FUGR/FF`).
    object_type: item["adtcore:type"] === PACKAGE_TYPE ? "DEVC" : Object.keys(TYPES).find(key => TYPES[key] === item["adtcore:type"])
      || (/^FUGR\//.test(String(item["adtcore:type"])) ? "FUNC" : undefined),
    description: item["adtcore:description"] || "",
    package: item["adtcore:packageName"] || "",
    object_url: adtPath(item["adtcore:uri"])
  };
}
// ADT's data preview refuses a statement with a line of more than 255 characters, and cuts a long single line into
// source lines itself, through a literal if it has to. So the statement goes in lines of at most 200, broken at
// blanks outside literals.
function dataPreviewLines(sql, width = 200) {
  const words = String(sql).match(/(?:'(?:[^']|'')*'|`(?:[^`]|``)*`|[^\s'`])+/g) || [];
  const lines = [];
  for (const word of words) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + 1 + word.length <= width) { lines[last] += " " + word; } else { lines.push(word); }
  }
  return lines.join("\r\n");
}
// RFC: present on an RFC (SNC) system only - { maxLines() } from vertex.rfc.maxAnalysedLines, 0 for no limit.
function createRepository({ client, systemId, emit = () => {}, rfc = null }) {
  const drafts = new Map();
  let applying = false;
  let executing = false;
  async function search(args) {
    const asked = args.query;
    if (typeof asked !== "string" || !/^[A-Z0-9_/$*+]+$/i.test(asked) || asked.length > 80) {
      throw new Error("Use a SAP name or name pattern (* and + wildcards).");
    }
    const max = args.limit === undefined ? 50 : args.limit;
    if (!Number.isInteger(max) || max < 1 || max > 200) { throw new Error("limit must be 1..200."); }
    const types = args.object_type ? [args.object_type === "DEVC" ? "DEVC" : type(args.object_type)]
      : Object.keys(TYPES).concat("DEVC");
    const all = [];
    // A stateful SAP client is never shared by parallel requests.
    for (const key of types) {
      const adtType = key === "DEVC" ? PACKAGE_TYPE : TYPES[key];
      const matches = await client.searchObject(asked.toUpperCase(), adtType, max + 1);
      all.push(...matches.filter(x => x["adtcore:type"] === adtType).map(row));
      if (key === "FUNC" && !matches.some(x => x["adtcore:type"] === TYPES.FUNC)) {
        // Some ADT systems index function modules under another FUGR type.
        // Use the same unfiltered fallback as resolve() before reporting none.
        const fallback = await client.searchObject(asked.toUpperCase(), undefined, max + 1);
        all.push(...fallback.filter(x => /^FUGR\//.test(String(x["adtcore:type"]))
          && /\/fmodules\//.test(String(x["adtcore:uri"]))).map(row));
      }
    }
    // An exact name is looked up in TADIR too, where every repository object is, whatever ADT's search covers: a table
    // (ZTEST_MOVE) is found there, and opens in its own window rather than a program whose name only starts the same.
    // A pattern too (ZTEST_MOV*): a table that matches it is listed beside the program, not left out so the program opens alone.
    if (!args.object_type) {
      const seen = new Set(all.map(item => String(item.object_name).toUpperCase()));
      const wanted = asked.toUpperCase().replace(/'/g, "''");
      const where = /[*+]/.test(wanted) ? "LIKE '" + wanted.replace(/[%_]/g, "#$&").replace(/\*/g, "%").replace(/\+/g, "_") + "' ESCAPE '#'" : "= '" + wanted + "'";
      const rows = (await query("SELECT object, obj_name, devclass, delflag FROM tadir WHERE pgmid = 'R3TR' AND obj_name " + where
        + " AND object IN ('TABL', 'PROG', 'CLAS', 'INTF', 'DEVC', 'FUGR', 'DDLS')", max + 1)).values;
      for (const raw of rows) {
        const found = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.toUpperCase(), String(value).trim()]));
        // A deleted CDS view keeps its TADIR entry but has no source to open.
        if (found.OBJECT === "DDLS" && found.DELFLAG === "X") continue;
        if (found.OBJECT !== "FUGR" && seen.has(found.OBJ_NAME.toUpperCase())) continue;
        all.unshift({ object_name: found.OBJ_NAME, object_type: found.OBJECT, description: "", package: found.DEVCLASS || "" });
      }
    }
    return { system: systemId, objects: all.slice(0, max), truncated: all.length > max };
  }
  async function resolve(args) {
    const kind = type(args.object_type), objectName = name(args.object_name);
    const found = await client.searchObject(objectName, TYPES[kind], 200);
    let exact = found.filter(x => x["adtcore:type"] === TYPES[kind]
      && String(x["adtcore:name"]).toUpperCase() === objectName);
    // Function modules are indexed differently across ADT releases. A
    // type-filtered quick search can omit a standard FM, while an unfiltered
    // exact search returns its FUGR reference. Keep both the exact-name and
    // FUGR-family checks; this is not a fuzzy fallback.
    if (kind === "FUNC" && !exact.length) {
      const fallback = await client.searchObject(objectName, undefined, 200);
      exact = fallback.filter(x => /^FUGR\//.test(String(x["adtcore:type"]))
        && String(x["adtcore:name"]).toUpperCase() === objectName);
    }
    // An include of a function group is indexed as FUGR/I, under its group's address - not as PROG/I. Its
    // module's own include (LZFGU01) is listed there too, but under the module's address: only a real include counts.
    if (kind === "INCL" && !exact.length) {
      exact = (await client.searchObject(objectName, "FUGR/I", 200)).filter(x => x["adtcore:type"] === "FUGR/I"
        && String(x["adtcore:name"]).toUpperCase() === objectName && /\/includes\//.test(String(x["adtcore:uri"])));
      if (exact.length === 1) return { ...row(exact[0]), object_type: "INCL" };
    }
    if (exact.length !== 1) { throw new Error(kind + " " + objectName + (exact.length ? " is ambiguous." : " was not found.")); }
    return row(exact[0]);
  }
  async function read(args) {
    const object = await resolve(args);
    const structure = await client.objectStructure(object.object_url, "active");
    const include = args.include || "main";
    if (object.object_type !== "CLAS" && include !== "main") { throw new Error("Includes apply only to classes."); }
    const source_url = sourcePath(structure, object.object_url, include);
    const active = await client.getObjectSource(source_url, { version: "active" });
    const source = await client.getObjectSource(source_url, { version: "workingArea" });
    return { ...object, system: systemId, include, source_url, source,
      revision: revision(source), active_revision: revision(active),
      includes: (structure.includes || []).map(i => i["class:includeType"]) };
  }
  // One analysis owns its metadata and source cache. Unlike the editing read,
  // it needs one source version and never reads every class include up front.
  function analysisReader() {
    const objects = new Map(), sources = new Map();
    return async args => {
      const objectName = name(args.object_name), objectType = type(args.object_type);
      const key = objectType + ':' + objectName;
      if (!objects.has(key)) {
        const object = await resolve({ object_name: objectName, object_type: objectType });
        const structure = await client.objectStructure(object.object_url, 'active');
        objects.set(key, { object, structure });
      }
      const { object, structure } = objects.get(key), include = args.include || 'main';
      if (objectType !== 'CLAS' && include !== 'main') throw new Error('Includes apply only to classes.');
      const source_url = sourcePath(structure, object.object_url, include);
      if (!sources.has(source_url)) sources.set(source_url, await client.getObjectSource(source_url, { version: 'active' }));
      return { ...object, include, source_url, source: sources.get(source_url),
        includes: (structure.includes || []).map(i => i['class:includeType']) };
    };
  }
  function remember(data) {
    if (drafts.size >= 100) { throw new Error("Too many pending changes. Discard or apply a draft first."); }
    const change_id = randomUUID();
    const draft = { ...data, change_id, system: systemId, state: "prepared" };
    drafts.set(change_id, draft);
    return { ...draft };
  }
  async function modify(args) {
    sourceText(args.source);
    if (typeof args.base_revision !== "string") { throw new Error("Read the object first and supply base_revision."); }
    const current = await read(args);
    if (current.revision !== args.base_revision && current.revision !== revision(args.source)) {
      throw new Error("Source changed in SAP. Read it again before preparing a change.");
    }
    return remember({ ...current, operation: "modify", original_source: current.source,
      source: args.source, base_revision: current.revision, transport: args.transport || "" });
  }
  async function create(args) {
    const kind = type(args.object_type), objectName = name(args.object_name);
    // Interfaces are read and changed, not created.
    if (kind === "INTF" || kind === "INCL") { throw new Error("Creating " + (kind === "INTF" ? "an interface" : "an include") + " is not supported."); }
    sourceText(args.source);
    if (!/^(Z|Y|\/[A-Z0-9_]+\/)/.test(objectName)) { throw new Error("Create an object in a customer namespace."); }
    const matches = await client.searchObject(objectName, TYPES[kind], 200);
    if (matches.some(x => String(x["adtcore:name"]).toUpperCase() === objectName && x["adtcore:type"] === TYPES[kind])) {
      throw new Error("Object already exists. Use modify_sap_object.");
    }
    const parentName = name(kind === "FUNC" ? args.function_group : args.package, "parent");
    const parentType = kind === "FUNC" ? "FUGR/F" : "DEVC/K";
    const parents = await client.searchObject(parentName, parentType, 200);
    const parent = parents.find(x => String(x["adtcore:name"]).toUpperCase() === parentName && x["adtcore:type"] === parentType);
    if (!parent) { throw new Error("Parent " + parentName + " was not found."); }
    if (typeof args.description !== "string" || !args.description.trim() || args.description.length > 60) {
      throw new Error("Provide a description of 1..60 characters.");
    }
    return remember({ operation: "create", object_type: kind, object_name: objectName,
      include: "main", original_source: "", source: args.source, base_revision: null,
      package: kind === "FUNC" ? parent["adtcore:packageName"] || "" : parentName,
      parent_name: parentName, parent_url: adtPath(parent["adtcore:uri"]),
      description: args.description, transport: args.transport || "" });
  }
  function draft(id) {
    const found = drafts.get(id);
    if (!found) { throw new Error("Unknown or expired change. Prepare it again."); }
    return { ...found };
  }
  async function apply(id, { source, transport = "" }) {
    if (applying || executing) { throw new Error("SAP session is busy. Wait for the current operation to finish."); }
    const change = drafts.get(id);
    if (!change || change.state !== "prepared") { throw new Error("Change is not ready; read SAP and prepare a new draft."); }
    sourceText(source);
    if (transport && !/^[A-Z0-9]{1,30}$/.test(transport)) { throw new Error("Invalid transport request/task."); }
    applying = true;
    let lock, object, saved = false, created = false, mutationAttempted = false, outcome, failure;
    try {
      change.state = "applying";
      client.stateful = "stateful";
      if (change.operation === "create") {
        if (change.package !== "$TMP" && !transport) { throw new Error("Supply a transport for creation outside $TMP."); }
        // This atomic SAP create refuses an object created since preview.
        mutationAttempted = true;
        await client.createObject({ objtype: TYPES[change.object_type], name: change.object_name,
          parentName: change.parent_name, parentPath: change.parent_url,
          description: change.description, transport });
        created = true;
      }
      object = await resolve(change);
      lock = await client.lock(object.object_url);
      const structure = await client.objectStructure(object.object_url);
      const source_url = sourcePath(structure, object.object_url, change.include);
      let activateExistingInactive = false;
      if (change.operation === "modify") {
        const current = await client.getObjectSource(source_url, { version: "active" });
        const working = await client.getObjectSource(source_url, { version: "workingArea" });
        // A preceding save can have written exactly this source but left it
        // inactive. Retrying must activate that known source, not reject it
        // as a conflict or write it a second time.
        activateExistingInactive = revision(current) === change.active_revision
          && revision(working) === revision(source)
          && revision(current) !== revision(source);
        if (!activateExistingInactive && (revision(current) !== change.active_revision || revision(working) !== change.base_revision)) {
          throw new Error("Active or inactive SAP source changed since preview. Nothing was overwritten.");
        }
      }
      // $TMP is authoritative package metadata. Some systems do not mark a
      // local lock with IS_LOCAL, but still accept a blank transport.
      if (change.package !== "$TMP" && lock.IS_LOCAL !== "X" && !transport && !lock.CORRNR) {
        throw new Error("SAP requires a transport request/task for this object.");
      }
      const diagnostics = await client.syntaxCheck(source_url, source_url, source);
      if (diagnostics.some(d => /^(E|A|ERROR|ABORT)$/i.test(d.severity))) {
        throw new Error("Syntax check failed: " + diagnostics.map(d => `Line ${d.line}: ${d.text}`).join("; "));
      }
      if (!activateExistingInactive) {
        emit({ type: "status", message: "Saving " + change.object_name });
        mutationAttempted = true;
        await client.setObjectSource(source_url, source, lock.LOCK_HANDLE, transport || lock.CORRNR);
        saved = true;
      }
      // Activation takes its own backend lock. Release our editing lock first,
      // otherwise SAP can report our own user as currently editing the object.
      await client.unLock(object.object_url, lock.LOCK_HANDLE);
      lock = undefined;
      client.stateful = "stateless";
      let inactive = await client.getObjectSource(source_url, { version: "workingArea" });
      // Some ADT backends briefly return the prior working version after the
      // editing lock is released. Retry reads only; never activate a mismatch.
      for (let attempt = 0; attempt < 2 && revision(inactive) !== revision(source); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
        inactive = await client.getObjectSource(source_url, { version: "workingArea" });
      }
      if (revision(inactive) !== revision(source)) {
        throw new Error("SAP working source changed before activation. Activation was not requested.");
      }
      // Activate the exact source unit. preaudit is not universally supported
      // by older ABAP systems and is not a substitute for the syntax check
      // already performed above.
      const activation = await client.activate(change.object_name, object.object_url, source_url, false);
      if (!activation.success) {
        throw new Error("Source saved inactive; activation failed: " + activation.messages.map(m => m.shortText).join("; "));
      }
      const actual = await client.getObjectSource(source_url, { version: "active" });
      if (revision(actual) !== revision(source)) { throw new Error("Activation returned success, but active source differs. Inspect SAP before retrying."); }
      outcome = { system: systemId, object_name: change.object_name, object_type: change.object_type,
        saved: true, activated: true, revision: revision(actual), diagnostics };
      change.state = "applied";
    } catch (error) {
      change.state = mutationAttempted ? "needs-inspection" : "prepared";
      failure = new Error(error.message + (created ? " A new object was created in SAP; inspect it before retrying." : "")
        + (saved ? " SAP source was written; activation was not confirmed." : "")
        + (mutationAttempted && !saved ? " A write was attempted; inspect SAP before retrying." : ""));
    } finally {
      if (lock) {
        try { await client.unLock(object.object_url, lock.LOCK_HANDLE); }
        catch (error) {
          const warning = "Could not release SAP lock: " + error.message;
          if (outcome) { outcome.warning = warning; }
          else { failure = new Error("The lock on " + change.object_name + " was lost: "
            + (failure ? failure.message + " " : "") + warning); }
        }
      }
      try { await client.logout(); } catch (_) { /* release stateful session best effort */ }
      client.stateful = "stateless";
      applying = false;
    }
    if (failure) { throw failure; }
    return outcome;
  }
  // Value Origin needs the actual configured modifier sequence, not every
  // implementation that static dispatch happened to find.  Keep this a
  // deliberately narrow, read-only operation: it cannot become a general
  // table browser (that remains SelecTor), and it exposes only the three
  // fields required to explain the runtime pipeline.
  async function valueOriginPipeline(args) {
    const scenario = name(args && args.scenario, 'scenario').slice(0, 12);
    const path = '/sap/bc/adt/vertex/table/ZLOG_PIPELINE?rows=100'
      + '&f1=SCENARIO_ID&s1=I&o1=EQ&l1=' + encodeURIComponent(scenario);
    const response = await client.httpClient.request(path, { method: 'GET', headers: { Accept: 'application/json' } });
    let data;
    try { data = JSON.parse(response.body); }
    catch (_) { throw new Error('ZLOG_PIPELINE returned invalid JSON.'); }
    if (!Array.isArray(data.rows)) throw new Error('ZLOG_PIPELINE did not return table rows.');
    const field = (row, key) => row[key] ?? row[key.toLowerCase()] ?? row[key.toUpperCase()] ?? '';
    const steps = data.rows.map(row => ({ step_no: Number(field(row, 'STEP_NO')) || 0,
      modifier_class: String(field(row, 'MODIFIER_CLASS')).toUpperCase() }))
      .filter(row => row.modifier_class)
      .sort((left, right) => left.step_no - right.step_no);
    return { table: 'ZLOG_PIPELINE', scenario, steps };
  }
  const handlers = { read_value_origin_pipeline: valueOriginPipeline, search_sap_objects: search, read_sap_object: read,
    create_sap_object: create, modify_sap_object: modify };
  let executionQueue = Promise.resolve();
  async function execute(tool, args) {
    if (!Object.hasOwn(handlers, tool)) { throw new Error("Unknown SAP code tool: " + tool); }
    const request = executionQueue.then(async () => {
      if (applying) throw new Error("SAP session is busy saving an object. Try again after it finishes.");
      executing = true;
      const task_id = randomUUID();
      emit({ type: "tool.call", task_id, tool });
      try {
        const result = await handlers[tool](args || {});
        emit({ type: "tool.result", task_id, tool });
        return result;
      } catch (error) { emit({ type: "error", task_id, tool, message: error.message }); throw error; }
      finally { executing = false; }
    });
    executionQueue = request.then(() => {}, () => {});
    return request;
  }
  // What the ABAP compiler knows about a name at a position of the source -
  // ADT's own element info and navigation, what F3 and the hover use in
  // Eclipse. The source sent is the editor's text, saved or not. Lines count
  // from 1, columns from 0.
  // Each of these posts the whole source and SAP analyses all of it again, so
  // the cost grows with the file: a 147,000-line program hovered word by word
  // froze the machine. A source over the limit is refused before it is sent,
  // one analysis runs at a time, and one that outlives its budget is given up
  // on. The HTTP request cannot be aborted: SAP may still finish it.
  // A hover that finds one running is refused - it is the cheap, repeated kind, and another will come. A click on a name
  // (Ctrl+Click, Go to) is what the reader asked for: it waits for the one running, usually the hover on the same word, and
  // is then made, instead of being answered with an error.
  let analysing = false, running = Promise.resolve();
  // Hover, Go to Definition and the like send the whole source, as Eclipse does, whatever its size: one request at
  // a time, a hover never waiting behind another, and each given up after the budget.
  async function analyse(label, source, call, { wait = false } = {}) {
    while (analysing) {
      if (!wait) { throw new Error("SAP is still analysing the previous request. Try again in a moment."); }
      await running;
    }
    analysing = true;
    let timer;
    const attempt = Promise.race([call(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label + " gave up after " + ANALYSIS_BUDGET_MS / 1000
        + " s. SAP may still be working on it.")), ANALYSIS_BUDGET_MS);
    })]);
    running = attempt.catch(() => {});
    try { return await attempt; }
    finally { clearTimeout(timer); analysing = false; }
  }
  // Over RFC, SADT_REST_RFC_ENDPOINT dumps (XML_FORMAT_ERROR) on a source too large for it, and where that starts is
  // not known. A source over vertex.rfc.maxAnalysedLines is not sent, and an object whose source once dumped is not
  // sent again until the window is reloaded. The refusal carries code VERTEX_SOURCE_NOT_SENT, so navigation can go on
  // without SAP.
  const dumped = new Set();
  const notSent = message => Object.assign(new Error(message), { code: "VERTEX_SOURCE_NOT_SENT" });
  async function sent(sourceUrl, source, call) {
    if (!rfc) { return call(); }
    const key = String(sourceUrl).split(/[?#]/)[0];
    if (dumped.has(key)) {
      throw notSent("SAP dumped on this source over RFC before; it is not sent again until the window is reloaded.");
    }
    const limit = Number(rfc.maxLines()) || 0, lines = String(source).split("\n").length;
    if (limit > 0 && lines > limit) {
      throw notSent("This source has " + lines + " lines, over vertex.rfc.maxAnalysedLines (" + limit + "); it is not sent to SAP over RFC.");
    }
    try { return await call(); }
    catch (error) {
      if (/RFC_ABAP_RUNTIME_FAILURE/.test(String(error && error.message))) { dumped.add(key); }
      throw error;
    }
  }
  const elementInfo = (sourceUrl, source, line, column) =>
    sent(sourceUrl, source, () => analyse("Element info", source, () => client.codeCompletionElement(sourceUrl, source, line, column)));
  // The same element info, read whole: abap-adt-api keeps only the nested elements, and drops the element's own
  // properties - where SAP says the type of a name declared inline. Every property is kept as SAP wrote it.
  // A hover asks without waiting; Go to Type Definition, asked for, passes { wait: true }.
  const elementDetails = (sourceUrl, source, line, column, how = {}) => sent(sourceUrl, source, () =>
    analyse("Element info", source, async () => {
      const response = await client.httpClient.request("/sap/bc/adt/abapsource/codecompletion/elementinfo", { method: "POST",
        qs: { uri: sourceUrl + "#start=" + line + "," + column }, headers: { "Content-Type": "text/plain", Accept: "application/*" }, body: source });
      const xml = require("abap-adt-api/build/utilities"), root = xml.xmlNode(xml.fullParse(response.body), "abapsource:elementInfo");
      if (!root) { return null; }
      const read = node => ({ name: xml.xmlNodeAttr(node)["adtcore:name"], type: xml.xmlNodeAttr(node)["adtcore:type"],
        properties: xml.xmlArray(node, "abapsource:properties", "abapsource:entry").map(entry => ({ key: entry["@_abapsource:key"], value: entry["#text"] })),
        parts: xml.xmlArray(node, "abapsource:elementInfo").map(read) });
      return read(root);
    }, how));
  const definition = (sourceUrl, source, line, start, end) => sent(sourceUrl, source, () =>
    analyse("Definition", source, () => client.findDefinition(sourceUrl, source, line, start, end, false), { wait: true }));
  // ADT's own "navigate to implementation": for an interface method, the METHOD of a class that implements it.
  const implementation = (sourceUrl, source, line, start, end) => sent(sourceUrl, source, () =>
    analyse("Implementation", source, () => client.findDefinition(sourceUrl, source, line, start, end, true), { wait: true }));
  // The active source behind a URL that navigation pointed at - a type pool,
  // an interface, another class - whatever kind of object it is.
  // The address goes without its fragment and its query (a version SAP adds): the version read is the active one.
  const sourceAt = url => client.getObjectSource(adtPath(String(url).split(/[?#]/)[0]), { version: "active" });
  const textElements = (program, category) => client.getTextElements(
    require("abap-adt-api").ADTClient.textElementsUrl("PROG/P", program), category);
  // A data element's domain or built-in type, for its hover.
  const dataElement = async elementName => (await client.getDataElementProperties(
    "/sap/bc/adt/ddic/dataelements/" + encodeURIComponent(name(elementName, "data element").toLowerCase()))).properties;
  // ABAP Unit on an object, what Ctrl+Shift+F10 does in Eclipse: SAP runs
  // the test classes and returns classes, methods, times and alerts. Risk
  // level harmless only, as Eclipse's default; every duration.
  async function unitTests(objectUrl) {
    if (applying || executing) { throw new Error("SAP session is busy. Wait for the current operation to finish."); }
    executing = true;
    try {
      return await client.unitTestRun(adtPath(objectUrl), { harmless: true, dangerous: false, critical: false,
        short: true, medium: true, long: true });
    } finally { executing = false; }
  }
  // ATC on an object with the system's default check variant, as Eclipse
  // runs it without a variant of its own: the variant opens a worklist, the
  // run fills it, the worklist carries the findings with their places.
  async function atcCheck(objectUrl) {
    if (applying || executing) { throw new Error("SAP session is busy. Wait for the current operation to finish."); }
    executing = true;
    try {
      // Which of the three ADT calls SAP refused is part of the error.
      const step = async (name, call) => {
        try { return await call(); } catch (error) { throw new Error("ATC " + name + ": " + (error && error.message || error)); }
      };
      const customizing = await step("customizing (GET /atc/customizing)", () => client.atcCustomizing());
      const property = customizing.properties.find(p => p.name === "systemCheckVariant");
      const variant = property && String(property.value || "");
      if (!variant) { throw new Error("SAP has no default ATC check variant (ATC customizing, systemCheckVariant)."); }
      const worklist = await step("worklist for variant " + variant + " (POST /atc/worklists)", () => client.atcCheckVariant(variant));
      const run = await step("run on worklist " + worklist + " (POST /atc/runs)", () => client.createAtcRun(worklist, adtPath(objectUrl), 1000));
      const result = await step("findings of run " + run.id + " (GET /atc/worklists)", () => client.atcWorklists(run.id, run.timestamp, "", false));
      return { variant, infos: run.infos, findings: result.objects.flatMap(object => object.findings.map(finding => ({
        object_name: object.name, object_type: object.type, priority: finding.priority,
        check: finding.checkTitle, message: finding.messageTitle,
        uri: finding.location.uri, line: finding.location.range.start.line, column: finding.location.range.start.column }))) };
    } finally { executing = false; }
  }
  // Where-used, what Ctrl+Shift+G does in Eclipse: SAP names the objects
  // that use the name at line/column of the saved source, then the places
  // in each. Lines count from 1, columns from 0.
  async function whereUsed(sourceUrl, line, column) {
    const references = await client.usageReferences(adtPath(sourceUrl), line, column);
    const used = references.filter(reference => reference.objectIdentifier);
    const found = used.length ? await client.usageReferenceSnippets(used) : [];
    // A place inside a class comes as a fragment - #type=CLAS/OM;name=<method>
    // - its line counted from that fragment. SAP maps the fragment to where
    // it starts in the source; the place's line is counted on from there.
    const fragments = new Map();
    const places = [];
    for (const object of found) {
      for (const snippet of object.snippets) {
        const at = snippet.uri, start = at.start || { line: 0, column: 0 }, end = at.end || start;
        let uri = at.uri, line = start.line, endLine = end.line;
        if (at.type && at.name) {
          const key = [at.uri, at.type, at.name].join("|");
          if (!fragments.has(key)) { fragments.set(key, await client.fragmentMappings(adtPath(at.uri), at.type, at.name)); }
          const fragment = fragments.get(key);
          uri = fragment.uri; line = fragment.line + start.line - 1; endLine = fragment.line + end.line - 1;
        }
        places.push({ object: object.objectIdentifier, uri, content: snippet.content || "", description: snippet.description,
          line, column: start.column, end_line: endLine, end_column: end.column });
      }
    }
    return places;
  }
  // The ABAP keyword documentation for the statement at line/column, as
  // F1 gives it in Eclipse: SAP's own HTML page.
  // A source over MAX_ANALYSED_LINES is not sent whole here: the documentation is about the statement at the cursor, so
  // SAP is sent that statement alone - all of a chain - cut out by abaplint's statements of the lines around it.
  const documentation = (sourceUrl, source, line, column) => {
    const lines = source.split("\n");
    if (lines.length <= MAX_ANALYSED_LINES) {
      // F1 is asked for: it waits for a hover's analysis instead of being refused.
      return analyse("ABAP documentation", source, () => client.abapDocumentation(adtPath(sourceUrl), source, line, column), { wait: true });
    }
    const from = Math.max(0, line - 1 - DOCU_RADIUS), at = line - from;
    const { parseSource } = require("./value-origin-linter");
    const statements = parseSource({ id: "docu", name: "DOCU", objectName: "DOCU", objectType: "PROG",
      text: lines.slice(from, line + DOCU_RADIUS).join("\n") }).source.aceStatements;
    const last = statement => statement.tokens.at(-1)?.line || statement.line;
    const hit = statements.find(statement => statement.line <= at && last(statement) >= at);
    if (!hit) { throw new Error("No ABAP statement at line " + line + " to look up."); }
    const chain = statements.filter(statement => statement.offset === hit.offset);
    const first = Math.min(...chain.map(statement => statement.line)), end = Math.max(...chain.map(last));
    const piece = lines.slice(from + first - 1, from + end).join("\n");
    return analyse("ABAP documentation", piece, () => client.abapDocumentation(adtPath(sourceUrl), piece, at - first + 1, column), { wait: true });
  };
  async function packageObjects(packageName) {
    const data = await client.nodeContents('DEVC/K', name(packageName));
    const objects = data.nodes.filter(n => /^(CLAS|INTF)\//.test(n.OBJECT_TYPE) || n.OBJECT_TYPE === 'PROG/P')
      .map(n => ({ object_name: n.OBJECT_NAME, object_type: n.OBJECT_TYPE.split('/')[0] }));
    if (objects.length > 100) throw new Error('Package contains more than 100 classes, interfaces or programs; select a smaller package.');
    return objects;
  }
  // Object Navigator: a package's tree from ADT's node structure, a class's or interface's from its object structure.
  async function objectNavigator(objectName, objectType, node, parts) {
    const navigator = require("./object-navigator");
    if (objectType === "BSP") {
      const bsp = require("./bsp-files"), app = name(objectName);
      if (String(node || "").startsWith("find64:")) {
        const encoded = node.slice(7);
        if (!/^[A-Za-z0-9_-]{1,120000}$/.test(encoded)) throw new Error("Invalid BSP search request.");
        let request;
        try { request = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")); }
        catch (_) { throw new Error("Invalid BSP search request."); }
        const found = await bsp.searchAll({ ui5Resource }, { app, query: request.query, paths: request.paths });
        return [{ label: found.hits.length + " matching lines", description: found.filesScanned + " text files searched"
          + (found.binary ? "; " + found.binary + " non-text files skipped" : "") + (found.truncated ? "; stopped at 1000 matches" : "") },
          ...found.skipped.map(item => ({ label: "Could not read " + item.path, description: item.error })),
          ...found.hits.map(hit => ({ label: hit.path + ":" + hit.line, description: hit.text,
            open: { name: app, type: "BSP", path: hit.path, line: hit.line } }))];
      }
      if (/^(?:odata|usage):/.test(String(node || ""))) {
        const usage = node.startsWith("usage:"), service = name(node.slice(6), "OData service"), literal = value => "'" + value.replace(/'/g, "''") + "'";
        const rows = (await query("SELECT technical_name, external_name, version, class_name FROM /iwbep/i_mgw_srh WHERE technical_name = "
          + literal(service) + " OR external_name = " + literal(service), 100)).values;
        if (!rows.length) return [{ label: "No local Gateway registration found", description: "The service may be remote, RAP, or unavailable in this system." }];
        const result = [], scanCache = new Map();
        for (const row of rows) {
          const technical = String(row.TECHNICAL_NAME || "").trim(), version = String(row.VERSION || "").trim();
          if (!technical || !version) continue;
          const classes = [], cds = new Set(), warnings = [], sadlSources = [];
          const inspect = async (initial, role) => {
            let current = String(initial || "").trim().toUpperCase();
            const seen = new Set();
            while (current && !seen.has(current) && seen.size < 5) {
              seen.add(current);
              classes.push({ label: current, description: role + (seen.size > 1 ? " superclass" : ""), open: { name: current, type: "CLAS" } });
              if (role === "MPC") {
                try {
                  const object = await resolve({ object_name: current, object_type: "CLAS" });
                  const source = await client.getObjectSource(object.object_url + "/source/main", { version: "active" });
                  sadlSources.push(String(source));
                  for (const match of String(source).matchAll(/<sadl:dataSource\b[^>]*>/gi)) {
                    const a = require("./ui5-usage").attributes(match[0]), entity = String(a.binding || a.name || "");
                    if (String(a.type).toUpperCase() === "CDS" && /^[A-Z0-9_/$]+$/i.test(entity)) cds.add(entity.toUpperCase());
                  }
                } catch (error) { warnings.push("Could not inspect " + current + ": " + error.message); }
              }
              const parent = (await query("SELECT refclsname FROM seometarel WHERE clsname = " + literal(current) + " AND reltype = '2'", 1)).values[0];
              current = parent ? String(parent.REFCLSNAME || "").trim().toUpperCase() : "";
              if (current.startsWith("/IWBEP/") || current === "CL_OBJECT") break;
            }
          };
          if (row.CLASS_NAME) await inspect(row.CLASS_NAME, "DPC");
          const models = (await query("SELECT model_tech_name, model_version FROM /iwbep/i_mgw_srg WHERE group_tech_name = "
            + literal(technical) + " AND group_version = " + literal(version), 100)).values;
          for (const model of models) {
            const modelName = String(model.MODEL_TECH_NAME || "").trim(), modelVersion = String(model.MODEL_VERSION || "").trim();
            if (!modelName || !modelVersion) continue;
            const headers = (await query("SELECT class_name FROM /iwbep/i_mgw_ohd WHERE technical_name = " + literal(modelName)
              + " AND version = " + literal(modelVersion), 1)).values;
            if (headers[0] && headers[0].CLASS_NAME) await inspect(headers[0].CLASS_NAME, "MPC");
          }
          if (usage) {
            const external = String(row.EXTERNAL_NAME || technical).trim(), numeric = Number(version);
            const path = "/sap/opu/odata/sap/" + encodeURIComponent(external)
              + (numeric > 1 ? ";v=" + String(numeric).padStart(4, "0") : "") + "/$metadata";
            if (scanCache.has(path)) continue;
            let found;
            try {
              scanCache.set(path, (async () => {
                const response = await client.httpClient.request(path, { method: "GET", headers: { Accept: "application/xml" } });
                const status = Number(response.status || response.statusCode || 200), body = String(response.body || "");
                if (status >= 400) throw new Error("$metadata request failed with HTTP " + status);
                if (!/<(?:\w+:)?Edmx\b/.test(body)) throw new Error("$metadata response is not OData metadata");
                return require("./ui5-usage").scan({ ui5Resource }, app, body, sadlSources);
              })());
              found = await scanCache.get(path);
            } catch (error) {
              result.push({ label: technical + " v" + version, description: "Not scanned", children: [{ label: "Could not scan", description: error.message }] });
              continue;
            }
            const hits = found.hits.map(hit => ({ label: hit.entity, description: (hit.cds ? "SADL name match → " + hit.cds + " · " : "CDS not mapped · ") + hit.path + ":" + hit.line,
              open: { name: app, type: "BSP", path: hit.path, line: hit.line },
              ...(hit.cds ? { children: [{ label: hit.cds, description: "SADL data source (name match)", open: { name: hit.cds, type: "DDLS" } }] } : {}) }));
            result.push({ label: technical + " v" + version, description: found.scanned + " files scanned; literal matches, not runtime calls", children: hits.concat(
              found.truncated ? [{ label: "Results truncated", description: "Scan reached its file or hit limit." }] : [],
              found.issues.map(message => ({ label: "Not scanned", description: message })),
              !hits.length ? [{ label: "No literal matches found" }] : []) });
            continue;
          }
          const children = [];
          if (classes.length) children.push({ label: "Gateway classes", children: classes });
          children.push({ label: "UI5 references (static scan)", description: "Find literal entity set names in UI5 files", expand: { name: app, type: "BSP", node: "usage:" + service } });
          if (cds.size) children.push({ label: "CDS from SADL model", children: [...cds].sort().map(value => ({ label: value, open: { name: value, type: "DDLS" } })) });
          else children.push({ label: "No CDS found in the inspected SADL model", description: "Other implementations may use CDS indirectly." });
          children.push(...warnings.map(message => ({ label: message })));
          result.push({ label: technical, description: "version " + version, children });
        }
        return result;
      }
      const entries = (await bsp.list({ ui5Resource }, { app, path: node || "" })).entries;
      const tree = entries.map(entry => ({ label: entry.path.split("/").pop(), bspPath: entry.path, bspKind: entry.type,
        ...(entry.type === "folder" ? { expand: { name: app, type: "BSP", node: entry.path } }
          : /\.(?:properties|json|xml|html|js|ts|css|txt|md)$/i.test(entry.path) ? { open: { name: app, type: "BSP", path: entry.path } } : {}) }));
      if (!node && entries.some(entry => entry.path === "manifest.json")) {
        try {
          const manifest = JSON.parse(await ui5Resource(app, "manifest.json"));
          const appInfo = manifest["sap.app"] || {}, fiori = manifest["sap.fiori"] || {};
          const info = [];
          if (appInfo.id) info.push({ label: "UI5 ID", description: appInfo.id });
          if (Array.isArray(fiori.registrationIds) && fiori.registrationIds.length)
            info.push({ label: "Fiori IDs", description: fiori.registrationIds.join(", ") });
          const services = Object.entries(appInfo.dataSources || {}).filter(([, value]) => value && value.uri)
            .map(([key, value]) => {
              const match = /^\/sap\/opu\/odata\/(?:sap|iwbep)\/([A-Z0-9_$]+)\/?(?:\?.*)?$/i.exec(value.uri);
              return { label: key, description: value.uri, ...(match ? { expand: { name: app, type: "BSP", node: "odata:" + match[1] } } : {}) };
            });
          if (services.length) info.push({ label: "Data sources", children: services });
          tree.unshift(...info);
        } catch (_) { tree.unshift({ label: "UI5 ID", description: "Could not read manifest.json" }); }
      }
      return tree;
    }
    if (objectType === "DEVC") return navigator.packageTree(await client.nodeContents("DEVC/K", name(objectName)));
    // An include has no tree of its own; SE80 shows it under its program, which D010INC names. More than one program
    // includes it: they are named, none is picked.
    if (objectType === "INCL") {
      const include = name(objectName), masters = [...new Set((await query("SELECT master FROM d010inc WHERE include = '"
        + include.replace(/'/g, "''") + "'", 20)).values.map(row => String(row.MASTER)))];
      if (!masters.length) throw new Error("No program includes " + include + ".");
      if (masters.length > 1) throw new Error(include + " is included by " + masters.join(", ") + ": open Object Navigator on one of them.");
      return objectNavigator(masters[0], "PROG", node, parts);
    }
    // A program: its includes, forms, events and local classes, from the node structure. An include has no tree
    // there: asked as PROG/I and as PROG/PI, SAP answered nothing for one.
    const sourceParent = { PROG: "PROG/P" }[objectType];
    if (sourceParent) {
      const source = { name: name(objectName), type: objectType };
      // A local class, unfolded: its components from the program's object structure - what Eclipse's Outline shows,
      // each with its line. The node structure below the class's node answered nothing.
      if (node) {
        const wanted = name(node, "local class"), object = await resolve({ object_name: source.name, object_type: objectType });
        const find = list => { for (const c of list || []) { if (String(c["adtcore:name"]).toUpperCase() === wanted && !/\/O?M$/.test(c["adtcore:type"])) return c; const inner = find(c.components); if (inner) return inner; } return null; };
        const local = find((await client.classComponents(object.object_url)).components);
        if (!local) throw new Error("SAP's outline of " + source.name + " has no local class or interface " + wanted + ".");
        const isInterface = /^(?:PROG\/PN|INTF\/)/.test(String(local["adtcore:type"] || ""));
        return navigator.classTree(local, source.name, objectType, "", isInterface ? "" : wanted, isInterface ? wanted : "");
      }
      const data = await client.nodeContents(sourceParent, source.name);
      // The Tools window's Parts: one request to SAP instead of parsing the whole source here.
      if (parts) return navigator.programUnits(data);
      return navigator.packageTree(data, source);
    }
    // A function group: its function modules, includes and forms, from the same node structure.
    if (objectType === "FUGR") return navigator.packageTree(await client.nodeContents("FUGR/F", name(objectName)));
    // A function module: the tree of its group, which TFDIR names - the forms of a group are the whole group's.
    if (objectType === "FUNC") {
      const row = (await query("SELECT pname FROM tfdir WHERE funcname = '" + name(objectName).replace(/'/g, "''") + "'", 1)).values[0];
      if (!row) throw new Error("Function module " + name(objectName) + " does not exist.");
      const pname = String(row.PNAME), ns = /^(\/[^/]+\/)SAPL(.+)$/.exec(pname);
      return navigator.packageTree(await client.nodeContents("FUGR/F", ns ? ns[1] + ns[2] : pname.replace(/^SAPL/, "")));
    }
    if (objectType === "TR") {
      // One read: the objects of the request and of its tasks, by E070's link from a task to its request. What is
      // inside a class is read when it is unfolded.
      const request = "'" + name(objectName).replace(/'/g, "''") + "'";
      const keys = (await query("SELECT e070~trkorr, e070~trstatus, e071~object, e071~obj_name FROM e071 INNER JOIN e070 ON e070~trkorr = e071~trkorr"
        + " WHERE e070~trkorr = " + request + " OR e070~strkorr = " + request, 10000)).values;
      if (!keys.length) throw new Error("Transport request " + name(objectName) + " holds no objects or does not exist.");
      return navigator.requestTree(keys, name(objectName));
    }
    if (objectType !== "CLAS" && objectType !== "INTF") throw new Error("Object Navigator shows a package, a transport request, a program, a function group or module, a class or an interface, not " + objectType + ".");
    const object = await resolve({ object_name: objectName, object_type: objectType });
    // The superclass, as SE80 names it under Inherited from: SEOMETAREL's inheritance row (RELTYPE 2).
    const parent = objectType === "CLAS" ? (await query("SELECT refclsname FROM seometarel WHERE clsname = '"
      + object.object_name.replace(/'/g, "''") + "' AND reltype = '2'", 1)).values[0] : null;
    return navigator.classTree(await client.classComponents(object.object_url), object.object_name, objectType, parent ? String(parent.REFCLSNAME) : "");
  }
  // ADT's data preview on a SELECT in strict Open SQL, as Eclipse's SQL console runs it: read only, at most rows lines.
  // Values come as SAP wrote them, strings, for the caller to read by the column's type.
  // SAP's refusal names a clause, not the statement, so the statement goes with it.
  const query = (sql, rows) => client.runQuery(dataPreviewLines(sql), rows, false).catch(error => {
    throw new Error(String(error.message || error) + "\nSQL: " + sql);
  });
  // A service binding as ADT describes it: OData V2 or V4 (from its category link), its service version and
  // whether it is published.
  const bindingState = async name => {
    const response = await client.httpClient.request("/sap/bc/adt/businessservices/bindings/" + encodeURIComponent(name.toLowerCase()),
      { method: "GET", headers: { Accept: "application/*" } });
    const body = String(response.body || "");
    const odata = /rel="http:\/\/www\.sap\.com\/categories\/odatav4"/.test(body) ? "odatav4"
      : /rel="http:\/\/www\.sap\.com\/categories\/odatav2"/.test(body) ? "odatav2" : "";
    const version = (/srvb:version="(\d{4})"/.exec(body) || [])[1] || "";
    return { odata, version, published: /srvb:published="true"/.test(body) };
  };
  // Publish or unpublish a service binding, as the Publish button of ADT's binding editor does: a job on the
  // binding's service version, at the V2 or V4 address its type calls for; then the binding is read again, so the
  // answer says what SAP did, not only what it was asked.
  const publishBinding = async (binding, publish) => {
    const name = String(binding || "").trim().toUpperCase();
    if (!/^[A-Z0-9_/]{1,40}$/.test(name)) throw new Error("Name a service binding (SRVB), for example ZUI_TRAVEL_O4.");
    const before = await bindingState(name);
    if (!before.odata) throw new Error(name + " is not an OData V2 or V4 service binding, or ADT does not describe its type.");
    if (!before.version) throw new Error(name + " names no service version; open it in ADT and add one.");
    const job = publish ? "publishjobs" : "unpublishjobs";
    const response = await client.httpClient.request("/sap/bc/adt/businessservices/" + before.odata + "/" + job
      + "?servicename=" + encodeURIComponent(name) + "&serviceversion=" + encodeURIComponent(before.version),
      { method: "POST", headers: { Accept: "application/*" },
        body: '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:name="' + name + '"/></adtcore:objectReferences>' });
    // A StatusMessage: SEVERITY, SHORT_TEXT, LONG_TEXT, read by element so an ERROR is never lost in parsing.
    const body = String(response.body || "");
    const field = tag => {
      const found = new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">").exec(body);
      return found ? found[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim() : "";
    };
    const severity = field("SEVERITY"), message = [field("SHORT_TEXT"), field("LONG_TEXT")].filter(Boolean).join("\n");
    const after = await bindingState(name);
    // SAP answers 200 with an ERROR inside (a customizing client refuses, for one): that is a failure, said as one.
    if (/^(?:E|ERROR|A|ABORT)$/i.test(severity) || after.published !== publish) {
      throw new Error((publish ? "Publishing " : "Unpublishing ") + name + " failed" + (message ? ": " + message : "; SAP gave no reason.")
        + " It is " + (after.published ? "published" : "not published") + " now.");
    }
    return { binding: name, odata_version: before.odata === "odatav4" ? "V4" : "V2", service_version: before.version,
      published_before: before.published, published: after.published, severity, message };
  };
  // ADT's revision feed of an object or include - what Eclipse's Revision History shows: each revision's number
  // (from its content address), author, time, transport and the transport's description, and the source address.
  const revisions = async (objectUrl, include) => {
    const { getRevisionLink } = require("abap-adt-api/build/api/revisions");
    const xml = require("abap-adt-api/build/utilities");
    const link = getRevisionLink(await client.objectStructure(adtPath(objectUrl)), include);
    if (!link) { throw new Error("SAP keeps no version feed for " + objectUrl + "."); }
    const response = await client.httpClient.request(link, { method: "GET", headers: { Accept: "application/atom+xml;type=feed" } });
    return xml.xmlArray(xml.fullParse(response.body), "atom:feed", "atom:entry").map(entry => {
      const uri = xml.xmlNode(entry, "atom:content", "@_src") || "";
      const links = [].concat(xml.xmlNode(entry, "atom:link") || []);
      const transport = links.find(l => l["@_type"] === "application/vnd.sap.adt.transportrequests.v1+xml");
      return { id: (/\/(\d{5})\/content$/.exec(uri) || [])[1] || "", uri, time: xml.xmlNode(entry, "atom:updated") || "",
        author: xml.xmlNode(entry, "atom:author", "atom:name") || "", title: xml.xmlNode(entry, "atom:title") || "",
        transport: transport ? transport["@_adtcore:name"] || "" : "" };
    });
  };
  const revisionSource = uri => client.getObjectSource(adtPath(String(uri).split("?")[0]));
  // The active source of an object, or of one of a class's includes (definitions, implementations, macros, testclasses).
  const currentSource = (objectUrl, include) => client.getObjectSource(adtPath(objectUrl)
    + (include && include !== "main" ? "/includes/" + include : "/source/main"), { version: "active" });
  const ui5Resource = async (app, resource = "") => {
    if (!/^[A-Z0-9_/$]{1,40}$/i.test(app) || resource.split("/").some(part => part === "." || part === "..")
        || /[\\?#\x00-\x1f]/.test(resource) || resource.length > 240) throw new Error("Invalid BSP application or resource path.");
    const segments = resource.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
    const path = "/sap/bc/adt/filestore/ui5-bsp/objects/"
      + encodeURIComponent(app.toUpperCase() + "/" + segments.join("/")) + "/content";
    const response = await client.httpClient.request(path, { method: "GET", headers: { Accept: "*/*" } });
    return String(response.body || "");
  };
  const cdsSource = async objectName => {
    const technical = name(objectName), matches = await client.searchObject(technical, "DDLS/DF", 100);
    const object = matches.find(item => item["adtcore:type"] === "DDLS/DF" && String(item["adtcore:name"]).toUpperCase() === technical);
    if (!object) throw new Error("CDS " + technical + " was not found in this system.");
    return client.getObjectSource(String(object["adtcore:uri"]).replace(/\/$/, "") + "/source/main", { version: "active" });
  };
  // Whether VERTEX's ABAP on this system can store a review (ZCL_VX_ADT_RES_STORE): its about answer lists the
  // service as active. Asked once a session; a system without VERTEX's ABAP answers 404, which is a plain no.
  // /ui2/cl_json writes ZCL_VX_ADT_RES_ABOUT's ABAP_BOOL as true; an older one as "X".
  const serviceActive = service => service.active === true || service.active === "X";
  // One reading of /vertex/about serves every question about it; a failed one, or an answer that is not JSON, offers nothing.
  let about;
  const aboutServices = () => about || (about = client.httpClient.request("/sap/bc/adt/vertex/about", { method: "GET", headers: { Accept: "application/json" } })
    .then(response => JSON.parse(response.body).services || []));
  const offers = name => aboutServices().then(services => services.some(s => s.name === name && serviceActive(s)), () => false);
  const queryCte = async sql => {
    if (!await offers("sql")) throw new Error("Install the VERTEX SQL pilot on this SAP system to run WITH queries.");
    const response = await client.httpClient.request("/sap/bc/adt/vertex/sql", {
      method: "POST", headers: { "Content-Type": "text/plain", Accept: "application/json" }, body: sql
    });
    return JSON.parse(response.body);
  };
  let storing;
  const canStore = () => storing || (storing = offers("store"));
  // Whether VERTEX's ABAP reads dictionary versions here (ZCL_VX_ADT_RES_DDIC), as /vertex/about reports it.
  let dictionary;
  const ddicVersions = () => dictionary || (dictionary = offers("ddic"));
  // The text of a version of a data element, domain or table (DTED, DOMD, TABD), as lines; VERSNO empty is the active state.
  const ddicVersion = (type, objectName, versno) => client.httpClient.request("/sap/bc/adt/vertex/ddic/" + encodeURIComponent(type),
    { method: "GET", qs: { name: objectName, versno: versno || "" }, headers: { Accept: "application/json" } })
    .then(response => JSON.parse(response.body).lines || []);
  // Writes a review payload into ZAVE_REVIEW through ZCL_VX_ADT_RES_STORE; EXPECT is the stamp it was built on.
  const storeReview = (trkorr, remote, expect, body) => client.httpClient.request("/sap/bc/adt/vertex/store/" + encodeURIComponent(trkorr),
    { method: "POST", qs: { remote: remote || "", expect: expect || "" }, headers: { "Content-Type": "application/json", Accept: "application/json" }, body });
  // Deletes a review's row there: the same resource, asked with delete=X and no payload.
  const removeReview = (trkorr, remote, expect) => client.httpClient.request("/sap/bc/adt/vertex/store/" + encodeURIComponent(trkorr),
    { method: "POST", qs: { remote: remote || "", expect: expect || "", delete: "X" }, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: "" });
  // ADT's object structure of a class: its components with their kinds and visibility, read without parsing.
  const classComponents = url => client.classComponents(adtPath(url));
  // ADT's object types with their descriptions, as the New Object wizard lists them: [{ name: "CLAS/OC", description }].
  const objectTypes = () => client.objectTypes();
  return { classComponents, objectTypes, ddicVersions, ddicVersion, execute, apply, query, queryCte, ui5Resource, cdsSource, publishBinding, bindingState, revisions, revisionSource, currentSource, canStore, storeReview, removeReview, language: () => client.language, user: () => client.username, draft, analysisReader, packageObjects, objectNavigator, unitTests, atcCheck, whereUsed, documentation, elementInfo, elementDetails, definition, implementation, sourceAt, textElements, dataElement, discard: id => drafts.delete(id),
    dispose: async () => { drafts.clear(); await client.logout(); } };
}
module.exports = { createRepository, TYPES, revision, adtPath, sourcePath, dataPreviewLines };
