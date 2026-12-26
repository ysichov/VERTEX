"use strict";
const fs = require("fs"), path = require("path"), motion = require("./motion"), logo = require("./vertex-logo");
// Object Navigator is VS Code's: the page and the reading of ADT's trees are this host's. First in the picker and what a package, request, class or interface opens on.
const objects = require("./resources/object-tools");
if (!objects.objects.some(o => o[0] === "BSP")) objects.objects.push(["BSP", "UI5 / BSP", []]);
const NAVIGATOR = ["navigator", "Object Navigator", ["CLAS", "INTF", "DEVC", "TR", "PROG", "INCL", "FUNC", "FUGR", "BSP"],
  "Object Navigator also browses UI5 BSP resources.", ["CLAS", "INTF", "DEVC", "TR", "PROG", "FUNC", "FUGR", "BSP"]];
require("./resources/object-tools").enable(...NAVIGATOR);
// Problems reads a local folder, which only this host opens.
const PROBLEMS = ["problems", "Problems", ["DEVC"], "Problems is the list of potential problems of a local ABAP folder opened in VERTEX DevTools; it is not available for a package of a SAP system."];
objects.enable(...PROBLEMS);
function html(pages, initial) {
  const read = name => fs.readFileSync(path.join(pages, name), "utf8");
  const bundle = {};
  // The magnifier every diagram has is one file; a page that draws diagrams marks where it goes.
  const lens = read("vertex-lens.js");
  // What the Tools pages share is one file too, put where a page marks it (as PageView does in Eclipse).
  const shared = read("vertex-page.js");
  // The waiting scenes are one file as well (the review build in Versions shows one).
  const scenes = read("vertex-task-visual.js");
  for (const name of ["chat", "metrics", "versions", "table", "navigator", "problems", "mcp"]) bundle[name] = read(name + ".html").replace("/*VERTEX_LENS*/", () => lens)
    .replace("/*VERTEX_PAGE*/", () => shared).replace("/*VERTEX_TASK_VISUAL*/", () => scenes)
    .replace("</head>", () => "<style>" + logo.fill(read("vertex-controls.css")) + "</style></head>");
  for (const name of Object.keys(bundle)) bundle[name] = motion.apply(bundle[name]);
  return motion.apply(read("tools.html"))
    .replace("</head>", () => "<style>" + logo.fill(read("vertex-controls.css")) + "</style></head>")
    .replace("/*INIT*/null/*INIT*/", () => JSON.stringify(initial || null).replace(/</g, "\\u003c"))
    .replace("/*OBJECT_MODEL*/", () => read("object-tools.js") + '\nVertexObjects.objects.push(["BSP", "UI5 / BSP", []]);\nVertexObjects.enable(...' + JSON.stringify(NAVIGATOR) + ");\nVertexObjects.enable(..." + JSON.stringify(PROBLEMS) + ");")
    .replace("/*TOOL_ROUTES*/", () => read("tool-routes.js"))
    .replace("/*BUNDLE*/{}", () => JSON.stringify(bundle).replace(/</g, "\\u003c"));
}
// The docked panel deliberately contains only the debugger page.  Its source
// stays in the normal VS Code editor next to it; unlike Tools it has no object
// picker, chat or duplicate source tab.
/* vertex.debug.view3d: the 3D view of Flow, and Constellations on the graphics card. A page built outside VS Code (a test) has no setting: off. */
function view3d(vscode) {
  if (!vscode) { try { vscode = require("vscode"); } catch (_) { return false; } }
  return vscode.workspace.getConfiguration("vertex").get("debug.view3d", false) === true;
}
function debugHtml(initial, generation) {
  const controls = logo.fill(fs.readFileSync(path.join(__dirname, "resources", "vertex-controls.css"), "utf8"));
  // Every message carries the number of the page that sent it. A request of the page before, still on its way when the
  // page was written again, reaches the host after the new page is up; answered by the time it arrived, its answer went
  // to the new page, stood in the place of that page's first answer, and every answer after it was one off.
  const bridge = `<script>
    const vscodeHost=acquireVsCodeApi(),generation=${Number(generation) || 0};let pending;
    window.vertexView3d=${view3d()};
    const host={postMessage:message=>vscodeHost.postMessage({...message,generation})};
    window.sdeTake=()=>{const value=pending;pending=null;return value;};
    window.sdeDebug=(command,args)=>host.postMessage({call:"debug",args:[command,JSON.stringify(args||{})]});
    window.sdeFolderClasses=names=>host.postMessage({call:"folderClasses",args:[names]});
    window.sdeSource=(name,type)=>host.postMessage({call:"source",args:[name,type]});
    window.sdeAsset=name=>host.postMessage({call:"asset",args:[name]});
    window.sdeReveal=frame=>host.postMessage({call:"reveal",args:[JSON.stringify(frame||{})]});
    window.sdeQuietDebugViews=on=>host.postMessage({call:"quietDebug",args:[!!on]});
    window.sdeBackward=point=>host.postMessage({call:"backward",args:[JSON.stringify(point||{})]});
    window.sdeDiag=request=>host.postMessage({call:"diag",args:[JSON.stringify(request||{})]});
    // The page is written again for every run; what is watched is kept outside it.
    window.vertexWatchState=value=>{const all=vscodeHost.getState()||{};if(value===undefined)return all.watch;vscodeHost.setState({...all,watch:value});};
    window.vertexDiagState=value=>{const all=vscodeHost.getState()||{};if(value===undefined)return all.diag;vscodeHost.setState({...all,diag:value});};
    window.sdeClear=()=>host.postMessage({call:"clear"});
    document.addEventListener("DOMContentLoaded",()=>{
      const program=document.getElementById("program");
      if(program)program.addEventListener("input",()=>host.postMessage({call:"debugProgram",program:program.value}));
      const back=document.getElementById("recordings-back");
      if(back)back.onclick=()=>host.postMessage({call:"backToRecordings"});
    });
    window.sdeOrigin=request=>host.postMessage({call:"origin",args:[JSON.stringify(request||{})]});
    window.sdeDebugContext=payload=>host.postMessage({call:"debugContext",args:[String(payload||"null")]});
    window.sdeSaveDebugRecord=record=>host.postMessage({call:"autoSaveDebugRecord",args:[typeof record==="string"?record:JSON.stringify(record)]});
    window.addEventListener("message",event=>{
      const logic=document.getElementById("logic-tools-frame");
      if(event.data.vertexLogicRequest&&logic&&event.source===logic.contentWindow){host.postMessage({call:"inlineLogic",payload:event.data.vertexLogicRequest});return;}
      if(event.data.type==="inlineLogicHtml"){if(typeof sdeLogicHtml==="function")sdeLogicHtml(event.data.payload);return;}
      if(event.data.type==="inlineLogicReply"){if(logic)logic.contentWindow.postMessage(event.data.payload,"*");return;}
      if(event.data.type==="result"){pending=event.data.payload;sdeReady();}
      if(event.data.type==="debug")sdeDebugEvent(event.data.payload);
      if(event.data.type==="historyStep"&&typeof sdeHistoryStep==="function")sdeHistoryStep(event.data.kind);
      if(event.data.type==="replayStep"&&typeof sdeReplayStep==="function")sdeReplayStep(event.data.step);
      if(event.data.type==="watch"&&typeof sdeWatch==="function")sdeWatch(event.data.name);
      if(event.data.type==="origin")sdeOriginReady(event.data.payload);
      if(event.data.type==="originProgress")sdeOriginProgress(event.data.payload);
      if(event.data.type==="cursor"&&typeof sdeCursor==="function")sdeCursor(event.data.payload);
      if(event.data.type==="runFailed"&&typeof sdeRunFailed==="function")sdeRunFailed(event.data.payload);
      if(event.data.type==="diag"&&typeof sdeDiagEvent==="function")sdeDiagEvent(event.data.payload);
    });
    document.addEventListener("DOMContentLoaded",()=>document.querySelectorAll(
      "#visual,#rec,#zonly,#fclasses,#fmethods,#initials,#globals,#locals,#params,#syst"
    ).forEach(button=>button.classList.add("vertex-toggle")));
  <\/script>`;
  return fs.readFileSync(path.join(__dirname, "pages", "visual-debug.html"), "utf8")
    .replace("</head>", "<style>" + controls + "</style></head>")
    .replace("/*INIT*/null/*INIT*/", () => JSON.stringify(initial || null).replace(/</g, "\\u003c"))
    .replace("/*SELECTION-SCREEN-UI*/", () => fs.readFileSync(path.join(__dirname, "pages", "selection-screen-ui.js"), "utf8"))
    // The extension's own icon, turning beside the progress of an analysis as it turns in the chat.
    .replace("/*VERTEX_LOGO*/", () => logo.dataUrl())
    .replace("<body>", initial?.recordingsReplay ? '<body class="vertex-recordings-replay">' : '<body class="vertex-docked-debug">')
    .replace('<header id="runsec">', () => '<header id="runsec">' + (initial?.recordingsReplay
      ? '<button id="recordings-back" title="Back to SAP &amp; Transpiler Logs" aria-label="Back to SAP &amp; Transpiler Logs">←</button>' : ''))
    .replace(/^[\s\S]*$/, page => motion.apply(page))
    .replace("<script>", bridge + "<script>");
}
function allowed(resource, body) {
  if (typeof resource !== "string" || /[\\#]/.test(resource) || /\.\.|%2e|%5c/i.test(resource)) return false;
  return body != null
    ? resource === "/sap/bc/adt/vertex/source-scan" || /^\/sap\/bc\/adt\/vertex\/review\/[^?]+(?:\?.*)?$/.test(resource)
    : /^\/sap\/bc\/adt\/vertex\/(about|requests|(?:table|join|metrics|flow|class|package|problems|navigator|versions|review)\/[^?]+)(?:\?.*)?$/.test(resource)
      // The object field's mask search: ADT's quick search, read only.
      || /^\/sap\/bc\/adt\/repository\/informationsystem\/search\?operation=quickSearch&maxResults=\d{1,3}&objectType=[A-Z]{4}%2F[A-Z]{1,2}&query=[A-Z0-9_%*+$]{1,80}$/.test(resource);
}
/* What the VERTEX Smart Debugger page may ask of the debugger - no more: it reads,
   sets breakpoints, steps and starts a run, as the debug_* tools do. */
async function debugCommand(dbg, command, a, fetchVertex) {
  switch (command) {
    case "picture": return dbg.picture();
    case "snapshot": return dbg.stopValues(a.kinds);
    case "source": return { url: a.url, source: await dbg.source(a.url) };
    case "set": {
      const bp = await dbg.setBreakpointAt({ url: a.url, line: a.line, condition: a.condition, mode: a.mode, take_over: a.take_over === true });
      return { id: bp.id };
    }
    case "watchpointAdd": return dbg.setWatchpoint(a.name, a.condition);
    case "watchpointRemove": await dbg.clearWatchpoint(a.id); return {};
    // A point by the object's name, for places the window did not read as a
    // source: the analysis names them that way.
    case "setAt": {
      const made = await dbg.setBreakpoint({ object_type: a.object_type, name: a.name, line: a.line });
      return { id: made.id };
    }
    case "runPoints": return dbg.setRunPoints(a.points || []);
    case "clear": await dbg.clearBreakpoints(a.id); return {};
    case "activate": await dbg.activateBreakpoints(a.id, a.active !== false); return {};
    case "step": return (await dbg.advance(a.kind, a.quick === true, a.read, a.scopes)) || {};
    case "vars": return { variables: await dbg.variables(a.names) };
    case "frame": await dbg.frame(a.n); return {};
    case "scopes": return dbg.scopes(a.sy !== false);
    case "children": return { id: a.id, children: await dbg.children(a.id) };
    case "rows": return dbg.tableRows(a.id, a.from, a.to);
    case "value": return dbg.read(a.name, 1, 5);
    case "run": return { url: await dbg.run(a.program, a.test) };
    case "opendump": return { url: await dbg.openDump() };
    case "dumppage": return dbg.dumpPage(String(a.id || ""));
    case "checkdumps": return dbg.checkDumps();
    case "stop": await dbg.stop(); return {};
    case "detach": await dbg.detach(); return {};
    case "terminate": await dbg.terminate(); return {};
  }
  throw new Error("VERTEX Smart Debugger has no command " + command + ".");
}
function open(vscode, context, deps, initial) {
  let local = initial?.localSession;
  // The window keeps the system that was active when it opened: another one
  // chosen later is for the windows opened after. The tab names it.
  const opened = local ? null : deps.active();
  const system = local ? "" : opened.error ? "" : opened.system.name;
  // And its client, when the system lists more than one: the tab names it, and a client picked later is for new windows.
  const client = local || opened.error || !opened.system.clients ? "" : opened.system.client;
  const pin = work => local ? work() : deps.pin ? deps.pin(system, work, client) : work();
  const named = system ? "VERTEX " + system + (client ? " " + client : "") : "VERTEX DevTools";
  const panel = deps.panel || vscode.window.createWebviewPanel("vertex.tools", initial?.boundObject ? initial.name + " · VERTEX DevTools" : named, // Run Select opens SelecTor beside the code it came from.
    initial?.boundObject || initial?.selectorPlan ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
  let ask;
  const legacyChat = () => ask || (ask = deps.chat());
  const bridge = `<script>
    const host = ${deps.panel ? '({postMessage:message=>parent.postMessage({vertexLogicRequest:message},"*")})' : 'acquireVsCodeApi()'}; let pending;
    (${require("./review-jev").bridge.toString()})(host);
    // The embedded chat may offer the direct Anthropic provider in VS Code.
    // Eclipse hosts the same HTML but deliberately does not define this flag.
    window.sdeAnthropicApi=()=>true;
    window.sdeFrontendAnalysis=()=>true;
    window.sdeSidebarChat=()=>true;
    ${require("./ai-availability").pageScript()}
    document.head.insertAdjacentHTML("beforeend","<style>${require("./ai-availability").PAGE_CSS}</style>");
    window.sdeReviewAsk=json=>host.postMessage({call:"reviewAsk",args:[json]});
    window.sdeSidebarSelection=(question,fragment,view)=>host.postMessage({call:"reviewSelection",args:[question,fragment,view]});
    window.sdeCancelWorkspace=lane=>host.postMessage({call:"cancelWorkspace",args:[lane||"main"]});
    window.sdeLocalFolder=clear=>host.postMessage({call:"localFolder",args:[clear===true]});
    window.sdeLocalGitHistory=folder=>host.postMessage({call:"localGitHistory",args:[String(folder||"")]});
    // The MCP servers this host runs: their tools for the pickers, and one run of one tool. Eclipse defines neither.
    window.sdeMcpServers=()=>host.postMessage({call:"mcpServers"});
    window.sdeMcpRun=(id,server,tool,args)=>host.postMessage({call:"mcpRun",args:[String(id),String(server),String(tool),String(args||"{}")]});
    window.sdeTake=()=>{const r=pending;pending=null;return r;};
    // The clipboard is the host's: a webview's own may be refused. Copy under a chat answer and the review's prompts.
    window.sdeCopyText=text=>{host.postMessage({call:"copyText",args:[String(text||"")]});return "";};
    window.sdePromptFile=(kind,operation,content,id)=>host.postMessage({call:"promptFile",args:[kind,operation,content,id]});
    for(const call of ["workspace","asset","models","ask","browse","openToolSource","vertexContext","aiProvider","aiModel","aiConfig"]){
      window["sde"+call[0].toUpperCase()+call.slice(1)]=(...args)=>{
        if(call==="vertexContext")try{
          const state=JSON.parse(args[0]||"{}"),object=state.workspace;
          if(object&&object.name&&object.type){
            const value=JSON.stringify({webviewSection:"vertex-object",object_name:object.name,object_type:object.type});
            document.body.setAttribute("data-vscode-context",value);
            document.querySelectorAll("iframe").forEach(frame=>{try{frame.contentDocument.body.setAttribute("data-vscode-context",value);}catch(error){}});
          }
        }catch(error){}
        host.postMessage({call,args});
      };
    }
    window.addEventListener("message",e=>{
      if(e.data.type==="result"){if(e.data.lane&&typeof sdeResult==="function")sdeResult(e.data.lane,e.data.payload);else{pending=e.data.payload;sdeReady();}}
      if(e.data.type==="codeCursor"&&typeof sdeCodeCursor==="function")sdeCodeCursor(e.data.payload);
      if(e.data.type==="progress"&&typeof sdeWorkspaceProgress==="function")sdeWorkspaceProgress(e.data.path,e.data.payload);
      if(e.data.type==="assistant")sdeAssistant(e.data.payload);
      if(e.data.type==="promptFile"&&typeof sdePromptFileReady==="function")sdePromptFileReady(e.data.payload);
      if(e.data.type==="localFolder"&&typeof sdeLocalFolderReady==="function")sdeLocalFolderReady(e.data.payload);
      if(e.data.type==="mcpServers"&&typeof sdeMcpServersReady==="function")sdeMcpServersReady(e.data.payload);
      if(e.data.type==="mcpRun"&&typeof sdeMcpRunReady==="function")sdeMcpRunReady(e.data.payload);
    });
  <\/script>`;
  require("./review-jev").bind(vscode,panel,message=>message.context);
  panel.webview.html = html(deps.pages, local ? { ...initial, localSession: undefined, local: true } : initial).replace("<script>", bridge + "<script>");
  require("./ai-availability").attach(panel);
  // The chat here offers what the VERTEX panel does: its provider, the models
  // Config models switched on, and the chosen one - one setting for both.
  let chatWho = "";
  const postModels = async () => {
    let answer;
    try {
      const list = await legacyChat().listModels();
      answer = { call: "models", assistant: chatWho, models: list.models,
                 shared: { provider: legacyChat().state().provider, providers: legacyChat().state().providers, model: list.model } };
    } catch (e) { answer = { call: "models", assistant: chatWho, error: e.message }; }
    await panel.webview.postMessage({ type: "assistant", payload: JSON.stringify(answer) });
  };
  const changes = vscode.workspace.onDidChangeConfiguration(event => {
    if (chatWho && event.affectsConfiguration("vertex.ai")) { void postModels(); }
  });
  // What the assistant is told about the open Tools window ends with the window: a closed class is not in the context.
  let cursorTimer,scrollTimer,sourceNavigationUntil=0;
  /* VS Code repeats these events with nothing moved - on a change of focus, among others -, and each would take the lead
     from the diagram for the code. Only a real move counts; the place is remembered in the quiet time too, so the line a
     click in the diagram opened is not taken for a move afterwards. */
  let lastSelection='',lastRange='';
  /* The editor the window was opened from, whatever shows it: a source of SAP's own ADT extension (abap:) is no VERTEX tab,
     yet its cursor is this window's object, and a line a click opens is opened there. */
  const sourceUri=initial?.boundObject&&initial.sourceUri||'';
  const objectOf=document=>(local?local.documentObject(document):deps.documentObject(document))
    ||(sourceUri&&document.uri.toString()===sourceUri?{object_name:initial.name,object_type:initial.type}:null);
  const cursorChanges=initial?.boundObject&&vscode.window.onDidChangeTextEditorSelection?vscode.window.onDidChangeTextEditorSelection(event=>{
    clearTimeout(cursorTimer);
    const at=event.textEditor.document.uri.toString()+'|'+event.selections.map(s=>s.start.line+':'+s.start.character+'-'+s.end.line+':'+s.end.character).join(',');
    if(at===lastSelection)return;
    lastSelection=at;
    if(Date.now()<sourceNavigationUntil)return;
    cursorTimer=setTimeout(()=>{
      if(Date.now()<sourceNavigationUntil)return;
      const object=objectOf(event.textEditor.document),selection=event.selections[0];
      if(object&&selection)void panel.webview.postMessage({type:'codeCursor',payload:{name:object.object_name,type:object.object_type,line:selection.start.line+1,endLine:selection.end.line+1}});
    },80);
  }):null;
  const scrollChanges=initial?.boundObject&&vscode.window.onDidChangeTextEditorVisibleRanges?vscode.window.onDidChangeTextEditorVisibleRanges(event=>{
    clearTimeout(scrollTimer);
    const at=event.textEditor.document.uri.toString()+'|'+event.visibleRanges.map(r=>r.start.line+'-'+r.end.line).join(',');
    if(at===lastRange)return;
    lastRange=at;
    if(Date.now()<sourceNavigationUntil)return;
    scrollTimer=setTimeout(()=>{
      if(Date.now()<sourceNavigationUntil)return;
      const object=objectOf(event.textEditor.document),ranges=event.visibleRanges;
      if(!object||!ranges.length)return;
      const range=ranges[0],line=range.start.line+Math.floor((range.end.line-range.start.line)/3)+1;
      void panel.webview.postMessage({type:'codeCursor',payload:{name:object.object_name,type:object.object_type,line,endLine:line,scrollOnly:true}});
    },100);
  }):null;
  let reported = false;
  // One analysis job per lane of the window (tools.html): a cancel names its lane.
  const analysisJobs = new Map();
  const viewStateChanges = panel.onDidChangeViewState && panel.onDidChangeViewState(event => {
    if (event.webviewPanel.active && reported) deps.setContext(panel, undefined);
  });
  panel.onDidDispose(() => { analysisJobs.forEach(job=>{job.cancelled=true;});clearTimeout(cursorTimer);clearTimeout(scrollTimer);if(viewStateChanges)viewStateChanges.dispose();if(scrollChanges)scrollChanges.dispose();if(cursorChanges)cursorChanges.dispose();changes.dispose(); if (reported) { deps.setContext(panel, null); } });
  panel.webview.onDidReceiveMessage(message => pin(async () => {
    const args = message.args || [];
    try {
      if(message.call === "localFolder") {
        if(args[0]===true) { local=null;panel.title=named; return; }
        const path=require('path');
        const active=vscode.window.activeTextEditor?.document?.uri;
        const defaultUri=active?.scheme==='file'?vscode.Uri.file(path.dirname(active.fsPath)):vscode.workspace.workspaceFolders?.[0]?.uri;
        const picked=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,
          openLabel:'Analyze ABAP folder',defaultUri});
        if(!picked?.length){await panel.webview.postMessage({type:'localFolder',payload:null});return;}
        local=await require('./local-analysis').createPackage(vscode,picked[0]);
        panel.title=local.object.object_name+' · VERTEX DevTools';
        await panel.webview.postMessage({type:'localFolder',payload:{name:local.object.object_name,type:'DEVC',action:'uml',folder:picked[0].fsPath}});
        return;
      }
      // Git History of the chosen folder: its commits as a table in a window of its own.
      if(message.call === "localGitHistory") {
        try { await require('./git-history').open(vscode,args[0]); }
        catch(error) { vscode.window.showErrorMessage('VERTEX Git History: '+error.message); }
        return;
      }
      if(message.call==="debug"&&args[0]==="logicTools"){
        const selected=JSON.parse(String(args[1]||"{}"));
        await vscode.commands.executeCommand("vertex.tools",{...selected,action:"scheme",boundObject:true});
        await panel.webview.postMessage({type:"result",payload:"{}"});return;
      }
      if(message.call === "copyText") { await vscode.env.clipboard.writeText(String(args[0] || "")); return; }
      // Every configured MCP server with the tools kept from its last start - what the Tools window's pickers list.
      if(message.call === "mcpServers") {
        let payload;
        try { payload = { servers: deps.mcp.overview().filter(s => s.on).map(s => ({ name: s.name, description: s.description, version: s.version,
          toolsets: (s.toolsets || []).map(t => ({ name: t.name, tools: t.tools })),
          tools: (s.tools || []).filter(t => t.on).map(t => ({ name: t.name, description: t.about || t.description || "", inputSchema: t.inputSchema || null, toolsets: t.toolsets || [] })) })) }; }
        catch(error) { payload = { error: String(error && error.message || error) }; }
        await panel.webview.postMessage({type:"mcpServers",payload:JSON.stringify(payload)});return;
      }
      // One run of one tool, asked for by the form in the MCP page. The server's own answer travels untouched.
      if(message.call === "mcpRun") {
        const id = String(args[0] || "");
        let payload;
        try { payload = { id, result: await deps.mcp.runTool(args[1], args[2], JSON.parse(String(args[3] || "{}"))) }; }
        catch(error) { payload = { id, error: String(error && error.message || error) }; }
        await panel.webview.postMessage({type:"mcpRun",payload:JSON.stringify(payload)});return;
      }
      if(message.call === "promptFile") {
        const id=Number(args[3])||0;
        let answer;
        try {
          if (args[1] === "export") {
            const name = path.basename(String(args[0])).replace(/[^a-z0-9_.-]/gi, "_");
            const uri = await vscode.window.showSaveDialog({title:"Save AI prompt", filters:{"Text":["txt"]},
              defaultUri:vscode.Uri.file(path.join(require("os").homedir(), name))});
            if (uri) await vscode.workspace.fs.writeFile(uri, Buffer.from(String(args[2] || ""), "utf8"));
            answer = uri ? {id, path:uri.fsPath} : {id, cancelled:true};
          } else {
            answer={id,...await require("./prompt-files").promptFile(String(args[0]||""),String(args[1]||""),args[2])};
          }
        }
        catch(error) { answer={id,error:String(error&&error.message||error)}; }
        await panel.webview.postMessage({type:"promptFile",payload:JSON.stringify(answer)});return;
      }
      if(message.call === "openToolSource") {
        sourceNavigationUntil=Date.now()+700;
        // Nothing waits for an answer to a click, so a failure is said here, not posted to a page that drops it.
        const asked=JSON.parse(String(args[0]||"{}")),open=local ? local.openSource : deps.openToolSource;
        // A line of the window's own object, opened from a source VERTEX does not hold (SAP's extension): that editor.
        if(sourceUri&&!local&&!/^vertex-/.test(vscode.Uri.parse(sourceUri).scheme)&&Number.isInteger(asked.line)&&!asked.method&&!asked.classInclude
            &&String(asked.name).toUpperCase()===String(initial.name).toUpperCase()){
          const document=await vscode.workspace.openTextDocument(vscode.Uri.parse(sourceUri));
          const shown=(vscode.window.visibleTextEditors||[]).find(editor=>editor.document===document);
          const editor=await vscode.window.showTextDocument(document,{viewColumn:shown?shown.viewColumn:vscode.ViewColumn.One,preserveFocus:asked.preserveFocus===true,preview:false});
          const at=new vscode.Position(Math.max(0,Math.min(document.lineCount-1,asked.line-1)),0);
          editor.selection=new vscode.Selection(at,at);
          editor.revealRange(new vscode.Range(at,at),vscode.TextEditorRevealType.InCenterIfOutsideViewport);
          sourceNavigationUntil=Date.now()+700;
          return;
        }
        // The editor scrolls and moves its cursor while the line opens, and a SAP source can take long to open: the
        // quiet time counts from when it is open, so those moves are not taken for the reader's.
        try { await open(asked); sourceNavigationUntil=Date.now()+700; }
        catch(error) {
          // An include that is not there opens where it is named, and says so.
          if(asked.declaredIn&&/not found/i.test(error.message)){
            await open({...asked.declaredIn,beside:asked.beside,preserveFocus:asked.preserveFocus});
            vscode.window.showWarningMessage("VERTEX: "+asked.name+" does not exist; its INCLUDE in "+asked.declaredIn.name+" is shown.");
          } else vscode.window.showErrorMessage("VERTEX: cannot open the source: "+error.message);
        }
        return;
      }
      if(message.call === "browse") {
        if(/^https?:\/\//i.test(String(args[0]))) await vscode.env.openExternal(vscode.Uri.parse(args[0]));
        return;
      }
      if(message.call === "origin") {
        const asked=JSON.parse(String(args[0]||"{}"));
        if(asked.recordFormula){await panel.webview.postMessage({type:"result",payload:JSON.stringify(require("./record-formula").build(asked.recordFormula))});return;}
        if(local)throw new Error("Value origin for local files is not yet available in this window.");
        // The same analysis the editor command runs, asked for by object and
        // variable: the window needs the places a value can be changed.
        const payload=JSON.stringify(await deps.originPoints(JSON.parse(String(args[0]||"{}"))));
        await panel.webview.postMessage({type:"result",payload}); return;
      }
      if(message.call === "vertexContext") {
        // tools.html sends the state as JSON text (Eclipse's bridge takes
        // strings only); an object is accepted as well.
        let state=args[0];
        if(typeof state==="string"){try{state=JSON.parse(state);}catch(e){state=null;}}
        if(!state||typeof state!=="object")state={};
        if(initial?.boundObject&&state.workspace?.name)panel.title=state.workspace.name+" · VERTEX DevTools";
        reported=true;
        deps.setContext(panel, {system,workspace:state.workspace||initial||null,vertex_view:state.vertex_view||null,
          selected_fragment:state.selected_fragment||null,review_source:state.review_source||null});
        return;
      }
      if(message.call === "reviewAsk") {
        const selection=JSON.parse(String(args[0]||"{}"));
        if(!Array.isArray(selection.blocks))throw new Error("Review context has no blocks.");
        await vscode.commands.executeCommand("vertex.askReviewBlock",{...selection,system});return;
      }
      if(message.call === "reviewSelection") {
        const fragment=args[1]||{},view=args[2]||{};
        await vscode.commands.executeCommand("vertex.askReviewBlock",{system,request:view.name||"",object:view.review_object||view.part||view.name||"Selection",
          object_key:view.review_object||view.part||view.name||"",scope:"selection",question:String(args[0]||""),all:true,total:1,
          blocks:[{block:1,line:fragment.start_line||0,before:[],after:String(fragment.text||"").split("\n"),context_before:[],context_after:[]}]});return;
      }
      if(message.call === "models") { chatWho=String(args[0]||""); await postModels(); return; }
      if(message.call === "aiProvider") { await legacyChat().setProvider(args[0]); await postModels(); return; }
      if(message.call === "aiModel") { await legacyChat().setModel(args[0]); return; }
      if(message.call === "aiConfig") { legacyChat().configModels(); return; }
      if(message.call === "ask") {
        // The provider and model are the VERTEX panel's, shared by every window.
        let state = { ...JSON.parse(args[3]||"{}"), system };
        if (deps.enrichContext) state = await deps.enrichContext(state);
        const result = await legacyChat()(args[2], {model:args[1],state});
        await panel.webview.postMessage({type:"assistant",payload:JSON.stringify({call:"ask",
          plan:{answer:result.answer+(result.navigationError?"\\n\\nVERTEX could not open the object: "+result.navigationError:""),navigation:result.navigation||null},model:result.model,usage:result.usage,
          direct:result.direct,choices:result.choices||[]})}); return;
      }
      let payload;
      if(message.call === "cancelWorkspace") {const job=analysisJobs.get(String(args[0]||"main"));if(job)job.cancelled=true;return;}
      if(message.call === "asset") payload=deps.asset(args[0]);
      else if(message.call === "workspace" && args[0] === "project") {
        if(local)payload="Local ABAP";
        else {const selected=deps.active();payload=selected.error?"ERROR:"+selected.error:selected.system.name;}
      } else if(message.call === "workspace" && allowed(args[0],args[1])) {
        const job={cancelled:false},laneName=String(args[2]||"main");analysisJobs.set(laneName,job);
        const resource=String(args[0]);
        const supported=/^\/sap\/bc\/adt\/vertex\/(metrics|class|package|flow|problems)\//.test(resource);
        payload=local ? resource==="/sap/bc/adt/vertex/about" ? JSON.stringify({user:"Local ABAP",backends:[],services:["metrics","class","package","flow","problems"].map(name=>({name,active:"X",backend:"Local source + abaplint"}))}) : !supported||args[1]!=null ? "ERROR:This analysis requires a SAP system." : JSON.stringify(await local.request(resource,text=>{
          if(!job.cancelled)void panel.webview.postMessage({type:"progress",path:args[0],payload:text});
        },()=>job.cancelled)) : await deps.fetch(context,args[0],args[1]==null?undefined:String(args[1]),text=>{
          if(!job.cancelled)void panel.webview.postMessage({type:"progress",path:args[0],payload:text});
        },()=>job.cancelled);
        if(analysisJobs.get(laneName)===job)analysisJobs.delete(laneName);
      } else throw new Error("Unsupported VERTEX request.");
      await panel.webview.postMessage({type:"result",payload,lane:message.call==="workspace"&&args[2]?String(args[2]):undefined});
    } catch(error) {
      if(message.call==='localFolder'){
        await panel.webview.postMessage({type:'localFolder',payload:{error:error.message}});return;
      }
      const ai=message.call==="ask"||message.call==="models";
      await panel.webview.postMessage({type:ai?"assistant":"result",payload:ai?
        JSON.stringify({call:message.call,assistant:args[0],error:error.message}):"ERROR:"+error.message,
        // A failed request answers in its own lane, or that lane would wait for ever and another take its answer.
        lane:!ai&&message.call==="workspace"&&args&&args[2]?String(args[2]):undefined});
    }
  }), undefined, context.subscriptions);
  return panel;
}
function recordedClasses(record) {
  const classes = new Set();
  const add = frame => {
    if (frame?.program) classes.add(frame.program.replace(/=+CP$/i, "").toUpperCase());
  };
  for (const frame of record?.stackFrames || []) add(frame);
  for (const step of record?.timeline || []) for (const frame of step.stack || []) add(frame);
  return classes;
}

// Only read requested ABAP class files inside the trusted working folder.
async function folderClasses(vscode, names) {
  if (!vscode.workspace.isTrusted || !Array.isArray(names) || !names.length) return {};
  const roots = new Set([require("./chat").workingFolder(vscode)]);
  for (const folder of vscode.workspace.workspaceFolders || [])
    if (folder.uri.scheme === "file") roots.add(folder.uri.fsPath);
  const wanted = new Set(names.map(name => String(name).toUpperCase()));
  const result = {};
  for (const root of roots) {
    if (!root || !wanted.size) continue;
    const files = await vscode.workspace.findFiles(new vscode.RelativePattern(root, "**/*.clas.abap"), "**/node_modules/**");
    for (const uri of files) {
      const name = path.basename(uri.fsPath).replace(/\.clas\.abap$/i,"").replace(/#/g,"/").toUpperCase();
      if (!wanted.has(name)) continue;
      try {
        const rel = path.relative(await fs.promises.realpath(root), await fs.promises.realpath(uri.fsPath));
        if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
        result[name] = await fs.promises.readFile(uri.fsPath,"utf8");
        wanted.delete(name);
      } catch { /* Fall back to the connected system. */ }
    }
  }
  return result;
}
module.exports={recordedClasses,folderClasses,open,html,debugHtml,view3d,allowed,debugCommand};
