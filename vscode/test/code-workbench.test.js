"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
function host(savedState = {}, authOverride, repositoryRead) {
  const baseSystem = { name: "DEV", url: "https://sap.invalid", user: "USER", client: "100", authType: "basic" };
  let current = [baseSystem];
  const clients = [], explained = [], repositoryApis = [];
  class ADTClient { async dispose() { this.disposed = (this.disposed || 0) + 1; } }
  const commands = new Map(), documents = [], writes = [], diffs = [], prompts = [], errors = [], panels = [], definitions = [], hovers = [], typeDefinitions = [], selectionListeners = [], symbols = [], breakpointListeners = [];
  const implementations = [];
  const nativePoints = [], removedNative = [];
  let pointSequence = 0;
  const unitRuns = [], testRuns = [], testItems = new Map();
  let unitResult = [];
  const atcRuns = [], problems = new Map(), infos = [], usedAsks = [], docAsks = [], references = [], warnings = [];
  let usedResult = [];
  let atcResult = { variant: "DEFAULT", infos: [], findings: [] };
  let selectedSystem = "DEV", mutateDuringConfirmation = false, fileProvider, textProvider;
  const api = { async execute(tool, args) {
    if (tool === "read_sap_object") {
      const klass = args.object_type === "CLAS", include = args.include || "main";
      const source = args.object_type === "INCL" && args.object_name === "ZP_C01" ? "CLASS lcl_app IMPLEMENTATION.\n  METHOD main.\n  ENDMETHOD.\nENDCLASS."
        : args.object_type === "FUNC" ? "FUNCTION z_foo.\nENDFUNCTION."
        : klass && args.object_name === "ZCL_OTHER" ? "CLASS zcl_other DEFINITION.\n  PUBLIC SECTION.\n    METHODS do_it IMPORTING iv_name TYPE string.\nENDCLASS.\nCLASS zcl_other IMPLEMENTATION.\n  METHOD do_it.\n  ENDMETHOD.\nENDCLASS."
        : !klass ? "REPORT ztest." : include === "definitions"
        ? "CLASS ztest DEFINITION.\n  PUBLIC SECTION.\n    METHODS run IMPORTING iv_text TYPE string.\nENDCLASS."
        : include === "main" ? "CLASS ztest DEFINITION.\n  PUBLIC SECTION.\n    METHODS run IMPORTING iv_text TYPE string.\nENDCLASS.\nCLASS ztest IMPLEMENTATION.\n  METHOD run.\n  ENDMETHOD.\n  METHOD caller.\n    DATA lv_count TYPE i.\n    lv_count = 1.\n    run( ).\n    zcl_other=>do_it( ).\n    CALL FUNCTION 'Z_FOO'.\n  ENDMETHOD.\nENDCLASS."
          : "CLASS ztest IMPLEMENTATION.\n  METHOD run.\n  ENDMETHOD.\nENDCLASS.";
      const object_url = klass ? "/sap/bc/adt/oo/classes/" + args.object_name.toLowerCase() : args.object_type === "FUNC" ? "/sap/bc/adt/functions/groups/z_grp/fmodules/" + args.object_name.toLowerCase() : args.object_type === "INCL" ? "/sap/bc/adt/programs/includes/" + args.object_name.toLowerCase() : "/sap/bc/adt/programs/programs/ztest";
      return { object_name: args.object_name, object_type: ["FUNC", "INTF", "INCL"].includes(args.object_type) ? args.object_type : klass ? "CLAS" : "PROG",
        object_url, source_url: object_url + "/source/main", include, source, revision: "original-revision" };
    }
    return { change_id: "id1", object_name: args.object_name, operation: tool === "create_sap_object" ? "create" : "modify",
      object_type: "PROG", include: "main", original_source: tool === "create_sap_object" ? "" : "REPORT ztest.", source: args.source };
  }, async unitTests(url) { unitRuns.push(url); return unitResult; }, async atcCheck(url) { atcRuns.push(url); return atcResult; },
    async whereUsed(url, line, column) { usedAsks.push([url, line, column]); return usedResult; },
    async documentation(url, source, line, column) { docAsks.push([url, line, column]); return "<h1>DATA</h1><script>alert(1)</script>"; }, discard() {}, async dispose() {}, async apply(id, payload) { writes.push({ id, ...payload }); return { activated: true, revision: require('../sap-code').revision(payload.source) }; } };
  const vscode = {
    ViewColumn: { One: 1, Active: -1, Beside: -2 },
    Uri: { parse: value => ({ scheme: value.split(':')[0], toString: () => value }) },
    EventEmitter: class { event = () => ({ dispose() {} }); fire() {} dispose() {} },
    FileType: { File: 1 }, FileChangeType: { Changed: 1 },
    FileSystemError: { FileNotFound: () => Error('not found'), Unavailable: text => Object.assign(Error(text), { code: "Unavailable" }), NoPermissions: text => Error(text) },
    Hover: class { constructor(contents, range) { this.contents = contents; this.range = range; } },
    Range: class { constructor(start, end, endLine, endColumn) {
      this.start = typeof start === "number" ? { line: start, character: end } : start;
      this.end = typeof start === "number" ? { line: endLine, character: endColumn } : end;
      if (this.start?.line === undefined || this.end?.line === undefined) throw new Error("Invalid arguments");
    } },
    WorkspaceEdit: class { constructor() { this.replaced = []; } replace(uri, range, text) { this.replaced.push({ uri, text }); } },
    ConfigurationTarget: { Global: 1 },
    Location: class { constructor(uri, at) { this.uri = uri; this.range = at.start ? at : new vscode.Range(at, at); } },
    SourceBreakpoint: class { constructor(location, enabled = true, condition, hitCondition, logMessage) {
      Object.assign(this, { id: 'mirror-' + ++pointSequence, location, enabled, condition, hitCondition, logMessage });
    } },
    TestMessage: class { constructor(message) { this.message = message; } },
    TestRunRequest: class { constructor(include) { this.include = include; } },
    TestRunProfileKind: { Run: 1 },
    Diagnostic: class { constructor(range, message, severity) { this.range = range; this.message = message; this.severity = severity; } },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    ProgressLocation: { Notification: 15, Window: 10 },
    CancellationTokenSource: class { token = { isCancellationRequested: false }; dispose() {} },
    tests: { createTestController: () => ({ dispose() {}, createRunProfile() {},
      items: { get: id => testItems.get(id), add: i => testItems.set(i.id, i), [Symbol.iterator]: () => testItems.entries() },
      createTestItem(id, label, uri) {
        const i = { id, label, uri, children: { add: child => { child.parent = i; }, replace() {} } };
        return i;
      },
      createTestRun() {
        const run = { results: [], enqueued() {}, end() { run.ended = true; }, appendOutput() {},
          passed: (i, ms) => run.results.push(["passed", i.label, ms]), failed: (i, m, ms) => run.results.push(["failed", i.label, m, ms]),
          errored: (i, m) => run.results.push(["errored", i.label, m]) };
        testRuns.push(run); return run;
      } }) },
    TextEditorSelectionChangeKind: { Mouse: 2 },
    commands: {
      registerCommand: (name, fn) => { commands.set(name, fn); return { dispose() {} }; },
      async executeCommand(...args) { diffs.push(args); }
    },
    debug: { breakpoints: nativePoints,
      addBreakpoints: list => { nativePoints.push(...list); breakpointListeners.forEach(fn => fn({ added: list })); },
      removeBreakpoints: list => { removedNative.push(...list);
        for (const point of list) { const at = nativePoints.indexOf(point); if (at >= 0) nativePoints.splice(at, 1); }
        breakpointListeners.forEach(fn => fn({ removed: list })); },
      onDidChangeBreakpoints: fn => { breakpointListeners.push(fn); return { dispose() {} }; } },
    workspace: {
      textDocuments: documents,
      async applyEdit(edit) {
        edit.replaced.forEach(r => { documents.find(d => d.uri.toString() === r.uri.toString()).text = r.text; });
        return true;
      },
      registerTextDocumentContentProvider: (_scheme, provider) => { textProvider = provider; return { dispose() {} }; },
      registerFileSystemProvider: (scheme, provider) => { fileProvider = provider; return { dispose() {} }; },
      onDidOpenTextDocument: () => ({ dispose() {} }), onDidCloseTextDocument: () => ({ dispose() {} }),
      async openTextDocument(value) {
        const content = value.scheme === 'vertex-sap' ? (await fileProvider.readFile(value)).toString() : value.scheme === 'vertex-source' ? textProvider.provideTextDocumentContent(value) : value.content || '';
        const doc = { uri: value.content === undefined ? value : vscode.Uri.parse("untitled:" + documents.length),
          text: content, saved: content, getText() { return this.text; }, positionAt(offset) { const before = this.text.slice(0, offset).split("\n"); return { line: before.length - 1, character: before[before.length - 1].length }; }, version: 1, isClosed: false,
          get isDirty() { return this.text !== this.saved; },
          async save() { const text = this.text; await fileProvider.writeFile(this.uri, Buffer.from(text)); this.saved = text; return true; } };
        documents.push(doc); return doc;
      }
    },
    languages: { setTextDocumentLanguage: async doc => doc,
      registerDefinitionProvider: (selector, provider) => { definitions.push({ selector, provider }); return { dispose() {} }; },
      registerImplementationProvider: (selector, provider) => { implementations.push({ selector, provider }); return { dispose() {} }; },
      registerHoverProvider: (selector, provider) => { hovers.push({ selector, provider }); return { dispose() {} }; },
      registerTypeDefinitionProvider: (selector, provider) => { typeDefinitions.push({ selector, provider }); return { dispose() {} }; },
      createDiagnosticCollection: () => ({ set: (uri, items) => problems.set(uri.toString(), items), delete: uri => problems.delete(uri.toString()), dispose() {} }),
      registerReferenceProvider: (selector, provider) => { references.push(provider); return { dispose() {} }; },
      registerDocumentSymbolProvider: (selector, provider) => { symbols.push({ selector, provider }); return { dispose() {} }; } },
    window: {
      createWebviewPanel() {
        const panel = { webview: { html: '', asWebviewUri: uri => uri, onDidReceiveMessage(fn) { panel.receive = fn; }, async postMessage() {} }, onDidDispose(fn) { panel.close = fn; }, reveal() {} };
        panels.push(panel); return panel;
      },
      async showTextDocument(document, options) { const editor = { document, get selection() { return document.selection; }, set selection(value) { document.selection = value; } }; this.activeTextEditor = editor; diffs.push(["open", options]); return editor; },
      onDidChangeTextEditorSelection: fn => { selectionListeners.push(fn); return { dispose() {} }; },
      showInformationMessage: text => infos.push(text), withProgress: (options, work) => work(), showErrorMessage: text => errors.push(text),
      showQuickPick: async items => items[0], showInputBox: async () => "DEVK900001",
      async showWarningMessage(text, options, action) {
        prompts.push(text); warnings.push(text);
        if (mutateDuringConfirmation) { documents[1].version++; documents[1].text = "changed after confirmation"; }
        return action || "Apply";
      }
    }
  };
  const memory = new Map();
  const context = { subscriptions: [], secrets: { get: async key => memory.get(key), store: async (key, value) => { memory.set(key, value); }, delete: async key => { memory.delete(key); } },
    globalState: { get: (key, fallback) => memory.get(key) || fallback, update: async (key, value) => { memory.set(key, value); } }, workspaceState: { get: (key, fallback) => savedState[key] || fallback,
    async update(key, value) { savedState[key] = value; } } };
  const sandbox = { Buffer, module: { exports: {} }, __dirname: path.join(__dirname, ".."), require: id => {
    if (id === "./sap-code") { return { createRepository: ({ systemId }) => { repositoryApis.push(api); return repositoryRead ? { ...api,
      execute: (tool, args) => { repositoryRead(systemId, tool, args); return api.execute(tool, args); },
      analysisReader: () => args => api.execute("read_sap_object", args) } : api; }, revision: require('../sap-code').revision, TYPES: { PROG: "PROG/P" } }; }
    return id.startsWith(".") ? require(path.join(__dirname, "..", id)) : require(id);
  } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../code-workbench.js"), "utf8"), sandbox);
  const tools = sandbox.module.exports.register(vscode, context, {
    active: () => ({ system: current.find(s => s.name === selectedSystem) }),
    auth: authOverride || { currentSystems: () => current, makeClient: async (system, role) => { const client = new ADTClient(); clients.push({ system, role, client }); return client; },
      explain: (system, error) => { explained.push({ system, error }); return error.message === "401" ? "401 ? Password refused. Forget credentials and try again." : error.message; } }
  });
  return { tools, vscode, commands, usedAsks, docAsks, references, warnings, setUsedResult: value => { usedResult = value; }, setActive: editor => { vscode.window.activeTextEditor = editor; }, atcRuns, problems, infos, setAtcResult: value => { atcResult = value; }, unitRuns, testRuns, setUnitResult: value => { unitResult = value; }, documents, writes, diffs, prompts, errors, api, panels, definitions, hovers, typeDefinitions, selectionListeners, symbols,
    implementations, clients, explained, repositoryApis, context, baseSystem, setSystems: value => { current = value; },
    switchSystem: value => { selectedSystem = value; if (!current.some(s => s.name === value)) current.push({ ...baseSystem, name: value }); }, mutate: () => { mutateDuringConfirmation = true; },
    fireBreakpoints: change => breakpointListeners.forEach(fn => fn(change)), nativePoints, removedNative, savedState,
    writeFile: (uri, source) => fileProvider.writeFile(uri, Buffer.from(source)),
    restoreDocument: uri => vscode.workspace.openTextDocument(uri) };
}

test("MCP VERTEX chat finds a BSP by its screen title", async () => {
  const h = host();
  h.api.query = async (sql, rows) => {
    assert.match(sql, /text LIKE '%Manage Risks%'/);
    assert.equal(rows, 31);
    return { values: [{ APPLNAME: "GRC_RM_RISK", TEXT: "Manage Risks" }] };
  };
  assert.ok(h.tools.schemas.some(tool => tool.name === "sap_bsp_search"));
  const result = await h.tools.execute("sap_bsp_search", { query: "Manage Risks" });
  assert.deepEqual(JSON.parse(JSON.stringify(result.apps)), [{ name: "GRC_RM_RISK", description: "Manage Risks" }]);
});

test("MCP VERTEX chat reads BSP resources", async () => {
  const h = host();
  h.api.ui5Resource = async (_app, path) => path === "i18n" ? '<atom:feed><atom:entry><atom:category term="file"/><atom:title>GRC_RM_RISK/i18n/i18n.properties</atom:title></atom:entry></atom:feed>' : 'appTitle=Manage Risks';
  for (const name of ["sap_bsp_list", "sap_bsp_read", "sap_bsp_find_text"]) assert.ok(h.tools.schemas.some(tool => tool.name === name));
  const listed = await h.tools.execute("sap_bsp_list", { app: "GRC_RM_RISK", path: "i18n" });
  assert.equal(listed.entries[0].path, "i18n/i18n.properties");
  const read = await h.tools.execute("sap_bsp_read", { app: "GRC_RM_RISK", path: "i18n/i18n.properties" });
  assert.equal(read.content, "appTitle=Manage Risks");
});
test('logged SELECT opens SelecTor without requiring an active source editor',async()=>{
 const h=host();
 await h.commands.get('vertex.runSelect')({sql:"SELECT a~trkorr,b~obj_name FROM e070 AS a INNER JOIN e071 AS b ON a~trkorr = b~trkorr WHERE a~as4date >= '20261015'",system:'DEV'});
 const opened=h.diffs.find(args=>args[0]==='vertex.tools');
 assert.ok(opened);assert.equal(opened[1].name,'E070');assert.deepEqual(Array.from(opened[1].selectorPlan.join),['E071']);assert.equal(opened[1].selectorPlan.filters[0].low,'20261015');assert.equal(h.errors.length,0);
});

test('historical tool source opens through the existing read-only content provider',async()=>{
 const h=host();
 await h.commands.get('vertex.openLoggedSource')({source:"REPORT z_old.\nWRITE 'historical'.",title:'Z_OLD version 00001'});
 assert.equal(h.errors.length,0);
 const document=h.documents.find(document=>document.uri.scheme==='vertex-source');
 assert.ok(document);assert.equal(document.getText(),"REPORT z_old.\nWRITE 'historical'.");
});

test("read_sap_method exposes a bounded method instead of the whole class", async () => {
  const h = host();
  const result = await h.tools.execute("read_sap_method", { object_name: "ZTEST", method_name: "CALLER", limit: 3 });
  assert.equal(result.found, true);
  assert.equal(result.method_name, "CALLER");
  assert.equal(result.source, "  METHOD caller.\n    DATA lv_count TYPE i.\n    lv_count = 1.");
  assert.equal(result.next_line, 4);
  assert.ok(!result.source.includes("CLASS ztest"));
});
test("a class is read by lines and by class name, and changed by its parts only", async () => {
  const h = host(), klass = { object_type: "CLAS", object_name: "ZTEST" };
  const part = await h.tools.execute("read_sap_object", { ...klass, from_line: 1, limit: 2 });
  assert.equal(part.source, "CLASS ztest DEFINITION.\n  PUBLIC SECTION."); assert.equal(part.revision, "original-revision");
  assert.equal((await h.tools.execute("read_sap_object", { ...klass, class_name: "ztest" })).class, "ZTEST");
  assert.ok(!("from_line" in h.tools.schemas.find(t => t.name === "open_sap_object").inputSchema.properties));
  const edits = [{ method_name: "run", new_text: "  METHOD run.\n    RETURN.\n  ENDMETHOD." }];
  await assert.rejects(h.tools.execute("modify_sap_object", { ...klass, base_revision: "old", edits }), /changed in SAP/);
  await assert.rejects(h.tools.execute("modify_sap_object", { ...klass, base_revision: "original-revision", edits, source: "x" }), /not both/);
  await assert.rejects(h.tools.execute("modify_sap_object", { ...klass, base_revision: "original-revision", edits: [{ method_name: "gone", new_text: "x" }] }), /no method GONE/);
});
test("opening a package uses Object Navigator", async () => {
  const h = host();
  const result = await h.tools.execute("open_sap_object", { object_type: "DEVC", object_name: "Z_RIG" });
  assert.equal(result.opened, true);
  assert.equal(h.diffs.at(-1)[0], "vertex.tools");
  assert.deepEqual(JSON.parse(JSON.stringify(h.diffs.at(-1)[1])),
    { type: "DEVC", name: "Z_RIG", action: "navigator", systemName: "DEV" });
  assert.equal(h.documents.length, 0);
});
test("chained constructor method navigation opens implementation and replaces a clean tab", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" });
  const document = h.documents[0];
  document.text = "REPORT ztest.\nDATA(result) = NEW zcl_calc_facade( )->run( ).";
  document.saved = document.text;
  h.api.elementInfo = async () => null;
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/classes/zcl_calc_facade/source/main", line: 3, column: 12 });
  h.api.sourceAt = async () => "CLASS zcl_calc_facade DEFINITION.\n  PUBLIC SECTION.\n    METHODS run.\nENDCLASS.";
  document.selection = { active: { line: 1, character: document.text.split("\n")[1].indexOf("run") + 1 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.errors.length, 0);
  assert.ok(h.documents.length > 1, JSON.stringify({ infos: h.infos, diffs: h.diffs }));
  assert.equal(h.documents.at(-1).selection.start.line, 5);
  assert.ok(h.diffs.some(item => item[0] === "workbench.action.closeActiveEditor"));
  assert.equal(h.diffs.at(-1)[1].preview, true);
});

test("an AI change goes into the object's tab unsaved; nothing reaches SAP until the user saves", async () => {
  const h = host();
  const result = await h.tools.execute("modify_sap_object", { object_name: "ZTEST", object_type: "PROG", source: "REPORT ztest. WRITE 'fixed'." });
  assert.equal(result.changed_in_tab, true);
  const tab = h.documents[0];
  assert.equal(tab.uri.scheme, "vertex-sap");
  assert.equal(tab.text, "REPORT ztest. WRITE 'fixed'.");
  assert.equal(tab.isDirty, true);
  // No draft, no diff, no review panel - and no write.
  assert.equal(h.diffs.filter(d => d[0] === "vscode.diff").length, 0);
  assert.equal(h.panels.length, 0);
  assert.equal(h.writes.length, 0);
  await h.commands.get("vertex.saveAndActivate")();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].source, "REPORT ztest. WRITE 'fixed'.");
});
test("a breakpoint placed in the standard VERTEX editor gutter is synchronized to SAP", async () => {
  const h = host(), calls = [], cleared = [];
  h.tools.attachDebugger({
    async setBreakpointAt(args) { calls.push(args); return { id: 'sap-bp-1' }; },
    async clearBreakpoints(id) { cleared.push(id); }
  });
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  const point = { id: 'vs-bp-1', location: { uri: h.documents[0].uri, range: { start: { line: 0 } } }, condition: 'sy-subrc = 0' };
  h.fireBreakpoints({ added: [point] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/sap/bc/adt/programs/programs/ztest/source/main');
  assert.equal(calls[0].line, 1);
  assert.equal(calls[0].condition, 'sy-subrc = 0');
  assert.equal(calls[0].mode, 'stop');
  h.fireBreakpoints({ removed: [point] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(cleared, ['sap-bp-1']);
});
// A program's include takes its points at its own source: they were dropped before.
test("a breakpoint in an include's editor is synchronized to SAP at the include", async () => {
  const h = host(), calls = [];
  h.tools.attachDebugger({ async setBreakpointAt(args) { calls.push(args); return { id: 'sap-bp-2' }; }, async clearBreakpoints() {} });
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST_TOP', object_type: 'INCL' });
  h.fireBreakpoints({ added: [{ id: 'vs-bp-2', location: { uri: h.documents[0].uri, range: { start: { line: 2 } } } }] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(calls.map(c => [c.url, c.line]), [['/sap/bc/adt/programs/includes/ztest_top/source/main', 3]]);
});
test("an AI change is refused while the tab holds edits SAP does not have", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" });
  h.documents[0].text = "REPORT ztest. WRITE 'mine'.";
  await assert.rejects(h.tools.execute("modify_sap_object", { object_name: "ZTEST", object_type: "PROG", source: "REPORT ztest. WRITE 'ai'." }),
    /has changes that are not in SAP/);
  assert.equal(h.documents[0].text, "REPORT ztest. WRITE 'mine'.");
});
test("a new object is prepared as a draft; the UI applies the edited draft to the original system", async () => {
  const h = host();
  await h.tools.execute("create_sap_object", { object_type: "PROG", object_name: "ZTEST", package: "$TMP", description: "x", source: "draft" });
  assert.equal(h.writes.length, 0);
  assert.equal(h.diffs[0][0], "vscode.diff");
  h.documents[1].text = "user edited draft";
  h.switchSystem("QAS");
  await h.commands.get("vertex.applyCodeDraft")();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].source, "user edited draft");
  assert.equal(h.writes[0].transport, "DEVK900001");
  assert.match(h.prompts[0], /DEV/);
  assert.doesNotMatch(h.prompts[0], /QAS|test-secret/);
  assert.equal(h.errors.length, 0);
});

test("SAP editor save activates original system and clears dirty state", async () => {
  const h = host();
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  const doc = h.documents[0];
  assert.equal(doc.uri.scheme, 'vertex-sap');
  assert.equal(doc.isDirty, false);
  doc.text += "\nWRITE 'new'.";
  h.switchSystem('QAS');
  await h.commands.get('vertex.saveAndActivate')();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].source, doc.text);
  assert.match(h.prompts[0], /DEV/);
  assert.equal(doc.isDirty, false);
});
test("SAP save failure preserves unsaved editor contents", async () => {
  const h = host();
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  const doc = h.documents[0];
  doc.text += "\ninvalid code";
  h.api.apply = async () => { throw Error('Syntax check failed'); };
  await assert.rejects(doc.save(), /Syntax check failed/);
  assert.equal(doc.isDirty, true);
  assert.match(doc.text, /invalid code/);
});
test("AI drafts use the same review and apply only from its save action", async () => {
  const h = host();
  await h.tools.execute('create_sap_object', { object_type: 'PROG', object_name: 'ZTEST', package: '$TMP', description: 'x', source: 'replacement' });
  assert.match(h.panels[0].webview.html, /AI Code Change/);
  assert.equal(h.writes.length, 0);
  await h.panels[0].receive({ action: 'apply', approved: [0] });
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].source, 'replacement');
  await h.panels[0].receive({ action: 'apply', approved: [0] });
  assert.equal(h.writes.length, 1);
});
test("ASK AI hands the chat the chosen block, or all of them, without saving", async () => {
  const h = host();
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  h.documents[0].text = 'REPORT changed.';
  await h.tools.execute('review_sap_changes', {});
  await h.panels[0].receive({ action: 'ask', hunk: 0 });
  const action = h.diffs.find(d => d[0] === 'vertex.askReviewBlock');
  assert.equal(action[1].object, 'ZTEST');
  assert.equal(action[1].blocks.map(b => b.block).join(), '1');
  assert.match(JSON.stringify(action[1].blocks[0].after), /REPORT changed/);
  await h.panels[0].receive({ action: 'ask', all: true });
  assert.equal(h.diffs.filter(d => d[0] === 'vertex.askReviewBlock')[1][1].all, true);
  assert.equal(h.writes.length, 0);
});
test("the chip adds a block of the same review and the request carries the blocks after the question", () => {
  const review = require('../code-review');
  const after = 'A\nX\nC\nD\nE\nF\nG\nY';
  const parts = review.hunks('A\nB\nC\nD\nE\nF\nG\nH', after);
  let chip = review.mergeAsk(null, review.askContext(parts, [0], after, 'A4H', 'ZT'));
  assert.equal(review.askLabel(chip), 'Review · ZT · block 1');
  chip = review.mergeAsk(chip, review.askContext(parts, [1], after, 'A4H', 'ZT'));
  assert.equal(review.askLabel(chip), 'Review · ZT · all 2 blocks');
  const other = review.mergeAsk(chip, review.askContext(parts, [1], after, 'A4H', 'ZOTHER'));
  assert.equal(review.askLabel(other), 'Review · ZOTHER · block 2');
  assert.match(review.askRequest('why?', chip), /^why\?\n\nFormat: no headings; name only real problems, at most three[^\n]*\nExplain only the explicitly selected review blocks below\./);
  assert.match(review.askRequest('', chip), /^Answer briefly/);
});
for (const partial of [false, true]) {
  test((partial ? 'partial' : 'full') + " review updates editor saved state without another SAP write", async () => {
    const h = host();
    await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
    const doc = h.documents[0];
    doc.text = "REPORT changed.\nWRITE 'new'.";
    await h.tools.execute('review_sap_changes', {});
    if (partial) { doc.text += "\nWRITE 'later edit'."; }
    await h.panels[0].receive({ action: 'apply', approved: [0] });
    assert.equal(h.errors.length, 0);
    assert.equal(h.writes.length, 1);
    assert.equal(doc.isDirty, partial);
  });
}
test("declined review hunks stay dirty and are included in the next explicit save", async () => {
  const h = host(), execute = h.api.execute;
  h.api.execute = async (tool, args) => {
    const result = await execute(tool, args);
    return tool === 'read_sap_object' ? { ...result, source: 'one\nkeep\ntwo' } : result;
  };
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  const doc = h.documents[0];
  doc.text = 'ONE\nkeep\nTWO';
  const review = await h.tools.execute('review_sap_changes', {});
  assert.equal(review.hunks, 2);
  await h.panels[0].receive({ action: 'apply', approved: [0] });
  assert.equal(h.writes[0].source, 'ONE\nkeep\ntwo');
  assert.equal(doc.isDirty, true);
  await doc.save();
  assert.equal(h.writes[1].source, 'ONE\nkeep\nTWO');
  assert.equal(doc.isDirty, false);
});
test("editing while the confirmation is open prevents applying unreviewed text", async () => {
  const h = host();
  await h.tools.execute("create_sap_object", { object_type: "PROG", object_name: "ZTEST", package: "$TMP", description: "x", source: "draft" });
  h.mutate();
  await h.commands.get("vertex.applyCodeDraft")();
  assert.equal(h.writes.length, 0);
  assert.match(h.errors[0], /changed during confirmation/);
});

test("open from chat opens editable source in the active group, preserves edits and supplies follow-up context", async () => {
  const h = host();
  const result = await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" });
  assert.equal(result.opened, true);
  assert.equal(result.source, undefined);
  // The active editor's group, or the first when none is active: no new group beside.
  assert.equal(h.diffs[0][1].viewColumn, 1);
  h.documents[0].text = "REPORT ztest. WRITE 'edited'.";
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" });
  assert.equal(h.documents.length, 1);
  assert.equal(h.tools.editorContext().source, h.documents[0].text);
  assert.equal(h.tools.editorContext().base_revision, "original-revision");
  assert.equal(h.writes.length, 0);
});
test("F12 moves between a class method declaration and its implementation", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS", include: "implementations" });
  const definition = h.definitions[0].provider;
  const toDefinition = await definition.provideDefinition(h.documents[0], { line: 1, character: 9 });
  assert.match(toDefinition.uri.toString(), /\.definitions\.abap$/);
  assert.equal(toDefinition.range.start.line, 2);
  const toImplementation = await definition.provideDefinition(h.documents[1], { line: 2, character: 12 });
  assert.match(toImplementation.uri.toString(), /\.implementations\.abap$/);
  assert.equal(toImplementation.range.start.line, 1);
});
test("editor method hover shows its signature", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 5, character: 9 });
  assert.equal(hover.contents[0].value, "IMPORTING\n  iv_text TYPE string");
});
test("VERTEX method navigation command opens the counterpart at the method name", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS", include: "implementations" });
  h.documents[0].selection = { active: { line: 1, character: 9 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 2);
  assert.match(h.documents[1].uri.toString(), /\.definitions\.abap$/);
});
test("structural navigation matches nested DO and LOOP blocks", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = ["METHOD run.", "  DO 2 TIMES.", "    LOOP AT it_tab INTO DATA(ls_row).", "    ENDLOOP.", "  ENDDO.", "ENDMETHOD."].join("\n");
  h.documents[0].selection = { active: { line: 1, character: 4 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 4);
  h.documents[0].selection = { active: { line: 3, character: 6 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 2);
});
test("ENDCLASS goes to its CLASS and back; a DEFERRED class is no block", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = ["CLASS lcl DEFINITION DEFERRED.", "CLASS lcl DEFINITION.", "  PUBLIC SECTION.", "ENDCLASS."].join("\n");
  h.documents[0].selection = { active: { line: 3, character: 2 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 1);
});
test("in a program a local method goes from its METHODS to its METHOD in its own class", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZPROG", object_type: "PROG" });
  h.documents[0].text = ["CLASS lcl_a DEFINITION.", "  PUBLIC SECTION.", "    CLASS-METHODS run.", "ENDCLASS.",
    "CLASS lcl_b DEFINITION.", "  PUBLIC SECTION.", "    METHODS run.", "ENDCLASS.",
    "CLASS lcl_b IMPLEMENTATION.", "  METHOD run.", "  ENDMETHOD.", "ENDCLASS.",
    "CLASS lcl_a IMPLEMENTATION.", "  METHOD run.", "  ENDMETHOD.", "ENDCLASS."].join("\n");
  h.documents[0].selection = { active: { line: 2, character: 19 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 13);
  h.documents[0].selection = { active: { line: 9, character: 10 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 6);
});
test("a local class named in the source is found in it, with no request to SAP", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZPROG", object_type: "PROG" });
  h.documents[0].text = ["CLASS lcl_page DEFINITION DEFERRED.", "CLASS lcl_page DEFINITION.", "ENDCLASS.", "DATA lo TYPE REF TO lcl_page."].join("\n");
  h.documents[0].selection = { active: { line: 3, character: 22 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 1);
});
test("a static call of a local class's method goes to its METHOD in this source", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZPROG", object_type: "PROG" });
  h.documents[0].text = ["CLASS lcl_bar DEFINITION.", "ENDCLASS.", "CLASS lcl_bar IMPLEMENTATION.", "  METHOD create.", "  ENDMETHOD.", "ENDCLASS.",
    "START-OF-SELECTION.", "  lo = lcl_bar=>create( 'x' )."].join("\n");
  h.documents[0].selection = { active: { line: 7, character: 18 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.deepEqual([h.errors, h.documents[0].selection.start && h.documents[0].selection.start.line], [[], 3]);
});
// A program keeps its local class in an include: the call goes there, not to SAP as a global class.
test("a static call of a local class implemented in an include goes to its METHOD in that include", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZPROG", object_type: "PROG" });
  h.documents[0].text = ["REPORT zprog.", "INCLUDE zp_c01.", "START-OF-SELECTION.", "  lcl_app=>main( )."].join("\n");
  h.documents[0].selection = { active: { line: 3, character: 13 } };
  await h.commands.get("vertex.goToClassMethod")();
  const shown = h.documents.find(d => /zp_c01/i.test(String(d.uri)));
  assert.deepEqual([h.errors, !!shown, shown && shown.selection && shown.selection.start.line], [[], true, 1]);
});
test("a local class's DEFINITION and IMPLEMENTATION lead to each other by its name", async () => {
  const text = ["CLASS lcl_page DEFINITION.", "ENDCLASS.", "CLASS lcl_page IMPLEMENTATION.", "ENDCLASS."].join("\n");
  for (const [from, to] of [[0, 2], [2, 0]]) {
    const h = host();
    await h.tools.execute("open_sap_object", { object_name: "ZPROG", object_type: "PROG" });
    h.documents[0].text = text;
    h.documents[0].selection = { active: { line: from, character: 8 } };
    await h.commands.get("vertex.goToClassMethod")();
    assert.deepEqual([h.errors, h.documents[0].selection.start && h.documents[0].selection.start.line], [[], to]);
  }
});
test("structural navigation walks IF and CASE sibling branches without entering nested blocks", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = ["METHOD run.", "  IF outer = abap_true.", "    IF inner = abap_true.", "    ELSE.", "    ENDIF.", "  ELSEIF next = abap_true.", "  ELSE.", "  ENDIF.", "  CASE kind.", "    WHEN 'A'.", "      CASE nested.", "        WHEN 'X'.", "      ENDCASE.", "    WHEN OTHERS.", "  ENDCASE.", "ENDMETHOD."].join("\n");
  // Double-click: from the opening straight to the end, and back.
  const click = async (line, from, to) => {
    const selection = { isEmpty: false, start: { line, character: from }, end: { line, character: to }, active: { line, character: to } };
    h.documents[0].getText = function (part) { return part ? this.text.split("\n")[line].slice(from, to) : this.text; };
    const editor = { document: h.documents[0], selection };
    // A double-click is the click that places the cursor inside the word, and
    // only then the selection of the whole word.
    const first = { isEmpty: true, start: { line, character: from }, end: { line, character: from }, active: { line, character: from } };
    h.selectionListeners[0]({ kind: 2, selections: [first], textEditor: { document: h.documents[0], selection: first } });
    h.selectionListeners[0]({ kind: 2, selections: [selection], textEditor: editor });
    // The jump waits for abaplint's parse of the document.
    for (let waited = 0; !editor.selection.start || editor.selection.start.line === line; waited += 20) {
      if (waited > 10000) break;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return editor.selection.start.line;
  };
  assert.equal(await click(1, 2, 4), 7);
  assert.equal(await click(8, 2, 6), 14);
  assert.equal(await click(14, 2, 9), 8);
  // F12 (the command) walks the branches.
  h.documents[0].selection = { active: { line: 1, character: 4 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 5);
  // Ctrl+click: through the branches as well.
  const go = async (line, character) => (await h.definitions[0].provider.provideDefinition(h.documents[0], { line, character })).range.start.line;
  assert.equal(await go(1, 4), 5);
  assert.equal(await go(5, 6), 6);
  assert.equal(await go(8, 6), 9);
  assert.equal(await go(9, 6), 13);
});
test("class main source navigation is local and makes no second SAP read", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].selection = { active: { line: 5, character: 9 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 1);
  assert.equal(h.documents[0].selection.start.line, 2);
  assert.equal(h.diffs.filter(item => item[0] === "open").length, 1);
});
test("an unqualified local method call goes to its implementation", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].selection = { active: { line: 10, character: 5 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 1);
  assert.equal(h.documents[0].selection.start.line, 5);
});
test("a name's hover is what SAP says about it, asked at the cursor of the tab's source", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const asked = [];
  h.api.elementInfo = async (...args) => { asked.push(args); return { name: "LV_COUNT", type: "CLAS/OA",
    doc: "", components: [] }; };
  // SAP's navigation points at "    DATA lv_count TYPE i." - line 9, where the name starts.
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/classes/ztest/source/main#start=9,9", line: 9, column: 9 });
  // Line 10 of the source is "    lv_count = 1."; the name starts at column 4.
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 });
  assert.deepEqual(asked[0].slice(2), [10, 4]);
  assert.equal(asked[0][0], "/sap/bc/adt/oo/classes/ztest/source/main");
  assert.equal(asked[0][1], h.documents[0].getText());
  // What it is, from the element info; how it is declared, from the line.
  assert.equal(hover.contents[0].value, "attribute: lv_count TYPE i");
  // The same hover again is answered from the cache.
  await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 });
  assert.equal(asked.length, 1);
});
test("go to follows SAP's definition inside the tab, and back", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const asked = [];
  h.api.elementInfo = async () => null;
  h.api.definition = async (...args) => { asked.push(args);
    return { url: "/sap/bc/adt/oo/classes/ztest/source/main#start=9,9", line: 9, column: 9 }; };
  h.documents[0].selection = { active: { line: 9, character: 7 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.deepEqual(asked[0].slice(2), [10, 4, 12]);
  assert.equal(h.documents[0].selection.start.line, 8);
  await h.commands.get("vertex.navigateBack")();
  assert.equal(h.documents[0].selection.start.line, 9);
});
test("a name declared in a type pool is described and opened from that pool's source", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const read = [];
  h.api.elementInfo = async () => ({ name: "LV_COUNT", type: "PROG/PY", doc: "", components: [] });
  h.api.definition = async () => ({ url: "/sap/bc/adt/ddic/typegroups/abap/source/main#start=3,7", line: 3, column: 7 });
  h.api.sourceAt = async url => { read.push(url); return "TYPE-POOL abap.\n\nTYPES: lv_count TYPE c LENGTH 1.\n"; };
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 });
  assert.equal(hover.contents[0].value, "type: lv_count TYPE c LENGTH 1");
  h.documents[0].selection = { active: { line: 9, character: 7 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.deepEqual(read, ["/sap/bc/adt/ddic/typegroups/abap/source/main"]);
  const opened = h.documents.at(-1);
  assert.match(opened.uri.toString(), /^vertex-source:.*ABAP%20\(read-only\)\.abap$/);
  assert.deepEqual([opened.selection.start.line, opened.selection.start.character], [2, 7]);
  // Inside the read-only view SAP is asked about its own source URL.
  opened.text = "TYPE-POOL abap.\n\nTYPES: lv_count TYPE c LENGTH 1.\n";
  const asked = [];
  h.api.elementInfo = async (...args) => { asked.push(args[0]); return { name: "LV_COUNT", type: "PROG/PY", doc: "", components: [] }; };
  h.api.definition = async () => ({ url: "/sap/bc/adt/ddic/typegroups/abap/source/main", line: 3, column: 7 });
  const inner = await h.hovers[0].provider.provideHover(opened, { line: 2, character: 9 });
  assert.deepEqual(asked, ["/sap/bc/adt/ddic/typegroups/abap/source/main"]);
  assert.equal(inner.contents[0].value, "type: lv_count TYPE c LENGTH 1");
});
test("a name declared in an interface opens that interface as a VERTEX tab", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.api.elementInfo = async () => null;
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/interfaces/zif_types/source/main#start=2,8", line: 2, column: 8 });
  h.api.sourceAt = async () => "INTERFACE zif_types PUBLIC.\n  TYPES lv_count TYPE i.\nENDINTERFACE.\n";
  const execute = h.api.execute, reads = [];
  h.api.execute = async (tool, args) => { if (tool === "read_sap_object") { reads.push(args); } return execute(tool, args); };
  h.documents[0].selection = { active: { line: 9, character: 7 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(JSON.stringify(reads.at(-1)), JSON.stringify({ object_type: "INTF", object_name: "ZIF_TYPES" }));
  assert.match(h.documents.at(-1).uri.toString(), /^vertex-sap:.*\/INTF\/ZIF_TYPES\.abap$/);
  assert.equal(h.documents.at(-1).selection.start.line, 1);
});
test("an interface method invocation never falls back to its METHODS declaration", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = "METHOD run.\n  DATA lo_strategy TYPE REF TO zif_pricing_strategy.\n  lo_strategy->calculate_base( ).\nENDMETHOD.";
  h.documents[0].saved = h.documents[0].text;
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/interfaces/zif_pricing_strategy/source/main", line: 2, column: 10 });
  h.documents[0].selection = { active: { line: 2, character: 18 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 1);
});
test("on the declaration itself SAP's info answer is not an error: the line is the declaration", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = "TYPES:\n  BEGIN OF ty_diff_op,\n    op(1) TYPE c,\n  END OF ty_diff_op.\n";
  h.api.elementInfo = async () => null;
  h.api.definition = async () => { throw new Error("Definition location found; where-used list may be possible"); };
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 1, character: 14 });
  assert.equal(hover.contents[0].value, "BEGIN OF ty_diff_op");
});
test("NEW on a class opens its constructor", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = "METHOD caller.\n  go_popup = NEW zcl_other( i_name = 'X' ).\nENDMETHOD.\n";
  h.documents[0].saved = h.documents[0].text;
  h.api.elementInfo = async () => null;
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/classes/zcl_other/source/main" });
  const execute = h.api.execute;
  h.api.execute = async (tool, args) => {
    const data = await execute(tool, args);
    return args.object_name === "ZCL_OTHER" ? { ...data, source: data.source.replace("METHOD do_it.", "METHOD do_it.\n  ENDMETHOD.\n  METHOD constructor.") } : data;
  };
  h.documents[0].selection = { active: { line: 1, character: 20 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.match(h.documents.at(-1).uri.toString(), /\/CLAS\/ZCL_OTHER\.abap$/);
  assert.equal(h.documents.at(-1).selection.start.line, 7);
});
test("a standalone namespaced ABAP class uses SAP-style method and block navigation", async () => {
  const h = host();
  const source = ["CLASS /clin/cl_request DEFINITION", "  PUBLIC.", "  PUBLIC SECTION.",
    "    TYPES ty_count TYPE i.", "    CLASS-METHODS parse_filters IMPORTING iv_count TYPE ty_count.", "ENDCLASS.",
    "CLASS /clin/cl_request IMPLEMENTATION.", "  METHOD parse_filters.", "    DATA lv_count TYPE ty_count.",
    "    lv_count = iv_count.", "  ENDMETHOD.", "ENDCLASS."].join("\n");
  const document = { languageId: "abap", getText: () => source, uri: { scheme: "file",
    fsPath: "C:/standalone/#clin#cl_request.clas.abap", toString: () => "file:///C:/standalone/%23clin%23cl_request.clas.abap" } };
  const editor = { document, selection: { active: { line: 4, character: 20 } } };
  h.setActive(editor);
  const definition = h.definitions[0].provider.provideDefinition;
  const targetLine = async (line, character) => (await definition(document, { line, character })).range.start.line;
  assert.equal(await targetLine(4, 20), 7);
  assert.equal(await targetLine(7, 10), 4);
  assert.equal(await targetLine(0, 10), 6);
  assert.equal(await targetLine(6, 2), 11);
  const implementation = await h.implementations[0].provider.provideImplementation(document, { line: 4, character: 20 });
  assert.equal(implementation.range.start.line, 7);
  const type = await h.typeDefinitions[0].provider.provideTypeDefinition(document, { line: 9, character: 6 });
  assert.equal(type?.range.start.line, 3);
  const references = await h.references[0].provideReferences(document, { line: 9, character: 6 });
  assert.ok(references.some(result => result.range.start.line === 9));
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(editor.selection.start.line, 7);
  await h.commands.get("vertex.navigateBack")();
  assert.equal(editor.selection.start.line, 4);
  const [onSelection] = h.selectionListeners;
  const mouse = selection => onSelection({ textEditor: editor, selections: [selection], kind: 2 });
  mouse({ isEmpty: true, active: { line: 4, character: 20 } });
  document.getText = selection => selection ? "parse_filters" : source;
  mouse({ isEmpty: false, active: { line: 4, character: 31 } });
  for (let wait = 0; editor.selection.start.line !== 7 && wait < 20; wait++) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(editor.selection.start.line, 7);
});
test("outline: a class is its sections and methods, each method at its implementation", async () => {
  const h = host();
  const source = ["CLASS zcl_popup DEFINITION PUBLIC.", "  PUBLIC SECTION.", "    METHODS: constructor IMPORTING iv TYPE i,",
    "      show.", "  PRIVATE SECTION.", "    CLASS-METHODS build.", "ENDCLASS.", "CLASS zcl_popup IMPLEMENTATION.",
    "  METHOD constructor.", "  ENDMETHOD.", "  METHOD show.", "  ENDMETHOD.", "  METHOD build.", "  ENDMETHOD.", "ENDCLASS."].join("\n");
  const tree = h.symbols[0].provider.provideDocumentSymbols({ getText: () => source });
  const flat = items => items.map(item => [item.name, item.selectionRange.start.line, flat(item.children)]);
  assert.equal(JSON.stringify(flat(tree)), JSON.stringify([["zcl_popup", 0, [
    ["PUBLIC SECTION", 1, [["constructor", 8, []], ["show", 10, []]]],
    ["PRIVATE SECTION", 4, [["build", 12, []]]],
    ["ENDCLASS (definition)", 6, []],
    ["IMPLEMENTATION", 7, []],
    ["ENDCLASS (implementation)", 14, []]]]]));
  assert.equal(tree[0].range.end.line, 14);
});
test("outline: a program is its events, forms, modules and local classes", async () => {
  const h = host();
  const source = ["REPORT ztest.", "CLASS lcl DEFINITION DEFERRED.", "INITIALIZATION.", "  PERFORM init.", "START-OF-SELECTION.",
    "  WRITE 'x'.", "FORM init.", "ENDFORM.", "MODULE status_0100 OUTPUT.", "ENDMODULE.", "CLASS lcl DEFINITION.", "  PUBLIC SECTION.",
    "    METHODS run.", "ENDCLASS.", "CLASS lcl IMPLEMENTATION.", "  METHOD run.", "  ENDMETHOD.", "ENDCLASS."].join("\n");
  const tree = h.symbols[0].provider.provideDocumentSymbols({ getText: () => source });
  assert.equal(JSON.stringify(tree.map(item => [item.name, item.detail, item.range.start.line, item.range.end.line])), JSON.stringify([
    ["INITIALIZATION", "event", 2, 3], ["START-OF-SELECTION", "event", 4, 5], ["init", "form", 6, 7],
    ["status_0100", "module", 8, 9], ["lcl", "", 10, 17]]));
  assert.equal(tree[4].children[0].children[0].selectionRange.start.line, 15);
});
test("a data element's hover names its domain, type and length", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const read = [];
  h.api.elementInfo = async () => ({ name: "versno", type: "DTEL/DE", doc: "", components: [] });
  h.api.definition = async () => ({ url: "/sap/bc/adt/ddic/dataelements/versno" });
  h.api.dataElement = async name => { read.push(name); return { typeName: "versno", dataType: "NUMC", dataTypeLength: 5 }; };
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 });
  assert.equal(hover.contents[0].value, "versno  (DTEL/DE)\ndomain: VERSNO  NUMC 5");
  await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 });
  assert.deepEqual(read, ["versno"]);
});
test("SAP failing to describe a name is said in the hover, not dropped", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.api.elementInfo = async () => { throw new Error("HTTP 500"); };
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 });
  assert.match(hover.contents[0].value, /SAP could not describe this name - HTTP 500/);
});
test("a keyword SAP answers with 400 for gets no hover", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.api.elementInfo = async () => { throw Object.assign(new Error("Incorrect cursor position"), { err: 400 }); };
  assert.equal(await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 7 }), undefined);
});
test("a static class call opens its method implementation", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].selection = { active: { line: 11, character: 16 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 2);
  assert.match(h.documents[1].uri.toString(), /\/CLAS\/ZCL_OTHER\.abap$/);
  assert.equal(h.documents[1].selection.start.line, 5);
});
test("double-click on the method after => opens that method", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const line = h.documents[0].text.split("\n")[11], from = line.indexOf("do_it"), to = from + "do_it".length;
  h.documents[0].getText = function (selection) { return selection ? line.slice(selection.start.character, selection.end.character) : this.text; };
  const selection = { isEmpty: false, start: { line: 11, character: from }, end: { line: 11, character: to }, active: { line: 11, character: to } };
  const first = { isEmpty: true, start: { line: 11, character: from }, end: { line: 11, character: from }, active: { line: 11, character: from } };
  h.selectionListeners[0]({ kind: 2, selections: [first], textEditor: { document: h.documents[0], selection: first } });
  h.selectionListeners[0]({ kind: 2, selections: [selection], textEditor: { document: h.documents[0], selection } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(h.documents.length, 2);
  assert.match(h.documents[1].uri.toString(), /\/CLAS\/ZCL_OTHER\.abap$/);
  assert.equal(h.documents[1].selection.start.line, 5);
});
test("a mouse drag that ends up covering one identifier does not navigate", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const line = h.documents[0].text.split("\n")[11], from = line.indexOf("do_it"), to = from + "do_it".length;
  h.documents[0].getText = function (selection) { return selection ? line.slice(selection.start.character, selection.end.character) : this.text; };
  // The drag starts before the word and grows through it; the moment every
  // character is covered the selection must stay where the user put it.
  const drag = (start, character, isEmpty) => {
    const selection = { isEmpty, start: { line: 11, character: start }, end: { line: 11, character }, active: { line: 11, character } };
    h.selectionListeners[0]({ kind: 2, selections: [selection], textEditor: { document: h.documents[0], selection } });
  };
  drag(from - 1, from - 1, true);
  drag(from - 1, from + 2, false);
  drag(from - 1, to, false);
  drag(from, to, false);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(h.documents.length, 1);
});
test("an instance method call opens the class inferred from its local reference", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = ["METHOD caller.", "  DATA mo_split_2p_wrap TYPE REF TO zcl_other.", "  mo_split_2p_wrap->do_it( ).", "ENDMETHOD."].join("\n");
  h.documents[0].saved = h.documents[0].text;
  h.documents[0].selection = { active: { line: 2, character: 23 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 2);
  assert.match(h.documents[1].uri.toString(), /\/CLAS\/ZCL_OTHER\.abap$/);
  assert.equal(h.documents[1].selection.start.line, 5);
  assert.equal(h.diffs.at(-1)[0], "open");
  assert.equal(h.diffs.at(-1)[1].preview, true);
  assert.equal(h.diffs.at(-1)[1].viewColumn, -1);
});
test("a dirty source keeps contextual navigation in the active editor group", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = ["METHOD caller.", " DATA mo_split_2p_wrap TYPE REF TO zcl_other.", " mo_split_2p_wrap->do_it( ).", "ENDMETHOD."].join("\n");
  h.documents[0].saved = "original";
  h.documents[0].selection = { active: { line: 2, character: 23 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.diffs.at(-1)[0], "open");
  assert.equal(h.diffs.at(-1)[1].preview, true);
  assert.equal(h.diffs.at(-1)[1].viewColumn, -1);
});
test("static class method hover loads and caches its signature", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 11, character: 16 });
  assert.equal(hover.contents[0].value, "Declared in ZCL_OTHER\n\nIMPORTING\n  iv_name TYPE string");
});
test("a class name in TYPE REF TO opens that class", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = "DATA mo_other TYPE REF TO zcl_other.\n";
  h.documents[0].selection = { active: { line: 0, character: 27 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 2);
  assert.match(h.documents[1].uri.toString(), /\/CLAS\/ZCL_OTHER\.abap$/);
});
test("CALL FUNCTION opens the function module source", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].selection = { active: { line: 12, character: 20 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents.length, 2);
  assert.match(h.documents[1].uri.toString(), /\/FUNC\/Z_FOO\.abap$/);
});
test("a parameter SAP locates at its method is found in that METHODS statement", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text = ["CLASS ztest DEFINITION.", " PUBLIC SECTION.",
    "  METHODS constructor", "   IMPORTING", "    !i_object_type TYPE string",
    "    !is_settings TYPE zif_ave_object=>ty_settings OPTIONAL .", "  METHODS show .",
    "ENDCLASS.", "CLASS ztest IMPLEMENTATION.", " METHOD constructor.",
    "  IF is_settings IS SUPPLIED.", "  ENDIF.", " ENDMETHOD.", "ENDCLASS."].join("\n");
  h.api.elementInfo = async () => ({ name: "IS_SETTINGS", type: "", doc: "", components: [] });
  // ADT answers a parameter with its method: line 3, the column of "constructor".
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/classes/ztest/source/main", line: 3, column: 10 });
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 10, character: 8 });
  assert.equal(hover.contents[0].value, "is_settings TYPE zif_ave_object=>ty_settings OPTIONAL");
  h.documents[0].selection = { active: { line: 10, character: 8 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.documents[0].selection.start.line, 5);
  assert.equal(h.documents[0].selection.start.character, 5);
});

test("Run ABAP Unit Tests reports each method in the Test Explorer, a failure at its line", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.setUnitResult([{ "adtcore:name": "LTC_A", alerts: [], testmethods: [
    { "adtcore:name": "OK", executionTime: 0.012, alerts: [] },
    { "adtcore:name": "BROKEN", executionTime: 0.5, alerts: [{ kind: "failedAssertion", severity: "critical",
      title: "Expected 1, got 2", details: ["Test BROKEN"], stack: [
        { "adtcore:uri": "/sap/bc/adt/oo/classes/ztest/includes/testclasses#start=19,4" }] }] }] }]);
  await h.commands.get("vertex.runUnitTests")();
  assert.deepEqual(h.unitRuns, ["/sap/bc/adt/oo/classes/ztest"]);
  const run = h.testRuns[0];
  assert.equal(run.ended, true);
  assert.deepEqual(run.results[0], ["passed", "ok", 12]);
  const [state, label, messages, ms] = run.results[1];
  assert.deepEqual([state, label, ms], ["failed", "broken", 500]);
  assert.equal(messages[0].message, "Expected 1, got 2\nTest BROKEN");
  assert.match(messages[0].location.uri.toString(), /ZTEST\.testclasses\.abap$/);
  assert.deepEqual([messages[0].location.range.start.line, messages[0].location.range.start.character], [18, 4]);
});
test("Run ABAP Unit Tests refuses a tab with changes SAP does not have", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text += "\n* edit";
  await h.commands.get("vertex.runUnitTests")();
  assert.equal(h.unitRuns.length, 0);
  assert.match(h.errors[0], /Save & Activate first/);
});

test("run_abap_unit answers the assistant with the counts and the failures, not only the Test Explorer", async () => {
  const h = host();
  h.setUnitResult([{ "adtcore:name": "LTC_A", alerts: [], testmethods: [
    { "adtcore:name": "OK", executionTime: 0.012, alerts: [] },
    { "adtcore:name": "BROKEN", executionTime: 0.5, alerts: [{ kind: "failedAssertion", severity: "critical",
      title: "Expected 1, got 2", details: [], stack: [] }] }] }]);
  const answer = await h.tools.execute("run_abap_unit", { object_name: "ZTEST", object_type: "CLAS" });
  assert.deepEqual(h.unitRuns, ["/sap/bc/adt/oo/classes/ztest"]);
  assert.deepEqual([answer.object_name, answer.test_classes, answer.passed, answer.failed],
    ["ZTEST", 1, 1, 1]);
  assert.deepEqual(JSON.parse(JSON.stringify(answer.failures)),
    [{ test_class: "LTC_A", test_method: "BROKEN", message: "Expected 1, got 2" }]);
});

test("run_abap_unit says an object has no test classes, and refuses what is not a class or a program", async () => {
  const h = host();
  const empty = await h.tools.execute("run_abap_unit", { object_name: "ZTEST", object_type: "CLAS" });
  assert.deepEqual([empty.test_classes, empty.note], [0, "SAP ran no test classes for this object."]);
  await assert.rejects(h.tools.execute("run_abap_unit", { object_name: "Z_FOO", object_type: "FUNC" }),
    /ABAP Unit runs for a class or a program/);
});

test("run_atc_check answers the assistant with the variant and the findings", async () => {
  const h = host();
  h.setAtcResult({ variant: "DEFAULT", infos: [], findings: [
    { object_name: "ZTEST", priority: 1, check: "Extended check", message: "Unused variable",
      uri: "/sap/bc/adt/oo/classes/ztest/source/main", line: 3, column: 2 }] });
  const answer = await h.tools.execute("run_atc_check", { object_name: "ZTEST", object_type: "CLAS" });
  assert.deepEqual(h.atcRuns, ["/sap/bc/adt/oo/classes/ztest"]);
  assert.deepEqual([answer.checked, answer.variant, answer.findings], ["ZTEST", "DEFAULT", 1]);
  assert.deepEqual(JSON.parse(JSON.stringify(answer.shown)), [{ object_name: "ZTEST", priority: 1,
    check: "Extended check", message: "Unused variable", line: 3 }]);
});

test("run_sap_select reads rows through ADT's data preview and refuses anything but SELECT", async () => {
  const h = host(), asked = [];
  h.api.query = async (sql, rows) => { asked.push([sql, rows]); return { columns: [{ name: "SPRAS" }, { name: "DESCRIPTION" }], values: [{ SPRAS: "E", DESCRIPTION: "Notification History" }] }; };
  const answer = await h.tools.execute("run_sap_select", { sql: "SELECT spras, description FROM powl_type_t WHERE type = 'X'" });
  assert.deepEqual(asked, [["SELECT spras, description FROM powl_type_t WHERE type = 'X'", 100]]);
  assert.deepEqual(JSON.parse(JSON.stringify(answer)), { columns: ["SPRAS", "DESCRIPTION"], rows: [{ SPRAS: "E", DESCRIPTION: "Notification History" }], row_count: 1 });
  const capped = await h.tools.execute("run_sap_select", { sql: "select * from t000", max_rows: 1 });
  assert.match(capped.note, /Stopped at max_rows \(1\)/);
  await assert.rejects(h.tools.execute("run_sap_select", { sql: "DELETE FROM ztab" }), /runs one SELECT statement/);
  const schema = h.tools.schemas.find(tool => tool.name === "run_sap_select");
  assert.ok(schema.annotations.readOnlyHint);
  assert.ok(schema.inputSchema.properties.system);
});

test("publish_sap_service_binding asks the user, then publishes through ADT and says what SAP did", async () => {
  const h = host(), calls = [];
  h.api.publishBinding = async (binding, publish) => { calls.push([binding, publish]);
    return { binding, odata_version: "V4", service_version: "0001", published_before: false, published: publish, severity: "OK", message: binding + " published locally" }; };
  const answer = await h.tools.execute("publish_sap_service_binding", { binding: "zui_travel_o4" });
  assert.deepEqual(calls, [["ZUI_TRAVEL_O4", true]]);
  assert.match(h.prompts.at(-1), /^Publish service binding ZUI_TRAVEL_O4 in DEV \/ USER \/ 100\?$/);
  assert.equal(answer.published, true);
  await h.tools.execute("publish_sap_service_binding", { binding: "ZUI_TRAVEL_O4", action: "unpublish" });
  assert.deepEqual(calls.at(-1), ["ZUI_TRAVEL_O4", false]);
  assert.match(h.prompts.at(-1), /^Unpublish service binding ZUI_TRAVEL_O4/);
  const schema = h.tools.schemas.find(tool => tool.name === "publish_sap_service_binding");
  assert.equal(schema.annotations.readOnlyHint, false);
  assert.ok(schema.inputSchema.properties.system);
});

test("the two run tools are offered to the assistant, each taking a system", () => {
  const h = host();
  const named = name => h.tools.schemas.find(tool => tool.name === name);
  for (const name of ["run_abap_unit", "run_atc_check"]) {
    assert.ok(named(name), name + " is not in the schemas");
    assert.ok(named(name).inputSchema.properties.system, name + " does not take a system");
    assert.deepEqual([...named(name).inputSchema.required], ["object_name", "object_type"]);
  }
  assert.deepEqual([...named("run_abap_unit").inputSchema.properties.object_type.enum], ["CLAS", "PROG"]);
});

test("Run ATC Check puts each finding in Problems at its line, by priority; a new run replaces the last", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.setAtcResult({ variant: "DEFAULT", infos: [], findings: [
    { object_name: "ZTEST", priority: 1, check: "Extended check", message: "Unused variable", uri: "/sap/bc/adt/oo/classes/ztest/source/main", line: 3, column: 2 },
    { object_name: "ZTEST", priority: 3, check: "Naming", message: "Prefix", uri: "/sap/bc/adt/oo/classes/ztest/includes/testclasses", line: 7, column: 0 }] });
  await h.commands.get("vertex.runAtc")();
  assert.deepEqual(h.atcRuns, ["/sap/bc/adt/oo/classes/ztest"]);
  const main = [...h.problems.entries()].find(([uri]) => /ZTEST\.abap$/.test(uri))[1];
  assert.deepEqual([main[0].message, main[0].severity, main[0].code, main[0].range.start.line, main[0].range.start.character],
    ["Unused variable", 0, "Extended check", 2, 2]);
  const tests = [...h.problems.entries()].find(([uri]) => /testclasses\.abap$/.test(uri))[1];
  assert.equal(tests[0].severity, 2);
  assert.match(h.infos.at(-1), /ZTEST: 2 finding\(s\) \(variant DEFAULT\)/);
  h.setAtcResult({ variant: "DEFAULT", infos: [], findings: [] });
  await h.commands.get("vertex.runAtc")();
  assert.equal(h.problems.size, 0);
  assert.match(h.infos.at(-1), /no findings/);
});

test("Run ATC Check on a function module checks its function group", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "Z_FOO", object_type: "FUNC" });
  await h.commands.get("vertex.runAtc")();
  assert.deepEqual(h.atcRuns, ["/sap/bc/adt/functions/groups/z_grp"]);
  assert.match(h.infos.at(-1), /function group Z_GRP of Z_FOO: no findings/);
});

test("where-used gives each place as a location in the tab of its object; a place VERTEX cannot open is named", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const tab = h.documents[0];
  h.setUsedResult([
    { object: "ZTEST", uri: "/sap/bc/adt/oo/classes/ztest/source/main", line: 11, column: 4, end_line: 11, end_column: 7 },
    { object: "ZINCL", uri: "/sap/bc/adt/programs/includes/zincl/source/main", line: 3, column: 0, end_line: 3, end_column: 3 }]);
  const found = await h.references[0].provideReferences(tab, { line: 6, character: 10 });
  assert.equal(h.usedAsks.length, 1);
  assert.deepEqual(h.usedAsks[0].slice(1), [7, 2]);
  assert.equal(found.length, 1);
  assert.match(found[0].uri.toString(), /ZTEST\.abap$/);
  assert.deepEqual([found[0].range.start.line, found[0].range.start.character, found[0].range.end.character], [10, 4, 7]);
  assert.match(h.warnings.at(-1), /programs\/includes\/zincl/);
});
test("where-used refuses a tab with changes SAP does not have", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  h.documents[0].text += "\n* edit";
  await assert.rejects(h.references[0].provideReferences(h.documents[0], { line: 6, character: 10 }), /Save & Activate first/);
  assert.equal(h.usedAsks.length, 0);
});
test("ABAP Documentation shows SAP's page for the cursor, without its scripts", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const editor = { document: h.documents[0], selection: { active: { line: 9, character: 4 } } };
  h.setActive(editor);
  await h.commands.get("vertex.abapDocumentation")();
  assert.deepEqual(h.docAsks[0].slice(1), [10, 4]);
  const page = h.panels.at(-1).webview.html;
  assert.match(page, /<h1>DATA<\/h1>/);
  assert.doesNotMatch(page, /alert/);
  assert.match(page, /var\(--vscode-editor-background\)/);
});

test("a point removed in the debugger's window is removed from the editor too, or it returns with the next reload", async () => {
  const h = host(), watchers = [];
  let list = [];
  h.tools.attachDebugger({
    watch: fn => { watchers.push(fn); return { dispose() {} }; },
    picture: () => ({ breakpoints: list, stopped: null }),
    async setBreakpointAt() { list = [{ id: 'sap-bp-1' }]; return { id: 'sap-bp-1' }; },
    async clearBreakpoints() {}
  });
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  const point = { id: 'vs-bp-1', location: { uri: h.documents[0].uri, range: { start: { line: 0 } } } };
  h.nativePoints.push(point);
  h.fireBreakpoints({ added: [point] });
  await new Promise(resolve => setTimeout(resolve, 0));
  list = [];
  watchers.forEach(fn => fn());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(h.removedNative, [point]);
});
test('SAP points appear in a restored tab after extension reload and can be removed', async () => {
  const original = host();
  await original.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'CLAS' });
  const h = host(original.savedState);
  await h.restoreDocument(original.documents[0].uri);
  const clears = [], watchers = [];
  let list = [{ id: 'restored-sap', url: '/sap/bc/adt/oo/classes/ztest/source/main', line: 10, active: true, mode: 'stop' }];
  h.tools.attachDebugger({ picture: () => ({ system: 'DEV', breakpoints: list }),
    watch: fn => { watchers.push(fn); return { dispose() {} }; },
    async setBreakpointAt() { throw Error('mirrored point must not be resent'); },
    async clearBreakpoints(id) { clears.push(id); list = []; watchers.forEach(fn => fn()); } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.nativePoints.length, 1);
  assert.equal(h.nativePoints[0].location.range.start.line, 9);
  h.nativePoints.splice(0).forEach(point => h.fireBreakpoints({ removed: [point] }));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(clears, ['restored-sap']);
  assert.deepEqual(h.errors, []);
});
test('a restored point on an obsolete system URI moves to the current source tab', async () => {
  const h = host();
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'CLAS' });
  const obsolete = { id: 'old-native', enabled: true, location: { uri: h.documents[0].uri, range: { start: { line: 9 } } } };
  h.nativePoints.push(obsolete);
  h.switchSystem('OTHER');
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'CLAS' });
  const current = h.documents.at(-1);
  const list = [{ id: 'same-sap', url: '/sap/bc/adt/oo/classes/ztest/source/main', line: 10, active: true, mode: 'stop' }];
  h.tools.attachDebugger({ picture: () => ({ system: 'OTHER', breakpoints: list }),
    watch: () => ({ dispose() {} }), async setBreakpointAt() { return { id: 'same-sap' }; },
    async clearBreakpoints() { throw Error('moving a marker must not delete SAP point'); } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.nativePoints.length, 1);
  assert.equal(h.nativePoints[0].location.uri.toString(), current.uri.toString());
  assert.deepEqual(h.errors, []);
});
test('SAP points become clickable native points without resending them; gutter removal clears SAP', async () => {
  const h = host(), watchers = [], clears = [], sets = [];
  let list = [{ id: 'sap-external', url: '/sap/bc/adt/programs/programs/ztest/source/main', line: 1,
    active: true, condition: 'lv_count = 1', mode: 'stop' }];
  h.tools.attachDebugger({ picture: () => ({ system: 'DEV', breakpoints: list }),
    watch: fn => { watchers.push(fn); return { dispose() {} }; },
    async setBreakpointAt(args) { sets.push(args); throw Error('must not resend mirrored point'); },
    async clearBreakpoints(id) { clears.push(id); list = []; watchers.forEach(fn => fn()); }
  });
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.nativePoints.length, 1);
  assert.equal(h.nativePoints[0].condition, 'lv_count = 1');
  assert.equal(sets.length, 0);
  list = [{ ...list[0], active: false, mode: 'log' }];
  watchers.forEach(fn => fn());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.nativePoints.length, 1);
  assert.equal(h.nativePoints[0].enabled, false);
  assert.equal(h.nativePoints[0].logMessage, 'VERTEX logpoint');
  assert.equal(clears.length, 0);
  h.nativePoints.splice(0).forEach(point => h.fireBreakpoints({ removed: [point] }));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(clears, ['sap-external']);
  assert.equal(h.nativePoints.length, 0);
  assert.deepEqual(h.errors, []);
});
test("a point SAP refuses is taken off the editor's gutter, and the refusal is still reported", async () => {
  const h = host();
  h.tools.attachDebugger({
    async setBreakpointAt() { throw new Error('SAP did not accept the breakpoint at ZTEST line 1'); },
    async clearBreakpoints() {}
  });
  await h.tools.execute('open_sap_object', { object_name: 'ZTEST', object_type: 'PROG' });
  const point = { id: 'vs-bp-2', location: { uri: h.documents[0].uri, range: { start: { line: 0 } } } };
  h.nativePoints.push(point);
  h.fireBreakpoints({ added: [point] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(h.removedNative, [point]);
  assert.ok(h.errors.some(text => /did not accept/.test(text)));
});
test("a name declared inline is described by SAP's element info: its statement, its type and its components", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const lines = h.documents[0].getText().split("\n");
  lines[9] = "    DATA(ls_result) = run( ).";
  const text = lines.join("\n");
  h.documents[0].getText = () => text;
  h.documents[0].lineAt = line => ({ text: lines[typeof line === "number" ? line : line.line] });
  h.api.elementInfo = async () => ({ name: "LS_RESULT", type: "", doc: "", components: [] });
  // On the declaration itself SAP answers navigation with its info message.
  h.api.definition = async () => { throw new Error("Definition location found; where-used list may be possible"); };
  h.api.elementDetails = async () => ({ name: "LS_RESULT", type: "PROG/PLV", properties: [{ key: "visibility", value: "local" }, { key: "abapType", value: "TYPE ZIF_CALC_TYPES=>TY_CONTEXT" }],
    parts: [{ name: "AMOUNT", type: "", properties: [{ key: "type", value: "DECFLOAT34" }], parts: [] }] });
  const hover = await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 10 });
  assert.equal(hover.contents[0].value, ["DATA(ls_result) = run( )", "", "\" TYPE ZIF_CALC_TYPES=>TY_CONTEXT", "\"   AMOUNT  type DECFLOAT34"].join("\n"));
  h.api.elementDetails = async () => ({ name: "LS_RESULT", type: "", properties: [], parts: [] });
  lines[9] = "    DATA(ls_other) = run( ).";
  const text2 = lines.join("\n");
  h.documents[0].getText = () => text2;
  const bare = await h.hovers[0].provider.provideHover(h.documents[0], { line: 9, character: 10 });
  assert.match(bare.contents[0].value, /SAP's element info gives no type for this inline declaration/);
});
test("Go to Type Definition opens the TYPES statement of the type SAP's element info names", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const read = h.api.execute;
  h.api.execute = async (tool, args) => tool === "read_sap_object" && args.object_type === "INTF"
    ? { object_name: args.object_name, object_type: "INTF", object_url: "/sap/bc/adt/oo/interfaces/zif_calc_types", source_url: "/sap/bc/adt/oo/interfaces/zif_calc_types/source/main", include: "main", revision: "r",
      source: "INTERFACE zif_calc_types PUBLIC.\n  TYPES: BEGIN OF ty_inner,\n           ty_context TYPE i,\n         END OF ty_inner,\n         BEGIN OF ty_context,\n           amount TYPE decfloat34,\n         END OF ty_context.\nENDINTERFACE." }
    : read(tool, args);
  h.api.elementInfo = async () => null;
  h.api.elementDetails = async () => ({ name: "LV_COUNT", type: "PROG/PD", properties: [{ key: "abapType", value: "TYPE ZIF_CALC_TYPES=>TY_CONTEXT" }], parts: [] });
  const target = await h.typeDefinitions[0].provider.provideTypeDefinition(h.documents[0], { line: 9, character: 7 });
  assert.ok(target, String(h.warnings.at(-1)));
  // Line 5 (index 4) is "         BEGIN OF ty_context," - not the component of the same name inside ty_inner.
  assert.equal(target.range.start.line, 4);
  assert.match(String(target.uri), /ZIF_CALC_TYPES/);
  h.api.elementDetails = async () => ({ name: "LV_COUNT", type: "PROG/PD", properties: [{ key: "abapType", value: "TYPE I" }], parts: [] });
  assert.equal(await h.typeDefinitions[0].provider.provideTypeDefinition(h.documents[0], { line: 9, character: 7 }), undefined);
  assert.match(h.warnings.at(-1), /dictionary or built-in type/);
});

function savedEditor(system, key = require("../auth/systems").connectionKey(system)) {
  const uri = "vertex-sap:/saved/PROG/ZTEST.abap";
  return { uri, state: { sapEditors: { [uri]: { key, name: system.name,
    data: { object_name: "ZTEST", object_type: "PROG", include: "main", source: "old source" } } } } };
}
test("saved connection key selects the exact current system", async () => {
  const first = host().baseSystem, second = { ...first, url: "https://other.invalid" };
  const saved = savedEditor(second), h = host(saved.state);
  h.setSystems([first, second]);
  await h.restoreDocument({ scheme: "vertex-sap", toString: () => saved.uri });
  assert.equal(h.clients[0].system.url, second.url);
  assert.equal(h.clients[0].role, "repository");
  assert.equal(h.documents[0].getText(), "REPORT ztest.");
});
test("a changed saved key re-reads the unique current name", async () => {
  const base = host().baseSystem, saved = savedEditor(base), h = host(saved.state);
  h.setSystems([{ ...base, url: "https://new.invalid" }]);
  await h.restoreDocument({ scheme: "vertex-sap", toString: () => saved.uri });
  assert.equal(h.documents[0].getText(), "REPORT ztest.");
  assert.equal(h.clients[0].system.url, "https://new.invalid");
});
test("a failed changed-key read discards saved content and prevents writes", async () => {
  const base = host().baseSystem, saved = savedEditor(base), h = host(saved.state);
  h.setSystems([{ ...base, url: "https://new.invalid" }]);
  h.api.execute = async () => { throw Error("401"); };
  const uri = { scheme: "vertex-sap", toString: () => saved.uri };
  await assert.rejects(h.restoreDocument(uri), error => error.code === "Unavailable" && /Password refused/.test(error.message));
  assert.equal(saved.state.sapEditors[saved.uri].data, undefined);
  assert.equal(saved.state.sapEditors[saved.uri].key, require("../auth/systems").connectionKey(base));
  assert.equal(saved.state.sapEditors[saved.uri].name, base.name);
  assert.equal(saved.state.sapEditors[saved.uri].reread, true);
  await assert.rejects(h.writeFile(uri, "old source"), /Password refused/);
  assert.equal(h.documents.length, 0);
  assert.equal(h.writes.length, 0);
  assert.equal(h.explained[0].system.authType, "basic");
  h.api.execute = async () => ({ object_name: "ZTEST", object_type: "PROG", include: "main", source: "new system source" });
  await h.restoreDocument(uri);
  assert.equal(h.documents[0].getText(), "new system source");
  assert.equal(saved.state.sapEditors[saved.uri].reread, undefined);
  assert.equal(h.writes.length, 0);
});

test("a failed changed-system read can recover after a reload", async () => {
  const base = host().baseSystem, saved = savedEditor(base), h = host(saved.state);
  const current = { ...base, url: "https://new.invalid" };
  h.setSystems([current]);
  h.api.execute = async () => { throw Error("network unavailable"); };
  const uri = { scheme: "vertex-sap", toString: () => saved.uri };
  await assert.rejects(h.restoreDocument(uri), /network unavailable/);
  assert.equal(h.documents.length, 0);
  assert.equal(saved.state.sapEditors[saved.uri].data, undefined);
  const reloaded = host(JSON.parse(JSON.stringify(saved.state)));
  reloaded.setSystems([current]);
  await reloaded.restoreDocument(uri);
  assert.equal(reloaded.documents[0].getText(), "REPORT ztest.");
  assert.equal(reloaded.savedState.sapEditors[saved.uri].reread, undefined);
  assert.equal(reloaded.writes.length, 0);
});
for (const missing of [false, true]) test(missing ? "a removed saved system is refused" : "ambiguous saved names are refused", async () => {
  const base = host().baseSystem, saved = savedEditor(base), h = host(saved.state);
  h.setSystems(missing ? [] : [{ ...base, url: "https://one.invalid" }, { ...base, url: "https://two.invalid" }]);
  await assert.rejects(h.restoreDocument({ scheme: "vertex-sap", toString: () => saved.uri }),
    missing ? /DEV is no longer in vertex.systems/ : /several systems are named DEV; this tab cannot tell which one it belongs to/);
});
test("old saved keys restore by name as basic using current settings", async () => {
  const base = host().baseSystem, saved = savedEditor(base, JSON.stringify([base.url, base.client, base.user, base.name, false])), h = host(saved.state);
  h.setSystems([{ ...base, url: "https://new.invalid" }]);
  await h.restoreDocument({ scheme: "vertex-sap", toString: () => saved.uri });
  assert.equal(h.clients[0].system.authType, "basic");
  assert.equal(h.clients[0].system.url, "https://new.invalid");
  assert.equal(saved.state.sapEditors[saved.uri].name, "DEV");
});
test("dropping a repository disposes its client", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  h.setSystems([{ ...h.baseSystem, url: "https://new.invalid" }]);
  await h.tools.execute("open_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  assert.equal(h.clients[0].client.disposed, 1);
});

test("opening SAP source explains a real refused basic password", async t => {
  const http = require("node:http"), { createAuth } = require("../auth/clients");
  const server = http.createServer((request, response) => { response.statusCode = 401; response.end(""); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const system = { ...host().baseSystem, url: "http://127.0.0.1:" + server.address().port };
  const memory = new Map();
  const context = { secrets: { get: async key => memory.get(key), store: async (key, value) => { memory.set(key, value); }, delete: async key => { memory.delete(key); } },
    globalState: { get: () => undefined, update: async () => {} } };
  const auth = createAuth({ context, logger: null, vscode: { env: {},
    workspace: { getConfiguration: () => ({ get: key => key === "systems" ? [system] : undefined }) },
    window: { showInputBox: async () => "refused-password" } } });
  t.after(() => auth.disposeAll());
  const h = host({}, auth), makeClient = auth.makeClient;
  h.setSystems([system]);
  auth.makeClient = async (...args) => {
    const client = await makeClient(...args);
    h.api.execute = () => client.httpClient.request("/sap/bc/adt/discovery", {});
    return client;
  };
  await assert.rejects(h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" }), error => {
    const refusal = auth.lastRefusal(system);
    assert.ok(refusal);
    assert.ok(error.message.includes(refusal.reason));
    if (refusal.hint) assert.ok(error.message.includes(refusal.hint));
    return true;
  });
  assert.equal(await require("../auth/stores").createStores({ secrets: context.secrets, currentSystems: () => [system] }).means.password(require("../auth/systems").loginIdentity(system)), undefined);
});

test("a first write after a saved system change never applies the old buffer", async () => {
  const base = host().baseSystem, saved = savedEditor(base), h = host(saved.state);
  h.setSystems([{ ...base, url: "https://new.invalid" }]);
  const uri = { scheme: "vertex-sap", toString: () => saved.uri };
  await assert.rejects(h.writeFile(uri, "old source"), error => error.code === "Unavailable" && /system changed.*re-read/.test(error.message));
  assert.equal(h.writes.length, 0);
  assert.equal(saved.state.sapEditors[saved.uri].data.source, "REPORT ztest.");
  await assert.rejects(h.writeFile(uri, "old source"), /system changed/);
  assert.equal(saved.state.sapEditors[saved.uri].key, require("../auth/systems").connectionKey(base));
  assert.equal(saved.state.sapEditors[saved.uri].reread, true);
  const reloaded = host(JSON.parse(JSON.stringify(saved.state)));
  reloaded.setSystems([{ ...base, url: "https://new.invalid" }]);
  await assert.rejects(reloaded.writeFile(uri, "old source"), /system changed/);
  assert.equal(reloaded.writes.length, 0);
  await reloaded.restoreDocument(uri);
  assert.equal(reloaded.documents[0].getText(), "REPORT ztest.");
  assert.equal(reloaded.savedState.sapEditors[saved.uri].reread, undefined);
  await reloaded.writeFile(uri, "REPORT ztest.\nWRITE 'new'.");
  assert.equal(reloaded.writes.length, 1);
  assert.equal(h.writes.length, 0);
});
test("concurrent repository callers share construction and failures can retry", async () => {
  let calls = 0, release;
  const h = host({}, { currentSystems: () => [h.baseSystem], explain: (system, error) => error.message,
    makeClient: async () => { calls++; await new Promise(resolve => { release = resolve; }); return { dispose: async () => {} }; } });
  h.api.query = async () => "result";
  const a = h.tools.selectorQuery("a"), b = h.tools.selectorQuery("b");
  assert.equal(calls, 1);
  release();
  assert.deepEqual(await Promise.all([a, b]), ["result", "result"]);
  assert.equal(h.repositoryApis.length, 1);
  assert.equal(calls, 1);
  let attempts = 0;
  const retry = host({}, { currentSystems: () => [retry.baseSystem], explain: (system, error) => error.message,
    makeClient: async () => { if (++attempts === 1) throw Error("construction failed"); return { dispose: async () => {} }; } });
  retry.api.query = async () => "retried";
  await assert.rejects(retry.tools.selectorQuery("a"), /construction failed/);
  assert.equal(await retry.tools.selectorQuery("a"), "retried");
  assert.equal(attempts, 2);
});
test("saving an evicted open tab resolves the current system and requires a fresh read", async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  const uri = h.documents[0].uri;
  h.setSystems([{ ...h.baseSystem, url: "https://new.invalid" }]);
  await assert.rejects(h.writeFile(uri, "old buffer"), /system changed/);
  assert.equal(h.clients[0].client.disposed, 1);
  assert.equal(h.clients.length, 2);
  assert.equal(h.clients[1].system.url, "https://new.invalid");
  assert.equal(h.writes.length, 0);
  await h.restoreDocument(uri);
  await h.writeFile(uri, "REPORT ztest.\nWRITE 'new'.");
  assert.equal(h.writes.length, 1);
});
test("repository errors retain SAP properties and returned readers explain failures", async () => {
  const h = host(), error = Object.assign(Error("400"), { err: 400, response: { status: 400 }, type: "SAP" });
  h.api.query = async () => { throw error; };
  h.api.analysisReader = () => async () => { throw Error("401"); };
  await assert.rejects(h.tools.selectorQuery("a"), caught => caught === error && caught.err === 400 && caught.response.status === 400 && caught.type === "SAP");
  await assert.rejects(h.tools.transpileSources({ object_name: "ZTEST", object_type: "PROG" }), /Password refused/);
  assert.match(h.explained.at(-1).error.message, /Password refused/);

});

test("hover remains silent for a wrapped SAP 400", async () => {
  const h = host();
  h.api.elementInfo = async () => { throw Object.assign(Error("bad request"), { err: 400 }); };
  await h.tools.execute("open_sap_object", { object_type: "PROG", object_name: "ZTEST" });
  const before = h.warnings.length;
  assert.equal(await h.hovers[0].provider.provideHover(h.documents[0], { line: 0, character: 8 }), undefined);
  assert.equal(h.warnings.length, before);
  assert.equal(h.errors.length, 0);
});

for (const review of [false, true]) test(review
  ? "review apply refuses an old tab after a connection key change"
  : "clean Save & Activate refuses an old tab after a connection key change", async () => {
  const h = host(), sent = [], execute = h.api.execute;
  h.api.execute = async (tool, args) => { sent.push(tool); return execute(tool, args); };
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" });
  const doc = h.documents[0], uri = doc.uri.toString();
  if (review) {
    doc.text += "\nWRITE 'old system edit'.";
    await h.tools.execute("review_sap_changes", {});
  } else { assert.equal(doc.isDirty, false); }
  h.setSystems([{ ...h.baseSystem, url: "https://new.invalid" }]);
  sent.length = 0;
  if (review) { await h.panels[0].receive({ action: "apply", approved: [0] }); }
  else { await h.commands.get("vertex.saveAndActivate")(); }
  assert.match(h.errors.at(-1), /system changed.*re-read/);
  assert.deepEqual(sent, ["read_sap_object"]);
  assert.equal(h.writes.length, 0);
  assert.equal(h.prompts.length, 0);
  assert.equal(h.savedState.sapEditors[uri].reread, true);
  await h.commands.get("vertex.saveAndActivate")();
  assert.equal(h.writes.length, 0);
  assert.equal(h.savedState.sapEditors[uri].reread, true);
  const reloaded = host(JSON.parse(JSON.stringify(h.savedState)));
  reloaded.setSystems([{ ...h.baseSystem, url: "https://new.invalid" }]);
  await assert.rejects(reloaded.writeFile(doc.uri, doc.text), /system changed/);
  assert.equal(reloaded.savedState.sapEditors[uri].reread, true);
  await reloaded.restoreDocument(doc.uri);
  assert.equal(reloaded.savedState.sapEditors[uri].reread, undefined);
  await reloaded.writeFile(doc.uri, "REPORT ztest.\nWRITE 'new system edit'.");
  assert.equal(reloaded.writes.length, 1);
});

test("variable analysis selects the named system repository among open repositories", async () => {
  const reads = [];
  const h = host({}, undefined, (key, tool, args) => reads.push({ key, tool, args }));
  for (const name of ["OTHER", "DEV", "THIRD"]) {
    h.switchSystem(name);
    await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "PROG" });
  }
  h.switchSystem("DEV");
  h.setActive(null);
  await h.tools.originVariables({ object_name: "ZVARIABLES", object_type: "PROG", line: 1 });
  const read = reads.find(read => read.tool === "read_sap_object" && read.args.object_name === "ZVARIABLES");
  assert.ok(read);
  assert.equal(require("../auth/systems").keyInfo(read.key).name, "DEV");
});

for (const inferred of [false, true]) test(`interface invocation opens its qualified implementation (${inferred ? "factory-inferred" : "explicit"} reference)`, async () => {
  const h = host();
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const doc = h.documents[0];
  doc.text = "METHOD run.\n  " + (inferred ? "DATA(lo_strategy) = zcl_factory=>create( )." : "DATA lo_strategy TYPE REF TO zif_pricing_strategy.")
    + "\n  lo_strategy->calculate_base( ).\nENDMETHOD.";
  doc.saved = doc.text;
  h.api.elementInfo = async () => null;
  h.api.definition = async () => ({ url: "/sap/bc/adt/oo/interfaces/zif_pricing_strategy/source/main", line: 2, column: 10 });
  h.api.sourceAt = async () => "INTERFACE zif_pricing_strategy PUBLIC.\n  METHODS calculate_base.\nENDINTERFACE.";
  const requests = [];
  h.api.implementation = async (...args) => { requests.push(args); return { url: "/sap/bc/adt/oo/classes/zcl_price_road/source/main", line: 6, column: 9 }; };
  const execute = h.api.execute;
  h.api.execute = async (tool, args) => {
    const result = await execute(tool, args);
    return args.object_name === "ZCL_PRICE_ROAD" ? { ...result, source: "CLASS zcl_price_road DEFINITION.\n  PUBLIC SECTION.\n  INTERFACES zif_pricing_strategy.\nENDCLASS.\nCLASS zcl_price_road IMPLEMENTATION.\n  METHOD zif_pricing_strategy~calculate_base.\n  ENDMETHOD.\nENDCLASS." } : result;
  };
  doc.selection = { active: { line: 2, character: 19 } };
  await h.commands.get("vertex.goToClassMethod")();
  assert.equal(h.errors.length, 0, h.errors.join("\n"));
  assert.equal(requests.length, 1);
  assert.match(h.documents.at(-1).uri.toString(), /ZCL_PRICE_ROAD/);
  assert.equal(h.documents.at(-1).selection.start.line, 5);
  assert.ok(!h.documents.some(d => /\/INTF\//.test(d.uri.toString())));
  {
    const target = await h.definitions[0].provider.provideDefinition(doc, { line: 2, character: 19 });
    assert.match(target.uri.toString(), /ZCL_PRICE_ROAD/);
    assert.equal(target.range.start.line, 5);
  }
});

test('a recorded run fills the conditions of a logged SELECT before it opens',async()=>{
 const h=host();
 // The values of the stop the read ran at: Run Select puts them where the program's own names stand.
 await h.commands.get('vertex.runSelect')({sql:"SELECT werks, name1 FROM t001w WHERE werks = @ls_key-werks",system:'DEV',
   values:{LS_KEY:{WERKS:'1000'}},title:'session a1b2c3d4 step 7'});
 const opened=h.diffs.find(args=>args[0]==='vertex.tools');
 assert.ok(opened);assert.equal(opened[1].name,'T001W');
 assert.deepEqual(opened[1].selectorPlan.filters,[{field:'werks',sign:'I',option:'EQ',low:'1000',high:''}]);
});

test("opening a function group uses the VERTEX Object Navigator without ADT editor URIs",async()=>{
 const h=host();
 await h.tools.execute("open_sap_object",{object_type:"FUGR",object_name:"ZHR_FG_0014"});
 assert.deepEqual(JSON.parse(JSON.stringify(h.diffs.at(-1))),["vertex.tools",{type:"FUGR",name:"ZHR_FG_0014",action:"navigator",systemName:"DEV"}]);
 assert.equal(h.documents.length,0);
});

test("Open in 3D follows a call into an SAP standard class and lists every use, own code first", async t => {
  const h = host(), read = h.api.execute;
  h.api.execute = async (tool, args) => {
    const data = await read.call(h.api, tool, args);
    if (args.object_name === "ZTEST") return { ...data, source: "CLASS ztest DEFINITION.\n  PUBLIC SECTION.\n    METHODS run.\nENDCLASS.\nCLASS ztest IMPLEMENTATION.\n  METHOD run.\n    cl_std=>factory( ).\n  ENDMETHOD.\nENDCLASS." };
    if (args.object_name === "CL_STD") return { ...data, source: "CLASS cl_std DEFINITION.\n  PUBLIC SECTION.\n    CLASS-METHODS factory.\nENDCLASS.\nCLASS cl_std IMPLEMENTATION.\n  METHOD factory.\n  ENDMETHOD.\nENDCLASS." };
    return data;
  };
  h.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => key === "debug.view3d" ? true : fallback });
  h.vscode.Uri.joinPath = (_base, ...parts) => parts.join("/"); h.vscode.Position = class { constructor(line, character) { Object.assign(this, { line, character }); } };
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const document = h.documents.at(-1); document.selection = { active: { line: 6, character: 12 } };
  await h.commands.get("vertex.open3d")();
  const panel = h.panels.at(-1), sent = []; t.after(() => panel.close());
  assert.deepEqual(h.errors, []); panel.webview.postMessage = async message => { sent.push(JSON.parse(JSON.stringify(message))); };
  await panel.receive({ call: "ready" });
  assert.equal(sent[0].key, "ZTEST → RUN"); assert.equal(sent[0].line, 7);
  await panel.receive({ call: "go", id: sent[0].source.id, line: 7, column: 14 });
  assert.equal(sent[1].kind, "arrive", JSON.stringify(sent[1])); assert.equal(sent[1].key, "CL_STD → FACTORY"); assert.equal(sent[1].source.custom, false);
  h.setUsedResult([{ object: "CL_X", uri: "/sap/bc/adt/oo/classes/cl_std/source/main", line: 6, column: 2, content: "x" }, { object: "ZTEST", uri: "/sap/bc/adt/oo/classes/ztest/source/main", line: 7, column: 4, content: "cl_std=>factory( )." },
    { object: "ZINC", uri: "/sap/bc/adt/programs/includes/zinc/source/main", line: 1, column: 0, content: "y" }, { object: "ZENH", uri: "/sap/bc/adt/enhancements/zenh", line: 1, column: 0 }]);
  await panel.receive({ call: "whereUsed", id: sent[1].source.id, line: 6, column: 9 });
  assert.deepEqual(sent[2].places.map(place => place.object), ["ZTEST", "ZINC", "CL_STD"]);
  assert.equal(sent[2].total, 3); assert.equal(sent[2].own, 2); assert.deepEqual(sent[2].skipped, ["ZENH"]);
  await panel.receive({ call: "place", index: 0 });
  assert.equal(sent[3].key, "ZTEST → RUN"); assert.equal(sent[3].use, true);
});

test("Blame Selection marks lines in the gutter, switches detail modes, hides on changes, and compares versions", async () => {
  const h = host();
  const decorated = new Map(), contexts = [];
  let changed;
  h.vscode.ThemeColor = class { constructor(id) { this.id = id; } };
  h.vscode.MarkdownString = class { value = ""; appendText(t) { this.value += t; return this; } appendMarkdown(t) { this.value += t; return this; } };
  h.vscode.window.createTextEditorDecorationType = options => ({ options, dispose() {} });
  h.vscode.window.onDidChangeVisibleTextEditors = h.vscode.window.onDidChangeActiveTextEditor = () => ({ dispose() {} });
  h.vscode.workspace.onDidChangeTextDocument = fn => { changed = fn; return { dispose() {} }; };
  h.vscode.window.withProgress = (_options, work) => work({ report() {} }, { isCancellationRequested: false });
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (...args) => { if (args[0] === "setContext") contexts.push(args.slice(1)); return execute(...args); };
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const editor = h.vscode.window.activeTextEditor, document = editor.document, api = h.repositoryApis[0];
  const lines = document.getText().split("\n"), newest = lines.slice();
  newest[4] = "* not yet active 1"; newest[5] = "* not yet active 2";
  const old = newest.slice(); old[1] = "  PROTECTED SECTION.";
  document.lineAt = line => ({ range: { end: { line, character: lines[line].length } } });
  document.version = 1;
  editor.setDecorations = (type, marks) => decorated.set(type, marks);
  const marks = () => [...decorated.values()].flat().sort((a, b) => a.range.start.line - b.range.start.line);
  h.vscode.window.visibleTextEditors = [editor];
  Object.assign(api, { revisions: async () => [{ id: "00000", uri: "/0", author: "ANNA", transport: "", time: "2025-01-02T10:00:00Z" },
    { id: "00001", uri: "/1", author: "BOB", transport: "", time: "2025-01-01T10:00:00Z" }],
    revisionSource: async uri => (uri === "/0" ? newest : old).join("\n"), query: async () => ({ values: [] }) });
  await h.commands.get("vertex.blameSelection")();
  assert.match(h.errors.at(-1), /Select the lines to blame first/);
  document.selection = { isEmpty: false, start: { line: 0, character: 2 }, end: { line: 6, character: 0 } };
  await h.commands.get("vertex.blameSelection")();
  assert.deepEqual(marks().map(m => m.range.start.line), [0, 1, 2, 3, 4, 5]);
  assert.ok([...decorated.values()].some(group => group.some(m => m.range.start.line === 2) && group.some(m => m.range.start.line === 3)));
  assert.deepEqual(marks().map(m => m.renderOptions.after.contentText), ["BOB · 2025-01-01", "ANNA · 2025-01-02", "BOB · 2025-01-01", "", "Not in an active version yet", ""]);
  assert.ok([...decorated.keys()].every(type => type.options.gutterIconSize === "100% 100%" && type.options.light.gutterIconPath && type.options.dark.gutterIconPath));
  assert.deepEqual([...contexts.at(-1)], ["vertex.blameShown", true]);
  assert.doesNotMatch(marks()[0].hoverMessage.value, /blameCompare/);
  const args = JSON.parse(decodeURIComponent(/blameCompare\?([^)]+)\)/.exec(marks()[1].hoverMessage.value)[1]));
  h.vscode.window.showQuickPick = async items => items[1];
  await h.commands.get("vertex.blameMode")();
  assert.match(marks()[0].renderOptions.after.contentText, /^BOB .*oldest version kept/);
  assert.match(marks()[1].renderOptions.after.contentText, /^ANNA · 2025-01-02$/);
  assert.equal(marks()[5].renderOptions.after.contentText, "Not in an active version yet");
  h.vscode.window.showQuickPick = async items => items[0];
  await h.commands.get("vertex.blameMode")();
  assert.deepEqual(marks().map(m => m.renderOptions.after.contentText), ["BOB · 2025-01-01", "ANNA · 2025-01-02", "BOB · 2025-01-01", "", "Not in an active version yet", ""]);
  await h.commands.get("vertex.blameCompare")(...args);
  const diff = h.diffs.findLast(call => call[0] === "vscode.diff");
  assert.equal(diff[3], "ZTEST: 00001 : active");
  changed({ document, contentChanges: [{}] });
  assert.equal(marks().length, 0);
  assert.deepEqual([...contexts.at(-1)], ["vertex.blameShown", false]);
  await h.commands.get("vertex.blameSelection")();
  assert.equal(marks().length, 6);
  await h.commands.get("vertex.hideBlame")();
  assert.equal(marks().length, 0);
});

test("Version Stack sends the versions to its page, compares two of them and says what fails", async () => {
  const h = host(), sent = [];
  h.vscode.Uri.joinPath = (_base, ...parts) => parts.join("/");
  h.vscode.ViewColumn.Active = -1;
  await h.tools.execute("open_sap_object", { object_name: "ZTEST", object_type: "CLAS" });
  const document = h.vscode.window.activeTextEditor.document, text = document.getText();
  document.selection = { isEmpty: true, start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
  Object.assign(h.repositoryApis[0], { revisions: async () => [{ id: "00000", uri: "/0", author: "ANNA", transport: "", time: "2025-01-02T10:00:00Z" },
    { id: "00001", uri: "/1", author: "BOB", transport: "", time: "2025-01-01T10:00:00Z" }], revisionSource: async uri => uri === "/0" ? text : "* first", query: async () => ({ values: [] }) });
  await h.commands.get("vertex.versionStack")();
  const panel = h.panels.at(-1);
  panel.webview.postMessage = async message => { sent.push(message); };
  assert.match(panel.webview.html, /Version Stack/);
  await panel.receive({ call: "ready" });
  assert.deepEqual([sent.at(-1).kind, sent.at(-1).title, sent.at(-1).versions.map(v => v.id)], ["versions", "ZTEST", ["00001", "active"]]);
  assert.ok(sent.at(-1).versions.every(v => !v.picked.length), "nothing is marked without a selection");
  await panel.receive({ call: "compare", older: "00001", newer: "active" });
  assert.equal(h.diffs.findLast(call => call[0] === "vscode.diff")[3], "ZTEST: 00001 : active");
  h.repositoryApis[0].revisions = async () => { throw new Error("SAP says no"); };
  await panel.receive({ call: "ready" });
  assert.deepEqual([sent.at(-1).kind, sent.at(-1).text], ["error", "SAP says no"]);

  // A CDS view's read-only tab has a stack too, read from the view's own history.
  const asked = [];
  Object.assign(h.repositoryApis[0], { cdsSource: async () => text,
    revisions: async url => { asked.push(url); return [{ id: "00000", uri: "/0", author: "ANNA", transport: "", time: "2025-01-02T10:00:00Z" }]; } });
  await h.tools.execute("open_sap_object", { object_name: "Z_I_VIEW", object_type: "DDLS" });
  h.vscode.window.activeTextEditor.selection = { isEmpty: true, start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
  await h.commands.get("vertex.versionStack")();
  const view = h.panels.at(-1);
  view.webview.postMessage = async message => { sent.push(message); };
  await view.receive({ call: "ready" });
  assert.deepEqual(asked, ["/sap/bc/adt/ddic/ddl/sources/z_i_view"]);
  assert.deepEqual([sent.at(-1).kind, sent.at(-1).title], ["versions", "Z_I_VIEW"]);

  // Open as Stack leads to the same page from the card in front.
  const tab = h.vscode.window.activeTextEditor.document;
  h.vscode.window.activeTextEditor.selection.active = { line: 0, character: 0 };
  await h.commands.get("vertex.open3d")();
  const code = h.panels.at(-1), count = h.panels.length, told = [];
  code.webview.postMessage = async message => { told.push(message); };
  await code.receive({ call: "versions", id: tab.uri.toString(), line: 1 });
  assert.equal(told.at(-1).kind, "said", told.at(-1).text);
  assert.equal(h.panels.length, count + 1);
  const history = h.panels.at(-1);
  history.webview.postMessage = async message => { sent.push(message); };
  await history.receive({ call: "ready" });
  assert.deepEqual([asked.length, sent.at(-1).kind, sent.at(-1).title], [2, "versions", "Z_I_VIEW"]);
  code.close();
});
