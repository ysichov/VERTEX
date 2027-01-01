"use strict";

const { createRepository, revision } = require("./sap-code");
const { hunks, reviewedSource, askContext } = require("./code-review");
const sapStructure = require("./sap-structure"), sapProgram = require("./sap-program");
// Every tool that reaches SAP takes the system by name: the main chat can read
// in one and prepare a change for another. review_sap_changes works on the
// open editor tab, which already knows its system.
const SYSTEM = { type: "string", description: "SAP system name from vertex.systems. Omit for the active system. "
  + "Use it when the user names a system, or to reach the system an open editor or VERTEX DevTools window belongs to." };
const withSystem = tool => tool.name === "review_sap_changes" ? tool : { ...tool,
  inputSchema: { ...tool.inputSchema, properties: { ...tool.inputSchema.properties, system: SYSTEM } } };
const readSchema = require("./schemas/sap-code-tools.json").find(t => t.name === "read_sap_object").inputSchema;
// Opening takes the object only; the parts of a read are for reading.
const { class_name: _class, callers: _callers, from_line: _from, limit: _limit, ...openProperties } = readSchema.properties;
const openSchema = { ...readSchema, properties: openProperties };
const schemas = require("./schemas/sap-code-tools.json").concat([{
  name: "sap_bsp_list",
  description: "List files and folders inside an SAP UI5/BSP application. Start at its root, then inspect i18n, view and controller folders.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["app"], properties: {
    app: { type: "string", description: "Exact BSP application name, for example GRC_RM_RISK." },
    path: { type: "string", description: "Folder inside the BSP, empty for the root." }
  } }
}, {
  name: "sap_bsp_read",
  description: "Read a text file in a SAP UI5/BSP application, including manifest.json, i18n/*.properties, views and controllers. Use nextStart to continue a long file.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["app", "path"], properties: {
    app: { type: "string" }, path: { type: "string" }, start: { type: "integer", minimum: 0 },
    limit: { type: "integer", minimum: 1, maximum: 60000, description: "Maximum characters per page; default 30000. Continue using nextStart." }
  } }
}, {
  name: "sap_bsp_find_text",
  description: "Find a UI label, i18n key or text reference in a BSP application's text resources, views and controllers. Returns file paths and line numbers.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["app", "query"], properties: {
    app: { type: "string" }, query: { type: "string" }, path: { type: "string", description: "Optional folder to narrow the search." },
    maxFiles: { type: "integer", minimum: 1, maximum: 200 }
  } }
}, {
  name: "sap_bsp_search",
  description: "Find BSP/UI5 applications by technical name or description on the selected SAP system. Use this to identify the BSP behind a Fiori screen title such as Manage Risks.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["query"], properties: {
    query: { type: "string", description: "Part of the BSP name or description, for example GRC_RM or Manage Risks." },
    limit: { type: "integer", minimum: 1, maximum: 100, description: "Maximum matches, default 30." }
  } }
}, {
  name: "open_sap_object",
  description: "Open SAP source in an editable VS Code tab, a package or function group in Object Navigator, or a table in a VERTEX window on its data (a structure on its fields). Does not save to SAP.",
  // Opens the SAP editor without modifying repository data.
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { ...openSchema, properties: { ...openSchema.properties,
    object_type: { ...openSchema.properties.object_type, enum: openSchema.properties.object_type.enum.concat("DEVC", "TABL", "FUGR", "DDLS") } } }
}, {
  name: "run_abap_unit",
  description: "Run the ABAP Unit tests of a class or program in SAP and return the result: test classes, passed, failed and the failure messages. "
    + "Use for requests to run tests, run unit tests or check that the tests pass. The tree also appears in VS Code's Test Explorer. "
    + "Runs the active SAP source: refused while the object's tab holds unsaved changes.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["object_name", "object_type"],
    properties: { object_name: { type: "string", description: "Exact SAP object name." },
      object_type: { type: "string", enum: ["CLAS", "PROG"], description: "CLAS for a global class, PROG for a program." } } }
}, {
  name: "run_atc_check",
  description: "Run an ATC check on a SAP object with the system's default check variant and return the findings with their priority, check and message. "
    + "Use for requests to run ATC, check code quality or check an object against the standards. The findings also appear in VS Code's Problems view. "
    + "A function module is checked through its function group. Refused while the object's tab holds unsaved changes.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["object_name", "object_type"],
    properties: { object_name: { type: "string", description: "Exact SAP object name." },
      object_type: { type: "string", enum: ["CLAS", "PROG", "INTF", "FUNC"], description: "CLAS, PROG, INTF or FUNC." } } }
}, {
  name: "run_sap_select",
  description: "Read table or view contents in SAP: run one Open SQL SELECT through ADT's data preview, as Eclipse's SQL console and VERTEX's Run Select do, and return the columns and rows. "
    + "Use it to look up customizing, texts, repository tables (DD02L, TADIR, ...) or application data when the answer is in a table rather than in source code. "
    + "Write a single SELECT in strict ABAP SQL syntax: comma-separated fields, WHERE with literals in single quotes, no INTO, no host variables, no trailing period. Use ORDER BY field DESCENDING, not DESC; limit rows with max_rows rather than UP TO. Verify unknown table fields through DD03L before guessing. Read only; SAP refuses anything but SELECT.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["sql"],
    properties: { sql: { type: "string", description: "One ABAP SQL SELECT statement, e.g. SELECT spras, type, description FROM powl_type_t WHERE type = 'X'." },
      max_rows: { type: "integer", minimum: 1, maximum: 1000, description: "Most rows to return; default 100." } } }
}, {
  name: "publish_sap_service_binding",
  description: "Publish (or unpublish) an OData V2 or V4 service binding (SRVB) in SAP, as the Publish button of ADT's binding editor does, so its service can be called. "
    + "The user confirms in VERTEX before anything changes. The answer says whether it is published afterwards and SAP's message; SAP refuses in a customizing client. "
    + "Use it after a RAP service is generated or a binding is activated and the user wants the service available.",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, required: ["binding"],
    properties: { binding: { type: "string", description: "The service binding's name, for example ZUI_TRAVEL_O4." },
      action: { type: "string", enum: ["publish", "unpublish"], description: "publish (default) or unpublish." } } }
}, {
  name: "review_sap_changes",
  description: "Open review for manual edits in the active SAP source tab. Shows independently approvable hunks and an Approve all action. Does not save to SAP.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, properties: {} }
}]).map(withSystem);

const { sourceLineIn, methodLine } = require('./value-origin-open');

async function originStep(log, label, work) {
  const started = Date.now();
  try {
    const result = await work();
    log.push(label + ': ' + (Date.now() - started) + ' ms');
    return result;
  } catch (error) {
    log.push(label + ': ' + (Date.now() - started) + ' ms — ' + error.message);
    throw error;
  }
}

// A namespaced name (/CFF/CL_CCS) cannot stand in a path: VS Code decodes %2F to a real slash, and the tab is then
// looked up under a different path than it was made under. The namespace is written as (CFF), as SAP's file names do.
const pathName = name => encodeURIComponent(String(name).replace(/^\/([^/]+)\//, "($1)"));

function register(vscode, context, { active, auth, pin, pinned, systems }) {
  context.subscriptions.push(vscode.commands.registerCommand('vertex.review.chooseFolder', async () => {
    const picked = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
      openLabel: 'Use this review folder' });
    if (!picked?.length) { return; }
    await vscode.workspace.getConfiguration('vertex.review').update('folder', picked[0].fsPath, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage('VERTEX: review folder set to ' + picked[0].fsPath);
  }));
  const events = require("./agent-events").createEmitter();
  const pendingRepositories = new Map();
  const repositories = new Map(), texts = new Map(), opened = new Map(), drafts = new Map();
  let debuggerApi, breakpointQueue = Promise.resolve(), breakpointListenerAttached = false;
  const nativeBreakpoints = new Map();
  let stopFollow = 0;
  const stopDecoration = vscode.window.createTextEditorDecorationType
    // The same line, the same way, in both windows: the theme's own colour
    // for a stopped stack frame and an arrow in the gutter. It used to wear
    // the colour of a search match, which is what made the standard editor
    // look nothing like VERTEX's own source pane.
    ? vscode.window.createTextEditorDecorationType({ isWholeLine: true,
      backgroundColor: new vscode.ThemeColor('editor.stackFrameHighlightBackground'),
      overviewRulerColor: new vscode.ThemeColor('editor.stackFrameHighlightBackground'),
      overviewRulerLane: vscode.OverviewRulerLane && vscode.OverviewRulerLane.Full,
      gutterIconPath: vscode.Uri.joinPath && context.extensionUri
        ? vscode.Uri.joinPath(context.extensionUri, 'images', 'stopped.svg') : undefined,
      gutterIconSize: 'contain' }) : null;
  if (stopDecoration) context.subscriptions.push(stopDecoration);
  const mirroredEvents = new Set();
  const linterSources = async (document, target, progress, cancelled, activeOnly = false, onParsed = () => {}, files = null) => {
    if (require("./local-analysis").isLocalAbap(document)) {
      return require("./local-analysis").originSources(vscode, document, target, progress, cancelled, onParsed, files);
    }
    const diagnostics = ['Loading policy: main source first; dependencies and class extras on demand. Full FLOW covers the loaded source closure.'];
    const selected = opened.get(document.uri.toString()) || await fileEntry(document.uri);
    const repo = selected.repo, parser = require('./value-origin-linter').createParser(cancelled);
    const readSource = repo.api.analysisReader();
    const warnings = [];
    const snapshots = new Map();
    const load = async (name, type, include = 'main', program = null) => {
      if (cancelled()) throw new Error('Value origin cancelled.');
      progress(name);
      let data;
      try { data = await originStep(diagnostics, 'ADT ' + type + ' ' + name + (include === 'main' ? '' : '.' + include),
        () => readSource({ object_name: name, object_type: type, include })); }
      catch (error) {
        if (type !== 'CLAS' || !/was not found/.test(error.message)) throw error;
        data = await originStep(diagnostics, 'ADT INTF ' + name,
          () => readSource({ object_name: name, object_type: 'INTF', include }));
      }
      const parts = [data];
      const sources = [];
      for (const part of parts) {
        const open = [...opened.values()].find(e => e.repo === repo && e.data.object_url === part.object_url
          && e.data.include === part.include && e.document && !e.document.isClosed);
        const buffer = name === selected.data.object_name && part.include === selected.data.include ? document : open?.document;
        if (activeOnly && buffer && (buffer.isDirty || revision(buffer.getText()) !== revision(part.source))) {
          throw new Error(name + ': save and activate the source, then reopen its active version before debugger analysis.');
        }
        const source = { id: document.uri.toString() + '/linter/' + encodeURIComponent(name) + '/' + part.include,
          name: name + (part.include === 'main' ? '' : '.' + part.include), objectName: name,
          objectType: data.object_type, include: part.include, text: name === selected.data.object_name && part.include === selected.data.include
            ? (activeOnly ? part.source : document.getText()) : activeOnly ? part.source : open?.document.getText() ?? part.source };
        // An include is a part of its program: its routines are the program's, its lines are its own.
        if (program) Object.assign(source, { id: source.id + '/' + encodeURIComponent(program), objectName: program, objectType: 'PROG', programInclude: name, includeType: 'INCL' });
        const parsed = await originStep(diagnostics, 'abaplint ' + source.name, () => parser.parse(source));
        diagnostics.push(source.name + ': ' + source.text.split('\n').length + ' lines, ' + parsed.source.aceStatements.length + ' statements');
        onParsed(parsed.source);
        warnings.push(...parsed.warnings);
        snapshots.set(source.id, { data: part, document: open?.document });
        sources.push(parsed.source);
      }
      return sources;
    };
    try {
      const initial = await load(selected.data.object_name, selected.data.object_type);
      if (selected.data.include && selected.data.include !== 'main') initial.push(...await load(selected.data.object_name, selected.data.object_type, selected.data.include));
      const own = initial.find(source => snapshots.get(source.id).data.include === selected.data.include);
      if (!own) throw new Error('The selected ADT source was not loaded.');
      // The selected document is the exact snapshot being analysed, including
      // unsaved edits, so its cursor needs no ACE include-position mapping.
      const position = document.offsetAt(new vscode.Position(target.line - 1, target.column || 0));
      const offset = own.aceStatements.filter(statement => statement.offset <= position).at(-1)?.offset ?? position;
      const mapped = { ...target, source: own.id, offset };
      const result = await require('./value-origin-pipeline').collect(initial, mapped,
        { load, loadPart: (name, include) => load(name, 'CLAS', include),
          loadInclude: async (program, include) => (await load(include, 'INCL', 'main', program))[0], cancelled, progress });
      // The analysed source an editor document shows, for a breakpoint set in it: the selected one, or an open VERTEX tab.
      const sourceFor = uri => {
        if (uri === document.uri.toString()) return own.id;
        const entry = opened.get(uri);
        if (!entry || !entry.data) return null;
        const found = [...snapshots].find(([, snapshot]) => snapshot.data.object_url === entry.data.object_url && snapshot.data.include === entry.data.include);
        return found ? found[0] : null;
      };
      return { ...result, diagnostics, warnings: [...warnings, ...result.warnings], target: { ...target, source: own.id, offset }, sourceFor,
        openSource: async (source, node) => {
          const snapshot = snapshots.get(source.id);
          const destination = snapshot.document && !snapshot.document.isClosed ? snapshot.document
            : (await sourceDocument(repo, { object_name: snapshot.data.object_name,
              object_type: snapshot.data.object_type, include: snapshot.data.include })).document;
          return { document: destination, line: sourceLineIn(source.text, node.line, destination.getText()) };
        } };
    } finally { await parser.close(); }
  };
  require('./value-origin-view').register(vscode, context, linterSources, { remember: editor => navigation.push({ document: editor.document, at: editor.selection.active }),
    command: 'vertex.valueOriginLinter', engine: 'ADT + abaplint', cacheMs: 0,
    progressTitle: 'BSE — ADT + abaplint', panelTitle: 'BSE — ADT + abaplint' });
  require('./value-origin-view').register(vscode, context, linterSources, { remember: editor => navigation.push({ document: editor.document, at: editor.selection.active }),
    command: 'vertex.valueOrigin', engine: 'ADT + abaplint', cacheMs: 0,
    progressTitle: 'Forward usage — ADT + abaplint', panelTitle: 'Forward usage' });

  /* Where a value can be changed, as the analysis sees it: object, line and
     the statement there. The debug window turns these into breakpoints, so
     that a run stops where something can happen to the value instead of
     stepping through everything. */
  /* The variables an object declares, for the place the reader is in, before the program runs: from the analysis's
     declarations - names and types, no values. The place is a routine named, or a line of the source (the cursor's, else
     a breakpoint's): in a routine its parameters and locals, and its globals only when asked for; outside every routine,
     the program's or the class's own. Reading the sources is the analysis's work, so it is kept while the document is
     not changed, and a very large object is not read on its own. */
  const MAX_VARIABLE_LINES = 20000;
  let variablesCache = null;
  async function readVariables({ object_name, object_type, line, routine, globals }) {
    if (!object_name) { throw new Error('An object is needed to read its variables.'); }
    // The system is the one of the source in front - another system's tab may be open too - else the active system's.
    const front = vscode.window.activeTextEditor && opened.get(vscode.window.activeTextEditor.document.uri.toString());
    const chosen = active();
    const from = front && front.repo ? front
      : [...opened.values()].find(item => item.repo && !chosen.error && keyInfo(item.repo.key).name === chosen.system.name)
      || [...opened.values()].find(item => item.repo);
    if (!from || !from.repo) { throw new Error('Open a VERTEX ABAP source tab so the analysis knows which system to read.'); }
    const type = object_type || 'PROG', entry = await sourceDocument(from.repo, { object_type: type, object_name });
    if (entry.document.lineCount > MAX_VARIABLE_LINES) {
      throw new Error(String(object_name).toUpperCase() + ' has ' + entry.document.lineCount + ' lines: its variables are not read on their own above ' +
        MAX_VARIABLE_LINES + '; use Analyze flow path.');
    }
    const key = entry.document.uri.toString() + '|' + entry.document.version;
    if (!variablesCache || variablesCache.key !== key) {
      let loaded;
      const target = { source: entry.document.uri.toString(), line: 1, variable: '', column: 0, declarationTypes: true };
      try {
        loaded = await linterSources(entry.document, target, () => {}, () => false);
      } catch (error) {
        // A failed type dependency must not remove the object's declarations.
        const parser = require('./value-origin-linter').createParser();
        try {
          const own = (await parser.parse({ id: target.source, name: object_name, objectName: object_name,
            objectType: type, text: entry.document.getText() })).source;
          loaded = { sources: [own], target, warnings: ['Type enrichment failed: ' + error.message] };
        } finally { await parser.close(); }
      }
      variablesCache = { key, loaded, graph: require('./value-origin').analyze(loaded.sources, { ...loaded.target }) };
    }
    const { loaded, graph } = variablesCache, up = text => String(text || '').toUpperCase();
    const declared = graph.declarations || [], inTarget = declared.filter(item => item.source === loaded.target.source);
    let focus = null;
    if (routine) {
      focus = declared.find(item => item.name !== 'GLOBAL' && up(item.owner) + '->' + up(item.name) === up(routine)) || null;
    } else if (Number.isInteger(line)) {
      // Where each method's implementation starts in the class source: the analysis read the tab's own source, so its lines
      // are the editor's. ADT's class components are asked only for a method the analysis did not find - and not on a
      // system reached through SAP's ADT extension, which has no ADT here.
      const starts = up(type) !== 'CLAS' ? null : Object.fromEntries(declared.filter(item => item.source === loaded.target.source
        && item.name !== 'GLOBAL' && up(item.owner) === up(object_name)).map(item => [up(item.name), item.first]));
      const missing = starts && declared.some(item => item.name !== 'GLOBAL' && up(item.owner) === up(object_name) && !(up(item.name) in starts));
      if (missing && debuggerApi && typeof debuggerApi.classMethods === 'function') {
        const fromAdt = await debuggerApi.classMethods('/sap/bc/adt/oo/classes/' + encodeURIComponent(String(object_name).toLowerCase()) + '/source/main');
        for (const [method, line] of Object.entries(fromAdt || {})) { if (!(method in starts)) { starts[method] = line; } }
      }
      focus = require('./value-origin-points').routineAt(declared, { objectType: type, objectName: object_name, targetSource: loaded.target.source, line, starts });
    }
    const global = inTarget.find(item => item.name === 'GLOBAL');
    const answer = { object_name: up(object_name), object_type: up(type), line: Number.isInteger(line) ? line : null,
      scope: focus ? up(focus.owner) + '->' + up(focus.name) : '', name: focus ? up(focus.name) : '',
      params: focus ? focus.params.map(item => ({ ...item })) : [], locals: focus ? focus.locals.map(item => ({ ...item })) : [],
      globals: !focus || globals ? (global ? global.locals.map(item => ({ ...item })) : []) : null };
    // A structure declared in an interface the analysis did not load is read from that interface (or class) itself, for what is shown.
    const readOwner = async name => {
      try { return (await sourceDocument(from.repo, { object_type: 'INTF', object_name: name })).document.getText(); }
      catch (first) {
        try { return (await sourceDocument(from.repo, { object_type: 'CLAS', object_name: name })).document.getText(); }
        catch (second) { throw first; }
      }
    };
    answer.warnings = [...(loaded.warnings || []), ...await require('./value-origin-points').completeStructures(
      { globals: answer.globals || [], routines: [{ params: answer.params, locals: answer.locals }] }, require('./value-origin').typeComponents, readOwner)];
    return answer;
  }
  /* The object and kind of an open VERTEX tab, for whoever follows the reader's cursor. */
  function documentObject(document) {
    const entry = document && (opened.get(document.uri.toString()) || readOnly.get(document.uri.toString()));
    return entry ? { object_name: entry.data.object_name, object_type: entry.data.object_type, system_name: keyInfo(entry.repo.key).name } : null;
  }
  /* The analysis reads SAP through the same session as everything else here, and that session takes one request at a time: a
     second one is refused as busy. The analysis requests - the points, the variables, a link's source - therefore go one after
     another, and an automatic request for the variables does not pile up behind the reader's moving cursor: only the newest
     waits. A session that is busy with something else is waited for, not reported, for a few seconds. */
  const gate = require('./request-gate').createGate();
  // A local source is read from the workspace, not through the SAP session.
  const originPoints = (request,progress=()=>{},document=null,files=null) => {if(document)return readOrigin(request,progress,document,files);progress({stage:'Waiting for SAP session'});return gate.gated(() => readOrigin(request,progress));};
  const originOpen = request => gate.gated(() => openOrigin(request));
  const originVariables = gate.newest(readVariables);
  // The sources of the last analysis: what a node of its flow opens, as Value origin opens its nodes.
  let lastOrigin = null, lastOriginGraph = null;
  /* The analysis's formula as one recorded run made it: only the definitions whose statement the run executed take
     part, so the variants the analysis keeps for other paths fall away. executed: [{ object, line }] from the record. */
  // The analysis's formula as the recorded run took it: the shared reading both hosts use.
  const originPath = request => require('./value-origin-path').pathFormula(lastOriginGraph, request && request.executed);
  const originSmdPath = request => require('./value-origin-smd').smdPathOf(lastOriginGraph, lastOrigin?.sources, request.variable);
  // A link from a diagram goes to the source where the reader already has it: an editor showing that document is
  // scrolled, not joined by a second copy in another column. Only a document not on screen is opened, in the column the
  // ABAP sources already live in.
  async function revealSource(document, at, preserveFocus, beside) {
    const visible = vscode.window.visibleTextEditors || [];
    const shown = visible.find(editor => editor.document === document);
    // Where the reader was goes into VERTEX's navigation history first, so Back returns there.
    { const leaving = shown || visible.find(editor => editor.document && editor.document.uri && editor.document.uri.scheme === "vertex-sap" && editor.viewColumn); if (leaving) { navigation.push({ document: leaving.document, at: leaving.selection.active }); } }
    if (shown) {
      // Shown already: in its own group. "Beside" is beside the window that asked (Tools), and would open a new group
      // next to it while the source stands in another.
      const editor = await vscode.window.showTextDocument(document, { viewColumn: shown.viewColumn, preserveFocus: preserveFocus === true, preview: true });
      editor.selection = new vscode.Selection(at, at);
      editor.revealRange(new vscode.Range(at, at), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      return;
    }
    const home = visible.find(editor => editor.document && editor.document.uri && editor.document.uri.scheme === 'vertex-sap' && editor.viewColumn);
    // The group a SAP source already stands in takes this one too; only with none on screen does it go beside.
    await vscode.commands.executeCommand('vscode.open', document.uri, { viewColumn: home ? home.viewColumn : beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.One,
      selection: new vscode.Range(at, at), preview: true, preserveFocus: preserveFocus === true });
  }
  async function openToolSource(args, searched = new Set()) {
    const repo = await repository();
    if (args.type === 'DDLS') {
      const document = await cdsView(repo, args.name);
      await vscode.window.showTextDocument(document, { viewColumn: args.beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.One, preserveFocus: args.preserveFocus === true, preview: true });
      return;
    }
    if (args.type === 'BSP') {
      const content = await require('./bsp-files').readAll(repo.api, { app: args.name, path: args.path });
      const ext = String(args.path).split('.').pop().toLowerCase();
      const language = ({ js: 'javascript', ts: 'typescript', json: 'json', xml: 'xml', html: 'html', css: 'css' })[ext] || 'plaintext';
      const document = await snapshot(content, args.name + '/' + args.path, language, ext);
      const editor = await vscode.window.showTextDocument(document, { viewColumn: args.beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.One, preserveFocus: args.preserveFocus === true, preview: true });
      if (Number.isInteger(args.line) && args.line > 0) {
        const at = new vscode.Position(Math.min(document.lineCount - 1, args.line - 1), 0);
        editor.selection = new vscode.Selection(at, at);
        editor.revealRange(new vscode.Range(at, at), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
      return;
    }
    // A class's local include (definitions, implementations, macros, testclasses) is its own document.
    const entry = args.classInclude ? await sourceDocument(repo, { object_name: args.name, object_type: 'CLAS', include: String(args.classInclude) })
      : [...opened.values()].find(item=>item.repo===repo&&item.document&&!item.document.isClosed&&String(item.data.object_name).toUpperCase()===String(args.name).toUpperCase())
      || await sourceDocument(repo, { object_name: args.name, object_type: args.type || 'CLAS' });
    const lines = entry.document.getText().split(/\r?\n/);
    const routine = String(args.method || '').toUpperCase(), included = String(args.include || '').toUpperCase();
    // A local class's method is looked for in that class's IMPLEMENTATION only: many classes share a method's name.
    const owner = String(args.localClass || '').toUpperCase();
    const implementedAt = text => { const hit = /^\s*CLASS\s+(\S+)\s+IMPLEMENTATION\b/i.exec(text); return hit && hit[1].replace(/\.$/, '').toUpperCase() === owner; };
    let from = 0, to = lines.length;
    if (owner) {
      from = lines.findIndex(implementedAt);
      /* A program often implements its local class in an include: its INCLUDE statements (abaplint's parse) are read in
         turn, nested ones too, and the method opens in the one that has the IMPLEMENTATION. */
      if (from < 0 && routine && ['PROG', 'INCL'].includes(String(args.type || '').toUpperCase())) {
        searched.add(String(args.name).toUpperCase());
        const statements = await require('./abap-statements').statementsOf(entry.document);
        for (const statement of statements.filter(s => s.parserKind === 'Include')) {
          const name = String(statement.tokens[1]?.value || '').toUpperCase();
          if (!name || searched.has(name)) continue;
          searched.add(name);
          let include;
          try { include = await sourceDocument(repo, { object_name: name, object_type: 'INCL' }); } catch { continue; }
          const text = include.document.getText();
          if (text.split(/\r?\n/).some(implementedAt) || /\bINCLUDE\b/i.test(text)) {
            try { return await openToolSource({ ...args, name, type: 'INCL' }, searched); }
            catch (error) { if (!/^No CLASS /.test(error.message)) throw error; }
          }
        }
      }
      // Only a method needs the IMPLEMENTATION: the class and its other members are in the DEFINITION.
      if (from < 0 && routine) throw new Error('No CLASS ' + owner + ' IMPLEMENTATION in ' + args.name + '.');
      to = lines.findIndex((text, index) => index > from && /^\s*ENDCLASS\b/i.test(text));
      if (to < 0) to = lines.length;
    }
    let row = routine ? lines.findIndex((text, index) => {
      if (index < from || index > to) return false;
      const match = /^\s*(?:METHOD|FORM|FUNCTION)\s+([^\s.]+)/i.exec(text);
      return match && match[1].toUpperCase() === routine;
    }) : -1;
    if (args.localInterface || args.interfaceMember) {
      row = require('./object-navigator').interfacePosition(lines, args.interfaceMember || args.localInterface, args.interfaceMemberType,
        args.interfaceMember ? args.localInterface : undefined);
    }
    if (owner && routine && row < 0) throw new Error('No METHOD ' + routine + ' in CLASS ' + owner + ' IMPLEMENTATION of ' + args.name + '.');
    // The class itself, or a member of it: in its DEFINITION - the CLASS line, or the first line there naming the
    // member. Its methods go to its IMPLEMENTATION, above.
    if (owner && !routine) {
      const start = lines.findIndex(text => { const hit = /^\s*CLASS\s+(\S+)\s+DEFINITION\b(?!.*\b(?:DEFERRED|LOAD)\b)/i.exec(text); return hit && hit[1].replace(/\.$/, '').toUpperCase() === owner; });
      if (start < 0) throw new Error('No CLASS ' + owner + ' DEFINITION in ' + args.name + '.');
      row = start;
      const member = String(args.member || '').toUpperCase();
      if (member) {
        const word = new RegExp('(^|[^\\w/$~-])' + member.replace(/[/$]/g, '\\$&') + '(?![\\w/$])', 'i');
        row = lines.findIndex((text, index) => index > start && word.test(text.replace(/".*$/, '')));
        const end = lines.findIndex((text, index) => index > start && /^\s*ENDCLASS\b/i.test(text));
        if (row < 0 || (end >= 0 && row > end)) throw new Error('No ' + member + ' in CLASS ' + owner + ' DEFINITION of ' + args.name + '.');
      }
    }
    if (included) row = lines.findIndex(text => {
      const match = /^\s*INCLUDE\s+([^\s.]+)/i.exec(text);
      return match && match[1].toUpperCase() === included;
    });
    if (row < 0 && routine) row = lines.findIndex(text => {
      const match = /^\s*(?:CLASS-)?METHODS\s+([^\s.(]+)/i.exec(text);
      return match && match[1].toUpperCase() === routine;
    });
    // A class section (a review part CPUB/CPRO/CPRI): its SECTION line.
    const section = String(args.section || '').toUpperCase();
    if (section) row = lines.findIndex(text => new RegExp('^\\s*' + section + '\\s+SECTION\\b', 'i').test(text));
    /* OFFSET counts from the routine's or section's first line: a review block's line in a method's or section's own
       version text. Without that anchor there is no honest line, and the open fails rather than land elsewhere. */
    if (Number.isInteger(args.offset) && (routine || section)) {
      if (row < 0) throw new Error('No ' + (routine ? 'METHOD ' + routine : section + ' SECTION') + ' in ' + args.name + '.');
      row += args.offset;
    }
    const at = new vscode.Position(Math.max(0,Math.min(entry.document.lineCount-1,Number.isInteger(args.line)?args.line-1:row)),0);
    await revealSource(entry.document, at, args.preserveFocus, args.beside);
  }
  async function openOrigin({ source: sourceId, location, line }) {
    if (!lastOrigin) { throw new Error('Run the analysis first: its sources are what a link opens.'); }
    const source = lastOrigin.sources.find(item => item.id === sourceId);
    if (!source) { throw new Error('The analysis has no source ' + sourceId + ' any more: run it again.'); }
    const opened = await lastOrigin.openSource(source, { location, line });
    const at = new vscode.Position(Math.max(0, Math.min(opened.document.lineCount - 1, (opened.line || line) - 1)), 0);
    await revealSource(opened.document, at, false);
    return {};
  }
  async function readOrigin({ object_name, object_type, line, variable, from: boundFrom, to: boundTo, whole = false }, progress = () => {}, localDocument = null, localFiles = null) {
    const up = text => String(text || '').toUpperCase();
    const bounded = Number.isInteger(boundFrom);
    // A path from a breakpoint needs no value; the points of a slice do.
    if (!object_name || (!variable && !bounded)) { throw new Error('An object and a variable are needed.'); }
    const from = localDocument ? null : [...opened.values()].find(item => item.repo);
    if (!localDocument && (!from || !from.repo)) { throw new Error('Open a VERTEX ABAP source tab so the analysis knows which system to read.'); }
    const entry = localDocument ? { document: localDocument } : await sourceDocument(from.repo, { object_type: object_type || 'PROG', object_name });
    // The analysis starts from the last use of the value in the source, wherever the run stands.
    const source = entry.document.getText(), at = (variable ? require('./value-origin-points').lastUse(source, variable) : 0) || Number(line) || 1;
    const lineText = source.split(/\r?\n/)[at - 1] || '';
    const target = { source: entry.document.uri.toString(), line: at, variable: String(variable || '').toUpperCase(),
      column: variable ? require('./value-origin-points').columnOf(lineText, variable) : 0 };
    target.flowPath = bounded && !variable;
    if (target.flowPath) target.flowRange = { from: boundFrom, to: Number.isInteger(boundTo) ? boundTo : entry.document.lineCount };
    // From a breakpoint the analysis gives the path too, as the Value origin command does: to the end of the object, where the
    // end point - which may be in a routine this one calls - is found by the order the flow has.
    const toLine = Number.isInteger(boundTo) ? boundTo : entry.document.lineCount;
    if (bounded && boundFrom > toLine) { throw new Error('The path is taken from one breakpoint to a later one: ' + boundFrom + ' is not before ' + toLine + '.'); }
    if (bounded && up(object_type) !== 'CLAS') { target.flowBounds = { source: target.source, from: boundFrom, to: toLine }; }
    let steps=0;const readSources=new Set();
    const report=(stage,object)=>progress({stage,object,sources:readSources.size,steps});
    report('Reading source',object_name);
    const loaded = await linterSources(entry.document, target, name=>report('Reading source',name), () => false, true, parsed=>{readSources.add(parsed.id);steps+=parsed.aceStatements.length;report('Sources parsed',parsed.name);}, localFiles);
    report('Building FLOW',object_name);
    const { analyze } = require('./value-origin');
    let graph = analyze(loaded.sources, { ...loaded.target, flowBounds: target.flowBounds && { ...target.flowBounds, source: loaded.target.source } });
    // The whole class is every method of it: there is no one method to bound.
    if (bounded && !whole && up(object_type) === 'CLAS') {
      // In a class the point is a line of the class source, and the flow is counted in the include of the method that holds
      // it: the method is found from the analysis's own declarations and ADT's start for it, and the bounds are its lines.
      const routine = (graph.declarations || []).find(item => item.name !== 'GLOBAL' &&
        item.source === loaded.target.source && boundFrom >= item.first && boundFrom <= item.last);
      if (!routine) { throw new Error('Line ' + boundFrom + ' of ' + up(object_name) + ' is in no method: a path starts at a statement of one.'); }
      const first = boundFrom;
      graph = analyze(loaded.sources, { ...loaded.target, source: routine.source,
        flowBounds: { source: routine.source, from: first, to: Math.max(first, Math.min(toLine, routine.last)) } });
    }
    report('Building diagrams',object_name);
    graph.analysisEngine = 'ADT + abaplint';
    lastOrigin = loaded;
    const { pointsOf, pathRows, siteRows, placeRows, classLines } = require('./value-origin-points');
    const found = pointsOf(graph, loaded.sources);
    // The debugger counts a class's lines in its main source; ACE, inside each method's include.
    const starts = new Map();
    const path = pathRows(graph, loaded.sources), sitesFound = siteRows(graph, loaded.sources);
    for (const point of found.concat(path, sitesFound)) {
      if (point.object_type !== 'CLAS' || !point.method || starts.has(point.name)) continue;
      // Local parsing already uses assembled source rows. The legacy placing
      // helper must therefore apply no method-include offset.
      const names = (graph.declarations || []).filter(p => up(p.owner) === up(point.name)).map(p => up(p.name));
      starts.set(point.name, Object.fromEntries(names.concat(point.method).map(name => [name, 1])));
    }
    const points = classLines(found, name => starts.get(name));
    const flow = placeRows(path, name => starts.get(name)), sites = placeRows(sitesFound, name => starts.get(name));
    // What was read, so an empty answer says why.
    const rows = graph.flow || [];
    // The derivation of the value as formulas, by the algorithm Value origin draws its Formula view with.
    const formula = require('./value-origin-formula').formula(graph);
    lastOriginGraph = graph;
    const paneHtml = require('./value-origin-formula-html');
    // The two panes that are HTML, drawn as Value origin draws them; a button opens by the marker the debugger's links use.
    const panes = { formula: paneHtml.formulaPane(graph, formula, node => 'origin:' + node.source + '|' + (node.location || '')), expression: paneHtml.expressionPane(formula, node => 'origin:' + node.source + '|' + (node.location || '')) };
    const analysisLog = JSON.stringify({ engine: 'ADT + abaplint', request: { object_name, object_type, line, variable, from: boundFrom, to: boundTo },
      target: loaded.target, diagnostics: loaded.diagnostics || [], warnings: loaded.warnings || [],
      sourceClosure: loaded.sources.map(s => ({ id: s.id, name: s.name, objectName: s.objectName, objectType: s.objectType, include: s.include })),
      nodes: graph.nodes, edges: graph.edges, points,
      FLOW: { rows: flow, sites, bounds: graph.flowBounds, calls: graph.calls, executionFlow: graph.executionFlow },
      Formula: formula, Expression: formula.expression }, null, 2);
    return { analysisLog, unreadIncludes: loaded.unreadIncludes || [], variable: target.variable, points, aliases: require('./value-origin-points').aliasesOf(graph), flow, sites, formula: { nodes: formula.nodes, edges: formula.edges, maxLevel: formula.maxLevel }, panes, bounds: target.flowBounds ? { from: target.flowBounds.from, to: target.flowBounds.to } : null, read: { sources: loaded.sources.length, nodes: graph.nodes.length,
      flow_rows: rows.length, places: points.length } };
  }
  const navigation = [];
  const externalSignatures = new Map();
  let sequence = 0;
  const provider = { provideTextDocumentContent: uri => texts.get(uri.toString()) || "" };
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider("vertex-source", provider));
  const { connectionKey, keyInfo } = require("./auth/systems");
  async function repository(saved) {
    const current = auth.currentSystems();
    for (const [key, repo] of repositories) {
      if (!current.some(system => connectionKey(system) === key)) {
        repositories.delete(key);
        for (const [uri, entry] of opened) { if (entry.repo === repo) opened.delete(uri); }
        for (const [id, entry] of drafts) { if (entry.repo === repo) drafts.delete(id); }
        await repo.client?.dispose();
      }
    }
    let system;
    if (saved) {
      const name = saved.name || keyInfo(saved.key).name;
      system = current.find(system => connectionKey(system) === saved.key);
      if (!system) {
        const matches = current.filter(system => system.name === name);
        if (matches.length > 1) { throw new Error("several systems are named " + name + "; this tab cannot tell which one it belongs to"); }
        if (!matches.length) {
          const off = (vscode.workspace.getConfiguration?.("vertex").get("systems") || []).some(s => s && s.name === name && s.disabled === true);
          throw new Error(name + (off ? " is switched off in VERTEX: SAP Systems" : " is no longer in vertex.systems"));
        }
        system = matches[0];
      }
    } else {
      const chosen = active();
      if (chosen.error) { throw new Error(chosen.error); }
      system = current.find(system => connectionKey(system) === connectionKey(chosen.system));
      if (!system) { throw new Error(chosen.system.name + " is no longer in vertex.systems"); }
    }
    const key = connectionKey(system);
    if (!repositories.has(key)) {
      if (pendingRepositories.has(key)) return pendingRepositories.get(key);
      const pending = (async () => {
        const client = await auth.makeClient(system, "repository");
        const api = createRepository({ client, systemId: key,
          rfc: system.authType === "snc" ? { maxLines: () => vscode.workspace.getConfiguration("vertex").get("rfc.maxAnalysedLines", 0) } : null,
          emit: event => events.emit({ ...event, system: system.name }) });
        // Returned readers use the same error boundary as repository methods.
        const wrap = method => (...args) => {
          const explain = error => {
            if (error && typeof error === "object") {
              error.message = auth.explain(system, error);
              throw error;
            }
            throw new Error(auth.explain(system, error), { cause: error });
          };
          const resultOf = result => typeof result === "function" ? wrap(result) : result;
          try {
            const result = method(...args);
            return result && typeof result.then === "function" ? result.then(resultOf, explain) : resultOf(result);
          } catch (error) { return explain(error); }
        };
        for (const name of Object.keys(api)) {
          if (typeof api[name] === "function") api[name] = wrap(api[name]);
        }
        repositories.set(key, { key, system, client,
          label: `${system.name} / ${system.user} / ${system.client || "default"}`, api });
        const apply = api.apply;
        api.apply = async (...args) => {
          try { return await apply(...args); }
          finally { require('./frontend-analysis').invalidate(api); }
        };
        return repositories.get(key);
      })();
      pendingRepositories.set(key, pending);
      try { return await pending; }
      finally { if (pendingRepositories.get(key) === pending) pendingRepositories.delete(key); }
    }
    return repositories.get(key);
  }
  const fileEvents = new vscode.EventEmitter();
  const savedEntries = context.workspaceState.get("sapEditors", {});
  // Those keys come from a previous window: their text is what SAP had when the
  // tab was opened, which after a reload may be older than the active version -
  // and a SAP source tab showing old code is a trap, because its line numbers
  // are then not the ones breakpoints and the debugger use. Each is read again
  // the first time it is asked for.
  const fromLastSession = new Set(Object.keys(savedEntries));
  async function rememberEditor(uri, entry) {
    savedEntries[uri.toString()] = { ...savedEntries[uri.toString()], key: entry.repo.key, name: entry.repo.system.name, data: entry.data,
      ...(entry.needsRead ? { reread: true } : {}) };
    await context.workspaceState.update("sapEditors", savedEntries);
  }
  async function fileEntry(uri) {
    const key = uri.toString();
    const existing = opened.get(key);
    if (existing && !auth.currentSystems().some(system => connectionKey(system) === existing.repo.key)) {
      await repository(savedEntries[key] || { key: existing.repo.key, name: existing.repo.system.name });
    }
    if (!opened.has(key)) {
      const saved = savedEntries[key];
      if (!saved) { throw vscode.FileSystemError.FileNotFound(uri); }
      const repo = await repository(saved);
      let data = saved.data && { ...saved.data };
      const needsRead = saved.reread || saved.key !== repo.key;
      if (needsRead) {
        const object = saved.object || data;
        saved.reread = true;
        saved.object = { object_name: object.object_name, object_type: object.object_type, include: object.include || "main" };
        await context.workspaceState.update("sapEditors", savedEntries);
        try {
          data = await repo.api.execute("read_sap_object", {
            ...saved.object
          });
          saved.data = data;
          await context.workspaceState.update("sapEditors", savedEntries);
          fromLastSession.delete(key);
        } catch (error) {
          delete saved.data;
          fromLastSession.delete(key);
          await context.workspaceState.update("sapEditors", savedEntries);
          throw vscode.FileSystemError.Unavailable(error.message);
        }
      }
      // A tab can outlive an extension reload, including an upgrade from a
      // version which stored only its object metadata.  Do not let that stale
      // entry make VS Code show its generic "editor could not be opened" page:
      // reconstruct the read-only buffer from SAP and replace the old state.
      if (!data || typeof data.source !== "string") {
        if (!data || !data.object_name || !data.object_type) {
          throw vscode.FileSystemError.FileNotFound(uri);
        }
        data = await repo.api.execute("read_sap_object", {
          object_name: data.object_name, object_type: data.object_type,
          include: data.include || "main"
        });
        savedEntries[key] = { ...savedEntries[key], key: repo.key, name: repo.system.name, data };
        await context.workspaceState.update("sapEditors", savedEntries);
      }
      if (fromLastSession.delete(key) && data.object_name && data.object_type) {
        try {
          data = await repo.api.execute("read_sap_object", {
            object_name: data.object_name, object_type: data.object_type,
            include: data.include || "main"
          });
          savedEntries[key] = { ...savedEntries[key], key: repo.key, name: repo.system.name, data };
          await context.workspaceState.update("sapEditors", savedEntries);
        } catch (error) {
          // Kept rather than lost, and said rather than hidden: the tab is the
          // copy from before the reload until the system can be read again.
          vscode.window.showWarningMessage("VERTEX: " + (data.object_name || "this source")
            + " could not be read from SAP after the reload, so the tab shows the copy from before it: "
            + (error && error.message || error));
        }
      }
      opened.set(key, { repo, data, needsRead });
    }
    return opened.get(key);
  }
  const sapFiles = {
    onDidChangeFile: fileEvents.event,
    watch: () => ({ dispose() {} }),
    async stat(uri) {
      const entry = await fileEntry(uri);
      return { type: vscode.FileType.File, ctime: 0, mtime: entry.mtime || 0,
        size: Buffer.byteLength(entry.data.source) };
    },
    async readFile(uri) {
      const entry = await fileEntry(uri);
      const content = Buffer.from(entry.data.source);
      if (entry.needsRead) {
        await rememberEditor(uri, entry);
        delete savedEntries[uri.toString()].reread;
        await context.workspaceState.update("sapEditors", savedEntries);
        entry.needsRead = false;
      }
      return content;
    },
    async writeFile(uri, content) {
      const entry = await fileEntry(uri), source = Buffer.from(content).toString("utf8");
      await guardSourceWrite(entry, uri);
      // Review has already activated exactly these bytes. Let VS Code mark
      // the document clean without writing SAP again or saving declined hunks.
      if (entry.acknowledged) {
        if (revision(source) !== entry.acknowledged) { throw new Error("Editor changed after review; remaining edits are not saved."); }
        return;
      }
      await saveSource(entry, source);
      await rememberEditor(uri, entry);
      entry.mtime = Date.now();
      fileEvents.fire([{ type: vscode.FileChangeType.Changed, uri }]);
    },
    readDirectory: () => [],
    createDirectory() { throw vscode.FileSystemError.NoPermissions("SAP folders cannot be created here."); },
    delete() { throw vscode.FileSystemError.NoPermissions("SAP objects cannot be deleted here."); },
    rename() { throw vscode.FileSystemError.NoPermissions("SAP objects cannot be renamed here."); }
  };
  context.subscriptions.push(fileEvents,
    vscode.workspace.registerFileSystemProvider("vertex-sap", sapFiles, { isCaseSensitive: true }));
  function position(line, character) {
    return vscode.Position ? new vscode.Position(line, character) : { line, character };
  }
  function range(line, from, to) {
    return vscode.Range ? new vscode.Range(position(line, from), position(line, to))
      : { start: position(line, from), end: position(line, to) };
  }
  function location(uri, line, column, length) {
    const target = range(line, column, column + length);
    return vscode.Location ? new vscode.Location(uri, target) : { uri, range: target };
  }
  // Definitions and implementations are separate ADT class includes.  Keep
  // this deliberately narrow: it makes F12 useful without pretending that a
  // text search can resolve locals, data elements or arbitrary method calls.
  function methodAnchor(document, at) {
    const line = document.getText().split(/\r?\n/)[at.line] || "";
    const word = /[A-Za-z0-9_\/]/;
    let from = Math.min(at.character, line.length), to = from;
    while (from > 0 && word.test(line.charAt(from - 1))) { from--; }
    while (to < line.length && word.test(line.charAt(to))) { to++; }
    const name = line.slice(from, to);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) { return null; }
    const prefix = line.slice(0, from);
    if (/^\s*METHOD\s+$/i.test(prefix)) { return { name: name.toUpperCase(), implementation: true, from, to }; }
    if (/^\s*(?:CLASS-)?METHODS\s*(?::\s*)?$/i.test(prefix)) {
      return { name: name.toUpperCase(), implementation: false, from, to };
    }
    // An unqualified call belongs to this class.  Its useful first stop is
    // the implementation; a second F12 on METHOD takes the reader back to
    // the declaration.  Calls through -> or => are deliberately left for a
    // future cross-class resolver.
    if (/^\s*\(/.test(line.slice(to)) && !/(?:->|=>)\s*$/.test(prefix)) {
      return { name: name.toUpperCase(), implementation: true, call: true, from, to };
    }
    return null;
  }
  // CLASS ... DEFINITION DEFERRED / LOAD / LOCAL FRIENDS and INTERFACE ... DEFERRED / LOAD have no end of their own.
  const noBlock = /^\s*(?:CLASS|INTERFACE)\s+\S+\s+(?:DEFINITION\s+)?(?:DEFERRED|LOAD|LOCAL\s+FRIENDS)\b/i;
  function structuralAnchor(document, at) {
    const line = document.getText().split(/\r?\n/)[at.line] || "";
    const match = /^\s*(DO|ENDDO|LOOP|ENDLOOP|METHOD|ENDMETHOD|FORM|ENDFORM|IF|ELSEIF|ELSE|ENDIF|CASE|WHEN|ENDCASE|CLASS|ENDCLASS|INTERFACE|ENDINTERFACE)\b/i.exec(line);
    if (!match || noBlock.test(line)) return null;
    const from = match.index + match[0].indexOf(match[1]), to = from + match[1].length;
    if (at.character < from || at.character > to) return null;
    return { name: match[1].toUpperCase(), from, to, line: at.line };
  }
  /* Double-click jumps from a block's opening to its end and back; with
     BRANCHES - Ctrl+click and F12 - IF and CASE step through ELSEIF, ELSE
     and WHEN on the way. The blocks come from abaplint's parse (abap-folding
     blockJumps), shared with folding: a line that only starts with a keyword -
     a parameter named CLASS in a call - is no block. */
  async function structuralTarget(document, at, branches) {
    const anchor = structuralAnchor(document, at);
    if (!anchor) return undefined;
    const statements = await require("./abap-statements").statementsOf(document);
    const own = statements.find(statement => statement.line === anchor.line + 1);
    if (!own) return undefined;
    const target = require("./abap-folding").blockJumps(statements, branches).get(own.line);
    if (!target) return undefined;
    // abaplint counts offsets from the start after each \n, so a \r stays part of its line here too.
    const keyword = target.tokens[0], column = document.getText().split("\n").slice(0, keyword.line - 1).reduce((sum, line) => sum + line.length + 1, 0);
    return { document, target: location(document.uri, keyword.line - 1, keyword.offset - column, String(keyword.value).length) };
  }
  function methodSignature(source, name) {
    const wanted = new RegExp("^\\s*" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
    for (const statement of abapStatements(source)) {
      if (/^(?:CLASS-)?METHODS\b/i.test(statement.text)) {
        const members = splitChain(statement.text.replace(/^(?:CLASS-)?METHODS\s*:?[\s]*/i, ""));
        const member = members.find(item => wanted.test(item));
        if (member) {
          const parameters = member.match(/\b(?:IMPORTING|EXPORTING|CHANGING|RETURNING|RAISING|EXCEPTIONS)\b[\s\S]*\.?$/i);
          return parameters ? formatParameters(parameters[0]) : "";
        }
      }
      if (/^FORM\b/i.test(statement.text)) {
        const member = statement.text.replace(/^FORM\s+/i, "");
        if (wanted.test(member)) {
          const parameters = member.match(/\b(?:USING|TABLES|CHANGING|RAISING|EXCEPTIONS)\b[\s\S]*\.?$/i);
          return parameters ? formatParameters(parameters[0]) : "";
        }
      }
    }
    return "";
  }
  function formatParameters(source) {
    const sections = source.replace(/\.$/, "").split(/\b(IMPORTING|EXPORTING|CHANGING|RETURNING|RAISING|EXCEPTIONS|USING|TABLES)\b/i);
    const result = [];
    for (let index = 1; index < sections.length; index += 2) {
      const heading = sections[index].toUpperCase(), body = sections[index + 1].replace(/\s+/g, " ").trim();
      result.push(heading);
      // A parameter starts with its name (or VALUE(name)) followed by TYPE or
      // LIKE.  Everything until the next such start belongs to that parameter
      // (DEFAULT, OPTIONAL, and so on).
      const starts = [], matcher = /(?:^|\s)(!?[A-Za-z_][A-Za-z0-9_]*|VALUE\(\s*[A-Za-z_][A-Za-z0-9_]*\s*\))\s+(?=(?:TYPE|LIKE)\b)/gi;
      let match;
      while ((match = matcher.exec(body))) { starts.push(match.index + (match[0].charAt(0) === " " ? 1 : 0)); }
      if (starts.length) {
        starts.forEach((start, item) => result.push("  " + body.slice(start, starts[item + 1] || body.length).trim().replace(/^!/, "")));
      } else if (body) {
        // RAISING and EXCEPTIONS are a name list rather than typed parameters.
        body.split(/\s+/).forEach(item => result.push("  " + item));
      }
    }
    return result.join("\n");
  }
  function methodInformation(document, at) {
    const anchor = methodAnchor(document, at);
    if (!anchor) { return undefined; }
    const signature = methodSignature(document.getText(), anchor.name);
    return signature ? { anchor, signature } : undefined;
  }
  // A compact lexer, deliberately statement-based like ACE's CL_CI_SCAN use.
  // It treats comments and quoted/template literals as opaque, so a period in
  // either cannot split a declaration or method signature.
  function abapStatements(source) {
    const result = []; let text = "", line = 0, start = 0, quote = false, template = false, comment = false, atLineStart = true;
    const flush = end => { if (text.trim()) result.push({ text: text.replace(/\s+/g, " ").trim(), start, end }); text = ""; };
    for (let index = 0; index < source.length; index++) {
      const ch = source[index], next = source[index + 1];
      if (ch === "\r") continue;
      if (ch === "\n") {
        if (!comment) text += " "; comment = false; line++; atLineStart = true;
        // A completed statement may be followed by a newline.  The next
        // statement starts on that following line, not on the line of its
        // preceding period.
        if (!text.trim()) start = line;
        continue;
      }
      if (comment) continue;
      if (atLineStart && /\s/.test(ch)) { text += ch; continue; }
      if (atLineStart && ch === "*") { comment = true; continue; }
      atLineStart = false;
      if (!template && ch === "'" ) { quote = !quote; text += ch; continue; }
      if (!quote && ch === "|" && next === "|") { text += "||"; index++; continue; }
      if (!quote && ch === "|") { template = !template; text += ch; continue; }
      if (!quote && !template && ch === '"') { comment = true; continue; }
      text += ch;
      if (!quote && !template && ch === ".") { flush(line); start = line; }
    }
    flush(line); return result;
  }
  function splitChain(text) {
    const result = [], current = []; let depth = 0, quote = false, template = false;
    for (let index = 0; index < text.length; index++) {
      const ch = text[index], next = text[index + 1];
      if (!template && ch === "'") quote = !quote;
      else if (!quote && ch === "|" && next === "|") { current.push(ch, next); index++; continue; }
      else if (!quote && ch === "|") template = !template;
      if (!quote && !template && ch === "(") depth++;
      if (!quote && !template && ch === ")") depth = Math.max(0, depth - 1);
      if (!quote && !template && !depth && ch === ",") { result.push(current.join("").trim()); current.length = 0; continue; }
      current.push(ch);
    }
    if (current.join("").trim()) result.push(current.join("").trim()); return result;
  }
  /* The identifier under the cursor: its text and where it starts and ends
     on the line. Characters, not patterns - what it is, SAP decides. */
  function wordAt(document, at) {
    const line = document.getText().split(/\r?\n/)[at.line] || "";
    const part = ch => (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")
      || ch === "_" || ch === "/";
    let from = Math.min(at.character, line.length), to = from;
    while (from > 0 && part(line.charAt(from - 1))) { from--; }
    while (to < line.length && part(line.charAt(to))) { to++; }
    // Angle brackets belong to the name only as a field symbol's <...>; the
    // > of => and -> is not part of the method name after it.
    if (from < to && line.charAt(from - 1) === "<" && line.charAt(to) === ">") { from--; to++; }
    return from < to ? { name: line.slice(from, to), from, to } : null;
  }
  /* The SAP source a VERTEX tab shows, for asking ADT about it. */
  function sourceOf(document) {
    const entry = opened.get(document.uri.toString()) || readOnly.get(document.uri.toString());
    if (!entry || !entry.repo || !entry.repo.api || typeof entry.repo.api.elementInfo !== "function") { return null; }
    const url = entry.data.source_url || (entry.data.object_url + "/source/main");
    return { entry, url };
  }
  /* ADT's answer for the name at a position, kept per text and position:
     the same hover asked twice costs one request. */
  const adtAnswers = new Map();
  async function adtAsk(kind, document, at) {
    const source = sourceOf(document), word = wordAt(document, at);
    if (!source || !word) { return undefined; }
    const text = document.getText();
    const key = [kind, document.uri.toString(), document.version, at.line, word.from].join("|");
    if (!adtAnswers.has(key)) {
      if (adtAnswers.size > 200) { adtAnswers.clear(); }
      adtAnswers.set(key, kind === "info"
        ? source.entry.repo.api.elementInfo(source.url, text, at.line + 1, word.from)
        : source.entry.repo.api.definition(source.url, text, at.line + 1, word.from, word.to));
    }
    try {
      return { word, source, answer: await adtAnswers.get(key) };
    } catch (error) {
      adtAnswers.delete(key);
      throw error;
    }
  }
  /* The element info as a hover: what it is and its type, then SAP's text. */
  /* An inline declaration: its statement, then the type SAP's element info gives it (abapType) and, for a structure,
     each component as SAP wrote it. Nothing SAP did not say is filled in. */
  function inlineDescription(statement, details) {
    const lines = [statement];
    const type = details && (details.properties.find(entry => entry.key === "abapType") || {}).value;
    if (!type && !(details && details.parts.length)) {
      lines.push("", "\" SAP's element info gives no type for this inline declaration.");
      return lines.join("\n");
    }
    if (type) { lines.push("", "\" " + type); }
    details.parts.forEach(part => {
      const said = part.properties.filter(entry => entry.value).map(entry => entry.key + " " + entry.value).join(", ");
      lines.push("\"   " + [part.name, said].filter(Boolean).join("  "));
    });
    return lines.join("\n");
  }
  function describeElement(info, dataType) {
    if (!info || typeof info === "string") { return info ? String(info) : ""; }
    const lines = [String(info.name || "") + (info.type ? "  (" + info.type + ")" : "")];
    if (dataType) { lines.push(dataType); }
    (info.components || []).forEach(component => (component.entries || []).forEach(entry => {
      if (entry.value) { lines.push(entry.key + ": " + entry.value); }
    }));
    const doc = String(info.doc || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (doc) { lines.push("", doc); }
    return lines.join("\n").trim();
  }
  /* A data element's properties, read once per system and name. */
  const dataElements = new Map();
  async function dataElementOf(repo, name) {
    const key = repo.key + "|" + String(name).toUpperCase();
    if (!dataElements.has(key)) {
      if (dataElements.size > 200) { dataElements.clear(); }
      dataElements.set(key, repo.api.dataElement(String(name)));
    }
    try { return await dataElements.get(key); } catch (error) { dataElements.delete(key); throw error; }
  }
  /* `domain: VERSNO  NUMC 5`, or the built-in type when there is no domain. */
  function describeDataElement(properties) {
    if (!properties || !properties.dataType) { return ""; }
    const size = properties.dataTypeLength ? " " + Number(properties.dataTypeLength)
      + (properties.dataTypeDecimals ? "," + Number(properties.dataTypeDecimals) : "") : "";
    return (properties.typeName ? "domain: " + properties.typeName.toUpperCase() + "  " : "type: ") + properties.dataType + size;
  }
  // ADT's object type codes for the things a hover meets, in words.
  const ELEMENT_KINDS = { "CLAS/OA": "attribute", "INTF/IA": "attribute", "CLAS/OM": "method", "INTF/IO": "method",
    "CLAS/OT": "type", "INTF/IT": "type", "CLAS/OE": "event", "INTF/IE": "event",
    "PROG/PD": "variable", "PROG/PY": "type", "PROG/PU": "form" };
  /* The declaration SAP's navigation points at, as it is written in this tab:
     from the declared name to the end of its line, without the closing
     period or comma - `mv_name TYPE string`, `i_text TYPE string`. */
  /* The declaration of the name, starting where SAP's navigation points. For
     a variable or an attribute that is the name itself. For a parameter ADT
     points at its method - `METHODS constructor` - so the name is looked for
     further on in that one statement, up to its period. Returns the line and
     column of the name, and the declaration written there. */
  async function adtDeclared(document, at) {
    let asked;
    try {
      asked = await adtAsk("definition", document, at);
    } catch (error) {
      // On the declaration itself ADT answers with an info message instead
      // of a location: the name is declared right here. VERTEX logs on in
      // English, so the text is stable; it carries no message number.
      if (!/Definition location found; where-used list may be possible/i.test(String(error && error.message))) { throw error; }
      const word = wordAt(document, at);
      const lines = document.getText().split(/\r?\n/);
      const found = declaredIn(document.getText(), { line: at.line + 1, column: word.from }, word.name);
      if (!found) { return undefined; }
      const opening = /\bBEGIN\s+OF\s+$/i.exec(lines[at.line].slice(0, word.from));
      return opening ? { ...found, text: opening[0].trim().toUpperCase() + " " + found.text } : found;
    }
    const found = asked && asked.answer;
    if (!found || !found.url || !found.line) { return undefined; }
    if (String(found.url).split("#")[0] !== asked.source.url) { return undefined; }
    return declaredIn(document.getText(), found, asked.word.name);
  }
  function declaredIn(text, found, name) {
    const lines = text.split(String.fromCharCode(10)).map(line => line.split(String.fromCharCode(13)).join(""));
    const wanted = name.toUpperCase();
    const isPart = ch => (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9") || ch === "_";
    for (let index = found.line - 1, from = found.column || 0; index < lines.length; index++, from = 0) {
      const upper = lines[index].toUpperCase();
      for (let at2 = upper.indexOf(wanted, from); at2 >= 0; at2 = upper.indexOf(wanted, at2 + 1)) {
        const before = at2 > 0 ? upper.charAt(at2 - 1) : " ", after = upper.charAt(at2 + wanted.length);
        if (isPart(before) || isPart(after)) { continue; }
        // DATA( / FINAL( right before the name: declared inline, where the line says nothing of the type.
        { const head = upper.slice(0, at2).trimEnd(), opener = ["DATA(", "FINAL("].find(word => head.endsWith(word)); if (opener) { return { line: index, column: at2, text: lines[index].slice(head.length - opener.length).trim().replace(/[.,]$/, ""), inline: true }; } }
        let piece = lines[index].slice(at2).trim();
        while (piece.endsWith(".") || piece.endsWith(",")) { piece = piece.slice(0, -1).trim(); }
        return { line: index, column: at2, text: piece };
      }
      // The statement ends here: a period outside a comment or a literal is
      // the end of the METHODS or DATA statement SAP pointed into.
      if (lines[index].split('"')[0].trim().endsWith(".")) { break; }
    }
    return undefined;
  }
  async function adtDeclaration(document, at) {
    const declared = await adtDeclared(document, at);
    return declared && declared.text || undefined;
  }
  /* Where SAP says the name is defined - in this tab when it is this source. */
  async function adtDefinition(document, at) {
    const declared = await adtDeclared(document, at);
    if (!declared) { return undefined; }
    return { document, target: location(document.uri, declared.line, declared.column, wordAt(document, at).name.length) };
  }
  /* A declaration SAP points at in another object - a type pool, an
     interface, another class: that object's source is read, once per URL. */
  const foreignSources = new Map();
  /* Read-only views of other objects, by URI: the system and the ADT source
     URL they show, so hover and navigation work inside them too. */
  const readOnly = new Map();
  // The SAP source a document shows: an opened tab - by URI, or by the document itself once its URI changed - or a
  // read-only view of another object.
  function sapEntry(document) {
    return opened.get(document.uri.toString()) || [...opened.values()].find(item => item.document === document)
      || readOnly.get(document.uri.toString());
  }
  // The superclass a class source names after INHERITING FROM, upper case; "" when it names none.
  function superclassOf(source) {
    const parent = /\bINHERITING\s+FROM\s+([A-Za-z_/$][A-Za-z0-9_/$]*)/i.exec(source);
    return parent ? parent[1].toUpperCase() : "";
  }
  async function adtForeign(document, at) {
    const asked = await adtAsk("definition", document, at);
    const found = asked && asked.answer;
    if (!found || !found.url || !found.line) { return undefined; }
    const url = String(found.url).split("#")[0];
    if (url === asked.source.url || typeof asked.source.entry.repo.api.sourceAt !== "function") { return undefined; }
    const repo = asked.source.entry.repo, key = repo.key + "|" + url;
    if (!foreignSources.has(key)) {
      if (foreignSources.size > 50) { foreignSources.clear(); }
      foreignSources.set(key, repo.api.sourceAt(url));
    }
    let source;
    try { source = await foreignSources.get(key); } catch (error) { foreignSources.delete(key); throw error; }
    const declared = declaredIn(source, found, asked.word.name);
    return declared && { ...declared, url, source, repo };
  }
  // A CDS view's read-only tab, known by object and kind, so Diff reads its versions.
  async function cdsView(repo, name) {
    const viewName = String(name).toUpperCase();
    const document = await snapshot(await repo.api.cdsSource(viewName), viewName, "abap", "ddls");
    const url = "/sap/bc/adt/ddic/ddl/sources/" + encodeURIComponent(viewName.toLowerCase());
    readOnly.set(document.uri.toString(), { repo, document, data: { object_name: viewName, object_type: "DDLS",
      object_url: url, source_url: url + "/source/main" } });
    return document;
  }
  async function readOnlyView(foreign) {
    const known = [...readOnly.entries()].find(([, item]) => item.repo === foreign.repo
      && item.data.source_url === foreign.url && item.document && !item.document.isClosed);
    if (known) { return known[1].document; }
    const name = decodeURIComponent(foreign.url.replace(/\/(?:source\/main|includes\/\w+)$/, "").split("/").pop()).toUpperCase();
    const document = await snapshot(foreign.source, name + " (read-only)");
    readOnly.set(document.uri.toString(), { repo: foreign.repo, document, data: { object_name: name, source_url: foreign.url } });
    return document;
  }
  /* Where SAP says the name is defined, in another object. A class or a
     program or an interface opens as its VERTEX tab; any other kind opens read-only. */
  /* An interface's METHODS name, double-clicked: where SAP says it is implemented, opened as that class's tab. */
  async function interfaceImplementation(document, at) {
    const source = sourceOf(document), anchor = methodAnchor(document, at);
    if (!source || !anchor || anchor.implementation || source.entry.data.object_type !== "INTF") { return undefined; }
    return adtImplementation(document, at);
  }
  /* ADT's "navigate to implementation" at a position: for a call through an interface reference, the METHOD of the
     class that implements it, as Eclipse's Ctrl+F3 finds it. */
  async function adtImplementation(document, at) {
    const source = sourceOf(document), word = wordAt(document, at);
    if (!source || !word || typeof source.entry.repo.api.implementation !== "function") { return undefined; }
    const found = await source.entry.repo.api.implementation(source.url, document.getText(), at.line + 1, word.from, word.to);
    if (!found || !found.url || !found.line) { return undefined; }
    const url = String(found.url).split("#")[0];
    return openForeign(document, at, { url, repo: source.entry.repo, line: found.line - 1, column: found.column || 0, implementation: true });
  }
  async function adtForeignDefinition(document, at) {
    const foreign = await adtForeign(document, at);
    if (!foreign) { return undefined; }
    return openForeign(document, at, foreign);
  }
  async function openForeign(document, at, foreign) {
    const klass = /^\/sap\/bc\/adt\/oo\/classes\/([^/]+)\/(?:source\/main|includes\/(definitions|implementations|macros|testclasses))$/i.exec(foreign.url);
    const program = /^\/sap\/bc\/adt\/programs\/programs\/([^/]+)\/source\/main$/i.exec(foreign.url);
    const face = /^\/sap\/bc\/adt\/oo\/interfaces\/([^/]+)\/source\/main$/i.exec(foreign.url);
    const word = wordAt(document, at);
    const sourceLine = document.getText().split(/\r?\n/)[at.line] || "";
    const invocation = word && /(?:->|=>)\s*(?:[\w/]+~)?$/.test(sourceLine.slice(0, word.from))
      && /^\s*\(/.test(sourceLine.slice(word.to));
    // Inline factory results and inferred references may have no textual TYPE REF TO.
    // ADT still identifies the interface: resolve its implementation instead of opening METHODS.
    if (face && invocation) {
      return foreign.implementation ? undefined : adtImplementation(document, at);
    }
    const methodCall = klass && invocation;
    const target = klass || program || face
      ? (await sourceDocument(foreign.repo, { object_type: klass ? "CLAS" : program ? "PROG" : "INTF",
        object_name: decodeURIComponent((klass || program || face)[1]).toUpperCase(), ...(klass && klass[2] && !methodCall ? { include: klass[2] } : {}) })).document
      : await readOnlyView(foreign.source !== undefined ? foreign : { ...foreign, source: await foreign.repo.api.sourceAt(foreign.url) });
    if (methodCall) {
      const lines = target.getText().split(/\r?\n/);
      const method = new RegExp("^\\s*METHOD\\s+(?:[\\w/]+~)?" + word.name + "\\s*\\.", "i");
      // SAP's location distinguishes implementations of equally named interface methods.
      const candidates = lines.map((line, index) => method.test(line) ? index : -1).filter(index => index >= 0);
      const implementation = foreign.implementation && candidates.includes(foreign.line) ? foreign.line
        : candidates.length === 1 ? candidates[0] : -1;
      if (implementation < 0) { return undefined; }
      const line = target.getText().split(/\r?\n/)[implementation];
      return { document: target, target: location(target.uri, implementation,
        Math.max(0, line.toUpperCase().indexOf(word.name.toUpperCase())), word.name.length) };
    }
    return { document: target, target: location(target.uri, foreign.line, foreign.column, word.name.length) };
  }
  function procedureAt(source, line) {
    let current;
    for (const statement of abapStatements(source)) {
      if (statement.start > line) break;
      const opened = /^(METHOD|FORM|FUNCTION)\s+([\w/~]+)/i.exec(statement.text);
      if (opened) { current = { kind: opened[1].toUpperCase(), name: opened[2], start: statement.start }; continue; }
      if (/^END(?:METHOD|FORM|FUNCTION)\b/i.test(statement.text)) current = undefined;
    }
    return current;
  }
  function localDeclaration(source, line, name) {
    const procedure = procedureAt(source, line);
    if (!procedure) return undefined;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const named = new RegExp("^\\s*" + escaped + "\\s+(?:TYPE|LIKE)\\b", "i");
    for (const statement of abapStatements(source)) {
      if (statement.start < procedure.start || statement.start > line) continue;
      const declaration = /^(?:DATA|CONSTANTS|STATICS|FIELD-SYMBOLS?)\b\s*:?[\s\S]*$/i.exec(statement.text);
      if (declaration) {
        const members = splitChain(declaration[0].replace(/^(?:DATA|CONSTANTS|STATICS|FIELD-SYMBOLS?)\s*:?[\s]*/i, "").replace(/\.$/, ""));
        const member = members.find(item => named.test(item));
        if (member) return member.replace(/\s+/g, " ").trim() + ".";
      }
      if (new RegExp("\\b(?:DATA|FINAL|FIELD-SYMBOL)\\s*\\(\\s*" + escaped + "\\s*\\)", "i").test(statement.text)) {
        return "DATA(" + name.toLowerCase() + ").";
      }
    }
    return undefined;
  }
  function declarationLine(source, name, at) {
    const lines = source.split(/\r?\n/), escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const declaration = new RegExp("\\b(?:CLASS-)?(?:DATA|TYPES|CONSTANTS|STATICS|FIELD-SYMBOLS?)\\b[^.]*\\b" + escaped + "\\b|\\b(?:DATA|FINAL)\\s*\\(\\s*" + escaped + "\\s*\\)|\\b(?:IMPORTING|EXPORTING|CHANGING|RETURNING|RAISING)\\b[^.]*\\b" + escaped + "\\b", "i");
    // Prefer the current method's scope.  A same-named local must win over a
    // class attribute, and it also makes the lookup instantaneous.
    let start = at.line, end = at.line;
    while (start > 0 && !/^\s*METHOD\s+/i.test(lines[start])) { start--; }
    while (end < lines.length - 1 && !/^\s*ENDMETHOD\b/i.test(lines[end])) { end++; }
    for (let line = start; line <= end; line++) { if (declaration.test(lines[line])) { return line; } }
    for (let line = 0; line < lines.length; line++) { if (declaration.test(lines[line])) { return line; } }
    return -1;
  }
  function externalCallAnchor(document, at) {
    const line = document.getText().split(/\r?\n/)[at.line] || "";
    const inside = (from, length) => at.character >= from && at.character <= from + length;
    const staticCall = /\b([A-Za-z_/$][A-Za-z0-9_/$]*)\s*=>\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    let match;
    while ((match = staticCall.exec(line))) {
      const classAt = match.index, methodAt = line.indexOf(match[2], classAt + match[1].length);
      if (inside(classAt, match[1].length) || inside(methodAt, match[2].length)) {
        return { kind: "method", object_type: "CLAS", object_name: match[1].toUpperCase(), method: match[2].toUpperCase(),
          name: (inside(classAt, match[1].length) ? match[1] : match[2]).toUpperCase() };
      }
    }
    const instanceCall = /\b([A-Za-z_][A-Za-z0-9_]*)\s*->\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    while ((match = instanceCall.exec(line))) {
      const objectAt = match.index, methodAt = line.indexOf(match[2], objectAt + match[1].length);
      if (inside(objectAt, match[1].length) || inside(methodAt, match[2].length)) {
        return { kind: "instance-method", instance: match[1].toUpperCase(), method: match[2].toUpperCase(),
          name: (inside(objectAt, match[1].length) ? match[1] : match[2]).toUpperCase() };
      }
    }
    // NEW zcl_foo( ... ) is a call of its constructor, as in Eclipse.
    const newCall = /\bNEW\s+([A-Za-z_/$][A-Za-z0-9_/$]*)\s*\(/ig;
    while ((match = newCall.exec(line))) {
      const classAt = line.indexOf(match[1], match.index + 3);
      if (inside(classAt, match[1].length)) {
        return { kind: "constructor", object_type: "CLAS", object_name: match[1].toUpperCase(), name: match[1].toUpperCase() };
      }
    }
    const functionCall = /\bCALL\s+FUNCTION\s+['"]?([A-Za-z_/$][A-Za-z0-9_/$]*)/ig;
    while ((match = functionCall.exec(line))) {
      const nameAt = line.indexOf(match[1], match.index);
      if (inside(nameAt, match[1].length)) {
        return { kind: "function", object_type: "FUNC", object_name: match[1].toUpperCase(), name: match[1].toUpperCase() };
      }
    }
    return null;
  }
  function instanceClass(document, at, instance) {
    const source = document.getText();
    let declaration = localDeclaration(source, at.line, instance);
    if (!declaration) {
      const line = declarationLine(source, instance, at);
      if (line >= 0) {
        const lines = source.split(/\r?\n/);
        declaration = lines[line] || "";
        for (let next = line + 1; next < lines.length && !/\./.test(declaration); next++) declaration += " " + lines[next].trim();
      }
    }
    const type = declaration && new RegExp("\\b" + instance.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      + "\\b\\s+TYPE\\s+REF\\s+TO\\s+([A-Za-z_/$][A-Za-z0-9_/$]*)\\b", "i").exec(declaration);
    return type && type[1].toUpperCase();
  }
  function classAnchor(document, at) {
    const line = document.getText().split(/\r?\n/)[at.line] || "";
    const pattern = /\b(?:TYPE\s+REF\s+TO|INHERITING\s+FROM)\s+([A-Za-z_/$][A-Za-z0-9_/$]*)\b/ig;
    let match;
    while ((match = pattern.exec(line))) {
      const from = line.indexOf(match[1], match.index);
      if (at.character >= from && at.character <= from + match[1].length) {
        return { kind: "class", object_type: "CLAS", object_name: match[1].toUpperCase(), name: match[1].toUpperCase() };
      }
    }
    return null;
  }
  async function guardSourceWrite(entry, uri) {
    uri = uri || entry.document && entry.document.uri
      || [...opened].find(([, value]) => value === entry)?.[0];
    if (typeof uri === "string") { uri = vscode.Uri.parse(uri); }
    if (!uri || uri.scheme !== "vertex-sap") { return; }
    const current = await fileEntry(uri);
    if (current !== entry || current.needsRead || savedEntries[uri.toString()]?.reread) {
      fileEvents.fire([{ type: vscode.FileChangeType.Changed, uri }]);
      throw vscode.FileSystemError.Unavailable("This tab's system changed and it was re-read. Read the tab again before saving.");
    }
  }
  async function applySource(entry, id, payload) {
    await guardSourceWrite(entry);
    return entry.repo.api.apply(id, payload);
  }
  async function saveSource(entry, source) {
    await guardSourceWrite(entry);
    if (entry.saving) { throw new Error("This SAP object is already being saved."); }
    entry.saving = true;
    let draft;
    try {
      const transport = entry.data.package === "$TMP" ? "" : await vscode.window.showInputBox({
        title: "Transport request/task", value: entry.transport || "" });
      if (transport === undefined) { throw new Error("Save & Activate cancelled."); }
      const yes = await vscode.window.showWarningMessage(`Save & Activate ${entry.data.object_name} in ${entry.repo.label}?`,
        { modal: true, detail: "SAP will check syntax, save and activate the editor contents." }, "Save & Activate");
      if (yes !== "Save & Activate") { throw new Error("Save & Activate cancelled."); }
      await guardSourceWrite(entry);
      draft = await entry.repo.api.execute("modify_sap_object", { ...entry.data,
        base_revision: entry.data.revision, source });
      const result = await applySource(entry, draft.change_id, { source, transport: transport.trim().toUpperCase() });
      entry.data = { ...entry.data, source, revision: result.revision, active_revision: result.revision };
      entry.transport = transport;
      vscode.window.showInformationMessage(entry.data.object_name + " saved and activated.");
      if (result.warning) { vscode.window.showWarningMessage(result.warning); }
    } finally {
      if (draft) { entry.repo.api.discard(draft.change_id); }
      entry.saving = false;
    }
  }
  async function acknowledgeSave(entry) {
    await rememberEditor(entry.document.uri, entry);
    if (revision(entry.document.getText()) !== entry.data.revision) { return; }
    entry.acknowledged = entry.data.revision;
    try { await entry.document.save(); }
    finally { entry.acknowledged = undefined; }
  }
  async function snapshot(source, title, language = "abap", extension) {
    const uri = vscode.Uri.parse("vertex-source:/" + (++sequence) + "/" + encodeURIComponent(title) + "." + (extension || (language === "json" ? "json" : "abap")));
    texts.set(uri.toString(), source);
    const document = await vscode.workspace.openTextDocument(uri);
    return vscode.languages.setTextDocumentLanguage(document, language);
  }
  context.subscriptions.push(vscode.commands.registerCommand("vertex.openContextSnapshot", async (content, title, language, extension) => {
    const document = await snapshot(content, title, language, extension);
    return vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: true });
  }));
  async function sourceDocument(repo, args) {
    const data = await repo.api.execute("read_sap_object", args);
    let entry = [...opened.values()].find(e => e.repo === repo && e.data.object_url === data.object_url
      && e.data.include === data.include && e.document && !e.document.isClosed);
    if (!entry) {
      const system = require("crypto").createHash("sha256").update(repo.key).digest("hex").slice(0, 16);
      const uri = vscode.Uri.parse("vertex-sap:/" + system + "/" + data.object_type + "/"
        + pathName(data.object_name) + (data.include === "main" ? "" : "." + data.include) + ".abap");
      entry = opened.get(uri.toString()) || { repo, data };
      if (entry.document && entry.document.isClosed) { entry.data = data; }
      opened.set(uri.toString(), entry);
      await rememberEditor(uri, entry);
      entry.document = await vscode.workspace.openTextDocument(uri);
      await vscode.languages.setTextDocumentLanguage(entry.document, "abap");
    }
    return entry;
  }
  async function showSource(repo, args) {
    if (args.object_type === "DEVC" || args.object_type === "FUGR") {
      const packageName = String(args.object_name || "").toUpperCase();
      if (!/^[A-Z0-9_/$]+$/.test(packageName) || packageName.length > 40) throw new Error("Invalid " + args.object_type + " name.");
      await vscode.commands.executeCommand("vertex.tools", { type: args.object_type, name: packageName,
        action: "navigator", systemName: repo.system.name });
      return { opened: true, object_name: packageName, object_type: args.object_type, system: repo.label };
    }
    // A table has no source tab: it opens in a VERTEX window on its data, as the chat's navigation opens one.
    if (args.object_type === "TABL") {
      const tableName = String(args.object_name || "").toUpperCase();
      if (!/^[A-Z0-9_/$]+$/.test(tableName) || tableName.length > 30) throw new Error("Invalid table name.");
      // A structure has no rows: it opens on its fields, a table on its data.
      const kind = await repo.api.query("SELECT tabclass FROM dd02l WHERE tabname = '" + tableName.replace(/'/g, "''") + "' AND as4local = 'A'", 1);
      const tabclass = kind.values.length ? String(kind.values[0].TABCLASS) : "";
      const action = ["TRANSP", "CLUSTER", "POOL"].includes(tabclass) ? "data" : "fields";
      await vscode.commands.executeCommand("vertex.tools", { type: "TABL", name: tableName, action, systemName: repo.system.name });
      return { opened: true, object_name: tableName, object_type: "TABL", system: repo.label };
    }
    // A CDS view opens as its source, read only: it is not one of the editable object types.
    if (args.object_type === "DDLS") {
      const viewName = String(args.object_name || "").toUpperCase();
      if (!/^[A-Z0-9_/$]+$/.test(viewName) || viewName.length > 40) throw new Error("Invalid CDS view name.");
      const document = await cdsView(repo, viewName);
      await vscode.window.showTextDocument(document, { preview: false, viewColumn: vscode.window.activeTextEditor?.viewColumn || vscode.ViewColumn.One });
      return { opened: true, object_name: viewName, object_type: "DDLS", system: repo.label, note: "CDS source opened read only." };
    }
    const entry = await sourceDocument(repo, args);
    const viewColumn = vscode.window.activeTextEditor?.viewColumn || vscode.ViewColumn.One;
    await vscode.window.showTextDocument(entry.document, { preview: false, viewColumn });
    if (debuggerApi) queueBreakpointSync();
    return { opened: true, object_name: entry.data.object_name, object_type: entry.data.object_type,
      include: entry.data.include, system: repo.label, note: "Editable local buffer opened. No changes saved to SAP." };
  }
  async function breakpointTarget(point) {
    const location = point && point.location;
    if (!location || location.uri.scheme !== 'vertex-sap') return null;
    // VS Code retains native points across an extension reload, while our
    // in-memory map is new. Rehydrate the editor entry from workspace state
    // so those existing points can be sent back to SAP without a manual
    // remove/add click.
    const entry = opened.get(location.uri.toString()) || await fileEntry(location.uri).catch(() => null);
    // An include - a program's or a function group's - takes its points at its own source, as ADT sets them.
    if (!entry || !['PROG', 'CLAS', 'FUNC', 'INCL'].includes(entry.data.object_type)) return null;
    const line = location.range.start.line + 1;
    if (entry.data.object_type !== 'CLAS' || entry.data.include === 'main') {
      return { url: entry.data.source_url, line };
    }
    // The normal class editor can show definitions/implementations, whereas
    // ADT debugger points are anchored in the class main source.  Locate the
    // same source line there before handing it to SAP.
    const main = await sourceDocument(entry.repo, { object_type: 'CLAS', object_name: entry.data.object_name });
    return { url: main.data.source_url, line: sourceLineIn(entry.document.getText(), line, main.document.getText()) };
  }
  async function addNativeBreakpoint(point) {
    const target = await breakpointTarget(point); if (!target || !debuggerApi) return;
    const old = nativeBreakpoints.get(point.id);
    if (old) { nativeBreakpoints.delete(point.id); await debuggerApi.clearBreakpoints(old); }
    let placed;
    try {
      placed = await debuggerApi.setBreakpointAt({ url: target.url, line: target.line, local: !!target.local,
        condition: point.condition || '', mode: point.logMessage ? 'log' : 'stop' });
    } catch (error) {
      // A point SAP refused is not a point: the gutter must not show one the
      // run will never stop at. The refusal itself is still reported.
      if (typeof vscode.debug.removeBreakpoints === 'function') vscode.debug.removeBreakpoints([point]);
      throw error;
    }
    nativeBreakpoints.set(point.id, placed.id);
    if (point.enabled === false && debuggerApi.activateBreakpoints) await debuggerApi.activateBreakpoints(placed.id, false);
    // A stopped program holds the listener, so a point set now is set in SAP
    // and still cannot be reached. Better said than discovered.
    const picture = typeof debuggerApi.picture === 'function' ? debuggerApi.picture() : null;
    if (picture && picture.stopped) {
      vscode.window.showInformationMessage('VERTEX: a program is stopped at ' + picture.stopped.at
        + '. Breakpoints set now are not reached until it is let go - Continue, Detach or Exit program.');
    }
  }
  function mirrorNative(action, points) {
    if (!points.length) return;
    for (const point of points) mirroredEvents.add(action + ':' + point.id);
    vscode.debug[action === 'added' ? 'addBreakpoints' : 'removeBreakpoints'](points);
  }
  async function syncDebuggerBreakpoints() {
    if (!debuggerApi || !vscode.SourceBreakpoint || !vscode.debug.addBreakpoints) return;
    // Restored tabs are read through the filesystem provider after reload;
    // fileEntry retains metadata but sourceDocument has not attached the live document.
    const documents = new Set([...(vscode.workspace.textDocuments || []),
      ...(vscode.window.visibleTextEditors || []).map(editor => editor.document)]);
    for (const document of documents) {
      if (!document || document.isClosed || document.uri.scheme !== 'vertex-sap') continue;
      const entry = opened.get(document.uri.toString()) || await fileEntry(document.uri);
      entry.document = document;
    }
    const picture = debuggerApi.picture();
    const points = picture.breakpoints || [];
    const natives = vscode.debug.breakpoints || [];
    const visibleUris = new Set((vscode.window.visibleTextEditors || []).map(e => e.document.uri.toString()));
    const entryFor = point => [...opened.values()].filter(e => e.document && !e.document.isClosed
      && (!picture.system || e.repo.system.name === picture.system)
      && String(e.data.source_url || '').split('#')[0].toLowerCase() === String(point.url || '').split('#')[0].toLowerCase())
      .sort((a, b) => Number(visibleUris.has(b.document.uri.toString())) - Number(visibleUris.has(a.document.uri.toString())))[0];
    for (const [nativeId, sapId] of [...nativeBreakpoints]) {
      const native = natives.find(p => p.id === nativeId);
      const point = points.find(p => p.id === sapId);
      const destination = point && entryFor(point);
      const moved = native && destination && native.location.uri.toString() !== destination.document.uri.toString();
      if (!point) {
        nativeBreakpoints.delete(nativeId);
        if (native) mirrorNative('removed', [native]);
      } else if (native && (moved || (native.enabled !== false) !== (point.active !== false)
        || (native.condition || '') !== (point.condition || '')
        || (native.logMessage || '') !== (point.mode === 'log' ? 'VERTEX logpoint' : ''))) {
        const destinationLocation = moved ? new vscode.Location(destination.document.uri, position(Number(point.line) - 1, 0)) : native.location;
        const replacement = new vscode.SourceBreakpoint(destinationLocation, point.active !== false,
          point.condition || undefined, undefined, point.mode === 'log' ? 'VERTEX logpoint' : undefined);
        nativeBreakpoints.delete(nativeId);
        nativeBreakpoints.set(replacement.id, sapId);
        mirrorNative('removed', [native]);
        mirrorNative('added', [replacement]);
      }
    }
    for (const point of points) {
      if ([...nativeBreakpoints.values()].includes(point.id)) continue;
      const entry = entryFor(point);
      if (!entry) continue;
      const line = Number(point.line) - 1;
      if (!Number.isInteger(line) || line < 0 || line >= entry.document.getText().split(/\r?\n/).length) continue;
      const native = new vscode.SourceBreakpoint(new vscode.Location(entry.document.uri, position(line, 0)),
        point.active !== false, point.condition || undefined, undefined,
        point.mode === 'log' ? 'VERTEX logpoint' : undefined);
      nativeBreakpoints.set(native.id, point.id);
      mirrorNative('added', [native]);
    }
  }
  function queueBreakpointSync() {
    breakpointQueue = breakpointQueue.then(syncDebuggerBreakpoints).catch(error => {
      vscode.window.showErrorMessage('VERTEX breakpoint sync: ' + String(error.message || error));
    });
  }
  function showStoppedLine(picture) {
    if (!stopDecoration) return;
    const frame = picture && picture.stopped && (picture.stopped.frames || []).find(item => item.current)
      || picture && picture.stopped && (picture.stopped.frames || [])[0];
    const wanted = String(frame && frame.url || '').split('#')[0];
    const editors = vscode.window.visibleTextEditors || (vscode.window.activeTextEditor ? [vscode.window.activeTextEditor] : []);
    for (const editor of editors) {
      const entry = editor && editor.document && opened.get(editor.document.uri.toString());
      const same = frame && entry && String(entry.data.source_url || '').split('#')[0] === wanted;
      const line = same ? Math.max(0, Number(frame.line || 1) - 1) : -1;
      const text = same ? (editor.document.getText().split(/\r?\n/)[line] || '') : '';
      editor.setDecorations(stopDecoration, same ? [range(line, 0, text.length)] : []);
      if (same && editor === vscode.window.activeTextEditor && typeof editor.revealRange === 'function') {
        editor.revealRange(range(line, 0, text.length));
      }
    }
  }
  /* Every change of the picture asks to follow the stop, and two of them can
     arrive within the same step. The SAP session takes one operation at a
     time, so these are queued rather than raced; a call already stale by the
     time its turn comes does nothing. */
  let followChain = Promise.resolve();
  function followStoppedFrame(picture) {
    const request = ++stopFollow;
    followChain = followChain.then(() => followNow(picture, request), () => followNow(picture, request));
    return followChain;
  }
  async function followNow(picture, request) {
    if (request !== stopFollow) return;
    const frame = picture && picture.stopped && (picture.stopped.frames || []).find(item => item.current)
      || picture && picture.stopped && (picture.stopped.frames || [])[0];
    if (!frame) return;
    // Navigation goes where the debugging was started from. A VERTEX window
    // that drives the debugger shows the source in its own pane, so a step
    // there must not pull an editor open over it; from the editor - the F5-F8
    // keys, the docked panel, the assistant - the editor follows as before.
    if (typeof debuggerApi.drivenFrom === 'function' && debuggerApi.drivenFrom() !== 'editor') return;
    // What the frame says about itself, which is more than its address: SAP
    // does not always give a stack entry a source uri, and a method frame
    // names its class pool and its own name in every case.
    const className = /=+CP$/.test(String(frame.program || '')) ? String(frame.program).replace(/=+CP$/, '') : '';
    const method = String(frame.unitType || '').toUpperCase() === 'METHOD' ? String(frame.unit || '') : '';
    const url = String(frame.url || '').split('#')[0];
    const object = url ? require('./debugger').objectOf(url) : null;
    if (!object && !(className && method)) return;
    // Reading a source takes the same SAP session the rest of VERTEX uses,
    // and something else may hold it for a moment. That is a wait, not a
    // failure, so it is tried once more before it is reported as one.
    const readAgain = async work => {
      try { return await work(); }
      catch (error) {
        if (!/session is busy/i.test(String(error && error.message))) { throw error; }
        await new Promise(resolve => setTimeout(resolve, 400));
        return work();
      }
    };
    try {
      // A live document, not merely a remembered entry: an entry restored
      // from workspace state after a reload carries its data and no document
      // at all, and showTextDocument reads the uri off what it is given.
      let entry = url ? [...opened.values()].find(item => item.document && !item.document.isClosed
        && String(item.data.source_url || '').split('#')[0] === url) : undefined;
      let line = Math.max(0, Number(frame.line || 1) - 1);
      if (!entry) {
        // Stepping into a method whose source is not open yet: open it, the
        // way a debugger is expected to. Only the frame the program actually
        // stands in - the rest of the runtime stack stays unopened, which is
        // what keeps a stop in a callee from filling the editor with every
        // class below it.
        // Only the system is needed here, not a document. A tab that outlived
        // an extension reload is restored by the file provider as data and a
        // repo with no document at all, and requiring one made every stop
        // after a reload give up without a word.
        const active = vscode.window.activeTextEditor;
        const from = (active && active.document && opened.get(active.document.uri.toString()))
          || [...opened.values()].find(item => item.repo);
        if (!from || !from.repo) {
          vscode.window.showWarningMessage('VERTEX: open a VERTEX ABAP source tab so the debugger knows which system to read '
            + (className || 'the stopped source') + ' from.');
          return;
        }
        if (className && method) {
          // A method's frame runs in a generated CM include, and no editor
          // tab holds one: read_sap_object has no INCL type, and its name
          // check forbids the '=' every such name is padded with. The class
          // is opened whole, as everywhere else, and the line is found in it:
          // line 1 of the include is METHOD <name>, so the frame's line
          // counts from that method's implementation in the assembled source.
          const at = await readAgain(() => openClassMethod(from.repo, className, method, Number(frame.line) || 1));
          if (request !== stopFollow) return;
          entry = [...opened.values()].find(item => item.document === at.document);
          line = Math.max(0, at.line - 1);
        } else if (object && ['PROG', 'CLAS', 'FUNC'].includes(object.objectType)) {
          entry = await readAgain(() => sourceDocument(from.repo, { object_type: object.objectType, object_name: object.name }));
        }
        if (!entry) {
          // Saying nothing is how this went unnoticed before: a frame we knew
          // how to name and still did not open is a failure, not a skip.
          if (className && method) {
            vscode.window.showWarningMessage('VERTEX: the stopped method ' + className + '->' + method
              + ' could not be opened in the editor.');
          }
          return;
        }
        if (request !== stopFollow) return;
      }
      if (request !== stopFollow || !entry.document) return;
      // The tab it is already open in, in sight or not. Else the group the
      // ABAP sources already live in, not whichever group
      // happened to be active when SAP stopped: a stop is not a reason to
      // move the reader to another column.
      const beside = (vscode.window.visibleTextEditors || [])
        .find(one => one.document && one.document.uri && one.document.uri.scheme === 'vertex-sap' && one.viewColumn);
      // Taking the reader into a callee is a navigation like any other, so
      // Back must return from it. Only when the file changes: a stop on the
      // next line of the same method is not somewhere the reader came from,
      // and pushing every step would make Back walk the whole run backwards.
      const leaving = vscode.window.activeTextEditor;
      if (leaving && leaving.document && leaving.document !== entry.document
        && leaving.document.uri && leaving.document.uri.scheme === 'vertex-sap') {
        navigation.push({ document: leaving.document, at: leaving.selection.active });
      }
      // One tab for the run, not one per class: a stop is where the program
      // is now, not something the reader opened, so it goes in the preview
      // tab and the next stop takes its place. A source the reader opened
      // themselves keeps its own tab - VS Code leaves an open document where
      // it is.
      const editor = await vscode.window.showTextDocument(entry.document,
        { preview: true, viewColumn: require('./open-tab').columnOf(vscode, entry.document.uri) ?? (beside ? beside.viewColumn : vscode.ViewColumn.Active) });
      if (request !== stopFollow) return;
      standAt({ uri: entry.document.uri.toString(), line, values: frame.values || null });
      const text = entry.document.getText().split(/\r?\n/)[line] || '';
      if (vscode.Selection) editor.selection = new vscode.Selection(position(line, 0), position(line, 0));
      if (typeof editor.revealRange === 'function') editor.revealRange(range(line, 0, text.length));
      showStoppedLine(picture);
    } catch (error) {
      vscode.window.showWarningMessage('VERTEX: could not open the stopped source: ' + String(error.message || error));
    }
  }
  /* A place asked for by name rather than by a stop: the player walking a
     record. It goes the same way a stop does - the same opening, the same
     group, the same preview tab - so a replayed stop lands where a live one
     would. */
  // Where the program stands in the editor: the document, the line from 0, and the values of a recorded stop - null at a live one.
  let stoppedPlace = null, placeChanged = null;
  function standAt(place) { stoppedPlace = place; if (placeChanged) placeChanged(); }
  function revealFrame(frame) {
    if (!frame || !(frame.url || frame.program)) { return Promise.resolve(); }
    return followStoppedFrame({ stopped: { frames: [{ ...frame, current: true }] } });
  }
  // While a run with Visual off steps, the editor does not follow each stop; it shows the one the run ends at.
  let followQuiet = false;
  function quietFollow(on) {
    followQuiet = !!on;
    if (followQuiet || !debuggerApi || typeof debuggerApi.picture !== 'function') return;
    const picture = debuggerApi.picture();
    showStoppedLine(picture);
    if (picture.stopped) void followStoppedFrame(picture);
  }
  function attachDebugger(api) {
    debuggerApi = api;
    if (typeof api.watch === 'function' && typeof api.picture === 'function') {
      context.subscriptions.push(api.watch(() => {
        const picture = api.picture();
        queueBreakpointSync();
        if (followQuiet && picture.stopped) return;
        showStoppedLine(picture);
        if (picture.stopped) void followStoppedFrame(picture);
        else { stopFollow++; standAt(null); }
      }));
      showStoppedLine(api.picture());
      if (typeof vscode.window.onDidChangeVisibleTextEditors === 'function') {
        context.subscriptions.push(vscode.window.onDidChangeVisibleTextEditors(queueBreakpointSync));
      }
    }
    const restoreNativeBreakpoints = () => {
      const points = vscode.debug && Array.isArray(vscode.debug.breakpoints) ? vscode.debug.breakpoints : [];
      if (!points.length) return;
      breakpointQueue = breakpointQueue.then(async () => {
        for (const point of points) await addNativeBreakpoint(point);
      }).catch(error => {
        vscode.window.showErrorMessage('VERTEX breakpoint restore: ' + String(error.message || error));
      });
    };
    restoreNativeBreakpoints();
    queueBreakpointSync();
    if (!vscode.debug || typeof vscode.debug.onDidChangeBreakpoints !== 'function' || breakpointListenerAttached) return;
    breakpointListenerAttached = true;
    context.subscriptions.push(vscode.debug.onDidChangeBreakpoints(change => {
      const userChange = {};
      for (const kind of ['added', 'removed', 'changed']) {
        userChange[kind] = (change[kind] || []).filter(point => {
          const key = kind + ':' + point.id;
          if (!mirroredEvents.has(key)) return true;
          mirroredEvents.delete(key); return false;
        });
      }
      breakpointQueue = breakpointQueue.then(async () => {
        for (const point of userChange.removed || []) {
          const id = nativeBreakpoints.get(point.id);
          if (id) { nativeBreakpoints.delete(point.id); await debuggerApi.clearBreakpoints(id); }
        }
        for (const point of [...(userChange.added || []), ...(userChange.changed || [])]) await addNativeBreakpoint(point);
      }).catch(error => {
        vscode.window.showErrorMessage('VERTEX breakpoint: ' + String(error.message || error));
      });
    }));
  }
  async function methodCounterpart(document, at) {
    const entry = sapEntry(document);
    if (!entry) { return undefined; }
    const anchor = methodAnchor(document, at);
    if (!anchor) { return undefined; }
    // A local class in a program, an include or a module: its other half is in the same source.
    if (entry.data.object_type !== "CLAS") { return anchor.call ? undefined : localMethodCounterpart(document, at, anchor); }
    // A class main source already contains its global declaration and
    // implementation.  This is the normal VERTEX editor and navigation must
    // be instant there; do not make four ADT requests just to move a cursor.
    const wantedImplementation = anchor.call || !anchor.implementation;
    const localLine = methodLine(document.getText(), anchor.name, wantedImplementation);
    if (localLine >= 0 && localLine !== at.line) {
      const text = document.getText().split(/\r?\n/)[localLine];
      return { document, target: location(document.uri, localLine,
        Math.max(0, text.toUpperCase().indexOf(anchor.name)), anchor.name.length) };
    }
    if (anchor.call) { return undefined; }
    const include = anchor.implementation ? "definitions" : "implementations";
    const target = await sourceDocument(entry.repo, { object_type: "CLAS",
      object_name: entry.data.object_name, include });
    const line = methodLine(target.document.getText(), anchor.name, !anchor.implementation);
    if (line < 0) { return undefined; }
    const text = target.document.getText().split(/\r?\n/)[line];
    const column = text.toUpperCase().indexOf(anchor.name);
    return { document: target.document, target: location(target.document.uri, line,
      Math.max(0, column), anchor.name.length) };
  }
  // FROM: the source the cursor stands in, when DOCUMENT - searched - is another one (an include of it).
  function ownDeclaration(document, at, from = document) {
    const word = wordAt(from, at);
    if (!word) return undefined;
    const lines = document.getText().split(/\r?\n/), name = String(word.name).toUpperCase();
    // A call of a method of a class this source declares - lcl=>m( ), or lo->m( ) with lo TYPE REF TO lcl - goes to
    // its METHOD in that class's IMPLEMENTATION here; SAP knows no such global class.
    const call = externalCallAnchor(from, at);
    if (call && call.method && name === call.method && ["method", "instance-method"].includes(call.kind)) {
      const owner = call.kind === "method" ? call.object_name : String(instanceClass(from, at, call.instance) || "").toUpperCase();
      const start = owner ? lines.findIndex(text => { const hit = /^\s*CLASS\s+(\S+)\s+IMPLEMENTATION\b/i.exec(text); return hit && hit[1].replace(/\.$/, '').toUpperCase() === owner; }) : -1;
      if (start >= 0) {
        let end = start;
        while (end < lines.length && !/^\s*ENDCLASS\b/i.test(lines[end])) end++;
        const found = require("./value-origin-open").methodLine(lines.slice(start, end + 1).join("\n"), name, true);
        if (found >= 0) {
          const line = start + found;
          return { document, target: location(document.uri, line, Math.max(0, lines[line].toUpperCase().indexOf(name)), name.length) };
        }
      }
    }
    const line = lines.findIndex(text => {
      const hit = /^\s*(?:CLASS\s+(\S+)\s+DEFINITION\b(?!.*\b(?:DEFERRED|LOAD)\b)|INTERFACE\s+(\S+)(?!.*\b(?:DEFERRED|LOAD)\b)|FORM\s+(\S+))/i.exec(text);
      return hit && String(hit[1] || hit[2] || hit[3]).replace(/\.$/, '').toUpperCase() === name;
    });
    if (line < 0) return undefined;
    // On a class's own DEFINITION line, its name goes to its IMPLEMENTATION; on the IMPLEMENTATION line the search
    // above already leads to the DEFINITION.
    let goal = line;
    if (line === at.line && document === from) {
      goal = lines.findIndex(text => { const hit = /^\s*CLASS\s+(\S+)\s+IMPLEMENTATION\b/i.exec(text); return hit && hit[1].replace(/\.$/, '').toUpperCase() === name; });
      if (goal < 0) return undefined;
    }
    const column = lines[goal].toUpperCase().indexOf(name);
    return { document, target: location(document.uri, goal, Math.max(0, column), name.length) };
  }
  /* What ownDeclaration finds in this source, found in the program's INCLUDEs (abaplint's parse, nested ones too): a
     program keeps its local classes and forms there, and SAP knows no global class of that name to ask. */
  async function includedDeclaration(document, at, searched = new Set()) {
    const entry = opened.get(document.uri.toString()) || [...opened.values()].find(item => item.document === document);
    if (!entry || !entry.repo || !['PROG', 'INCL'].includes(entry.data.object_type)) return undefined;
    searched.add(String(entry.data.object_name).toUpperCase());
    const statements = await require('./abap-statements').statementsOf(document);
    for (const statement of statements.filter(s => s.parserKind === 'Include')) {
      const name = String(statement.tokens[1]?.value || '').toUpperCase();
      if (!name || searched.has(name)) continue;
      searched.add(name);
      let include;
      try { include = await sourceDocument(entry.repo, { object_name: name, object_type: 'INCL' }); } catch { continue; }
      const found = ownDeclaration(include.document, at, document) || await includedDeclaration(include.document, at, searched);
      if (found) return found;
    }
    return undefined;
  }
  /* The METHOD of a METHODS line, or the other way round, within the local class the cursor stands in: the
     declaration in CLASS x DEFINITION, the implementation in CLASS x IMPLEMENTATION, so a name two classes share
     goes to its own class. */
  function localMethodCounterpart(document, at, anchor) {
    const lines = document.getText().split(/\r?\n/);
    let owner;
    for (let index = at.line; index >= 0 && !owner; index--) {
      if (/^\s*ENDCLASS\b/i.test(lines[index]) && index !== at.line) return undefined;
      const hit = /^\s*CLASS\s+(\S+)\s+(DEFINITION|IMPLEMENTATION)\b/i.exec(lines[index]);
      if (hit && !noBlock.test(lines[index])) owner = hit[1].replace(/\.$/, "").toUpperCase();
    }
    if (!owner) return undefined;
    const wantedImplementation = anchor.call || !anchor.implementation;
    const kind = wantedImplementation ? "IMPLEMENTATION" : "DEFINITION";
    const start = lines.findIndex(text => new RegExp("^\\s*CLASS\\s+" + owner.replace(/[/$]/g, "\\$&") + "\\s+" + kind + "\\b", "i").test(text) && !noBlock.test(text));
    if (start < 0) return undefined;
    let end = start;
    while (end < lines.length && !/^\s*ENDCLASS\b/i.test(lines[end])) end++;
    const found = require("./value-origin-open").methodLine(lines.slice(start, end + 1).join("\n"), anchor.name, wantedImplementation);
    if (found < 0 || start + found === at.line) return undefined;
    const line = start + found, column = lines[line].toUpperCase().indexOf(anchor.name);
    return { document, target: location(document.uri, line, Math.max(0, column), anchor.name.length) };
  }
  async function externalCallTarget(document, at) {
    const current = sapEntry(document);
    const call = current && (externalCallAnchor(document, at) || classAnchor(document, at));
    if (!call) { return undefined; }
    if (call.kind === "instance-method") {
      const objectName = instanceClass(document, at, call.instance);
      if (!objectName) { return undefined; }
      // An interface declaration is not the target of an invocation.  The
      // concrete implementation is selected by ACE for Value Origin; opening
      // METHODS <name> here used to turn a double-click into the wrong
      // direction of navigation.
      if (objectName.startsWith("ZIF_") || objectName.startsWith("YIF_") || objectName.includes("/IF_")) {
        return { interfaceDispatch: true };
      }
      call.object_type = "CLAS";
      call.object_name = objectName;
      call.kind = "method";
    }
    // A class this source declares itself (LCL_*, a program's or a class's local class) is no global object: SAP's own
    // definition, asked next, finds it in this source.
    if (call.object_type === "CLAS") {
      const { buildIndex } = require("./value-origin");
      const index = buildIndex([{ id: document.uri.toString(), text: document.getText(), objectName: current.data.object_name, objectType: current.data.object_type }]);
      if (index.interfaces.has(call.object_name) && call.object_name !== String(current.data.object_name).toUpperCase()) { return undefined; }
    }
    const target = await sourceDocument(current.repo, { object_type: call.object_type, object_name: call.object_name });
    let line = 0, column = 0, length = call.object_name.length;
    // A class without its own constructor opens at its start.
    if (call.kind === "constructor" && methodLine(target.document.getText(), "CONSTRUCTOR", true) >= 0) {
      call.kind = "method"; call.method = "CONSTRUCTOR";
    }
    if (call.kind === "method") {
      line = methodLine(target.document.getText(), call.method, true);
      if (line < 0) { return undefined; }
      const text = target.document.getText().split(/\r?\n/)[line];
      column = Math.max(0, text.toUpperCase().indexOf(call.method)); length = call.method.length;
    }
    return { document: target.document, target: location(target.document.uri, line, column, length) };
  }
  async function openClassMethod(repo, className, method, methodLineNumber = 1) {
    const target = await sourceDocument(repo, { object_type: "CLAS", object_name: className });
    const implementation = methodLine(target.document.getText(), method, true);
    if (implementation < 0) { throw new Error("VERTEX: method implementation is unavailable: " + className + "->" + method); }
    // ACE CM line 1 is METHOD <name>. Convert its local line to the assembled
    // class document rather than abandoning the click at an include boundary.
    const line = Math.min(target.document.lineCount - 1, implementation + Math.max(0, methodLineNumber - 1));
    return { document: target.document, line: line + 1 };
  }
  // A method's signature from the class that declares it: the named class, or the nearest superclass up its
  // INHERITING FROM chain. Read from SAP once per key; a failed read is no signature.
  function declaredSignature(current, key, className, method) {
    if (!externalSignatures.has(key)) {
      const resolve = async name => {
        const data = await current.repo.api.execute("read_sap_object", { object_type: "CLAS", object_name: name });
        const signature = methodSignature(data.source, method);
        if (signature) { return { signature, owner: name }; }
        const parent = superclassOf(data.source);
        return parent ? resolve(parent) : null;
      };
      externalSignatures.set(key, resolve(className).catch(() => null));
    }
    return externalSignatures.get(key);
  }
  async function externalMethodInformation(document, at) {
    const current = sapEntry(document);
    const call = current && externalCallAnchor(document, at);
    if (!call || call.kind !== "method") { return undefined; }
    const found = await declaredSignature(current, current.repo.key + "|" + call.object_name + "|" + call.method, call.object_name, call.method);
    if (!found) { return undefined; }
    return { call, signature: found.signature, owner: found.owner };
  }
  async function inheritedMethodInformation(document, at) {
    const current = sapEntry(document);
    const anchor = current && current.data.object_type === "CLAS" && methodAnchor(document, at);
    if (!anchor || methodSignature(document.getText(), anchor.name)) { return undefined; }
    const parent = superclassOf(document.getText());
    if (!parent) { return undefined; }
    const found = await declaredSignature(current, current.repo.key + "|" + current.data.object_name + "|" + anchor.name + "|inherited", parent, anchor.name);
    return found && { anchor, signature: found.signature, owner: found.owner };
  }
  function selectTarget(editor, target) {
    const start = target.range.start, end = target.range.end;
    editor.selection = vscode.Selection ? new vscode.Selection(start, end) : { start, end, active: end };
    if (typeof editor.revealRange === "function") {
      editor.revealRange(target.range, vscode.TextEditorRevealType && vscode.TextEditorRevealType.InCenter);
    }
  }
  async function moveTo(editor, result) {
    navigation.push({ document: editor.document, at: editor.selection.active });
    // Replace the current clean editor tab; unsaved work stays open.
    if (result.document !== editor.document && !editor.document.isDirty
        && !require("./local-analysis").isLocalAbap(editor.document)
        && vscode.window.activeTextEditor?.document === editor.document) {
      await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    }
    const target = result.document === editor.document ? editor : await vscode.window.showTextDocument(result.document, {
      preview: true,
      viewColumn: vscode.ViewColumn.Active
    });
    if (target) { selectTarget(target, result.target); }
  }
  async function goBack() {
    const previous = navigation.pop();
    if (!previous) {
      vscode.window.showInformationMessage("VERTEX: there is no previous VERTEX navigation position.");
      return;
    }
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor && previous.document !== activeEditor.document && !activeEditor.document.isDirty
        && !require("./local-analysis").isLocalAbap(activeEditor.document)) {
      await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    }
    const editor = previous.document === (activeEditor && activeEditor.document)
      ? activeEditor : await vscode.window.showTextDocument(previous.document, {
        preview: true,
        viewColumn: vscode.ViewColumn.Active
      });
    if (editor) { selectTarget(editor, { range: range(previous.at.line, previous.at.character, previous.at.character) }); }
  }
  // QUIET is a double-click: a word SAP knows nothing about - a keyword - is
  // simply selected, not answered with a message.
  async function localNavigation(document, at, branches) {
    const anchor = methodAnchor(document, at);
    return await structuralTarget(document, at, branches)
      || ownDeclaration(document, at)
      || (anchor && localMethodCounterpart(document, at, anchor))
      || await require("./local-navigation").resolve(vscode, document, at);
  }
  const navigationDocuments = [{ scheme: "vertex-sap", language: "abap" }, { scheme: "vertex-source", language: "abap" },
    { scheme: "file", language: "abap" }, { scheme: "untitled", language: "abap" }];
  // GO is what is done with the place found: the editor moves there, or Open as Stack takes it.
  async function goToClassMethod(chosenEditor, chosenPosition, quiet, go = moveTo) {
    const editor = chosenEditor || vscode.window.activeTextEditor;
    const at = chosenPosition || (editor && editor.selection && editor.selection.active);
    if (!editor || !at) { return; }
    if (require("./local-analysis").isLocalAbap(editor.document)) {
      const result = await localNavigation(editor.document, at, !quiet);
      if (result) await go(editor, result);
      else if (!quiet) vscode.window.showInformationMessage("VERTEX: no local definition found at the cursor.");
      return;
    }
    // F12 walks the branches; the double-click (QUIET) jumps to the end.
    const structure = await structuralTarget(editor.document, at, !quiet);
    if (structure) { await go(editor, structure); return; }
    // A class, an interface or a form this source declares itself is found in it - no SAP request, so a source
    // too large to send to SAP still navigates to its own declarations.
    const own = ownDeclaration(editor.document, at) || await includedDeclaration(editor.document, at);
    if (own) { await go(editor, own); return; }
    const method = await methodCounterpart(editor.document, at) || await interfaceImplementation(editor.document, at);
    // Resolve an ABAP call before asking ADT for a declaration.  ADT's
    // definition of LO_STRATEGY->CALCULATE_BASE is the interface METHODS
    // line, whereas the useful destination of a call is its implementation.
    const external = method ? undefined : await externalCallTarget(editor.document, at);
    try { await sapNavigation(editor, at, quiet, method, external, go); }
    catch (error) {
      // A source VERTEX does not send to SAP over RFC (too long, or it dumped before): abaplint finds the name in it.
      if (!error || error.code !== "VERTEX_SOURCE_NOT_SENT") { throw error; }
      const current = sourceOf(editor.document);
      const found = current && await require("./local-navigation").resolveSource(vscode, editor.document, at,
        current.entry.data.object_type, current.entry.data.object_name);
      if (found) { await go(editor, found); return; }
      if (!quiet) { vscode.window.showInformationMessage("VERTEX: " + error.message + " abaplint finds no definition in this source."); }
    }
  }
  async function sapNavigation(editor, at, quiet, method, external, go) {
    if (external?.interfaceDispatch) {
      // A call through an interface reference: SAP is asked where it is implemented.
      const implemented = await adtImplementation(editor.document, at);
      if (implemented) { await go(editor, implemented); return; }
      if (!quiet) vscode.window.showInformationMessage("VERTEX: SAP names no implementation of this interface method. Value Origin resolves it from the factory.");
      return;
    }
    const variable = method || external ? undefined : await adtDefinition(editor.document, at);
    // Standing on the definition itself: going to it again means going back.
    if (variable && variable.target.range.start.line === at.line && navigation.length && go === moveTo) { await goBack(); return; }
    const result = method || external || (variable && variable.target.range.start.line !== at.line ? variable : undefined)
      || await adtForeignDefinition(editor.document, at);
    if (!result) {
      if (quiet) { return; }
      vscode.window.showInformationMessage("VERTEX: place the cursor on a method, variable, static class call or CALL FUNCTION name.");
      return;
    }
    await go(editor, result);
  }
  context.subscriptions.push(vscode.commands.registerCommand("vertex.goToClassMethod", () =>
    goToClassMethod().catch(error => vscode.window.showErrorMessage("VERTEX: " + error.message))));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.navigateBack", () =>
    goBack().catch(error => vscode.window.showErrorMessage("VERTEX: " + error.message))));
  // VS Code exposes double-click as a mouse selection of exactly one word.
  // It does not supply a click count, so this is intentionally kept narrow:
  // only a complete identifier selection may start contextual navigation.
  // A drag that happens to cover exactly one identifier is not a double-click,
  // and navigating on it makes the selection jump away the moment the word is
  // covered.  A double-click follows an empty selection standing inside the
  // word it selects; a drag grows through partial selections, and starts
  // outside the word.  Both are required before this may navigate.
  const lastSelection = new Map();
  if (typeof vscode.window.onDidChangeTextEditorSelection === "function") {
    context.subscriptions.push(vscode.window.onDidChangeTextEditorSelection(event => {
      const mouse = vscode.TextEditorSelectionChangeKind && vscode.TextEditorSelectionChangeKind.Mouse;
      const selection = event && event.selections && event.selections.length === 1 && event.selections[0];
      if (!event || !event.textEditor || !event.textEditor.document) { return; }
      const key = event.textEditor.document.uri.toString(), previous = lastSelection.get(key);
      if (selection) { lastSelection.set(key, { empty: !!selection.isEmpty, line: selection.active.line, character: selection.active.character }); }
      else { lastSelection.delete(key); }
      if (!mouse || event.kind !== mouse || !selection || selection.isEmpty
        || (event.textEditor.document.uri.scheme !== "vertex-sap"
          && !readOnly.has(key)
          && !require("./local-analysis").isLocalAbap(event.textEditor.document))) { return; }
      if (!previous || !previous.empty || previous.line !== selection.active.line) { return; }
      const under = wordAt(event.textEditor.document, previous);
      if (!under || previous.character < under.from || previous.character > under.to) { return; }
      const anchor = structuralAnchor(event.textEditor.document, selection.active)
        || methodAnchor(event.textEditor.document, selection.active)
        || wordAt(event.textEditor.document, selection.active)
        || externalCallAnchor(event.textEditor.document, selection.active)
        || classAnchor(event.textEditor.document, selection.active);
      if (!anchor || event.textEditor.document.getText(selection).toUpperCase() !== String(anchor.name).toUpperCase()) { return; }
      goToClassMethod(event.textEditor, selection.active, true)
        .catch(error => vscode.window.showErrorMessage("VERTEX: " + error.message));
    }));
  }
  /* The tab's structure for Outline, Ctrl+Shift+O, breadcrumbs and sticky
     scroll, from the text itself - saved or not, no SAP request. A class is
     its sections with their methods, each method leading to its
     implementation; a program is its events, forms, modules and local
     classes. */
  const EVENT = /^(LOAD-OF-PROGRAM|INITIALIZATION|START-OF-SELECTION|END-OF-SELECTION|TOP-OF-PAGE(?: DURING LINE-SELECTION)?|END-OF-PAGE|AT SELECTION-SCREEN(?: OUTPUT| ON(?: [\w-]+){1,3})?|AT LINE-SELECTION|AT USER-COMMAND|AT PF\d+)\s*\.?$/i;
  function outline(source) {
    const kinds = vscode.SymbolKind || { Class: 4, Method: 5, Interface: 10, Function: 11, Namespace: 2, Event: 23 };
    const lines = source.split(/\r?\n/);
    // A plain tree first; VS Code's ranges are immutable, so they are made last.
    const node = (name, detail, kind, start, end) => ({ name, detail, kind, start, end, at: start, children: [] });
    const result = [], classes = new Map();
    let owner, section, block, event, inImplementation;
    const closeEvent = line => { if (event) { event.end = Math.max(event.start, line - 1); event = undefined; } };
    for (const statement of abapStatements(source)) {
      const text = statement.text.replace(/\.$/, "");
      let hit;
      if ((hit = /^CLASS\s+([\w/]+)\s+DEFINITION\b(.*)$/i.exec(text))) {
        if (/\b(?:DEFERRED|LOAD)\b/i.test(hit[2])) { continue; }
        closeEvent(statement.start);
        const key = hit[1].toUpperCase();
        owner = classes.get(key);
        if (!owner) { owner = { item: node(hit[1], "", kinds.Class, statement.start, statement.end), methods: new Map() }; classes.set(key, owner); result.push(owner.item); }
        inImplementation = false;
        section = undefined; continue;
      }
      if ((hit = /^INTERFACE\s+([\w/]+)(.*)$/i.exec(text))) {
        if (/\b(?:DEFERRED|LOAD)\b/i.test(hit[2])) { continue; }
        closeEvent(statement.start);
        owner = { item: node(hit[1], "", kinds.Interface, statement.start, statement.end), methods: new Map() };
        result.push(owner.item); section = owner.item; continue;
      }
      if ((hit = /^CLASS\s+([\w/]+)\s+IMPLEMENTATION$/i.exec(text))) {
        closeEvent(statement.start);
        const key = hit[1].toUpperCase();
        owner = classes.get(key);
        if (!owner) { owner = { item: node(hit[1], "", kinds.Class, statement.start, statement.end), methods: new Map() }; classes.set(key, owner); result.push(owner.item); }
        inImplementation = true;
        owner.item.children.push(node("IMPLEMENTATION", "", kinds.Namespace, statement.start, statement.end));
        section = undefined; continue;
      }
      if (owner && /^END(?:CLASS|INTERFACE)$/i.test(text)) {
        if (/^ENDCLASS$/i.test(text)) {
          const label = inImplementation ? "ENDCLASS (implementation)" : "ENDCLASS (definition)";
          owner.item.children.push(node(label, "", kinds.Namespace, statement.start, statement.end));
        }
        owner.item.end = Math.max(owner.item.end, statement.end); owner = undefined; section = undefined; continue;
      }
      if (owner && (hit = /^(PUBLIC|PROTECTED|PRIVATE)\s+SECTION$/i.exec(text))) {
        section = node(hit[1].toUpperCase() + " SECTION", "", kinds.Namespace, statement.start, statement.end);
        owner.item.children.push(section); continue;
      }
      if (owner && section && (hit = /^(?:CLASS-)?METHODS\s*:?\s*([\s\S]*)$/i.exec(text))) {
        for (const member of splitChain(hit[1])) {
          const name = /^([\w/~]+)/.exec(member);
          if (!name) { continue; }
          const item = node(name[1], "", kinds.Method, statement.start, statement.end);
          section.children.push(item); owner.methods.set(name[1].toUpperCase(), item);
        }
        continue;
      }
      if (owner && (hit = /^METHOD\s+([\w/~]+)$/i.exec(text))) { block = { owner, name: hit[1], start: statement.start }; continue; }
      if (block && block.owner && /^ENDMETHOD$/i.test(text)) {
        // A method leads to its implementation.
        const known = block.owner.methods.get(block.name.toUpperCase());
        if (known) { known.start = known.at = block.start; known.end = statement.end; }
        else { block.owner.item.children.push(node(block.name, "", kinds.Method, block.start, statement.end)); }
        block = undefined; continue;
      }
      if (!owner && !block && (hit = /^(FORM|MODULE|FUNCTION)\s+([\w/]+)/i.exec(text))) {
        closeEvent(statement.start);
        block = { kind: hit[1].toLowerCase(), name: hit[2], start: statement.start }; continue;
      }
      if (block && !block.owner && /^END(?:FORM|MODULE|FUNCTION)$/i.test(text)) {
        result.push(node(block.name, block.kind, kinds.Function, block.start, statement.end));
        block = undefined; continue;
      }
      if (!owner && !block && EVENT.test(text)) {
        closeEvent(statement.start);
        event = node(text.toUpperCase().replace(/\s+/g, " "), "event", kinds.Event, statement.start, statement.end);
        result.push(event);
      }
    }
    closeEvent(lines.length);
    const make = item => {
      const children = item.children.map(make);
      // A parent covers its children: a section's methods live in the implementation.
      const start = Math.min(item.start, ...children.map(child => child.range.start.line));
      const end = Math.max(item.end, ...children.map(child => child.range.end.line));
      const text = lines[item.at] || "", column = Math.max(0, text.toUpperCase().indexOf(item.name.toUpperCase().split(" ")[0]));
      const full = vscode.Range ? new vscode.Range(position(start, 0), position(end, (lines[end] || "").length))
        : { start: position(start, 0), end: position(end, (lines[end] || "").length) };
      const chosen = range(item.at, column, Math.min(text.length, column + item.name.length));
      const symbol = vscode.DocumentSymbol ? new vscode.DocumentSymbol(item.name, item.detail, item.kind, full, chosen)
        : { name: item.name, detail: item.detail, kind: item.kind, range: full, selectionRange: chosen };
      symbol.children = children;
      return symbol;
    };
    return result.map(make);
  }
  if (vscode.languages && typeof vscode.languages.registerDocumentSymbolProvider === "function") {
    context.subscriptions.push(vscode.languages.registerDocumentSymbolProvider(
      navigationDocuments,
      { provideDocumentSymbols: document => outline(document.getText()) }));
  }
  if (vscode.languages && typeof vscode.languages.registerDefinitionProvider === "function") {
    context.subscriptions.push(vscode.languages.registerDefinitionProvider(
      navigationDocuments, {
        async provideDefinition(document, at) {
          if (require("./local-analysis").isLocalAbap(document)) {
            return (await localNavigation(document, at, true))?.target;
          }
          const result = await structuralTarget(document, at, true) || await methodCounterpart(document, at)
            || await externalCallTarget(document, at);
          const resolved = result?.interfaceDispatch ? await adtImplementation(document, at)
            : result || (externalCallAnchor(document, at) ? await adtForeignDefinition(document, at) : undefined);
          return resolved && resolved.target;
        }
      }));
  }
  if (vscode.languages?.registerImplementationProvider) {
    context.subscriptions.push(vscode.languages.registerImplementationProvider(navigationDocuments, {
      async provideImplementation(document, at) {
        const anchor = methodAnchor(document, at);
        if (require("./local-analysis").isLocalAbap(document)) {
          const sameFile = anchor && (!anchor.implementation || anchor.call) && localMethodCounterpart(document, at, anchor);
          return sameFile?.target || await require("./local-navigation").locations(vscode, document, at, "implementation");
        }
        const sameFile = anchor && (!anchor.implementation || anchor.call) && await methodCounterpart(document, at);
        const external = sameFile || await externalCallTarget(document, at);
        return (external?.interfaceDispatch ? await adtImplementation(document, at) : external)?.target;
      }
    }));
  }
  // Go to Type Definition: the type SAP's element info names for the value (abapType), opened where it is declared.
  // The owner of a type written OWNER=>TYPE is read through ADT; the TYPES statement in it is found by abaplint's
  // statements, not by searching the text. A dictionary type, or a value SAP names no type for, is said, not guessed.
  async function typeDefinition(document, at) {
    const source = sourceOf(document), word = wordAt(document, at);
    if (!source || !word || typeof source.entry.repo.api.elementDetails !== "function") { return undefined; }
    const details = await source.entry.repo.api.elementDetails(source.url, document.getText(), at.line + 1, word.from, { wait: true });
    const said = details && (details.properties.find(entry => entry.key === "abapType") || {}).value;
    if (!said) { throw new Error("SAP's element info names no type for " + word.name + "."); }
    const typeName = String(said).trim().replace(/^TYPE\s+(?:REF\s+TO\s+)?/i, "");
    const cut = typeName.indexOf("=>");
    if (cut < 0) { throw new Error(word.name + " is TYPE " + typeName + ": a dictionary or built-in type, which VERTEX does not open from here."); }
    const owner = typeName.slice(0, cut), member = typeName.slice(cut + 2).toUpperCase();
    let opened;
    try { opened = await sourceDocument(source.entry.repo, { object_name: owner, object_type: "INTF" }); }
    catch (error) { if (!/was not found/i.test(String(error && error.message))) { throw error; } opened = await sourceDocument(source.entry.repo, { object_name: owner, object_type: "CLAS" }); }
    const text = opened.document.getText(), parsed = require("./value-origin-linter").parseSource({ id: owner, name: owner, objectName: owner, objectType: opened.data.object_type, text });
    let depth = 0, offset = -1;
    for (const statement of parsed.source.aceStatements) {
      const words = statement.tokens.map(token => String(token.value).toUpperCase());
      if (words[0] !== "TYPES") { continue; }
      if (words[1] === "BEGIN" && words[2] === "OF") { if (depth === 0 && words[3] === member) { offset = statement.tokens[3].offset; break; } depth++; continue; }
      if (words[1] === "END" && words[2] === "OF") { depth = Math.max(0, depth - 1); continue; }
      if (depth === 0 && words[1] === member) { offset = statement.tokens[1].offset; break; }
    }
    if (offset < 0) { throw new Error(owner + " declares no type " + member + " in its source."); }
    const start = opened.document.positionAt(offset);
    return location(opened.document.uri, start.line, start.character, member.length);
  }
  if (vscode.languages && typeof vscode.languages.registerTypeDefinitionProvider === "function") {
    context.subscriptions.push(vscode.languages.registerTypeDefinitionProvider(
      navigationDocuments, {
        async provideTypeDefinition(document, at) {
          try {
            if (require("./local-analysis").isLocalAbap(document)) {
              return await require("./local-navigation").typeLocation(vscode, document, at, wordAt(document, at));
            }
            return await typeDefinition(document, at);
          }
          catch (error) {
            if (error && error.err === 400) { return undefined; }
            // VS Code drops a provider's error in silence: said in a message instead.
            vscode.window.showWarningMessage("VERTEX: " + (error && error.message || error));
            return undefined;
          }
        }
      }));
  }
  // Only identifiers that resolve as methods may trigger signature lookups.
  if (vscode.languages && typeof vscode.languages.registerHoverProvider === "function") {
    context.subscriptions.push(vscode.languages.registerHoverProvider(
      [{ scheme: "vertex-sap", language: "abap" }, { scheme: "vertex-source", language: "abap" }], {
        async provideHover(document, at) {
          const method = methodInformation(document, at);
          if (method) {
            const target = range(at.line, method.anchor.from, method.anchor.to);
            return vscode.Hover ? new vscode.Hover([{ language: "abap", value: method.signature }], target)
              : { contents: [{ language: "abap", value: method.signature }], range: target };
          }
          // Variables, parameters, attributes, types: what the ABAP compiler
          // says about the name, through ADT - no guessing from the text.
          // A name declared inline (DATA(x) = ...) has its type only in SAP's element info: shown from there, whole.
          try {
            // A failure to find the declaration is reported by the general path below, which asks the same.
            const declaredHere = await adtDeclared(document, at).catch(() => undefined), source = sourceOf(document), word = wordAt(document, at);
            if (declaredHere && declaredHere.inline && source && typeof source.entry.repo.api.elementDetails === "function") {
              const details = await source.entry.repo.api.elementDetails(source.url, document.getText(), at.line + 1, word.from);
              const value = inlineDescription(declaredHere.text, details);
              const target = range(at.line, word.from, word.to);
              return vscode.Hover ? new vscode.Hover([{ language: "abap", value }], target) : { contents: [{ language: "abap", value }], range: target };
            }
          } catch (error) {
            if (!(error && error.err === 400)) {
              const value = "VERTEX: SAP could not describe this name - " + (error && error.message || error);
              return vscode.Hover ? new vscode.Hover([{ language: "text", value }]) : { contents: [{ language: "text", value }] };
            }
          }
          let element, declared, dataType;
          try {
            element = await adtAsk("info", document, at);
            declared = await adtDeclaration(document, at);
            if (!declared) { const foreign = await adtForeign(document, at); declared = foreign && foreign.text; }
            if (!declared && element && element.answer && element.answer.type === "DTEL/DE") {
              dataType = describeDataElement(await dataElementOf(element.source.entry.repo, element.answer.name));
            }
          } catch (error) {
            // SAP answers 400 where the cursor is on no name it knows - a
            // keyword, a literal: nothing to describe, and no hover for it.
            if (error && error.err === 400) { return undefined; }
            // Said in the hover: VS Code drops a provider's error in silence.
            const value = "VERTEX: SAP could not describe this name - " + (error && error.message || error);
            return vscode.Hover ? new vscode.Hover([{ language: "text", value }]) : { contents: [{ language: "text", value }] };
          }
          // What the element is, from SAP; how it is declared, from the line
          // SAP's navigation points at - the element info carries no type.
          const kind = element && element.answer && typeof element.answer === "object" && ELEMENT_KINDS[element.answer.type];
          const described = declared ? (kind ? kind + ": " : "") + declared
            : element && describeElement(element.answer, dataType);
          if (described) {
            const target = range(at.line, element.word.from, element.word.to);
            return vscode.Hover ? new vscode.Hover([{ language: "abap", value: described }], target)
              : { contents: [{ language: "abap", value: described }], range: target };
          }
          const inherited = await inheritedMethodInformation(document, at);
          if (inherited) {
            const value = "Declared in " + inherited.owner + "\n\n" + inherited.signature;
            return vscode.Hover ? new vscode.Hover([{ language: "abap", value }], range(at.line, inherited.anchor.from, inherited.anchor.to))
              : { contents: [{ language: "abap", value }], range: range(at.line, inherited.anchor.from, inherited.anchor.to) };
          }
          const external = await externalMethodInformation(document, at);
          if (!external) { return undefined; }
          const value = "Declared in " + external.owner + "\n\n" + external.signature;
          return vscode.Hover ? new vscode.Hover([{ language: "abap", value }])
            : { contents: [{ language: "abap", value }] };
        }
      }));
  }
  async function showDraft(repo, draft) {
    const before = await snapshot(draft.original_source, draft.object_name + "-before");
    const document = await vscode.workspace.openTextDocument({ language: "abap", content: draft.source });
    drafts.set(draft.change_id, { repo, draft, document, before });
    await vscode.commands.executeCommand("vscode.diff", before.uri, document.uri,
      `${repo.label}: ${draft.object_name} (draft — not saved to SAP)`, { preview: false });
    vscode.window.showInformationMessage("Edit the draft, then use VERTEX: Apply SAP Code Draft to check and save it.");
    await openReview({ document }, { repo, document, data: { ...draft,
      source: draft.original_source, revision: draft.base_revision } }, draft);
  }
  async function reviewActive() {
    const editor = vscode.window.activeTextEditor;
    const entry = editor && opened.get(editor.document.uri.toString());
    if (!entry) { throw new Error("Open a SAP object first."); }
    entry.document = editor.document;
    return openReview(editor, entry);
  }
  async function openReview(editor, entry, prepared) {
    const after = editor.document.getText();
    const parts = hunks(entry.data.source, after);
    if (!parts.length) { return { opened: false, message: "There are no changes to review." }; }
    const panel = vscode.window.createWebviewPanel("vertex.review", "Review " + entry.data.object_name,
      vscode.ViewColumn.Beside, { enableScripts: true });
    require("./ai-availability").attach(panel);
    require("./review-jev").bind(vscode,panel,message=>Number.isInteger(message.hunk)?askContext(parts,[message.hunk],after,entry.repo.label,entry.data.object_name):null);
    panel.webview.html = require('./code-review').reviewHtml(parts, { before: entry.data.source,
      after: editor.document.getText(), objectName: entry.data.object_name, objectType: entry.data.object_type,
      system: entry.repo.label, ai: !!prepared });
    const base = entry.data.source, baseRevision = entry.data.revision;
    let applying = false, finished = false;
    panel.webview.onDidReceiveMessage(async message => {
      // ASK AI: a block, or with all every block, handed to the chat as context of the reader's question.
      if (message && message.action === "ask" && (message.all === true || Number.isInteger(message.hunk) && parts[message.hunk])) {
        await vscode.commands.executeCommand("vertex.askReviewBlock",
          askContext(parts, message.all === true ? null : [message.hunk], after, entry.repo.label, entry.data.object_name));
        return;
      }
      if (!message || message.action !== "apply") { return; }
      if (applying || finished) { return; }
      applying = true;
      let draft;
      try {
      await guardSourceWrite(entry);
      if (entry.saving || entry.data.revision !== baseRevision) { throw new Error("SAP editor base changed. Open a new review before applying."); }
      const approved = Array.isArray(message.approved) ? [...new Set(message.approved.filter(i => Number.isInteger(i) && i >= 0 && i < parts.length))] : [];
      if (!approved.length) { throw new Error("Approve at least one block."); }
      if (prepared && prepared.operation === "create" && approved.length !== parts.length) {
        throw new Error("Approve all blocks to create a new SAP object.");
      }
      const source = reviewedSource(base, parts, approved);
      draft = prepared || await entry.repo.api.execute("modify_sap_object", { ...entry.data,
        base_revision: baseRevision, source });
      const local = entry.data.package === "$TMP";
      const transport = local ? "" : await vscode.window.showInputBox({ title: "Transport request/task", value: draft.transport || "" });
      if (transport === undefined) { await panel.webview.postMessage({ action: "cancelled" }); return; }
      const yes = await vscode.window.showWarningMessage("Apply " + approved.length + " reviewed hunk(s) to " + entry.data.object_name + "?",
        { modal: true, detail: "SAP will check syntax, save and activate." }, "Apply");
      if (yes !== "Apply") { await panel.webview.postMessage({ action: "cancelled" }); return; }
      if (entry.saving || entry.data.revision !== baseRevision) { throw new Error("SAP editor base changed. Open a new review before applying."); }
      const result = await applySource(entry, draft.change_id, { source, transport: transport.trim().toUpperCase() });
      finished = true;
      // The open editor may still contain declined hunks. Move its SAP base
      // forward only to the reviewed source, so a later review shows exactly
      // the unsaved remainder rather than offering saved hunks again.
      entry.data.source = source;
      entry.data.revision = result.revision;
      entry.data.active_revision = result.revision;
      if (entry.document.uri.scheme === "vertex-sap") { await acknowledgeSave(entry); }
      if (prepared) { drafts.delete(prepared.change_id); }
      await panel.webview.postMessage({ action: "saved", approved });
      vscode.window.showInformationMessage(entry.data.object_name + " saved and activated.");
      if (result.warning) { vscode.window.showWarningMessage(result.warning); }
      } catch (error) {
        const detail = String(error && error.message || error);
        await panel.webview.postMessage({ action: "error", message: detail });
        vscode.window.showErrorMessage("VERTEX: " + detail);
      } finally {
        applying = false;
        if (draft && (!prepared || finished)) { entry.repo.api.discard(draft.change_id); }
      }
    });
    return { opened: true, hunks: parts.length, message: "Review opened with " + parts.length + " hunk(s)." };
  }
  function command(id, callback) {
    // Most commands remain internal; Save & Activate is also exposed in the editor.
    context.subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
      try { return await callback(...args); }
      catch (error) { vscode.window.showErrorMessage("VERTEX: " + String(error.message || error).slice(0, 3000)); }
    }));
  }
  command("vertex.searchCode", async () => {
    const query = await vscode.window.showInputBox({ title: "Search SAP code", prompt: "Program, class or function module name; * and + wildcards supported" });
    if (!query) { return; }
    const repo = await repository();
    const result = await repo.api.execute("search_sap_objects", { query, limit: 100 });
    if (!result.objects.length) { vscode.window.showInformationMessage("No matching SAP objects."); return; }
    const picked = await vscode.window.showQuickPick(result.objects.map(object => ({
      label: object.object_name, description: object.object_type + " " + object.package,
      detail: object.description, object
    })), { title: result.truncated ? "First 100 matches — refine the pattern for more" : "Open SAP source" });
    if (picked) { await showSource(repo, picked.object); }
  });
  command("vertex.openLoggedSource", async ({ source, title }) => {
    if (typeof source !== "string") throw new Error("The tool returned no version source.");
    const document = await snapshot(source, String(title || "Historical version"));
    return vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside, preview: true });
  });
  command("vertex.readCode", async () => {
    const object_type = await vscode.window.showQuickPick(Object.keys(TYPES), { title: "SAP object type" });
    if (!object_type) { return; }
    const object_name = await vscode.window.showInputBox({ title: "SAP object name" });
    if (object_name) { await showSource(await repository(), { object_type, object_name }); }
  });
  command("vertex.editCode", async () => {
    const editor = vscode.window.activeTextEditor;
    const current = editor && opened.get(editor.document.uri.toString());
    if (!current) { throw new Error("Open an object with VERTEX: Search SAP Code or Read SAP Code first."); }
    await guardSourceWrite(current, editor.document.uri);
    const draft = await current.repo.api.execute("modify_sap_object", {
      ...current.data, base_revision: current.data.revision, source: current.data.source
    });
    await showDraft(current.repo, draft);
  });
  command("vertex.reviewCodeChanges", reviewActive);
  // ABAP Unit in VS Code's Test Explorer: object, then its test classes, then
  // their methods, as the ABAP Unit view shows them in Eclipse.
  const tests = vscode.tests.createTestController("vertexAbapUnit", "ABAP Unit");
  const testedObjects = new Map();
  context.subscriptions.push(tests);
  // The source a VERTEX tab can hold behind an ADT URI: /sap/bc/adt/oo/classes/zcl_x/includes/testclasses,
  // .../programs/programs/z/source/main, .../functions/groups/g/fmodules/f/source/main. Anything else is not one.
  function sourceAddress(uri) {
    const path = String(uri || "").split("#")[0];
    const named = (object_type, value, include = "main") => ({ object_type, include, object_name: decodeURIComponent(value).toUpperCase() });
    let found = /^\/sap\/bc\/adt\/oo\/classes\/([^/]+)(?:\/includes\/(\w+)|\/source\/main)?$/.exec(path);
    if (found) {
      return ["main", "definitions", "implementations", "macros", "testclasses"].includes(found[2] || "main")
        ? named("CLAS", found[1], found[2]) : undefined;
    }
    if ((found = /^\/sap\/bc\/adt\/oo\/interfaces\/([^/]+)(?:\/source\/main)?$/.exec(path))) { return named("INTF", found[1]); }
    if ((found = /^\/sap\/bc\/adt\/programs\/programs\/([^/]+)(?:\/source\/main)?$/.exec(path))) { return named("PROG", found[1]); }
    if ((found = /^\/sap\/bc\/adt\/functions\/groups\/[^/]+\/fmodules\/([^/]+)(?:\/source\/main)?$/.exec(path))) { return named("FUNC", found[1]); }
    return undefined;
  }
  // Lines count from 1 in ADT, columns from 0.
  async function sourceLocation(repo, uri, line, column) {
    const address = sourceAddress(uri);
    if (!address) { return undefined; }
    const entry = await sourceDocument(repo, address);
    return new vscode.Location(entry.document.uri, position(Math.max(0, line - 1), column || 0));
  }
  // A stack line points at an include and a line: /sap/bc/adt/oo/classes/zcl_x/includes/testclasses#start=19,0.
  async function failureLocation(repo, uri) {
    const found = /#.*?start=(\d+)(?:,(\d+))?/.exec(String(uri || ""));
    return found ? sourceLocation(repo, uri, Number(found[1]), Number(found[2] || 0)) : undefined;
  }
  async function alertMessage(repo, alert) {
    const message = new vscode.TestMessage([alert.title, ...(alert.details || [])].filter(Boolean).join("\n"));
    for (const frame of alert.stack || []) {
      message.location = await failureLocation(repo, frame["adtcore:uri"]);
      if (message.location) { break; }
    }
    return message;
  }
  // The Test Explorer ignores what a run returns; the assistant's tool reads
  // it, because a chat answer cannot be "see the Test Explorer".
  async function runTests(request, token) {
    const summary = { objects: [] };
    const roots = new Set();
    for (const item of request.include || [...tests.items].map(([, item]) => item)) {
      let root = item;
      while (root.parent) { root = root.parent; }
      roots.add(root);
    }
    const run = tests.createTestRun(request);
    try {
      for (const root of roots) {
        if (token.isCancellationRequested) { break; }
        const { repo, data } = testedObjects.get(root.id);
        const counted = { object_name: data.object_name, object_type: data.object_type,
          test_classes: 0, passed: 0, failed: 0, failures: [] };
        summary.objects.push(counted);
        run.enqueued(root);
        const classes = await repo.api.unitTests(data.object_url);
        root.children.replace([]);
        if (!classes.length) {
          run.errored(root, new vscode.TestMessage(data.object_name + " has no test classes that SAP ran."));
          counted.note = "SAP ran no test classes for this object.";
          continue;
        }
        counted.test_classes = classes.length;
        for (const clas of classes) {
          const classItem = tests.createTestItem(root.id + "/" + clas["adtcore:name"], clas["adtcore:name"]);
          root.children.add(classItem);
          if (clas.alerts.length) {
            clas.alerts.forEach(alert => counted.failures.push({ test_class: clas["adtcore:name"],
              test_method: "", message: alert.title }));
            run.errored(classItem, await Promise.all(clas.alerts.map(alert => alertMessage(repo, alert))));
          }
          for (const method of clas.testmethods) {
            const methodItem = tests.createTestItem(classItem.id + "/" + method["adtcore:name"], method["adtcore:name"].toLowerCase());
            classItem.children.add(methodItem);
            const duration = Math.round(Number(method.executionTime || 0) * 1000);
            if (method.alerts.length) {
              counted.failed += 1;
              method.alerts.forEach(alert => counted.failures.push({ test_class: clas["adtcore:name"],
                test_method: method["adtcore:name"], message: alert.title }));
              run.failed(methodItem, await Promise.all(method.alerts.map(alert => alertMessage(repo, alert))), duration);
            } else { counted.passed += 1; run.passed(methodItem, duration); }
          }
        }
      }
    } catch (error) {
      summary.error = String(error.message || error);
      run.appendOutput(String(error.message || error).replace(/\r?\n/g, "\r\n") + "\r\n");
      vscode.window.showErrorMessage("VERTEX: ABAP Unit: " + String(error.message || error).slice(0, 3000));
    } finally { run.end(); }
    return summary;
  }
  tests.createRunProfile("Run", vscode.TestRunProfileKind.Run, runTests, true);
  // The object comes from the active tab, or - from View source - by name,
  // in which case its tab is opened (not shown) to carry the failure links.
  async function checkedObject(object, what) {
    let entry, document;
    if (object) {
      entry = await sourceDocument(await repository(), { object_name: object.object_name, object_type: object.object_type });
      document = entry.document;
    } else {
      document = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document;
      if (!document || document.uri.scheme !== "vertex-sap") { throw new Error("Open a SAP source tab first."); }
      entry = await fileEntry(document.uri);
    }
    if (document.isDirty) { throw new Error("The tab has changes that are not in SAP. Save & Activate first: " + what + " runs the active source."); }
    return { entry, document };
  }
  async function unitTestsOf(object) {
    const { entry, document } = await checkedObject(object, "ABAP Unit");
    if (!["CLAS", "PROG"].includes(entry.data.object_type)) { throw new Error("ABAP Unit runs for a class or a program."); }
    const id = entry.repo.key + "|" + entry.data.object_url;
    let root = tests.items.get(id);
    if (!root) {
      root = tests.createTestItem(id, entry.data.object_name, document.uri);
      root.description = entry.data.object_type + " · " + entry.repo.label;
      tests.items.add(root);
    }
    testedObjects.set(id, { repo: entry.repo, data: entry.data });
    await vscode.commands.executeCommand("workbench.view.testing.focus");
    const cancel = new vscode.CancellationTokenSource();
    let summary;
    try { summary = await runTests(new vscode.TestRunRequest([root]), cancel.token); } finally { cancel.dispose(); }
    // The run swallowed SAP's refusal to keep the Test Explorer readable; a
    // caller waiting for an answer is told instead of getting an empty one.
    if (summary && summary.error) { throw new Error(summary.error); }
    return { system: entry.repo.label, ...(summary && summary.objects[0] ? summary.objects[0] : {}) };
  }
  command("vertex.runUnitTests", () => unitTestsOf());
  // ATC findings go to the Problems view: priority 1 an error, 2 a warning,
  // 3 and below information. A run replaces what the last run of the same
  // object put there.
  const atcProblems = vscode.languages.createDiagnosticCollection("ATC");
  const atcShown = new Map();
  context.subscriptions.push(atcProblems);
  async function atcOf(object) {
    const { entry } = await checkedObject(object, "ATC");
    // ATC checks repository objects; a function module is not one, its
    // function group is. A run on the module's own URI checks nothing.
    const group = entry.data.object_type === "FUNC"
      && /^(\/sap\/bc\/adt\/functions\/groups\/[^/]+)\/fmodules\//.exec(entry.data.object_url);
    if (entry.data.object_type === "FUNC" && !group) { throw new Error("The function group of " + entry.data.object_name + " is not in its ADT URI: " + entry.data.object_url); }
    const checkedUrl = group ? group[1] : entry.data.object_url;
    const checkedName = group ? "function group " + decodeURIComponent(checkedUrl.split("/").pop()).toUpperCase()
      + " of " + entry.data.object_name : entry.data.object_name;
    const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
      title: "ATC: " + checkedName }, () => entry.repo.api.atcCheck(checkedUrl));
    const key = entry.repo.key + "|" + entry.data.object_url;
    for (const uri of atcShown.get(key) || []) { atcProblems.delete(uri); }
    const byDocument = new Map(), elsewhere = [];
    for (const finding of result.findings) {
      const location = await sourceLocation(entry.repo, finding.uri, finding.line, finding.column);
      if (!location) { elsewhere.push(finding); continue; }
      const severity = finding.priority === 1 ? vscode.DiagnosticSeverity.Error
        : finding.priority === 2 ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
      const diagnostic = new vscode.Diagnostic(location.range, finding.message, severity);
      diagnostic.source = "ATC " + finding.priority;
      diagnostic.code = finding.check;
      const list = byDocument.get(location.uri.toString()) || { uri: location.uri, items: [] };
      list.items.push(diagnostic);
      byDocument.set(location.uri.toString(), list);
    }
    for (const { uri, items } of byDocument.values()) { atcProblems.set(uri, items); }
    atcShown.set(key, [...byDocument.values()].map(list => list.uri));
    // FINDING_STATS is the count per priority ("0,0,0"), already in the summary below.
    for (const info of (result.infos || []).filter(info => info.type !== "FINDING_STATS")) {
      vscode.window.showWarningMessage("VERTEX: ATC " + info.type + ": " + info.description);
    }
    // A finding in a source VERTEX cannot open as a tab is named, not dropped.
    if (elsewhere.length) {
      vscode.window.showWarningMessage("VERTEX: ATC: " + elsewhere.length + " finding(s) in sources VERTEX cannot open: "
        + elsewhere.map(f => f.object_name + " (" + f.message + ")").join("; ").slice(0, 1500));
    }
    const count = result.findings.length;
    vscode.window.showInformationMessage("VERTEX: ATC " + checkedName + ": "
      + (count ? count + " finding(s)" : "no findings") + " (variant " + result.variant + ").");
    if (count) { await vscode.commands.executeCommand("workbench.actions.view.problems"); }
    // The findings are in the Problems view; the assistant needs them as data.
    // Bounded, because a check of a large function group returns hundreds.
    return { system: entry.repo.label, checked: checkedName, variant: result.variant, findings: count,
      shown: result.findings.slice(0, 50).map(finding => ({ object_name: finding.object_name,
        priority: finding.priority, check: finding.check, message: finding.message, line: finding.line })),
      ...(count > 50 ? { note: "The first 50 of " + count + " findings; all of them are in the Problems view." } : {}),
      ...(elsewhere.length ? { not_openable: elsewhere.length } : {}) };
  }
  command("vertex.runAtc", () => atcOf());
  // Blame belongs to a tab until hidden or its source changes. Gutter icons fill each line's height, so adjacent
  // lines of the same change form a continuous strip. The palette has light and dark variants, not a background.
  const blames = new Map();
  let blameMarks = null;
  const blamePalette = [
    ["#607d91", "#8ba8b9", "#1265a8", "#61b6f0"],
    ["#687b86", "#9babb5", "#477394", "#80b8d5"],
    ["#67758f", "#99a8c2", "#525fb1", "#a2adf5"],
    ["#687e80", "#9bb5b6", "#087c82", "#63c9c5"],
    ["#757a8c", "#b0b1c2", "#785aa6", "#c3a0ec"]
  ];
  const blameColour = (row, user) => {
    const identity = row.entry ? (row.request || row.version || "") + "|" + row.users.join("/") : "unreleased";
    let hash = 0;
    for (const char of identity) { hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0; }
    const age = Date.now() - new Date(row.time).getTime();
    const prominent = !row.entry || row.version === "active" || (user && row.users.some(name => name.toUpperCase() === user.toUpperCase()))
      || (Number.isFinite(age) && age >= 0 && age < 90 * 86400000);
    return (hash % blamePalette.length) * 2 + (prominent ? 1 : 0);
  };
  const drawBlame = () => {
    for (const editor of vscode.window.visibleTextEditors || []) {
      if (!blameMarks || editor.document.uri.scheme !== "vertex-sap") { continue; }
      const shown = blames.get(editor.document.uri.toString());
      for (const [index, decoration] of blameMarks.entries()) {
        editor.setDecorations(decoration, shown ? shown.marks[index] : []);
      }
    }
    const active = vscode.window.activeTextEditor;
    void vscode.commands.executeCommand("setContext", "vertex.blameShown", !!active && blames.has(active.document.uri.toString()));
  };
  const blameHover = (key, row, index) => {
    const hover = new vscode.MarkdownString("", true);
    if (!row.entry) { hover.appendText(require("./code-blame").label(row)); return hover; }
    const { date, time } = require("./code-blame").when(row.time);
    hover.appendText(row.users.map((user, at) => user + (row.names[at] ? " (" + row.names[at] + ")" : "")).join(" or ") + "\n" + date + " " + time + ", version " + row.version);
    if (row.request) { hover.appendText("\n" + row.request + (row.description ? " " + row.description : "")); }
    if (row.oldest) { hover.appendText("\nThe oldest version SAP keeps: the line may be older."); }
    if (row.before) {
      hover.isTrusted = { enabledCommands: ["vertex.blameCompare"] };
      hover.appendMarkdown("\n\n[Compare with the version before](command:vertex.blameCompare?" + encodeURIComponent(JSON.stringify([key, index])) + ")");
    }
    return hover;
  };
  const makeBlameMarks = (document, key, shown) => {
    const { label, when } = require("./code-blame");
    const marks = blameMarks.map(() => []);
    shown.rows.forEach((row, index) => {
      const end = document.lineAt(row.line).range.end;
      const hover = blameHover(key, row, index);
      const previous = shown.rows[index - 1];
      const first = !previous || previous.line + 1 !== row.line || previous.entry !== row.entry;
      const summary = !row.entry ? label(row) : [row.users.join(" / ") || "Unknown author", when(row.time).date].filter(Boolean).join(" · ");
      marks[blameColour(row, shown.entry.repo.system.user)].push({
        range: new vscode.Range(row.line, 0, row.line, end.character), hoverMessage: hover,
        renderOptions: { after: { contentText: shown.mode === "full" ? label(row) : first ? summary : "" } }
      });
    });
    shown.marks = marks;
  };
  command("vertex.blameMode", async () => {
    const editor = vscode.window.activeTextEditor, key = editor && editor.document.uri.toString();
    const shown = blames.get(key);
    if (!shown) { throw new Error("Run Blame Selection first."); }
    const picked = await vscode.window.showQuickPick([
      { label: "Summary", description: "Gutter markers and one label per block", mode: "summary" },
      { label: "Full", description: "Details beside every line", mode: "full" }
    ], { title: "Blame: summary / full", placeHolder: "Current: " + shown.mode });
    if (!picked || blames.get(key) !== shown) { return; }
    shown.mode = picked.mode;
    makeBlameMarks(editor.document, key, shown);
    drawBlame();
  });
  command("vertex.blameSelection", async () => {
    const editor = vscode.window.activeTextEditor, document = editor && editor.document;
    if (!document || document.uri.scheme !== "vertex-sap") { throw new Error("Open a SAP source tab first."); }
    const selection = editor.selection;
    if (!selection || selection.isEmpty) { throw new Error("Select the lines to blame first."); }
    const entry = await fileEntry(document.uri), key = document.uri.toString(), source = document.getText(), at = document.version;
    const from = selection.start.line;
    // A selection that ends at the start of a line does not hold that line.
    const to = selection.end.character === 0 && selection.end.line > from ? selection.end.line - 1 : selection.end.line;
    const { blame } = require("./code-blame");
    const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, cancellable: true,
      title: "Blame: " + entry.data.object_name }, async (progress, token) => {
      try {
        return await blame(entry.repo.api, entry.data, source, from, to, (index, count, open) => {
          if (token && token.isCancellationRequested) { throw Object.assign(new Error("Blame was stopped."), { stopped: true }); }
          progress.report({ message: "version " + index + " of " + count + ", " + open + " line(s) left" });
        });
      } catch (error) { if (error.stopped) { return null; } throw error; }
    });
    if (!result) { return; }
    if (document.version !== at) { throw new Error("The text changed while its versions were read. Run Blame again."); }
    if (!blameMarks) {
      const strip = colour => vscode.Uri.parse("data:image/svg+xml," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="100" preserveAspectRatio="none"><rect x="12" width="3" height="100" fill="' + colour + '"/></svg>'));
      blameMarks = blamePalette.flatMap(([light, dark, brightLight, brightDark]) => [[light, dark], [brightLight, brightDark]].map(([l, d]) =>
        vscode.window.createTextEditorDecorationType({ isWholeLine: true, gutterIconSize: "100% 100%",
          light: { gutterIconPath: strip(l) }, dark: { gutterIconPath: strip(d) },
          after: { margin: "0 0 0 3ch", color: new vscode.ThemeColor("editorCodeLens.foreground") } })));
      context.subscriptions.push(...blameMarks, vscode.window.onDidChangeVisibleTextEditors(drawBlame), vscode.window.onDidChangeActiveTextEditor(drawBlame),
        vscode.workspace.onDidChangeTextDocument(event => { if (event.contentChanges.length && blames.delete(event.document.uri.toString())) { drawBlame(); } }),
        vscode.workspace.onDidCloseTextDocument(closed => { blames.delete(closed.uri.toString()); }));
    }
    const shown = { ...result, entry, mode: "summary" };
    makeBlameMarks(document, key, shown);
    blames.set(key, shown);
    drawBlame();
    if (result.notice) { vscode.window.showInformationMessage("VERTEX: " + result.notice); }
  });
  // The versions of the source, or of the method at the cursor, as a stack of cards; Blame searches it in depth.
  command("vertex.versionStack", async () => {
    const editor = vscode.window.activeTextEditor, document = editor && editor.document;
    // A CDS view's tab is read only and already known; a SAP source tab is looked up by its address.
    const view = document && tabSource(document)?.entry, cds = view?.data.object_type === "DDLS" ? view : null;
    if (!cds && (!document || document.uri.scheme !== "vertex-sap")) { throw new Error("Open a SAP source tab first."); }
    const entry = cds || await fileEntry(document.uri), selection = editor.selection;
    const from = selection.start.line, to = selection.end.character === 0 && selection.end.line > from ? selection.end.line - 1 : selection.end.line;
    showVersions(entry, document.getText(), from, to, !selection.isEmpty);
  });
  // The page of versions of ENTRY's source, or of the method that holds the lines FROM to TO; MARKED follows those lines.
  function showVersions(entry, source, from, to, marked) {
    const stack = require("./version-stack");
    const panel = vscode.window.createWebviewPanel("vertex.versionStack", "Versions · " + entry.data.object_name, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    let data = null;
    panel.webview.onDidReceiveMessage(async message => {
      let answer = null;
      try {
        if (message.call === "ready") {
          data = await stack.read(entry.repo.api, entry.data, source, from, to, (done, count) => { void panel.webview.postMessage({ kind: "progress", text: "Reading version " + done + " of " + count + "…" }); });
          if (!marked) { data.picked = []; }
          answer = await stack.select(data, { identical: true, copies: true });
        } else if (message.call === "select") { answer = await stack.select(data, message); }
        else if (message.call === "compare") {
          const [older, newer] = await Promise.all([message.older, message.newer].map(id => {
            const version = data.list.find(one => one.id === id);
            return snapshot(version.lines.join("\n"), data.title + " " + id);
          }));
          await vscode.commands.executeCommand("vscode.diff", older.uri, newer.uri, data.title + ": " + message.older + " : " + message.newer, { preview: true, viewColumn: vscode.ViewColumn.Beside });
        }
        if (answer) { answer = { kind: "versions", title: data.title, notice: data.notice, ...answer }; }
      } catch (error) { answer = { kind: "error", text: String(error.message || error) }; }
      if (answer) { await panel.webview.postMessage(answer); }
    });
    panel.webview.html = require("./code-3d").html(require("crypto").randomBytes(18).toString("hex"), panel.webview.cspSource || "",
      name => panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, "resources", name)).toString(), "version-stack.html");
  }
  command("vertex.hideBlame", () => {
    const editor = vscode.window.activeTextEditor;
    if (editor) { blames.delete(editor.document.uri.toString()); }
    drawBlame();
  });
  command("vertex.blameCompare", async (key, index) => {
    const shown = blames.get(key), row = shown && shown.rows[index];
    if (!row || !row.before) { throw new Error("This blame is no longer shown. Run Blame again."); }
    const name = shown.entry.data.object_name, number = one => one.id === "00000" ? "active" : one.id;
    const [older, newer] = await Promise.all([row.before, row.entry || row.before].map(shown.sourceOf));
    const [before, after] = [await snapshot(older, name + " " + number(row.before)), await snapshot(newer, name + " " + row.version)];
    await vscode.commands.executeCommand("vscode.diff", before.uri, after.uri, name + ": " + number(row.before) + " : " + row.version, { preview: true });
  });
  // Where-used as VS Code's references: Shift+F12 peeks them, Shift+Alt+F12
  // lists them. SAP searches the saved source, so a tab with unsaved changes
  // is refused - the cursor would point at a different place than SAP's.
  // Each object found is read once to give its places a tab to open.
  // The SAP source behind a VERTEX tab, for where-used and documentation.
  function tabSource(document) {
    const entry = opened.get(document.uri.toString()) || readOnly.get(document.uri.toString());
    return entry && entry.repo ? { entry, url: entry.data.source_url || (entry.data.object_url + "/source/main") } : null;
  }
  async function referencesAt(document, at) {
    const source = tabSource(document), word = wordAt(document, at);
    if (!source || !word) { return []; }
    if (document.isDirty) { throw new Error("The tab has changes that are not in SAP. Save & Activate first: where-used searches the saved source."); }
    const places = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window,
      title: "Where-used: " + word.name }, () => source.entry.repo.api.whereUsed(source.url, at.line + 1, word.from));
    const locations = [], elsewhere = new Set(), tabs = new Map();
    for (const place of places) {
      const address = sourceAddress(place.uri);
      if (!address) { elsewhere.add(place.uri || place.object); continue; }
      const key = [address.object_type, address.object_name, address.include].join("|");
      if (!tabs.has(key)) { tabs.set(key, (await sourceDocument(source.entry.repo, address)).document.uri); }
      // A use SAP gives without a line is the object as a whole: its first line.
      const start = position(Math.max(0, place.line - 1), place.column);
      // SAP sends the line's text with each place: a line that does not
      // hold it is a wrong place, named rather than shown.
      const tab = (await vscode.workspace.openTextDocument(tabs.get(key))).getText().split(/\r?\n/)[start.line] || "";
      const flat = text => String(text).replace(/\s+/g, " ").trim().toUpperCase();
      if (place.content && !flat(tab).includes(flat(place.content))) {
        elsewhere.add(address.object_name + " line " + place.line + " (SAP: " + String(place.content).trim().slice(0, 60) + ")");
        continue;
      }
      const end = place.end_line ? position(place.end_line - 1, place.end_column) : start;
      locations.push(new vscode.Location(tabs.get(key), new vscode.Range(start, end)));
    }
    // A place VERTEX cannot open as a tab - a program include, a function
    // group's own include - is named, not dropped.
    if (elsewhere.size) {
      vscode.window.showWarningMessage("VERTEX: where-used of " + word.name + " also found " + elsewhere.size
        + " place(s) it cannot show - a source VERTEX does not open as a tab, or a line that does not hold SAP's text: "
        + [...elsewhere].join(", ").slice(0, 1500));
    }
    return locations;
  }
  if (vscode.languages && typeof vscode.languages.registerReferenceProvider === "function") {
    context.subscriptions.push(vscode.languages.registerReferenceProvider(
      navigationDocuments, {
        async provideReferences(document, at) {
          if (require("./local-analysis").isLocalAbap(document)) {
            return require("./local-navigation").locations(vscode, document, at, "references");
          }
          try { return await referencesAt(document, at); }
          catch (error) { vscode.window.showErrorMessage("VERTEX: where-used: " + String(error.message || error).slice(0, 3000)); throw error; }
        }
      }));
  }
  // Run Select: the SELECT at the cursor through ADT's data preview. The editor's text is parsed, saved or not; what the
  // program would supply is left out as select-query.js decides, and every condition left out is shown above the rows.
  // VALUES, where a caller holds a record of the run, fills the conditions that read a program value with what the run
  // had for them instead of leaving them out, and the rows page says which were filled and with what.
  command("vertex.runSelect", async (options = {}) => {
    if (options.sql !== undefined) {
      const text = require("./select-query").loggedSource(options.sql);
      const api = (await repository(options.system ? { name: options.system } : undefined)).api;
      const answer = await require("./select-query").run(api, text, text.indexOf("\n") + 1, options.values);
      if (answer.open) return options.system && pin ? pin(options.system, () => vscode.commands.executeCommand("vertex.tools", answer.open)) : vscode.commands.executeCommand("vertex.tools", answer.open);
      const panel = vscode.window.createWebviewPanel("vertex.runSelect", "Select · " + (options.title || "Session Logs"), vscode.ViewColumn.Beside, {});
      panel.webview.html = answer.html;
      return;
    }
    const editor = vscode.window.activeTextEditor, document = editor && editor.document, own = document && tabSource(document);
    const local = document?.uri?.scheme === "file" && /\.abap$/i.test(document.uri.fsPath || "");
    if (!own && !local) { throw new Error("Open a SAP or local ABAP source tab first."); }
    const api = own ? own.entry.repo.api : (await repository()).api;
    // Decided in select-query.run, which Eclipse runs too.
    const answer = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Run Select - data preview" },
      () => require("./select-query").run(api, document.getText(), document.offsetAt(editor.selection.start)));
    if (answer.open) { return vscode.commands.executeCommand("vertex.tools", answer.open); }
    const panel = vscode.window.createWebviewPanel("vertex.runSelect", "Select · line " + answer.line, vscode.ViewColumn.Beside, {});
    panel.webview.html = answer.html;
  });
  // Backward Usage Analysis: where the values of the routine at the cursor go in its callers, up through theirs. SAP's
  // where-used finds the calls in the saved sources; each customer object found is read as a tab, standard code is not.
  // VERTEX Smart Debugger's Where used names the value chosen in its Variables; from the editor it is the one under the cursor.
  command("vertex.backwardUsage", async (options = {}) => {
    const editor = vscode.window.activeTextEditor, document = editor && editor.document;
    const local = document && require("./local-analysis").isLocalAbap(document);
    const own = document && (local ? { entry: { data: require("./local-analysis").sourceObject(document) } } : tabSource(document));
    if (!own) { throw new Error("Open an ABAP source tab first."); }
    if (!local && document.isDirty) { throw new Error("The tab has changes that are not in SAP. Save & Activate first: where-used searches the saved source."); }
    const { variableAt, literalAt, customerObject } = require("./value-origin");
    const text = document.getText(), offset = document.offsetAt(editor.selection.active);
    const variable = options && options.variable ? String(options.variable).toUpperCase()
      : literalAt(text, offset) ? "" : (variableAt(text, offset) || "");
    // Every source is parsed by abaplint, as Forward Usage Analysis parses it: statements and tokens come from the parser.
    const parser = require("./value-origin-linter").createParser(), sources = new Map();
    const sourceOf = async (doc, data) => {
      const id = doc.uri.toString();
      if (!sources.has(id)) {
        sources.set(id, parser.parse({ id, name: data.object_name, text: doc.getText(), objectName: data.object_name,
          objectType: data.object_type, include: data.include || "main" }).then(parsed => parsed.source));
      }
      return sources.get(id);
    };
    try {
    const start = await sourceOf(document, own.entry.data), repo = own.entry.repo;
    const localWhereUsed = local && require("./local-analysis").whereUsed(vscode, document, sourceOf);
    // SAP's where-used at a name in a source, as places in sources VERTEX reads; what it cannot read or will not follow is named.
    const whereUsed = async (source, line, column) => {
      if (local) return localWhereUsed(source, line, column);
      const tab = tabSource(await vscode.workspace.openTextDocument(vscode.Uri.parse(source.id)));
      if (!tab) { throw new Error(source.objectName + " is not a SAP source tab: where-used cannot be asked there."); }
      const places = [], skipped = [];
      for (const place of await repo.api.whereUsed(tab.url, line, column)) {
        const address = sourceAddress(place.uri);
        if (!address) { skipped.push(String(place.object || place.uri)); continue; }
        if (!customerObject(address.object_name)) { if (!skipped.includes(address.object_name)) { skipped.push(address.object_name); } continue; }
        const entry = await sourceDocument(repo, address);
        places.push({ source: await sourceOf(entry.document, entry.data), line: place.line });
      }
      return { places, skipped };
    };
    const breakpoints = (vscode.debug.breakpoints || []).filter(point => point.enabled !== false && point.location && point.location.uri)
      .map(point => ({ source: point.location.uri.toString(), line: point.location.range.start.line + 1 }));
    const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Backward usage — where-used" },
      () => require("./backward-usage").analyze({ source: start, line: editor.selection.active.line + 1, variable }, {
        callers: routine => whereUsed(routine.source, routine.line, routine.column),
        uses: attribute => whereUsed(attribute.source, attribute.line, attribute.column),
        breakpointAt: (id, line) => breakpoints.some(point => point.source === id && point.line === line),
        ask: async points => {
          const stop = "Stop analysis", next = "Continue to next", ignore = "Ignore breakpoints";
          const answer = await vscode.window.showWarningMessage("VERTEX: breakpoint reached:\n" + points.map(point => point.location + ", line " + point.line).join("\n"),
            { modal: true }, stop, next, ignore);
          // Escape ends the analysis here as Stop does: what was found so far is shown.
          return !answer || answer === stop ? "stop" : answer === next ? "next" : "ignore";
        } }));
    const panel = vscode.window.createWebviewPanel("vertex.backwardUsage", "Backward usage", vscode.ViewColumn.Beside, { enableScripts: true });
    // The page Forward draws on, with its scripts and stylesheet: one window for both directions.
    const resource = (...parts) => panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, ...parts)).toString();
    panel.webview.html = require("./value-origin-view").html(require("./backward-usage").page(result), require("crypto").randomBytes(18).toString("hex"),
      resource("resources", "mermaid.min.js"), panel.webview.cspSource || "", resource("value-origin.css"),
      resource("resources", "vertex-flow.js"), resource("resources", "vertex-lens.js"));
    panel.webview.onDidReceiveMessage(async message => {
      // A node of the flow names its source as "origin:<source>|<OWNER->ROUTINE>"; a source here is a tab's address.
      if (!message) { return; }
      if (message.kind === "pageError") { vscode.window.showErrorMessage("VERTEX: the Backward usage page failed: " + message.message); return; }
      if (message.kind === "copyLog") {
        try { await vscode.env.clipboard.writeText(String(message.text || "")); await panel.webview.postMessage({ kind: "copyLogResult", ok: true }); }
        catch (error) { await panel.webview.postMessage({ kind: "copyLogResult", ok: false, error: error.message }); }
        return;
      }
      if (message.kind === "screen") { return; }
      const marked = /^origin:([^|]*)\|/.exec(message.source || "");
      const address = marked ? marked[1] : message.source;
      if (!address) { vscode.window.showErrorMessage("VERTEX: this node names no source to open (" + String(message.node || "?") + ")."); return; }
      const target = await vscode.workspace.openTextDocument(vscode.Uri.parse(address));
      const at = new vscode.Position(Math.max(0, Math.min(target.lineCount - 1, (message.line || 1) - 1)), 0);
      if (!message.openBeside) { navigation.push({ document: editor.document, at: editor.selection.active }); }
      await vscode.window.showTextDocument(target, { viewColumn: message.openBeside ? vscode.ViewColumn.Beside : editor.viewColumn,
        selection: new vscode.Range(at, at), preview: !message.openBeside });
    });
    } finally { await parser.close(); }
  });
  // Open as Stack: the code at the cursor as cards, browsed without a run. A name followed there leads where F12
  // leads; where-used is SAP's, or abaplint's over local files. Nothing is changed from it.
  command("vertex.open3d", async () => {
    const local = require("./local-analysis"), view = require("./code-3d");
    const editor = vscode.window.activeTextEditor, first = editor && editor.document;
    // A tab VS Code restored after a restart is known again by its address.
    if (first && first.uri.scheme === "vertex-sap") { await fileEntry(first.uri); }
    if (!first || !tabSource(first) && !local.isLocalAbap(first)) { throw new Error("Open an ABAP source tab first."); }
    const startLine = editor.selection.active.line + 1, column = editor.viewColumn;
    const documentOf = id => vscode.workspace.openTextDocument(vscode.Uri.parse(id));
    const describe = document => {
      const own = tabSource(document), data = own ? own.entry.data : local.sourceObject(document);
      if (!data) { throw new Error("VERTEX cannot tell which ABAP object " + document.uri.path + " holds."); }
      return { id: document.uri.toString(), name: data.object_name, type: data.object_type, local: !own };
    };
    const parser = require("./value-origin-linter").createParser();
    const session = view.session({
      describe, text: async id => (await documentOf(id)).getText(),
      definition: async (id, line, at) => {
        let found = null;
        await goToClassMethod({ document: await documentOf(id) }, position(line - 1, at), true, async (_, result) => { found = result; });
        return found && { document: found.document, line: found.target.range.start.line + 1 };
      },
      whereUsed: async (id, line, at) => {
        const document = await documentOf(id), own = tabSource(document);
        if (!own) {
          const found = await require("./local-navigation").locations(vscode, document, position(line - 1, at), "references"), places = [];
          for (const place of found) {
            const target = await vscode.workspace.openTextDocument(place.uri), at2 = place.range.start.line;
            places.push({ object: describe(target).name, line: at2 + 1, text: target.lineAt(at2).text.trim(), custom: true, load: async () => target });
          }
          return { places, skipped: [] };
        }
        if (document.isDirty) { throw new Error("The tab has changes that are not in SAP. Save & Activate first: where-used searches the saved source."); }
        const { customerObject } = require("./value-origin"), places = [], skipped = new Set();
        for (const place of await own.entry.repo.api.whereUsed(own.url, line, at)) {
          const include = /^\/sap\/bc\/adt\/programs\/includes\/([^/#]+)/.exec(String(place.uri || ""));
          const address = sourceAddress(place.uri) || (include && { object_type: "INCL", object_name: decodeURIComponent(include[1]).toUpperCase() });
          if (!address) { skipped.add(String(place.object || place.uri)); continue; }
          places.push({ object: address.object_name, line: Math.max(1, place.line), text: String(place.content || place.description || "").trim(),
            custom: customerObject(address.object_name), load: async () => (await sourceDocument(own.entry.repo, address)).document });
        }
        return { places, skipped: [...skipped] };
      },
      reveal: async (id, line, at) => {
        const target = await documentOf(id), start = position(Math.min(target.lineCount, line) - 1, at);
        await vscode.window.showTextDocument(target, { viewColumn: column, selection: new vscode.Range(start, start), preview: true });
      }
    }, source => parser.parse(source));
    const panel = vscode.window.createWebviewPanel("vertex.open3d", "Stack · " + describe(first).name, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    panel.onDidDispose(() => { void parser.close(); });
    panel.webview.onDidReceiveMessage(async message => {
      let answer;
      try {
        if (message.call === "versions") {
          const document = await documentOf(message.id), own = tabSource(document);
          if (!own) { throw new Error("This is a local file: SAP keeps no versions of it. Its history is in Git."); }
          showVersions(own.entry, document.getText(), message.line - 1, message.line - 1, false);
          answer = { kind: "said", text: "Versions opened in a tab of their own" };
        } else { answer = message.call === "ready" ? await session.arrive(first, startLine) : await session.answer(message); }
      }
      catch (error) { answer = { kind: "error", text: String(error.message || error) }; }
      if (answer) { await panel.webview.postMessage(answer); }
    });
    panel.webview.html = view.html(require("crypto").randomBytes(18).toString("hex"), panel.webview.cspSource || "",
      name => panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, "resources", name)).toString());
  });
  // ABAP keyword documentation in a panel beside the source. SAP's page is
  // shown without its scripts, in the theme's colours.
  let docPanel;
  command("vertex.abapDocumentation", async () => {
    const editor = vscode.window.activeTextEditor;
    const document = editor && editor.document, source = document && tabSource(document);
    if (!source) { throw new Error("Open a SAP source tab first."); }
    const at = editor.selection.active;
    const html = await source.entry.repo.api.documentation(source.url, document.getText(), at.line + 1, at.character);
    if (!docPanel) {
      docPanel = vscode.window.createWebviewPanel("vertexAbapDocumentation", "ABAP Documentation",
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: false });
      docPanel.onDidDispose(() => { docPanel = undefined; });
    }
    const body = String(html).replace(/<script\b[\s\S]*?<\/script>/gi, "");
    docPanel.webview.html = '<!DOCTYPE html><html><head><meta charset="utf-8">'
      + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\';">'
      + '<style>html,body,body *{background:var(--vscode-editor-background)!important;color:var(--vscode-editor-foreground)!important;'
      + 'border-color:var(--vscode-panel-border)!important}body{font-family:var(--vscode-font-family);padding:8px 16px}'
      + 'pre,code{font-family:var(--vscode-editor-font-family)}a{color:var(--vscode-textLink-foreground)!important}</style></head><body>'
      + body + '</body></html>';
    docPanel.reveal(vscode.ViewColumn.Beside, true);
  });
  command("vertex.saveAndActivate", async () => {
    const document = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document;
    if (!document || document.uri.scheme !== "vertex-sap") { throw new Error("Open a SAP source tab first."); }
    const entry = await fileEntry(document.uri);
    entry.document = document;
    if (document.isDirty) { await document.save(); }
    else {
      await saveSource(entry, document.getText());
      await rememberEditor(document.uri, entry);
    }
  });
  command("vertex.readClassInclude", async () => {
    const editor = vscode.window.activeTextEditor;
    const current = editor && opened.get(editor.document.uri.toString());
    if (!current || current.data.object_type !== "CLAS") { throw new Error("Open a class with VERTEX first."); }
    const include = await vscode.window.showQuickPick(current.data.includes, { title: "Class source include" });
    if (include) { await showSource(current.repo, { ...current.data, include }); }
  });
  command("vertex.createCode", async () => {
    const object_type = await vscode.window.showQuickPick(Object.keys(TYPES).filter(kind => kind !== "INTF" && kind !== "INCL"), { title: "Create SAP object draft" });
    if (!object_type) { return; }
    const object_name = await vscode.window.showInputBox({ title: "New SAP object name" });
    if (!object_name) { return; }
    const parent = await vscode.window.showInputBox({ title: object_type === "FUNC" ? "Existing function group" : "SAP package", value: object_type === "FUNC" ? "" : "$TMP" });
    if (!parent) { return; }
    const description = await vscode.window.showInputBox({ title: "Object description (up to 60 characters)" });
    if (!description) { return; }
    const upper = object_name.toUpperCase();
    const source = object_type === "PROG" ? `REPORT ${upper}.\n`
      : object_type === "FUNC" ? `FUNCTION ${upper}.\n\nENDFUNCTION.\n`
      : `CLASS ${upper} DEFINITION PUBLIC FINAL CREATE PUBLIC.\n  PUBLIC SECTION.\nENDCLASS.\n\nCLASS ${upper} IMPLEMENTATION.\nENDCLASS.\n`;
    const repo = await repository();
    const draft = await repo.api.execute("create_sap_object", { object_type, object_name,
      package: parent, function_group: parent, description, source });
    await showDraft(repo, draft);
  });
  async function selectDraft() {
    const current = vscode.window.activeTextEditor;
    const selected = current && [...drafts.values()].find(d => d.document.uri.toString() === current.document.uri.toString());
    if (selected) { return selected; }
    const picked = await vscode.window.showQuickPick([...drafts.values()].map(d => ({
      label: d.draft.object_name, description: d.repo.label, draft: d
    })), { title: "Select SAP code draft" });
    return picked && picked.draft;
  }
  command("vertex.applyCodeDraft", async () => {
    const selected = await selectDraft();
    if (!selected) { return; }
    const { repo, draft, document, before } = selected;
    if (document.isClosed) { throw new Error("Draft editor was closed. Read SAP and prepare a new draft."); }
    await vscode.commands.executeCommand("vscode.diff", before.uri, document.uri,
      `${repo.label}: ${draft.object_name} — review before applying`);
    const transport = await vscode.window.showInputBox({ title: "Transport request/task",
      prompt: "Leave blank for a local object or an existing SAP lock assignment", value: draft.transport || "" });
    if (transport === undefined) { return; }
    const source = document.getText(), version = document.version;
    const approved = await vscode.window.showWarningMessage(
      `Apply ${draft.operation} of ${draft.object_type} ${draft.object_name} to ${repo.label}?`,
      { modal: true, detail: "SAP will check syntax, save and activate. A failed creation may leave an inactive object to inspect." }, "Apply");
    if (approved !== "Apply") { return; }
    if (document.version !== version || document.isClosed) { throw new Error("Draft changed during confirmation. Review it again."); }
    const entry = [...opened.values()].find(entry => entry.repo === repo
      && entry.data.object_name === draft.object_name && entry.data.object_type === draft.object_type
      && (entry.data.include || "main") === (draft.include || "main")) || { repo, document };
    const result = await applySource(entry, draft.change_id, { source, transport: transport.trim().toUpperCase() });
    drafts.delete(draft.change_id);
    repo.api.discard(draft.change_id);
    vscode.window.showInformationMessage(`${draft.object_name} saved and activated in ${repo.label}.`);
    if (result.warning) { vscode.window.showWarningMessage(result.warning); }
  });
  command("vertex.discardCodeDraft", async () => {
    const selected = await selectDraft();
    if (selected) { selected.repo.api.discard(selected.draft.change_id); drafts.delete(selected.draft.change_id); }
  });
  context.subscriptions.push({ dispose() {
    for (const repo of repositories.values()) { void repo.client?.dispose().catch(() => {}); }
    repositories.clear(); texts.clear(); opened.clear(); drafts.clear();
  } });
  // Where reviews are kept: vertex.review.storage, and the folder of the files. A system without VERTEX's ABAP keeps
  // them in files whatever the setting says - the table can be read there, not written - and the answer says so.
  async function reviewIo(api) {
    const fs = require('fs'), path = require('path');
    const config = vscode.workspace.getConfiguration('vertex.review');
    const wanted = config.get('storage') || 'table';
    const canStore = await api.canStore();
    const mode = canStore ? wanted : 'file';
    const system = active().system || {};
    const systemName = String(system.name || system.url || 'system').replace(/[^\w.-]+/g, '_');
    const folder = (required = false) => {
      const setting = String(config.get('folder') || '').trim();
      const root = (vscode.workspace.workspaceFolders || [])[0];
      if (!setting && !required && !root) { return null; }
      if (!setting && required) {
        const message = 'Code reviews need a folder for file storage. Set vertex.review.folder to continue.';
        vscode.window.showErrorMessage(message, 'Open setting', 'Choose folder').then(action => {
          if (action === 'Open setting') { vscode.commands.executeCommand('workbench.action.openSettings', 'vertex.review.folder'); }
          if (action === 'Choose folder') { vscode.commands.executeCommand('vertex.review.chooseFolder'); }
        });
        throw new Error(message);
      }
      if (setting && path.isAbsolute(setting)) { return path.join(setting, systemName); }
      if (!root) {
        if (!required) { return null; }
        throw new Error('vertex.review.folder is relative, but no folder is open in VS Code. Set an absolute path or choose a folder.');
      }
      // Read the historical default location so reviews saved before the folder became required remain accessible.
      return path.join(root.uri.fsPath, setting || '.vertex/reviews', systemName);
    };
    const file = (trkorr, remote, required = false) => {
      const base = folder(required);
      return base && path.join(base, trkorr + (remote ? '__' + remote : '') + '.json');
    };
    // No folder set: a review that goes to files cannot be kept, and the page says so before a build.
    const hasFolder = Boolean(String(config.get('folder') || '').trim());
    return { mode, wanted, canStore, hasFolder,
      // The other configured systems, and one of them connected, for the comparison with it.
      otherSystems: () => pin && systems ? systems().map(s => s.name).filter(name => name !== system.name) : [],
      otherSystem: async name => {
        if (!systems().some(s => s.name === name)) { throw new Error(name + ' is not in vertex.systems.'); }
        return (await pin(name, () => repository())).api;
      },
      list: async () => {
        const base = folder();
        if (!base) { return []; }
        try { return (await fs.promises.readdir(base, { withFileTypes: true }))
          .filter(entry => entry.isFile() && entry.name.endsWith('.json') && !entry.name.includes('__'))
          .map(entry => entry.name.slice(0, -5)); }
        catch (error) { if (error.code === 'ENOENT') return []; throw error; }
      },
      where: (trkorr, remote) => file(trkorr, remote),
      read: async (trkorr, remote) => { const at = file(trkorr, remote); if (!at) { return null; } try { return await fs.promises.readFile(at, 'utf8'); } catch (error) { if (error.code === 'ENOENT') { return null; } throw error; } },
      write: async (trkorr, remote, text) => { const at = file(trkorr, remote, true); await fs.promises.mkdir(path.dirname(at), { recursive: true }); await fs.promises.writeFile(at, text, 'utf8'); return at; },
      // To the trash, so a file deleted by mistake can be taken back.
      remove: async (trkorr, remote) => vscode.workspace.fs.delete(vscode.Uri.file(file(trkorr, remote)), { useTrash: true }),
      confirmRemove: async (trkorr, copies) => {
        const day = stamp => { const d = String(stamp).split('.')[0]; return d.length < 14 ? 'at an unknown time'
          : `${d.slice(6, 8)}.${d.slice(4, 6)}.${d.slice(0, 4)} ${d.slice(8, 10)}:${d.slice(10, 12)}`; };
        const detail = copies.map(c => (c.from === 'table' ? `ZAVE_REVIEW in ${systemName}, shared with everyone on the system` : c.file)
          + `\nSaved ${day(c.saved_at)}${c.saved_by ? ' by ' + c.saved_by : ''}. Verdicts: ${c.verdicts}, comments: ${c.comments}.`
          + (c.from === 'table' ? ' This cannot be undone.' : ' The file goes to the trash.')).join('\n\n');
        return await vscode.window.showWarningMessage(`Delete the saved review of ${trkorr}?`, { modal: true, detail }, 'Delete') === 'Delete';
      } };
  }
  // Host/agent interface: create/modify only PREPARE and open a diff. Apply is UI-only.
  // The sources of a transpiler run of an SAP program: its active version and what it names (sap-transpile.js).
  async function transpileSourcesOf({ object_name, object_type }, progress, options = {}) {
    const repo = await repository(), read = repo.api.analysisReader(), query = (sql, rows) => repo.api.query(sql, rows);
    const cache = require('./sap-cache'), folder = cache.cacheFolder(repo.key, { object_name, object_type });
    const textsOf = async sources => {
      const texts = {};
      for (const source of sources.filter(source => source.type === 'PROG')) {
        try {
          const [selections, symbols] = await Promise.all([
            repo.api.textElements(source.name, 'selections'), repo.api.textElements(source.name, 'symbols')]);
          texts[source.name] = {
            selections: Object.fromEntries(selections.textElements.map(item => [item.id.toUpperCase(), item.text])),
            symbols: Object.fromEntries(symbols.textElements.map(item => [item.id.toUpperCase(), item.text]))
          };
        }
        catch (error) { texts[source.name] = { selections: {}, symbols: {}, error: error.message }; }
      }
      return texts;
    };
    // A build read for another entry is another set of objects: it is read again.
    const kept = options.recompile ? null : (k => k && (k.entryLine || 0) === (options.entryLine || 0) ? k : null)(cache.readKept(folder));
    if (kept) return { system: repo.label, sources: kept.sources, dictionary: kept.dictionary, texts: await textsOf(kept.sources),
      folder, fingerprint: kept.fingerprint, builtAt: kept.builtAt, cached: true };
    const first = await read({ object_name, object_type });
    const open = [...opened.values()].find(e => e.repo === repo && e.data.object_url === first.object_url
      && (e.data.include || 'main') === 'main' && e.document && !e.document.isClosed);
    if (open && (open.document.isDirty || revision(open.document.getText()) !== revision(first.source))) {
      throw new Error(first.object_name + ': save and activate the source first - the transpiler runs the active version.');
    }
    // A function module called brings its function group, read through ADT and TFDIR.
    const fugr = require('./sap-fugr');
    // Through SAP's ADT extension the group of a module and the modules of a group come from its tree, not from TFDIR.
    const groups = { of: module => repo.api.groupOf ? repo.api.groupOf(module) : fugr.groupOf(query, module),
      read: group => fugr.readFunctionGroup({ sourceAt: repo.api.sourceAt, query, modules: repo.api.groupModules }, group, progress) };
    // Through SAP's ADT extension standard SAP cannot be read, and only the system's own namespaces are customer code.
    const sources = await require('./sap-transpile').collect(read, { name: first.object_name, type: first.object_type },
      { progress, groups, entryLine: options.entryLine || 0, ...(repo.api.customerName ? { customer: repo.api.customerName } : {}) });
    // Type groups are source objects, not DD03L/DD04L entries. Keep their
    // definitions beside the run so a saved snapshot can execute offline.
    const pools = new Set();
    for (const source of sources) for (const match of source.text.matchAll(/^\s*TYPE-POOLS\s*:?[ \t]*([A-Z0-9_, \t]+)\./gmi))
      for (const name of match[1].split(",").map(value => value.trim().toUpperCase()).filter(Boolean)) pools.add(name);
    for (const name of pools) {
      progress(name);
      let text;
      try { text = await repo.api.sourceAt("/sap/bc/adt/ddic/typegroups/" + encodeURIComponent(name.toLowerCase()) + "/source/main"); }
      catch (error) { throw new Error("Type group " + name + " could not be read from SAP: " + error.message); }
      sources.push({ name, type: "TYPE", include: "main", text });
    }
    // The dictionary objects the sources use, beside open-abap-core's and the classes read.
    const ddic = require('./sap-ddic'), named = new Set();
    for (const source of sources) for (const name of ddic.dictionaryNames(source.text)) named.add(name);
    progress('dictionary');
    // Known without the dictionary: open-abap-core's, the objects read, and the types the sources declare themselves.
    const core = ddic.coreNames();
    const known = new Set([...core, ...sources.map(source => source.name), ...sources.flatMap(source => [...ddic.declaredTypes(source.text)])]);
    known.domains = core.domains;
    // The selection texts and text symbols of each program, for its selection screen - read at every run, as a text pool
    // changes without its source; why they could not be read, if so.
    const dictionary = await ddic.readDictionary(repo.api.dictionaryQuery || query, named, known);
    // The build is named by when it was read: a project written from another build is written again.
    const builtAt = new Date().toISOString();
    cache.keep(folder, { sources, dictionary, fingerprint: builtAt, builtAt, entryLine: options.entryLine || 0 });
    return { system: repo.label, sources, texts: await textsOf(sources), dictionary, folder, fingerprint: builtAt, builtAt, cached: false };
  }
  return {
    frontendRequest: async (resource, progress, cancelled) => require('./frontend-analysis').request((await repository()).api, resource, progress, cancelled),
    selectorQuery: async (sql, rows) => (await repository()).api.query(sql, rows),
    // SelecTor's table and join (the pivot not yet) answered over ADT's data preview; null for what is not theirs.
    tableRequest: async (resource, progress, cancelled) => { const api = (await repository()).api;
      return await require('./bsp-files').request(api, resource)
        ?? await require('./bsp-front').request(api, resource)
        ?? await require('./selector-table').request(api, resource) ?? await require('./selector-join').request(api, resource)
        ?? await require('./versions-front').request(api, resource, /\/vertex\/requests(?:\?|$)/.test(resource) ? await reviewIo(api) : undefined)
        ?? await require('./review-front').request(api, resource, progress, /\/vertex\/review\//.test(resource) ? await reviewIo(api) : undefined, cancelled); },
    // A reviewer's action or the save of a review built from ADT, answered on this side; null for any other write.
    tableWrite: async (resource, body, progress, cancelled) => { const api = (await repository()).api;
      return require('./review-front').write(api, resource, body, await reviewIo(api), progress, cancelled); },
    // The sources of a transpiler run of an SAP program: its active version and what it names. An open tab that is not
    // the active version stops it, as the run would not be of the code the reader sees.
    // As SAP runs a program's load, not its text, a run takes what the last build of this object read (sap-cache.js);
    // only Recompile (options.recompile), or no build yet, reads it from SAP again.
    transpileSources: (object, progress, options = {}) => transpileSourcesOf(object, progress, options),
    // The address of an object's VERTEX tab, open or not, as sourceDocument makes it; and that tab's document.
    sourceUri: async ({ object_name, object_type, include = 'main' }) => {
      const system = require('crypto').createHash('sha256').update((await repository()).key).digest('hex').slice(0, 16);
      return vscode.Uri.parse('vertex-sap:/' + system + '/' + object_type + '/' + pathName(object_name)
        + (include === 'main' ? '' : '.' + include) + '.abap').toString();
    },
    sourceOf: async args => (await sourceDocument(await repository(), args)).document,
    sourceAt: async url => (await repository()).api.sourceAt(url),
    schemas, onEvent: events.on, runUnitTests: unitTestsOf, runAtc: atcOf, attachDebugger, revealFrame, stoppedPlace: () => stoppedPlace, onStoppedPlace: changed => { placeChanged = changed; }, quietFollow, originPath, originSmdPath, forgetOrigin: () => { lastOriginGraph = null; }, openToolSource, originPoints, originOpen, originVariables, documentObject,
    editorContext() {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !editor.document) { return null; }
      const selection = editor.selection;
      const selected = selection && !selection.isEmpty && selection.start && selection.end
        ? editor.document.getText(selection).trim() : "";
      const selected_fragment = selected ? {
        text: selected.slice(0, 64000),
        path: editor.document.uri.scheme === "file" ? editor.document.uri.fsPath : editor.document.uri.toString(),
        language: editor.document.languageId || "",
        start_line: selection.start.line + 1,
        end_line: selection.end.line + 1
      } : null;
      const entry = opened.get(editor.document.uri.toString());
      // An ADT editor tab is owned by another extension, so it is not in
      // `opened`. Its complete source remains private to that editor; an
      // explicit selection is nevertheless exactly what the user asked chat
      // about and is safe, useful context to hand over.
      if (!entry) { return selected_fragment ? { selected_fragment } : null; }
      return { system: entry.repo.label, system_name: entry.repo.system.name, object_name: entry.data.object_name,
        object_type: entry.data.object_type, include: entry.data.include,
        base_revision: entry.data.revision, source: editor.document.getText(), selected_fragment };
    },
    get instructions() {
      const names = systems().map(s => s.name);
      const current = active();
      const own = pinned ? pinned() : "";
      return require("fs").readFileSync(require("path").join(__dirname, "prompts/tools/sap-code.md"), "utf8")
        + "\n\nConfigured SAP systems: " + (names.join(", ") || "none") + ". "
        + (own ? "This chat belongs to a VERTEX DevTools window on " + own + " and works with that system only."
               : "Active system: " + (current.error ? "none" : current.system.name) + ".");
    },
    /** A report or function group with everything it consists of, for the chat's answer to a read. */
    program: args => onSystem(args, async rest => loadProgram(await repository(), { ...rest, whole: true })),
    execute: (tool, args) => onSystem(args, rest => run(tool, rest)) };
  function loadProgram(repo, args) { return sapProgram.load(repo.api, (sql, rows) => repo.api.query(sql, rows), args); }
  async function onSystem(args, work) {
      const { system, ...rest } = args || {};
      if (!system) { return work(rest); }
      const wanted = String(system).trim();
      const names = systems().map(s => s.name);
      const found = names.find(n => n.toUpperCase() === wanted.toUpperCase());
      if (!found) { throw new Error("There is no SAP system " + wanted + ". Configured: " + names.join(", ") + "."); }
      // A Tools window's chat stays on the window's system.
      const own = pinned ? pinned() : "";
      if (own && own !== found) { throw new Error("This window works with " + own + " only; ask in the VERTEX panel's chat to reach " + found + "."); }
      return pin(found, () => work(rest));
  }
  async function run(tool, args) {
    const repo = await repository();
    if (tool === "sap_bsp_list") return require("./bsp-files").list(repo.api, args);
    if (tool === "sap_bsp_read") return require("./bsp-files").read(repo.api, args);
    if (tool === "sap_bsp_find_text") return require("./bsp-files").search(repo.api, args);
    if (tool === "sap_bsp_search") {
      const query = String(args.query || "").trim();
      const limit = args.limit === undefined ? 30 : args.limit;
      return require("./bsp-front").request(repo.api, "/sap/bc/adt/vertex/bsp-search?query="
        + encodeURIComponent(query) + "&limit=" + encodeURIComponent(limit));
    }
    if (tool === "read_sap_method") {
      return sapStructure.readMethod(await loadProgram(repo, { ...args, whole: args.callers === true }), args);
    }
    if (tool === "read_sap_object" && (args.object_type === "FUGR" || args.class_name != null || args.from_line != null)) {
      const { class_name, from_line, limit, callers, ...wanted } = args;
      if (from_line != null) {
        if (args.object_type === "FUGR") throw new Error("A function group has no lines of its own. Read an include of it with object_type INCL, a function module with FUNC.");
        return sapStructure.readLines(await repo.api.execute("read_sap_object", wanted), from_line, limit);
      }
      const program = await loadProgram(repo, { ...wanted, class_name, whole: callers === true || args.object_type === "FUGR" });
      return class_name != null ? sapStructure.readClass(program, class_name, callers === true) : sapStructure.showProgram(program);
    }
    if (tool === "modify_sap_object" && args.edits !== undefined) {
      if (args.source !== undefined) throw new Error("Send either edits or the whole source, not both.");
      const { edits, ...rest } = args;
      const data = await repo.api.execute("read_sap_object", { object_type: args.object_type, object_name: args.object_name, ...(args.include ? { include: args.include } : {}) });
      if (data.revision !== args.base_revision) throw new Error("Source changed in SAP. Read it again before preparing a change.");
      args = { ...rest, source: await sapStructure.applyEdits(data, edits) };
    }
    if (tool === "open_sap_object") { return showSource(repo, args); }
    if (tool === "review_sap_changes") { return reviewActive(); }
    if (tool === "run_abap_unit") { return unitTestsOf(args); }
    if (tool === "run_atc_check") { return atcOf(args); }
    if (tool === "publish_sap_service_binding") {
      const publish = args.action !== "unpublish", binding = String(args.binding || "").trim().toUpperCase();
      const verb = publish ? "Publish" : "Unpublish";
      const yes = await vscode.window.showWarningMessage(verb + " service binding " + binding + " in " + repo.label + "?",
        { modal: true, detail: publish ? "Its OData service becomes callable in this system." : "Its OData service stops being callable in this system." }, verb);
      if (yes !== verb) throw new Error("The user did not confirm; " + binding + " was not " + (publish ? "published." : "unpublished."));
      return repo.api.publishBinding(binding, publish);
    }
    if (tool === "run_sap_select") {
      const sql = String(args.sql || "").trim();
      if (!/^select\b/i.test(sql)) { throw new Error("run_sap_select runs one SELECT statement; got: " + sql.slice(0, 80)); }
      const rows = Math.min(1000, Math.max(1, Number(args.max_rows) || 100));
      const result = await repo.api.query(sql, rows);
      return { columns: result.columns.map(column => column.name), rows: result.values, row_count: result.values.length,
        ...(result.values.length >= rows ? { note: "Stopped at max_rows (" + rows + "); there may be more rows." } : {}) };
    }
    const result = await repo.api.execute(tool, args);
    // A change to an existing object goes into its tab, unsaved, like an edit
    // of the user's own; saving it - Save & Activate or Review & Activate - is
    // the user's step. A new object has no tab yet and stays a draft.
    if (result.change_id && result.operation === "modify") { return changeInTab(repo, result); }
    if (result.change_id) { await showDraft(repo, result); }
    return result;
  }
  async function changeInTab(repo, draft) {
    repo.api.discard(draft.change_id);
    const entry = await sourceDocument(repo, { object_type: draft.object_type,
      object_name: draft.object_name, include: draft.include });
    const document = entry.document;
    const flat = text => String(text).replace(/\r\n/g, "\n");
    // Unsaved edits in the tab that SAP does not have would be replaced by a
    // change written against the SAP source: refused rather than lost.
    if (flat(document.getText()) !== flat(draft.original_source)) {
      throw new Error("The tab of " + draft.object_name + " has changes that are not in SAP. The change was not applied: "
        + "save or undo them first, then ask again.");
    }
    const edit = new vscode.WorkspaceEdit();
    const lines = document.getText().split(/\r?\n/);
    edit.replace(document.uri, new vscode.Range(position(0, 0),
      position(lines.length - 1, lines[lines.length - 1].length)), draft.source);
    if (!await vscode.workspace.applyEdit(edit)) { throw new Error("VS Code did not apply the change to the tab of " + draft.object_name + "."); }
    await vscode.window.showTextDocument(document, { preview: false });
    return { changed_in_tab: true, object_name: draft.object_name, object_type: draft.object_type, include: draft.include,
      system: repo.label, note: "The change is in the editor tab and not saved to SAP. The user saves it with Save & Activate or Review & Activate, or undoes it." };
  }
}
module.exports = { register };
