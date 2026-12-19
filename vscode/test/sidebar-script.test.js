"use strict";
function pageSources() {
  return ["sidebar-page.js", "sidebar-style.js", "sidebar-script.js"].map(file =>
    require("node:fs").readFileSync(require("node:path").join(__dirname, "..", file), "utf8")).join("\n");
}
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

test("empty MCP choices hide only the picker and its buttons when SAP is on", () => {
  const script = require("../sidebar-page").html("picker");
  const elements = {};
  const getElementById = id => elements[id] ||= { classList: { toggle() {} }, replaceChildren() {}, prepend() {} };
  const state = { servers: [], selected: "VERTEX", withoutSap: { servers: [], selected: "" } };
  const sandbox = { document: { getElementById }, Option: function() {}, mcpState: state, contextMode: "folder" };
  vm.runInNewContext(script.slice(script.indexOf("function drawMcp()"), script.indexOf("function applyContextMode(")), sandbox);
  sandbox.drawMcp();
  assert.equal(elements["sap-context-controls"].hidden, true);
  sandbox.contextMode = "sap";
  sandbox.drawMcp();
  assert.equal(elements["sap-context-controls"].hidden, false);
  const ids = ["mcp-select", "mcp-settings", "mcp-servers"];
  for (const id of ids) assert.equal(elements[id].hidden, true);
  state.servers = ["VERTEX", "VERTEX Orchestrator"];
  sandbox.drawMcp();
  for (const id of ids) assert.equal(elements[id].hidden, false);
});

test("current topic refresh finishes with empty history and follows dependencies", () => {
  const folder = path.join(__dirname, "..");
  const sandbox = { module: { exports: {} }, require, __dirname: folder };
  sandbox.module.exports.render = require('../sidebar-page').html;
  const script = sandbox.module.exports.render("topics").match(/<script nonce="topics">([\s\S]*?)<\/script>/)[1];
  const refresh = script.slice(script.indexOf("function refreshTopicView()"), script.indexOf("document.getElementById('topic-view-select').onchange"));
  const messages = { children: [] };
  const control = {};
  const select = { replaceChildren() {}, appendChild() {} };
  const nodes = { messages, "topic-view": control, "topic-view-select": select };
  const context = vm.createContext({
    document: { getElementById: id => nodes[id], createElement: () => ({}) },
    topicViewMode: "current",
    topicCatalog: [],
  });
  vm.runInContext(refresh + "\nrefreshTopicView();", context, { timeout: 500 });
  assert.equal(control.hidden, true);

  const message = id => ({ dataset: { topicId: id }, classList: { contains: name => name === "you" }, textContent: id });
  messages.children = ["", "topic_1", "topic_2", "topic_3"].map(message);
  vm.runInContext("refreshTopicView();", context, { timeout: 500 });
  assert.deepEqual(messages.children.map(item => item.hidden), [true, true, true, false]);

  context.topicCatalog = [
    { id: "topic_1", label: "Unrelated" },
    { id: "topic_2", label: "Dependency", dependencies: ["topic_3"] },
    { id: "topic_3", label: "Current", dependencies: ["topic_2"] },
  ];
  vm.runInContext("refreshTopicView();", context, { timeout: 500 });
  assert.deepEqual(messages.children.map(item => item.hidden), [true, true, false, false]);

  context.topicViewMode = "unassigned";
  vm.runInContext("refreshTopicView();", context, { timeout: 500 });
  assert.deepEqual(messages.children.map(item => item.hidden), [false, true, true, true]);
});

test("topic progress reveals a hidden in-flight exchange in the selected topic", () => {
  const markup = require("../sidebar-page").html("topic-progress");
  const refresh = markup.slice(markup.indexOf("function refreshTopicView()"), markup.indexOf("function selectedContextTopic()"));
  const beforeProgress = markup.slice(markup.indexOf("window.addEventListener('message',e=>{const d=e.data||{};if(d.historyContinued)"), markup.indexOf("function setTopic("));
  const progress = markup.slice(markup.indexOf("      if(update.topic){"), markup.indexOf("      // The text first, the waiting scene right under it."));
  const message = (kind, topicId) => ({
    dataset: { topicId }, classList: { contains: name => name === kind }, textContent: kind
  });
  const existing = message("you", "topic_0001");
  const question = message("you");
  const item = message("vertex");
  item.previousElementSibling = question;
  const nodes = {
    messages: { children: [existing, question, item] },
    "topic-view": {},
    "topic-view-select": { replaceChildren() {}, appendChild() {} }
  };
  const context = vm.createContext({
    document: { getElementById: id => nodes[id], createElement: () => ({}) },
    window: { addEventListener(_name, listener) { context.onMessage = listener; } },
    queueMicrotask: callback => callback(),
    topicViewMode: "topic_0001", explicitTopicSelection: true,
    topicCatalog: [{ id: "topic_0001", label: "First" }],
    setTopic(node, topic) { node.dataset.topicId = topic.id; },
    item, update: { topic: { id: "topic_0001", label: "First" } }
  });
  vm.runInContext(refresh + beforeProgress + "\nrefreshTopicView();", context);
  assert.equal(question.hidden, true);
  assert.equal(item.hidden, true);
  context.onMessage({ data: { progress: context.update } });
  vm.runInContext(progress, context);
  assert.equal(question.hidden, false);
  assert.equal(item.hidden, false);
  assert.equal(nodes["topic-view-select"].value, "topic_0001");

  context.update.topic = { id: "topic_0002", label: "Second" };
  context.onMessage({ data: { progress: context.update } });
  vm.runInContext(progress, context);
  assert.equal(question.hidden, false);
  assert.equal(item.hidden, false);
  assert.equal(existing.hidden, true);
  assert.equal(nodes["topic-view-select"].value, "current");
});

test("Edit scene changes to AI reasoning when the tool returns", () => {
  const folder = path.join(__dirname, "..");
  const sandbox = { module: { exports: {} }, require, __dirname: folder };
  sandbox.module.exports.renderForTest = require('../sidebar-page').html;
  const markup = sandbox.module.exports.renderForTest("test-nonce");
  const script = markup.slice(markup.indexOf('<script nonce="test-nonce">') + '<script nonce="test-nonce">'.length, markup.indexOf("</script>"));
  const source = script.slice(script.indexOf("function paintTaskScene("), script.indexOf("let orchestratorSelected="));
  const context = { taskVisuals: {}, window: {} };
  vm.runInNewContext(source + "\nthis.paint = paintTaskScene;", context);
  const item = { dataset: { taskKind: "edit", taskSubject: "file.js" }, querySelector: () => null, setAttribute() {} };
  context.paint(item, {thinking:"Streaming reasoning"});
  assert.equal(item.dataset.taskKind,"edit");
  context.paint(item, { kind: null });
  assert.equal(item.dataset.taskKind, "thinking");
  assert.equal(Object.hasOwn(item.dataset, "taskSubject"), false);
  assert.match(markup, /\.vertex\.task\[data-task-kind\]::before\{display:none\}/);
});

test('chat sends while the model picker is still loading', () => {
  const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const script=sandbox.module.exports.render('loading-send-test').match(/<script nonce="loading-send-test">([\s\S]*?)<\/script>/)[1];
  const nodes=new Map(),posted=[];
  const make=()=>({value:'',hidden:true,disabled:false,children:[],handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},appendChild(child){this.children.push(child);}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
  get('model-select').value='';get('model-select').disabled=true;get('review-chip').hidden=true;get('prompt').value='Find ZCL_EXAMPLE';
  const context={document:{body:{classList:{toggle(){},remove(){},add(){}}},getElementById:get,createElement:make,querySelector:()=>null},api:{postMessage:m=>posted.push(m)},requestContextEdits:{agent:"Edited agent text"},requestContextChecks:[{dataset:{requestContext:"logs"},checked:false}],modelCatalog:[],images:[],chatRunning:false,historyOpening:false,progressItems:new Map(),addTaskFlow(){},refreshTopicView(){},setChatRunning(value){context.chatRunning=value;},drawImages(){},fitPrompt(){}};
  const start=script.indexOf("document.getElementById('system-select').addEventListener('change'");
  vm.runInNewContext(script.slice(start,script.indexOf('// Screenshots pasted',start)),context);
  get('chat').handlers.submit({preventDefault(){}});
  assert.equal(posted[0].requestContext.logs,false);assert.equal(posted[0].requestContextEdits.agent,'Edited agent text');assert.equal(posted[0].action,'chat');assert.equal(posted[0].text,'Find ZCL_EXAMPLE');assert.equal(context.chatRunning,true);
});

test('Enter sends successive chat requests and clears the prompt', () => {
  const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const script=sandbox.module.exports.render('send-test').match(/<script nonce="send-test">([\s\S]*?)<\/script>/)[1];
  const nodes=new Map(),posted=[];
  const make=()=>({value:'',hidden:true,children:[],handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},appendChild(child){this.children.push(child);}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
  get('chat').requestSubmit=()=>get('chat').handlers.submit({preventDefault(){}});
  get('model-select').value='';get('model-select').disabled=true;
  const context={document:{body:{classList:{toggle(){},remove(){}}},getElementById:get,createElement:make,querySelector:()=>null},api:{postMessage:m=>posted.push(m)},requestContextEdits:{},requestContextChecks:[{dataset:{requestContext:"logs"},checked:false}],modelCatalog:[],images:[],chatRunning:false,historyOpening:false,progressItems:new Map(),addTaskFlow(){},refreshTopicView(){},setChatRunning(value){context.chatRunning=value;},drawImages(){},fitPrompt(){}};
  const start=script.indexOf("document.getElementById('system-select').addEventListener('change'");
  vm.runInNewContext(script.slice(start,script.indexOf('// Screenshots pasted',start)),context);
  const keyStart=script.indexOf("document.getElementById('prompt').addEventListener('keydown'");
  vm.runInNewContext(script.slice(keyStart,script.indexOf('let lastCopy',keyStart)),context);
  for(const text of ['first question','second question']) {
    context.chatRunning=false;get('prompt').value=text;
    get('prompt').handlers.keydown({key:'Enter',preventDefault(){}});
    assert.equal(posted.at(-1).action,'chat');assert.equal(posted.at(-1).text,text);
    assert.equal(get('prompt').value,'');assert.equal(context.chatRunning,true);
  }
  assert.equal(posted[1].requestId,posted[0].requestId+1);
  assert.equal(context.progressItems.size,2);
});

test('sending a screenshot during processing forwards it and clears attachments', () => {
  const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const script=sandbox.module.exports.render('addition-test').match(/<script nonce="addition-test">([\s\S]*?)<\/script>/)[1];
  const nodes=new Map(),posted=[];
  const get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',addEventListener(name,fn){this[name]=fn;}});return nodes.get(id);};
  const context={document:{getElementById:get},api:{postMessage:m=>posted.push(m)},chatRunning:true,historyOpening:false,
    images:[{media_type:'image/png',data:'SCREENSHOT'}],drawImages(){},fitPrompt(){}};
  const start=script.lastIndexOf("document.getElementById('chat').addEventListener('submit'");
  vm.runInNewContext(script.slice(start,script.indexOf('\n});',start)+4),context);
  get('chat').submit({preventDefault(){}});
  assert.equal(posted[0].action,'interjectChat');assert.equal(posted[0].images[0].data,'SCREENSHOT');
  assert.equal(context.images.length,0);assert.equal(get('prompt').value,'');
  assert.match(script,/if\(!update\.auxiliary\)setChatRunning/);
  assert.match(script,/requestScreenshots\.set\(update\.id,update\.images\)/);
});

test('early AI magic click opens the live flow when the session becomes available', async () => {
  const source=fs.readFileSync(path.join(__dirname,'../sidebar.js'),'utf8');
  const start=source.indexOf('        if (message.action === "showCurrentLog") {');
  const handler=source.slice(start,source.indexOf('        if (message.action === "openLogConversation")',start));
  const progressStart=source.indexOf('              onProgress: update => {',start);
  const progress=source.slice(progressStart,source.indexOf('\n              } });',progressStart)+16).replace(/^\s*onProgress: /,'');
  const commands=[],pendingChat={kind:'chat',cancelled:false},context={pendingChat,pending:pendingChat,message:{action:'showCurrentLog'},
    vscode:{commands:{executeCommand:async (...args)=>commands.push(args)}},view:{webview:{postMessage:async()=>true}},requestId:1,taskKind:'thinking'};
  vm.createContext(context);await vm.runInContext('(async()=>{'+handler+'})()',context);
  assert.equal(pendingChat.openLogWhenReady,true);assert.equal(commands.length,0);
  const onProgress=vm.runInContext('('+progress+')',context);
  onProgress({logSessionId:'session',logConversationId:'conversation'});
  assert.equal(commands.length,1);assert.equal(commands[0][1].sessionId,'session');assert.equal(commands[0][1].live,true);
  onProgress({logSessionId:'session',logConversationId:'conversation'});assert.equal(commands.length,1);
  await vm.runInContext('(async()=>{'+handler+'})()',context);
  assert.equal(commands.length,2);assert.equal(commands[1][1].sessionId,'session');
});

test('progress animation opens live Flow by click and keyboard', () => {
  const folder=path.join(__dirname,'..'), sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const markup=sandbox.module.exports.render('scene-test');
  const script=markup.match(/<script nonce="scene-test">([\s\S]*?)<\/script>/)[1];
  assert.match(script, /scene\.addEventListener\('click',openCurrentFlow\)/);
  assert.match(script, /scene\.addEventListener\('keydown'/);
  assert.match(script, /scene\.setAttribute\('aria-label','Open live Flow'\)/);
});

test('AI magic stays available before the log session is ready', () => {
  const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const script=sandbox.module.exports.render('magic-test').match(/<script nonce="magic-test">([\s\S]*?)<\/script>/)[1];
  const nodes=new Map(), get=id=>{if(!nodes.has(id))nodes.set(id,{dataset:{},setAttribute(){},addEventListener(){}});return nodes.get(id);};
  const context={document:{getElementById:get},renderHistory(){get('new-conversation').disabled=false;}};
  const start=script.indexOf('let chatRunning = false');
  vm.runInNewContext(script.slice(start,script.indexOf("stopChat.addEventListener",start))+'\nthis.setRunning=setChatRunning;',context);
  context.setRunning(true);assert.equal(get('new-conversation').hidden,true);
  context.setRunning(false);assert.equal(get('new-conversation').hidden,false);
});

test('Stop stays at the left of the action row and retains its running state and action', () => {
  const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const markup=sandbox.module.exports.render('stop-test');
  assert.match(markup, /<div class="chat-actions"><span id="topic-picker-label"[\s\S]*?id="chat-stop"[\s\S]*?id="new-conversation"/);
  assert.equal((markup.match(/id="chat-stop"/g)||[]).length,1);
  const script=markup.match(/<script nonce="stop-test">([\s\S]*?)<\/script>/)[1];
  const nodes=new Map(),posted=[];
  const get=id=>{if(!nodes.has(id))nodes.set(id,{dataset:{},setAttribute(){},addEventListener(name,fn){this[name]=fn;}});return nodes.get(id);};
  const context={document:{getElementById:get},api:{postMessage:message=>posted.push(message)},renderHistory(){}};
  const start=script.indexOf('let chatRunning = false');
  const end=script.indexOf('\n',script.indexOf("stopChat.addEventListener",start));
  vm.runInNewContext(script.slice(start,end)+'\nthis.setRunning=setChatRunning;',context);
  const stop=get('chat-stop');context.setRunning(true);assert.equal(stop.hidden,false);assert.equal(stop.disabled,false);
  stop.click();assert.equal(stop.disabled,true);assert.equal(posted[0].action,'stopChat');
  context.setRunning(false);assert.equal(stop.hidden,true);
});

test("sidebar HTML contains an executable chat script", () => {
  const folder = path.join(__dirname, "..");
  const source = pageSources();
  const sandbox = { module: { exports: {} }, require, __dirname: folder };
  sandbox.module.exports.renderForTest = require('../sidebar-page').html;
  const html = sandbox.module.exports.renderForTest("test-nonce");
  const script = html.slice(html.indexOf('<script nonce="test-nonce">') + '<script nonce="test-nonce">'.length, html.indexOf("</script>"));
  assert.doesNotThrow(() => new vm.Script(script));
  assert.match(script, /requestSubmit\(\)/);
  assert.doesNotMatch(html,/id="web-search"|id="web-search-option"/);
  assert.match(html,/id="context-mode"/);
  assert.match(script, /action: 'ready'/);
  assert.match(html, /id="model-status" role="status"/);
  assert.match(html, /class="model-picker"><select id="model-select"[\s\S]*?id="model-details-button"[\s\S]*?>\$<\/button><\/span>/);
  assert.match(html, /<dialog id="model-details-dialog"[\s\S]*?<div id="model-capabilities"><\/div>/);
  assert.match(script, /getElementById\('model-details-dialog'\)\.showModal\(\)/);

  // The AI and SAP logs are the view's title actions, not buttons in the panel; the folder shares the SAP system line.
  assert.doesNotMatch(html, /data-action="(logs|executionLogs)"/);
  assert.match(html, /<span id="folder-line" hidden>/);
  const title = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).contributes.menus["view/title"]
    .filter(item => item.when === "view == vertex.launcher").map(item => item.command);
  // Just before the settings gear, the last of the title actions.
  assert.deepEqual(title.slice(-3), ["vertex.showLogs", "vertex.openSapDebugRuns", "vertex.openSettings"]);
  assert.match(script, /status\.textContent = data\.error/);
  assert.doesNotMatch(html, /system-snc/);
});

test("conversation history searches saved chats and continues the selected conversation", () => {
  const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.renderForTest = require('../sidebar-page').html;
  const html=sandbox.module.exports.renderForTest('test');
  const script=html.slice(html.indexOf('<script nonce="test">')+21,html.indexOf('</script>'));
  const nodes=new Map(),events=[],posted=[];
  const make=()=>({value:'',children:[],append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);},replaceChildren(){this.children=[];}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
  const context={document:{getElementById:get,createElement:make},window:{addEventListener:(_,fn)=>events.push(fn)},api:{postMessage:m=>posted.push(m)},chatRunning:false};
  vm.runInNewContext(script.slice(script.indexOf('let historyItems='),script.indexOf("document.querySelectorAll('[data-context]')")),context);
  get('conversation-history').open=true;get('conversation-history').ontoggle();
  assert.equal(posted.pop().action,'conversationHistory');
  const receive=events[0];
  receive({data:{conversationHistory:{items:[{id:'a',title:'Translator',lastQuestion:'last screenshot',providers:'claude',count:3,time:1},{id:'b',title:'Other chat',lastQuestion:'hello',providers:'codex',count:1,time:2}]}}});
  assert.equal(get('history-list').children.length,2);
  get('history-search').value='screenshot';get('history-search').oninput();
  assert.equal(get('history-list').children.length,1);
  get('history-list').children[0].onclick();
  assert.equal(posted.at(-1).action,'continueHistory');assert.equal(posted.at(-1).id,'a');
  receive({data:{historyContinued:true}});
  assert.equal(get('conversation-history').open,false);
});

test("run and saved SAP-session citations link only when their session is known", () => {
  const folder = path.join(__dirname, "..");
  const source = pageSources();
  const sandbox = { module: { exports: {} }, require, __dirname: folder };
  sandbox.module.exports.renderForTest = require('../sidebar-page').html;
  const html = sandbox.module.exports.renderForTest("test-nonce");
  const script = html.slice(html.indexOf('<script nonce="test-nonce">') + '<script nonce="test-nonce">'.length, html.indexOf("</script>"));
  const pick = name => script.slice(script.indexOf("function " + name + "("), script.indexOf("\n}\n", script.indexOf("function " + name + "(")) + 2);
  const node = tag => ({ tag, children: [], dataset: {}, appendChild(child) { this.children.push(child); },
    replaceWith(other) { this.replaced = other; }, addEventListener(_, f) { this.click = f; } });
  const posted = [], parent = node("p");
  const context = { document: { createElement: node, createTextNode: text => ({ text }) }, api: { postMessage: m => posted.push(m) } };
  vm.runInNewContext(pick("inline") + pick("runLinks"), context);
  const bold = node("p");
  context.inline("**`anthropic.test.js`**: see *`ZDEMO` too*", bold);
  const strong = bold.children.find(child => child.tag === "strong");
  assert.equal(strong.children[0].tag, "code", "bold text holds the code, not literal backticks");
  assert.equal(strong.children[0].textContent, "anthropic.test.js");
  assert.equal(bold.children.find(child => child.tag === "em").children[0].tag, "code");
  context.inline("both read 4712 [run d6c436b8 step 13], [session a1b2c3d4 step 4] and [session 99999999 step 2]", parent);
  const cites = parent.children.filter(child => child.className === "run-cite");
  assert.deepEqual(cites.map(c => [c.dataset.kind, c.dataset.run, c.dataset.step]),
    [["run", "d6c436b8", "13"], ["session", "a1b2c3d4", "4"], ["session", "99999999", "2"]]);
  context.runLinks({ querySelectorAll: () => cites }, [
    { kind: "transpiler", session_id: "d6c436b8-0000-4000-8000-000000000000", run_id: "d6c436b8-0000-4000-8000-000000000000", number: 2 },
    { kind: "sap", session_id: "a1b2c3d4-0000-4000-8000-000000000000" }
  ]);
  assert.ok(cites[0].replaced && cites[1].replaced && !cites[2].replaced);
  assert.equal(cites[0].replaced.textContent, "run 2, step 13");
  cites[0].replaced.click({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ action: "openRun", run_id: "d6c436b8-0000-4000-8000-000000000000", step: 13 }]);
  cites[1].replaced.click({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(posted[1])), { action: "openSession", session_id: "a1b2c3d4-0000-4000-8000-000000000000", step: 4 });
});

test("a conversation restored from history links its cited sessions", async () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "sidebar.js"), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf('"vertex.continueConversation", async found => {') + '"vertex.continueConversation", '.length;
  const handler = source.slice(start, source.indexOf("\n  }));", start) + 4);
  const known = [{ kind: "sap", session_id: "6db9a788-0000-4000-8000-000000000000" }], posted = [];
  const context = { pendingChat: null, continuing: false, reviewSurface: null, reviewAsk: null, ready: true, contextPanel: null,
    require: () => ({ reset() {} }), closeReview: async () => {}, showReview: async () => {},
    ask: { confirmDiscardChanges: async () => true, restoreConversation: turns => turns.length, topics: () => [] },
    currentView: { show() {}, webview: { postMessage: async message => posted.push(message) } },
    vscode: { commands: { executeCommand: async name => name === "vertex.knownEvidenceSessions" ? known : undefined } } };
  await vm.runInNewContext("(" + handler + ")", context)({ turns: [{ question: "Find the bug", answer: "VAT first [session 6db9a788 step 114]" }] });
  const answer = posted.find(message => String(message.chat).startsWith("VERTEX: "));
  assert.deepEqual(answer.runs, known);
  const script = pageSources(), chat = script.slice(script.indexOf("if (event.data && event.data.chat)"));
  assert.match(chat, /runLinks\(item, event\.data\.runs \|\| \[\]\)/);
});

test("direct search answer links both the program and its package", () => {
  const folder = path.join(__dirname, "..");
  const source = pageSources();
  const sandbox = { module: { exports: {} }, require, __dirname: folder };
  sandbox.module.exports.renderForTest = require('../sidebar-page').html;
  const html = sandbox.module.exports.renderForTest("test-nonce");
  const script = html.slice(html.indexOf('<script nonce="test-nonce">') + '<script nonce="test-nonce">'.length, html.indexOf("</script>"));
  const start = script.indexOf("function links("), end = script.indexOf("\n}", start) + 2;
  const posted = [];
  const context = { document: { createElement: () => ({ appendChild() {}, addEventListener(_, callback) { this.click = callback; } }) },
    api: { postMessage: message => posted.push(message) } };
  vm.runInNewContext(script.slice(start, end), context);
  const names = ["ZVERTEX_DEBUG_LAB", "Z_RIG"].map(textContent => ({ textContent,
    closest: () => null, cloneNode: () => ({}), replaceWith(link) { this.link = link; } }));
  context.links({ querySelectorAll: () => names }, [
    { object_type: "PROG", object_name: "ZVERTEX_DEBUG_LAB" },
    { object_type: "DEVC", object_name: "Z_RIG" }
  ]);
  names.forEach(name => name.link.click({ preventDefault() {} }));
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [
    { action: "openObject", object_type: "PROG", object_name: "ZVERTEX_DEBUG_LAB" },
    { action: "openObject", object_type: "DEVC", object_name: "Z_RIG" }
  ]);
});

test("sidebar selection uses the VS Code clipboard for macOS Copy", () => {
  const source = pageSources();
  const sent = [], handlers = {};
  const context = vm.createContext({ api: { postMessage: value => sent.push(value) }, window: { getSelection: () => "Selected answer" },
    document: { activeElement: null, addEventListener: (name, fn) => { handlers[name] = fn; } } });
  vm.runInContext(source.slice(source.indexOf("let lastCopy = null;"), source.indexOf("const progressItems")), context);
  let prevented = false;
  handlers.keydown({ key: "c", metaKey: true, preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.ok(prevented);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].action, "copyAnswer");
  assert.equal(sent[0].text, "Selected answer");
});

test("task logo turns, and is hidden only without motion unless vertex.animations is on",()=>{
 const source=pageSources();
 assert.match(source,/#messages \.vertex\.task\.working::before \{ animation: vertex-task-turn 6s linear infinite;/);
 assert.doesNotMatch(source,/^#messages \.vertex\.task\.working::before \{ animation: none;/m);
 assert.match(source,/body\.vscode-reduce-motion:not\(\.vertex-motion-on\) #messages \.vertex\.task::before \{ display: none; \}/);
});

test('web citations create only HTTP links through host openExternal',()=>{
 const source=pageSources(),sandbox={module:{exports:{}},require,__dirname:path.join(__dirname,'..')};
 sandbox.module.exports.render = require('../sidebar-page').html;const html=sandbox.module.exports.render('n');const script=html.match(/<script nonce="n">([\s\S]*?)<\/script>/)[1];const start=script.indexOf('function inline('),end=script.indexOf('\n}\n',start)+2;
 const children=[],posted=[];const context={document:{createElement:tag=>({tag,attrs:{},on:{},setAttribute(name,value){this.attrs[name]=value;},addEventListener(name,fn){this.on[name]=fn;}}),createTextNode:text=>({text})},api:{postMessage:m=>posted.push(m)}};vm.runInNewContext(script.slice(start,end),context);
 context.inline('[Source](https://example.com) [bad](javascript:alert)',{appendChild:n=>children.push(n)});const link=children.find(n=>n.tag==='a');assert.equal(link.href,undefined,'no href: VS Code would open it itself, and the host would ask again');assert.equal(link.title,'https://example.com');assert.equal(JSON.parse(link.attrs['data-vscode-context']).url,'https://example.com');assert.equal(children.filter(n=>n.tag==='a').length,1);link.on.click({preventDefault(){}});assert.equal(posted[0].action,'openWebLink');assert.equal(posted[0].url,'https://example.com');link.on.keydown({key:'Enter',preventDefault(){}});assert.equal(posted.length,2);
});

for (const gateway of ['vercel-api','openrouter-api','opencode-api']) test(gateway+' chat selects a model provider and filters models without losing current or off selection',()=>{
 const source=pageSources(),sandbox={module:{exports:{}},require,__dirname:path.join(__dirname,'..')};sandbox.module.exports.render = require('../sidebar-page').html;const html=sandbox.module.exports.render('test');const script=html.match(/<script nonce="test">([\s\S]*?)<\/script>/)[1];
 const pick=name=>{const start=script.indexOf('function '+name+'(');return script.slice(start,script.indexOf('\n}\n',start)+2);};
 const nodes=Object.fromEntries(['provider-select','subprovider-select','model-select','model-status'].map(id=>[id,{value:'',replaceChildren(...items){this.options=items;}}]));nodes['provider-select'].value=gateway;const posted=[];
 const context={document:{body:{classList:{toggle(){},remove(){}}},getElementById:id=>nodes[id]},Option:function(text,value){this.text=text;this.value=value;},groupModels:require('../model-capabilities').groupModels,sortModels:require('../model-capabilities').sortModels,lastVercelModels:new Map(),modelCatalog:[{id:'openai/a',label:'A'},{id:'google/g1',label:'G1'},{id:'google/g2',label:'G2'}],drawModelCapabilities(){},api:{postMessage:m=>posted.push(m)}};
 vm.runInNewContext(pick('vercelGroups')+pick('drawModelPickers')+pick('chooseVercelProvider'),context);
 context.drawModelPickers('google/g2');assert.equal(nodes['subprovider-select'].value,'google');assert.deepEqual(nodes['model-select'].options.map(o=>o.value),['google/g1','google/g2']);assert.equal(nodes['model-select'].value,'google/g2');assert.equal(nodes['subprovider-select'].hidden,false);
 nodes['subprovider-select'].value='openai';context.chooseVercelProvider();assert.equal(nodes['model-select'].value,'openai/a');assert.equal(posted.at(-1).model,'openai/a');nodes['subprovider-select'].value='google';context.chooseVercelProvider();assert.equal(nodes['model-select'].value,'google/g2');
 context.drawModelPickers('old/disabled');assert.equal(nodes['subprovider-select'].value,'old');assert.equal(nodes['model-select'].options[0].text,'old/disabled (off)');
 nodes['provider-select'].value='claude-subscription';context.drawModelPickers('openai/a');assert.equal(nodes['subprovider-select'].hidden,true);assert.equal(nodes['model-select'].options.length,3);
 nodes['provider-select'].value=gateway;context.modelCatalog=[{id:'openai/high',label:'High',pricing:{input:'0.00001',output:'0.00002'}},{id:'openai/unknown',label:'Unknown'},{id:'openai/tie-high',label:'Tie high',pricing:{input:'0.000001',output:'0.000004'}},{id:'openai/free',label:'Free',pricing:{input:'0',output:'0'}},{id:'openai/tie-low',label:'Tie low',pricing:{input:'0.000001',output:'0.000002'}}];context.drawModelPickers('openai/high');assert.deepEqual(nodes['model-select'].options.map(o=>o.value),['openai/free','openai/tie-low','openai/tie-high','openai/high','openai/unknown']);assert.equal(nodes['model-select'].value,'openai/high');
 context.modelCatalog=[];context.drawModelPickers('');assert.equal(nodes['model-select'].disabled,true);assert.equal(nodes['subprovider-select'].disabled,true);
});

test("answer footer preserves actual Vercel cost precision, zero and missing costs", () => {
 const {usageLine}=require('../sidebar');
 const reply={model:'test/model',usage:{input_tokens:10,output_tokens:2,cost_usd:0.00088929}};
 assert.match(usageLine(reply),/\$0\.00088929/);
 reply.usage.cost_usd=0.000000000123456789;assert.match(usageLine(reply),/\$0\.000000000123456789/);
 reply.usage.cost_usd=0;assert.match(usageLine(reply),/\$0(?: ·|$)/);
 reply.usage.cost_missing=1;assert.match(usageLine(reply),/partial/);
 delete reply.usage.cost_usd;assert.match(usageLine(reply),/cost not reported/);
});

test('focused model selector copies the exact model ID rather than its display label',()=>{
 const source=pageSources(),sent=[],handlers={};
 const field={id:'model-select',value:'claude-fable-5-2'};
 vm.runInNewContext(source.slice(source.indexOf('let lastCopy = null;'),source.indexOf('const progressItems')),{
  api:{postMessage:m=>sent.push(m)},window:{getSelection:()=>''},document:{activeElement:field,addEventListener:(name,fn)=>{handlers[name]=fn;}}
 });
 handlers.keydown({key:'c',ctrlKey:true,preventDefault(){},stopPropagation(){}});
 assert.equal(sent.at(-1).text,'claude-fable-5-2');assert.equal(sent.at(-1).action,'copyAnswer');
 field.value='';handlers.keydown({key:'c',metaKey:true});assert.equal(sent.length,1);
});

test("provider switching stays available when model catalogs are pending or unavailable", () => {
  const source = pageSources();
  assert.match(source, /body\.no-providers #provider-select,[^{]*body\.no-providers \.model-picker,[^{]*body\.no-providers #effort-select[^{]*\{ display:none !important; \}/);
  assert.doesNotMatch(source, /body\.(?:models-loading|no-choice|model-list-pending) #provider-select\b/);
  assert.match(source, /document\.body\.classList\.toggle\('no-providers', !select\.options\.length\);/);
  assert.match(source,/body\.models-loading #vercel-row-break, body\.models-loading #subprovider-select, body\.models-loading \.model-picker, body\.models-loading #effort-select \{ display:none !important; \}/);
  assert.doesNotMatch(source,/model-select'\)\.disabled\)\{document\.getElementById\('model-status'\)\.textContent='Wait for the model list to load\.'/);
  assert.match(source,/if \(data\.error\)[\s\S]*?document\.body\.classList\.add\('no-choice'\)/);
  assert.match(source,/document\.body\.classList\.remove\('models-loading'\);[\s\S]*?modelCatalog = data\.models\.filter\(/);
   assert.match(source,/document\.body\.classList\.add\('no-choice'\);[\s\S]*?select\.title = data\.error/);
   assert.match(source,/body\.model-list-pending [^{]*body\.model-list-pending \.model-picker[^\{]*\{ display:none !important; \}/);
   assert.match(source,/document\.body\.classList\.add\('model-list-pending'\);[\s\S]*?api\.postMessage\(\{ action: 'setProvider'/);
   assert.match(source,/if \(!Array\.isArray\(event\.data\.ai\.providers\) \|\| !event\.data\.ai\.providers\.length\)[\s\S]*?classList\.remove\('models-loading', 'no-choice', 'model-list-pending'\)/);
   assert.match(source,/\} else if \(!Array\.isArray\(data\.models\) \|\| !data\.models\.length\)[\s\S]*?classList\.add\('no-choice'\)/);
});
test('topic badges accept numeric IDs and expose manual continuation using theme variables',()=>{const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};sandbox.module.exports.renderForTest = require('../sidebar-page').html;const page=sandbox.module.exports.renderForTest('topic-test');assert.doesNotMatch(page,/id="optimize-context"/);assert.doesNotMatch(page,/id="route-topics"/);assert.match(page,/<option value="full">Full history<\/option><option value="auto">Auto \(Jev\)<\/option>/);assert.match(page,/class="vertex-segment-toggle" id="history-mode"/);assert.doesNotMatch(page,/New topic/);const start=page.indexOf('function setTopic('),end=page.indexOf("window.addEventListener('message'",start);const item={dataset:{},style:{},firstChild:null,querySelector:()=>null,insertBefore(value){this.badge=value;}};vm.runInNewContext(page.slice(start,end)+'\nsetTopic(item,{id:"topic_0001",label:"Code",dependencies:["topic_0002"]});',{item,document:{createElement:()=>({})}});assert.equal(item.dataset.topicId,'topic_0001');assert.match(item.style.borderLeft,/var\(--vscode-charts-/);assert.equal(item.badge.textContent,'topic_0001 · Code');assert.equal(item.badge.onclick,undefined);assert.match(item.badge.title,/topic_0002/);});


test('topic catalog refresh updates existing badges and stale incoming labels use the canonical title',()=>{
 const folder=path.join(__dirname,'..'),sandbox={module:{exports:{}},require,__dirname:folder};
 sandbox.module.exports.renderForTest = require('../sidebar-page').html;
 const page=sandbox.module.exports.renderForTest('badge-test'),start=page.indexOf('function setTopic('),eventStart=page.indexOf("window.addEventListener('message'",start),end=page.indexOf("window.addEventListener('message'",eventStart+1);
 const item={dataset:{},style:{},firstChild:null,querySelector(){return this.badge||null;},insertBefore(badge){this.badge=badge;}},events=[];
 const picker={value:'full',options:[],append(option){this.options.push(option);}},prompt={focus(){this.focused=true;}};
 const context={item,window:{addEventListener:(_name,fn)=>events.push(fn)},document:{createElement:()=>({}),querySelectorAll:()=>[item],getElementById:id=>id==='topic-picker'?picker:prompt},drawTopicPicker(){},paintHistory(){}};
 vm.createContext(context);vm.runInContext('let topicCatalog=[];'+page.slice(start,end),context);
 vm.runInContext('setTopic(item,{id:"topic_0006",label:"что это Screenshot observations Visible facts"});',context);
 events[0]({data:{topicList:[{id:'topic_0006',label:'Launchpad Content Manager — SAP_GRC_RM'}]}});
 assert.equal(item.badge.textContent,'topic_0006 · Launchpad Content Manager — SAP_GRC_RM');
 vm.runInContext('setTopic(item,{id:"topic_0006",label:"stale Screenshot observations"});',context);
 assert.equal(item.badge.textContent,'topic_0006 · Launchpad Content Manager — SAP_GRC_RM');
 assert.equal(item.badge.onclick,undefined);assert.equal(picker.value,'full');assert.equal(picker.options.length,0);
});

test("sidebar history requests the selected period", async () => {
  const source=fs.readFileSync(path.join(__dirname,"../sidebar.js"),"utf8");
  const start=source.indexOf('        if (message.action === "conversationHistory") {');
  const handler=source.slice(start,source.indexOf('        if (message.action === "continueHistory")',start));
  const filters=[],sent=[];
  const logs={currentPlace:()=>({mode:"folder",folder:"C:/project"}),readSessions:(_root,filter)=>{filters.push(filter);return {configured:true,sessions:[]};},conversationList:()=>[]};
  const context={message:{action:"conversationHistory",requestId:7,from:"2026-11-23",to:"2026-11-29"},require:id=>id==="./log-report"?logs:require(id),
    vscode:{workspace:{getConfiguration:()=>({get:()=>""})}},view:{webview:{postMessage:async value=>sent.push(value)}}};
  vm.createContext(context);
  await vm.runInContext("(async()=>{"+handler+"})()",context);
  assert.equal(filters[0].from,"2026-11-23");
  assert.equal(filters[0].to,"2026-11-29");
  assert.equal(sent[0].conversationHistory.requestId,7);
});

test("Jev history filters saved decisions and opens the selected input", async () => {
  const source=fs.readFileSync(path.join(__dirname,"../sidebar.js"),"utf8");
  const handler=source.slice(source.indexOf('    if (message.action === "jevHistory"'),source.indexOf('    if(message.action === "decision")'));
  const input={provider:"typesafe-api",model:"jev-preview",state:"Saved context",questions:{q:{instructions:"Check this"}}};
  const sessions=[{id:"session",prompts:[
    {key:"old",time:new Date("2026-11-26T12:00:00").getTime(),decision:input},
    {key:"chat",time:new Date("2026-11-27T12:00:00").getTime()},
    {key:"jev",time:new Date("2026-11-27T12:00:00").getTime(),operation:"Review file with Jev",decision:input}
  ]}];
  const sent=[],opened=[];
  const context=vm.createContext({pendingChat:null,require:()=>({readSessions:()=>({sessions})}),
    vscode:{workspace:{getConfiguration:()=>({get:()=>""})},commands:{executeCommand:(...args)=>opened.push(args)}},
    view:{webview:{postMessage:message=>sent.push(message)}}});
  context.message={action:"jevHistory",from:"2026-11-27",to:"2026-11-27",requestId:3};
  const run=()=>vm.runInContext("(async()=>{"+handler+"})()",context);
  await run();
  assert.equal(sent[0].conversationHistory.items.length,1);
  const item=sent[0].conversationHistory.items[0];
  assert.equal(item.lastQuestion,"Check this");
  assert.equal(item.decisionType,"Review");
  assert.equal(item.id,JSON.stringify(["session","jev"]));
  context.message={action:"continueJevHistory",id:item.id};
  await run();
  assert.deepEqual(opened,[["vertex.continueDecision",input]]);
});

test("context snapshot follows the selected topic and counts excluded history consistently", async () => {
  const inspector = require('../request-context-panel');
  const messages = [{ role: 'user', content: 'Keep' }, { role: 'assistant', content: 'Hide' }];
  const ask = { previewRequestContext: (key, _state, topic) => key === 'history' ? JSON.stringify(topic === 'topic_0001' ? messages : []) : '' };
  const excluded = 'm:' + JSON.stringify(messages[1]);
  const rows = await inspector.snapshot(ask, async () => ({}), { topicView: 'topic_0001', checks: { __excludedHistory: [excluded] } });
  const history = rows.find(row => row.key === 'history');
  assert.equal(history.excludedSize, JSON.stringify(messages[1], null, 2).length);
  assert.match(history.text, /Keep/);
  const other = await inspector.snapshot(ask, async () => ({}), { topicView: 'topic_0002', checks: {} });
  assert.equal(other.find(row => row.key === 'history').text, '[]');
});

test("chat topic changes filter Flow only for the same conversation", () => {
  const source = fs.readFileSync(path.join(__dirname, '../../org.vertex.abap.ui/resources/log-report.html'), 'utf8');
  const start = source.indexOf('    if (m.action === "selectChatTopic"');
  const end = source.indexOf('    if (m.action === "openConversation")', start);
  assert.ok(start >= 0 && end > start);
  let changes = 0;
  const control = { value: 'all', options: [{ value: 'all' }, { value: 'topic_0001' }], onchange: () => changes++ };
  const context = { m: { action: 'selectChatTopic', conversationId: 'c1', topic: 'topic_0001' }, chatTopicSelection: null,
    conversationState: { conversationId: 'c1' }, conversationScreen: { hidden: false, querySelector: () => control } };
  vm.runInNewContext(source.slice(start, end), context);
  assert.equal(control.value, 'topic_0001');
  assert.equal(changes, 1);
  context.m = { action: 'selectChatTopic', conversationId: 'other', topic: 'all' };
  vm.runInNewContext(source.slice(start, end), context);
  assert.equal(control.value, 'topic_0001');
  assert.equal(changes, 1);
});

test("context bar measures enabled blocks before the first message and after clearing", () => {
  const source = pageSources();
  const draw = source.slice(source.indexOf("function drawContextBar(){"), source.indexOf("smartBar.onclick=", source.indexOf("function drawContextBar(){")));
  const level = source.slice(source.indexOf("function drawContextLevel(){"), source.indexOf("requestContextChecks.forEach", source.indexOf("function drawContextLevel(){")));
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, { style: {}, dataset: {}, setAttribute() {} }); return nodes.get(id); };
  const checks = [{ dataset: { requestContext: "rules" }, checked: true }, { dataset: { requestContext: "host" }, checked: true }];
  let scheduled;
  const context = { document: { getElementById: get, querySelector: () => get('summary'), querySelectorAll: () => [] },
    requestContextChecks: checks, requestContextEdits: {}, contextMode: 'folder',
    contextSizes: [{ key: 'rules', size: 8192 }, { key: 'host', size: 1024 }],
    formatContextSize: require('../request-context-panel').formatContextSize, smartBar: get('bar'), measureTimer: null, clearTimeout() {}, setTimeout: callback => { scheduled = callback; },
    requestContextMap: action => { context.requested = action; } };
  vm.runInNewContext(draw + level, context);
  context.drawContextLevel();
  assert.match(get('context-smart-label').textContent, /9 KB \/ 1,024 KB · 0\.9%/);
  scheduled();
  assert.equal(context.requested, 'measureRequestContext');
  checks.forEach(check => { check.checked = false; });
  context.drawContextBar();
  assert.match(get('context-smart-label').textContent, /^0 KB \/ 1,024 KB · 0%$/);
  checks[0].checked = true;
  context.contextSizes = [{ key: 'rules', size: 1 }];
  context.drawContextBar();
  assert.match(get('context-smart-label').textContent, /<0\.1%/);
  context.contextSizes = [{ key: 'rules', size: 0, error: 'Unavailable' }];
  context.drawContextBar();
  assert.equal(get('context-smart-label').textContent, 'Context unavailable');
});

test("an open Request context window is refreshed by any measurement", () => {
  const source = fs.readFileSync(path.join(__dirname, "../sidebar.js"), "utf8");
  const handler = source.slice(source.indexOf('if (message.action === "inspectRequestContext"'), source.indexOf('if (message.action === "inspectRequestContext")', source.indexOf('const serial = ++contextSnapshotSerial;')));
  assert.match(handler, /if \(contextPanel\) await contextPanel\.webview\.postMessage/);
  assert.ok(!handler.includes('message.action === "syncRequestContext" && contextPanel'));
});

test("a stopped or failed chat turn still refreshes the context measurement", () => {
  const source = fs.readFileSync(path.join(__dirname, "../sidebar.js"), "utf8");
  const handler = source.slice(source.indexOf('if (message.action === "chat")'), source.indexOf('finally { if(pendingChat===pending)pendingChat=null;'));
  // The stopped and superseded returns must not sit between the reply and the refresh.
  assert.ok(!handler.includes("contextTurnCompleted"));
  const close = source.slice(source.indexOf('finally { if(pendingChat===pending)pendingChat=null;'));
  assert.match(close.slice(0, 200), /contextTurnCompleted:true/);
});

test("Void unchecks context sources and restores the previous selection", () => {
  const source=pageSources();
  const apply=source.slice(source.indexOf("function applyContextMode("),source.indexOf("${historyScript(false)}",source.indexOf("function applyContextMode(")));
  const sync=source.slice(source.indexOf("function syncReferenceContextChecks("),source.indexOf("document.getElementById('folder-name').onclick"));
  const requestContextChecks=[{checked:false},{checked:true}];
  const folder={dataset:{context:"folder"},checked:true};
  const reference={dataset:{referenceContext:"true"},checked:true};
  const context={contextMode:"folder",previousContextMode:"folder",savedRequestContextChecks:[],requestContextChecks,drawContextLevel(){},drawMcp(){},
    document:{getElementById:()=>({}),querySelectorAll:selector=>selector==="[data-context]"?[folder]:[reference]}};
  vm.createContext(context);
  vm.runInContext(apply+sync+'applyContextMode("zero");applyContextMode("zero");',context);
  assert.deepEqual(requestContextChecks.map(input=>input.checked),[false,false]);
  assert.equal(folder.checked,false);
  assert.equal(reference.checked,false);
  vm.runInContext('applyContextMode(previousContextMode);',context);
  assert.deepEqual(requestContextChecks.map(input=>input.checked),[false,true]);
  assert.equal(folder.checked,true);
  assert.equal(reference.checked,true);
});

test("Jev has its own webview and the sidebar keeps folder controls together", () => {
  const folder=path.join(__dirname,"..");
  const sandbox={module:{exports:{}},require,__dirname:folder};
  sandbox.module.exports.render = require('../sidebar-page').html;
  const chat=sandbox.module.exports.render("test");
  const jev=sandbox.module.exports.render("test",true);
  assert.doesNotMatch(chat,/<form id="jev-panel"/);
  assert.match(chat,/<div class="chat-actions">[^\n]*id="history-mode"[^\n]*id="jev-mode"[^\n]*Jev Decisions<\/button>[^\n]*id="new-conversation"/);
  assert.match(chat,/<div class="line window-launchers">[^\n]*id="tools" hidden/);
  assert.match(jev,/<form id="jev-panel"/);
  assert.match(jev,/Previous Jev requests/);
  assert.doesNotMatch(jev,/<form id="chat"/);
  assert.match(chat,/<div class="line folder-context-controls">[^\n]*id="folder-name"[^\n]*id="git-history"[^\n]*<div class="line" id="sap-context-controls"/);
  for(const html of [chat,jev]){
    for(const script of html.matchAll(/<script nonce="test">([\s\S]*?)<\/script>/g))new vm.Script(script[1]);
  }
});

test("live context measurements are coalesced while a turn runs", () => {
  const source = pageSources();
  const start = source.indexOf("function requestContextMap(action,live){");
  const code = source.slice(start, source.indexOf("function drawContextBar(){", start));
  let sent = null, calls = 0, scheduled = null;
  const context = { requestContextChecks: [], excludedHistory: [], requestContextEdits: {}, contextMeasurementId: 0,
    selectedContextTopic: () => "all", api: { postMessage: message => { sent = message; } },
    setTimeout: callback => { calls++; scheduled = callback; return calls; }, clearTimeout() {} };
  vm.runInNewContext(code, context);
  context.scheduleLiveContext();
  context.scheduleLiveContext();
  context.scheduleLiveContext();
  assert.equal(calls, 1);
  assert.equal(sent, null);
  scheduled();
  assert.equal(sent.action, "measureRequestContext");
  assert.equal(sent.live, true);
  // The reading that fired does not block the next one.
  context.scheduleLiveContext();
  assert.equal(calls, 2);
  // A finished turn drops the pending reading and leaves the next turn free to start one.
  context.stopLiveContext();
  context.scheduleLiveContext();
  assert.equal(calls, 3);
  context.requestContextMap("measureRequestContext");
  assert.equal(sent.live, undefined);
});
