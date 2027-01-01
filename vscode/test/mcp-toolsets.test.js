"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

test("hosts without SAP GUI scripting hide local GUI and restore ADT choices without rewriting settings", () => {
  for (const platform of ["linux"]) {
    const gui = { name: "GUI<->ABAP Script", command: "sap-gui-mcp.exe" };
    const settings = { mcpServer: "VERTEX Orchestrator", mcpServers: [{ name: "ARC-1", command: "arc" }] };
    const vscode = { workspace: { getConfiguration: () => ({ get: key => settings[key], inspect: () => ({ defaultValue: [gui] }) }) } };
    let chosen = { error: "No system" };
    const manager = require("../mcp-external").create({ platform, vscode, active: () => chosen });
    const tools = manager.wrap({ schemas: [] });
    assert.deepEqual(manager.choices(), []);
    assert.equal(tools.guiView(), null);
    chosen = { system: { name: "ALC" } };
    assert.deepEqual(manager.choices(), ["VERTEX", "ARC-1", "VERTEX Orchestrator"]);
    assert.equal(manager.selected(), "VERTEX Orchestrator");
    assert.deepEqual(manager.withoutSap().servers, []);
    assert.equal(tools.guiView({ explicit: true }), null);
    settings.mcpServers.push(gui);
    settings.mcpServer = gui.name;
    assert.equal(manager.selected(), "VERTEX");
    assert.equal(settings.mcpServer, gui.name);
  }
});

test("on macOS GUI<->ABAP Script is offered and runs VERTEX's own SAP GUI for Java server", async () => {
  const gui = { name: "GUI<->ABAP Script", command: "${sapGuiMcpPath}" };
  const settings = { mcpServer: "GUI<->ABAP Script", mcpServers: [{ name: "ARC-1", command: "arc" }], sapGuiMcpScript: "Z_MY_SCRIPT" };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback, inspect: () => ({ defaultValue: [gui] }) }) } };
  let chosen = { error: "No system" };
  const manager = require("../mcp-external").create({ platform: "darwin", vscode, active: () => chosen, password: async () => "", storage: null, adtSystems: () => [] });
  const tools = manager.wrap({ schemas: [], instructions: "", execute: async () => "" });
  try {
    assert.deepEqual(manager.choices(), ["GUI<->ABAP Script", "VERTEX Orchestrator"]);
    assert.equal(manager.selected(), "GUI<->ABAP Script");
    assert.ok(tools.guiView({ explicit: true }), "a request outside the SAP context can use it");
    chosen = { system: { name: "E19" } };
    assert.deepEqual(manager.choices(), ["VERTEX", "ARC-1", "GUI<->ABAP Script", "VERTEX Orchestrator"]);
    await manager.prepare();
    const names = tools.schemas.map(tool => tool.name);
    for (const name of ["sap_run_report", "smd_history", "smd_source", "sap_sessions", "sap_screen", "sap_fill", "sap_press", "smd_discover", "smd_start", "smd_step", "flow"])
      assert.ok(names.includes(name), name);
    assert.match(tools.schemas.find(tool => tool.name === "smd_start").description, /Z_MY_SCRIPT/, "the configured debugger script name reaches the server");
    assert.doesNotMatch(tools.instructions, /for Windows/);
  } finally { manager.stop(); }
});

test("without an ADT system the picker offers GUI<->ABAP Script and the orchestrator and restores the saved choice when ADT returns", async () => {
  const entries = [{ name: "ARC-1", command: "arc1" }, { name: "GUI<->ABAP Script", command: "sap-gui-mcp.exe" }, { name: "SAP ADT", url: "http://localhost/mcp" }];
  const settings = { mcpServers: entries, mcpServer: "ARC-1" };
  let chosen = { error: "No SAP systems configured" };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  const manager = require("../mcp-external").create({ platform: "win32", vscode, active: () => chosen, password: async () => "", storage: null });
  try {
    assert.deepEqual(manager.choices(), ["GUI<->ABAP Script", "VERTEX Orchestrator"]);
    assert.equal(manager.selected(), "GUI<->ABAP Script");
    assert.equal(manager.wrap({ schemas: [], execute() {} }).localGui(), true);
    assert.equal(settings.mcpServer, "ARC-1");
    chosen = { system: { name: "ALC", client: "100" } };
    assert.deepEqual(manager.choices(), ["VERTEX", "ARC-1", "GUI<->ABAP Script", "SAP ADT", "VERTEX Orchestrator"]);
    assert.equal(manager.selected(), "ARC-1");
    chosen = { error: "No SAP systems configured" };
    assert.deepEqual(manager.choices(), ["GUI<->ABAP Script", "VERTEX Orchestrator"]);
  } finally { manager.stop(); }
});

test("without an ADT system the SAP GUI server and the orchestrator are what can be picked, whatever was saved or switched off", () => {
  const settings = { mcpServers: ["ARC-1", "GUI<->ABAP Script"].map(name => ({ name, command: "x" })) };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  const manager = require("../mcp-external").create({ platform: "win32", vscode, active: () => ({ error: "No SAP systems configured" }), password: async () => "", storage: null });
  const tools = manager.wrap({ schemas: [], execute() {} });
  for (const saved of ["VERTEX", "ARC-1", "VERTEX Orchestrator", "GUI<->ABAP Script"]) for (const on of [true, false]) {
    settings.mcpServer = saved;
    settings.mcpConfig = on ? {} : { "GUI<->ABAP Script": { off: true } };
    const label = saved + " saved, on: " + on, orchestrated = saved === "VERTEX Orchestrator";
    assert.deepEqual(manager.choices(), on ? ["GUI<->ABAP Script", "VERTEX Orchestrator"] : ["VERTEX Orchestrator"], label);
    assert.equal(manager.selected(), orchestrated ? saved : "GUI<->ABAP Script", label);
    assert.equal(tools.localGui(), !orchestrated, label);
    assert.equal(!!tools.guiView(), true, label);
    // Outside the SAP context the SAP GUI server counts only when the user picked it.
    assert.equal(!!tools.guiView({ explicit: true }), orchestrated || on && saved === "GUI<->ABAP Script", label);
  }
});

test("only the SAP GUI server and the orchestrator have a view for a request without the SAP context", () => {
  const settings = { mcpServers: ["ARC-1", "mcp-abap-adt", "vibing-steampunk", "SAP ADT", "GUI<->ABAP Script"].map(name => ({ name, command: "x" })) };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  const manager = require("../mcp-external").create({ platform: "win32", vscode, active: () => ({ system: { name: "A4H" } }), password: async () => "", storage: null });
  const tools = manager.wrap({ schemas: [{ name: "read_sap_object" }], instructions: "OWN", execute() {} });
  const having = manager.choices().filter(name => { settings.mcpServer = name; return tools.guiView({ explicit: true }); });
  assert.deepEqual(having, ["GUI<->ABAP Script", "VERTEX Orchestrator"]);
  // The panel lists the same two with SAP off, and shows none as picked when the picked server needs SAP.
  settings.mcpServer = "ARC-1";
  assert.deepEqual(manager.withoutSap(), { servers: having, selected: "" });
  settings.mcpServer = "VERTEX Orchestrator";
  assert.deepEqual(manager.withoutSap(), { servers: having, selected: "VERTEX Orchestrator" });
});

for (const platform of ["win32", "darwin"]) test("an entry marked sapGui works without SAP and beside the SAP GUI server in the orchestrator on " + platform, async () => {
  const schema = name => ({ name, inputSchema: { type: "object", properties: {} } });
  const ours = await fakeServer(["sap_sessions", "sap_transaction"].map(schema), null, undefined, false);
  const other = await fakeServer(["sap_transaction", "sap_screenshot"].map(schema), null, undefined, false);
  const entry = (name, server, extra) => ({ name, url: "http://127.0.0.1:" + server.port + "/mcp", headers: { Authorization: "Bearer t0k" }, ...extra });
  const settings = { mcpServer: "VERTEX Orchestrator", mcpServers: [entry("GUI<->ABAP Script", ours), entry("SAP GUI (Other)", other, { sapGui: true }), { name: "ARC-1", command: "x" }] };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  let chosen = { system: { name: "A4H" } };
  const mcp = require("../mcp-external").create({ platform, vscode, active: () => chosen, password: async () => "", storage: null });
  try {
    const tools = mcp.wrap({ schemas: [{ name: "read_sap_object" }], instructions: "OWN", execute: async () => "own" });
    assert.deepEqual(mcp.withoutSap().servers, ["GUI<->ABAP Script", "SAP GUI (Other)", "VERTEX Orchestrator"]);
    const view = tools.guiView({ explicit: true });
    const choices = view.orchestratorServers().map(choice => choice.name);
    assert.deepEqual(choices, ["use_sap_debugger_mcp", "use_sap_gui_other_mcp"]);
    assert.deepEqual((await view.orchestratorTools({ selectedServers: choices })).map(tool => tool.name),
      ["sap_sessions", "sap_transaction", "sap_gui_other_sap_transaction", "sap_screenshot"]);
    for (const name of ["sap_transaction", "sap_gui_other_sap_transaction", "sap_screenshot"]) {
      assert.equal(tools.external(name), true);
      await view.execute(name, {});
    }
    assert.deepEqual(ours.calls.map(call => call.name), ["sap_transaction"]);
    assert.deepEqual(other.calls.map(call => call.name), ["sap_transaction", "sap_screenshot"]);
    settings.mcpServer = "SAP GUI (Other)";
    const alone = tools.guiView({ explicit: true });
    await alone.prepare();
    assert.deepEqual(alone.schemas.map(tool => tool.name), ["sap_transaction", "sap_screenshot"]);
    assert.doesNotMatch(alone.instructions, /OWN/);
    chosen = { error: "No SAP systems configured" };
    assert.deepEqual(mcp.withoutSap().servers, ["GUI<->ABAP Script", "VERTEX Orchestrator"]);
  } finally { mcp.stop(); ours.server.close(); other.server.close(); }
});

test('LLM query rows default to 100, preserve fetched totals and follow configured limits',async()=>{
 const settings={},vscode={workspace:{getConfiguration:()=>({get:(key,fallback)=>settings[key]??fallback})}};
 const manager=require('../mcp-external').create({vscode,active:()=>({error:'unused'}),password:async()=>'',storage:null});
 const rows=Array.from({length:500},(_,id)=>({ID:id}));let args;
 const tools=manager.wrap({schemas:[{name:'SAPQuery',inputSchema:{type:'object',properties:{maxRows:{type:'integer'}}}}],execute:async(_name,value)=>{args=value;return JSON.stringify({totalRows:10000,rowsReturned:500,columns:['ID'],rows});}});
 let result=JSON.parse(await tools.execute('SAPQuery',{sql:'SELECT * FROM t'}));
 assert.equal(args.maxRows,100);assert.equal(result.totalRows,10000);assert.equal(result.rowsReturned,500);assert.equal(result.rowsFetched,500);assert.equal(result.rowsSentToLlm,100);assert.equal(result.rows.length,100);assert.equal(result.rowsOmittedForLlm,400);
 assert.equal(rows.length,500);assert.equal(tools.schemas[0].inputSchema.properties.maxRows.default,100);
 settings.queryMaxRows=25;result=JSON.parse(await tools.execute('SAPQuery',{maxRows:500}));assert.equal(args.maxRows,500);assert.equal(result.rows.length,25);assert.equal(tools.schemas[0].inputSchema.properties.maxRows.default,25);
 settings.queryMaxRows=0;result=JSON.parse(await tools.execute('SAPQuery',{}));assert.equal(result.rows.length,100);
 manager.stop();
});

/* A Streamable HTTP MCP server in miniature: three tools, answers as JSON, the first call as an event stream. */
function fakeServer(extraTools = [], source = null, beforeCall = async () => {}, includeAdtTools = true) {
  const calls = [];
  const tools = (includeAdtTools ? ["abap_objects_generator_list", "abap_business_service_list", "abap_object_read_file"] : [])
    .map(name => ({ name, description: name, inputSchema: { type: "object", properties: {} } })).concat(extraTools);
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
      if (req.headers.authorization !== "Bearer t0k") { res.writeHead(401); res.end(); return; }
      const message = JSON.parse(body);
      if (message.method === "tools/call") await beforeCall(message.params);
      if (message.id === undefined) { res.writeHead(202); res.end(); return; }
      if (message.method === "server/discover") { res.writeHead(400); res.end(); return; }
      const result = message.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {}, instructions: "fake" }
        : message.method === "tools/list" ? { tools }
        : (calls.push(message.params), { content: [{ type: "text", text: typeof source === "function"
          ? source(message.params) : source === null ? "ran " + message.params.name : source }] });
      const answer = JSON.stringify({ jsonrpc: "2.0", id: message.id, result });
      if (message.method === "initialize") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Mcp-Session-Id": "s1" });
        res.end("event: message\ndata: " + answer + "\n\n");
      } else {
        assert.equal(req.headers["mcp-session-id"], "s1");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(answer);
      }
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve({ server, calls, port: server.address().port })));
}

test("MCP debugging appends manual stops and limit blocks to one replay without a server recording file", async () => {
  const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
  const history = require("../sap-debug-history");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),"vertex-live-mcp-replay-"));
  const tools = ["smd_start","smd_step"].map(name=>({name,inputSchema:{type:"object",properties:{}}}));
  const frame = line=>({PROGRAM:"ZSDE2",INCLUDE:"ZSDE2",EVENTNAME:"%_SEL_SCREEN",STACKLEVEL:3,LINE:line});
  const fake = await fakeServer(tools,({name,arguments:args})=>{
    const trace = name==="smd_start" ? [] : args.action==="F8_STEPS" ? [frame(112),frame(113)] : [frame(111)];
    return JSON.stringify({session:"/app/con[0]/ses[2]",state:{PROTOCOL:"smd-mcp/1",
      REVISION:(args.revision||0)+1,STATUS:"stopped",REASON:args.action==="F8_STEPS"?"limit":"step",
      STACK:[trace.at(-1)||frame(110)],MCP_TRACE:trace}});
  });
  const settings={mcpServer:"GUI<->ABAP Script",mcpServers:[{name:"GUI<->ABAP Script",url:"http://127.0.0.1:"+fake.port+"/mcp",
    headers:{Authorization:"Bearer t0k"}}]};
  const vscode={workspace:{getConfiguration:()=>({get:(key,fallback)=>settings[key]??fallback})}};
  const manager=require("../mcp-external").create({vscode,active:()=>({error:"unused"}),password:async()=>"",storage:null,
    importDebugBlock:block=>history.importMcpBlock(folder,block)});
  const wrapped=manager.wrap({schemas:[],execute(){}});
  try {
    await wrapped.prepare();
    const session={connection:0,session:2};
    await wrapped.execute("smd_start",session);
    assert.equal(history.list(folder).length,0);
    const first=JSON.parse(await wrapped.execute("smd_step",{...session,revision:1,action:"F5"}));
    assert.ok(first.replay);
    assert.equal(history.list(folder)[0].steps,1);
    const next=await wrapped.execute("smd_step",{...session,revision:2,action:"F8_STEPS"});
    assert.match(next,/"reason":"limit"/);
    assert.equal(history.list(folder).length,1);
    assert.deepEqual(history.load(first.replay).timeline.map(step=>step.at.line),[111,112,113]);
  } finally {manager.stop();fake.server.close();fs.rmSync(folder,{recursive:true,force:true});}
});

test("VERTEX Smart Debugger records through the server without a model, into the replay the chat started", async () => {
  const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
  const history = require("../sap-debug-history");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),"vertex-window-mcp-replay-"));
  const tools = ["smd_start","smd_step"].map(name=>({name,inputSchema:{type:"object",properties:{}}}));
  const frame = line=>({PROGRAM:"ZSDE2",INCLUDE:"ZSDE2",EVENTNAME:"%_SEL_SCREEN",STACKLEVEL:3,LINE:line});
  const fake = await fakeServer(tools,({name,arguments:args})=>{
    const trace = name==="smd_start" ? [] : args.action==="F8_STEPS" ? [frame(112),frame(113)] : [frame(111)];
    return JSON.stringify({session:"/app/con[0]/ses[2]",state:{PROTOCOL:"smd-mcp/1",
      REVISION:(args.revision||0)+1,STATUS:"stopped",REASON:args.action==="F8_STEPS"?"limit":"step",
      STACK:[trace.at(-1)||frame(110)],MCP_TRACE:trace}});
  });
  const settings={mcpServer:"VERTEX",mcpServers:[{name:"GUI<->ABAP Script",url:"http://127.0.0.1:"+fake.port+"/mcp",
    headers:{Authorization:"Bearer t0k"}}]};
  const vscode={workspace:{getConfiguration:()=>({get:(key,fallback)=>settings[key]??fallback})}};
  const manager=require("../mcp-external").create({vscode,active:()=>({error:"unused"}),password:async()=>"",storage:null,
    importDebugBlock:block=>history.importMcpBlock(folder,block)});
  try {
    const session={connection:0,session:2};
    const start=await manager.debuggerTool("GUI<->ABAP Script","smd_start",session);
    assert.equal(start.state.REVISION,1);
    const first=await manager.debuggerTool("GUI<->ABAP Script","smd_step",{...session,revision:1,action:"F5"});
    assert.equal(first.state.REASON,"step");
    const next=await manager.debuggerTool("GUI<->ABAP Script","smd_step",{...session,revision:2,action:"F8_STEPS"});
    assert.equal(next.state.REASON,"limit");
    assert.equal(next.summary.replay,first.summary.replay);
    assert.deepEqual(history.load(next.summary.replay).timeline.map(step=>step.at.line),[111,112,113]);
    await assert.rejects(manager.debuggerTool("GUI<->ABAP Script","flow",{...session,revision:3}),/has no tool flow/);
    await assert.rejects(manager.debuggerTool("ARC-1","smd_start",session),/not a SAP GUI server/);
  } finally {manager.stop();fake.server.close();fs.rmSync(folder,{recursive:true,force:true});}
});

test("a path search and the steps after it are one replay, and the chat gets its explanation instead of the trace", async () => {
  const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
  const history = require("../sap-debug-history");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),"vertex-path-replay-")), RECORDING_ID="48647647-1234-4567-8901-123456789ABC";
  const frame = (line,level=1)=>({PROGRAM:"ZLAB",INCLUDE:"ZLAB",EVENTNAME:"RUN",STACKLEVEL:level,LINE:line});
  const tools = ["smd_start","smd_step","smd_path"].map(name=>({name,inputSchema:{type:"object",properties:{}}}));
  const fake = await fakeServer(tools,({name,arguments:args})=>{
    const trace = name==="smd_start" ? [] : name==="smd_path" ? [frame(30),frame(5,2)] : [frame(6,2)];
    const state = {PROTOCOL:"smd-mcp/1",REVISION:(args.revision||0)+1,STATUS:"stopped",REASON:name==="smd_path"?"path_found":"step",RECORDING_ID,RECORDING_PROGRAM:"ZLAB",
      STACK:[trace.at(-1)||frame(20)],MCP_TRACE:trace,PATH:name==="smd_path"?{END:"found",LOG:["long"],REASONING:[{STEP:2,TEXT:"LV_A differs"}]}:{}};
    // As the GUI scripting server: a searched block names its recording, a single step does not.
    return JSON.stringify({session:"/app/con[0]/ses[2]",state,...(name==="smd_path"?{recording_id:RECORDING_ID.toLowerCase(),initial_stack:[frame(20)]}:{})});
  });
  const settings={mcpServer:"GUI<->ABAP Script",mcpServers:[{name:"GUI<->ABAP Script",url:"http://127.0.0.1:"+fake.port+"/mcp",headers:{Authorization:"Bearer t0k"}}]};
  const vscode={workspace:{getConfiguration:()=>({get:(key,fallback)=>settings[key]??fallback})}};
  const manager=require("../mcp-external").create({vscode,active:()=>({error:"unused"}),password:async()=>"",storage:null,importDebugBlock:block=>history.importMcpBlock(folder,block)});
  const wrapped=manager.wrap({schemas:[],execute(){}});
  try {
    await wrapped.prepare();
    const session={connection:0,session:2};
    await wrapped.execute("smd_start",session);
    const found=JSON.parse(await wrapped.execute("smd_path",{...session,revision:1,action:"next"}));
    assert.deepEqual(found.path,{END:"found",REASONING:[{STEP:2,TEXT:"LV_A differs"}]});
    assert.equal(found.state,undefined);
    assert.equal(found.revision,2);
    const step=JSON.parse(await wrapped.execute("smd_step",{...session,revision:2,action:"F5"}));
    assert.equal(step.replay,found.replay);
    assert.equal(history.list(folder).length,1);
    const {timeline}=history.load(found.replay);
    assert.deepEqual(timeline.map(at=>at.at.line),[30,5,6]);
    assert.deepEqual(timeline.at(-1).stack.map(at=>at.line),[6,30],"the step goes on from where the search stopped");
  } finally {manager.stop();fake.server.close();fs.rmSync(folder,{recursive:true,force:true});}
});

test("a stack-flow block takes the system of its debugger along, as a stepped one does", async () => {
  const frame={PROGRAM:"ZSDE2",INCLUDE:"ZSDE2",EVENTNAME:"%_SEL_SCREEN",STACKLEVEL:3,LINE:110}, id="/app/con[0]/ses[2]", blocks=[];
  const fake=await fakeServer(["smd_discover","smd_step","flow"].map(name=>({name,inputSchema:{type:"object",properties:{}}})),
    ({name})=>JSON.stringify(name==="smd_discover"?{debuggers:[{id,system:"A4H",client:"200"}]}
      :{session:id,recording_id:"48647647-1234-4567-8901-123456789abc",state:{PROTOCOL:"smd-mcp/1",REVISION:2,STATUS:"stopped",REASON:"limit",STACK:[frame],
        FLOW_BASE:[frame],FLOW_CHANGES:[],MCP_TRACE:[frame]}}));
  const settings={mcpServer:"VERTEX",mcpServers:[{name:"GUI<->ABAP Script",url:"http://127.0.0.1:"+fake.port+"/mcp",headers:{Authorization:"Bearer t0k"}}]};
  const vscode={workspace:{getConfiguration:()=>({get:(key,fallback)=>settings[key]??fallback})}};
  const manager=require("../mcp-external").create({vscode,active:()=>({error:"unused"}),password:async()=>"",storage:null,importDebugBlock:block=>{blocks.push([block.system,block.client]);return "file";}});
  try {
    const session={connection:0,session:2,revision:1};
    await manager.debuggerTool("GUI<->ABAP Script","smd_discover",{});
    await manager.debuggerTool("GUI<->ABAP Script","flow",session);
    await manager.debuggerTool("GUI<->ABAP Script","smd_step",{...session,action:"F8_STEPS"});
    assert.deepEqual(blocks,[["A4H","200"],["A4H","200"]]);
  } finally {manager.stop();fake.server.close();}
});

test('historical source uses the original SAPRead VERSION_SOURCE tool and exact revision URI',async()=>{
 const tool={name:'SAPRead',inputSchema:{type:'object',properties:{type:{enum:['VERSIONS','VERSION_SOURCE']}}}};
 const fake=await fakeServer([tool],JSON.stringify("REPORT z_old.\nWRITE 'historical'."));
 const settings={'mcpServers':[{name:'ARC-1',url:'http://127.0.0.1:'+fake.port+'/mcp',headers:{Authorization:'Bearer t0k'}}]};
 const vscode={workspace:{getConfiguration:()=>({get:(key,fallback)=>settings[key]??fallback})}};
 const manager=require('../mcp-external').create({vscode,active:()=>({error:'unused'}),password:async()=>'',storage:null});
 try{
  const uri='/sap/bc/adt/programs/programs/Z_OLD/source/main/versions/20261023130358/00001/content';
  const source=await manager.readVersion({uri,name:'Z_OLD',toolset:'ARC-1'});
  assert.equal(source,"REPORT z_old.\nWRITE 'historical'.");
  assert.deepEqual(fake.calls,[{name:'SAPRead',arguments:{type:'VERSION_SOURCE',name:'Z_OLD',versionUri:uri}}]);
  await assert.rejects(manager.readVersion({uri:'https://example.com/source',name:'Z_OLD'}),/Invalid/);
 }finally{manager.stop();await new Promise(resolve=>fake.server.close(resolve));}
});

test("a toolset is offered by enable_toolset and its tools join only when enabled", async () => {
  const fake = await fakeServer();
  try {
    const settings = {
      "vertex.chat.mcpServer": "VERTEX",
      "vertex.chat.mcpServers": [{ name: "SAP ADT", url: "http://127.0.0.1:${adtMcpPort}/mcp", headers: { Authorization: "Bearer ${adtMcpToken}" } }],
      "vertex.chat.toolsets": [{ name: "SAP RAP", server: "SAP ADT", description: "RAP generators", tools: ["abap_objects_generator_*", "abap_business_service_*"], note: "Name the destination.", always: true }],
      "adt.mcpServer.port": fake.port, "adt.mcpServer.token": "t0k"
    };
    const vscode = { workspace: { getConfiguration: section => ({ get: (key, fallback) => settings[section + "." + key] ?? fallback }) } };
    const mcp = require("../mcp-external").create({ vscode, active: () => ({ error: "not used" }), password: async () => "", storage: null });
    const own = { schemas: [{ name: "read_sap_object" }], instructions: "own", execute: async name => "own:" + name };
    const tools = mcp.wrap(own);

    assert.deepEqual(tools.schemas.map(t => t.name), ["read_sap_object", "enable_toolset"]);
    assert.match(tools.mcpNote(), /enable_toolset.*SAP RAP - RAP generators Name the destination\./);
    assert.equal(fake.calls.length, 0, "nothing reaches the server before the toolset is enabled");

    const answer = await tools.execute("enable_toolset", { toolset: "SAP RAP" });
    assert.deepEqual(answer.tools, ["abap_objects_generator_list", "abap_business_service_list"]);
    assert.deepEqual(tools.schemas.map(t => t.name), ["read_sap_object", "enable_toolset", "abap_objects_generator_list", "abap_business_service_list"]);
    assert.equal(tools.external("abap_business_service_list"), true);
    assert.equal(tools.external("abap_object_read_file"), false, "a tool outside the set stays out");

    assert.equal(await tools.execute("abap_business_service_list", { destination: "D1" }), "ran abap_business_service_list");
    assert.deepEqual(fake.calls, [{ name: "abap_business_service_list", arguments: { destination: "D1" } }]);
    assert.equal(await tools.execute("read_sap_object", {}), "own:read_sap_object");
    await assert.rejects(tools.execute("enable_toolset", { toolset: "Nope" }), /No toolset Nope\. Toolsets: SAP RAP\./);

    settings["adt.mcpServer.token"] = "wrong";
    settings["vertex.chat.toolsets"][0].name = "SAP RAP 2";
    await assert.rejects(tools.execute("enable_toolset", { toolset: "SAP RAP 2" }), /refused the token \(HTTP 401\)/);
    mcp.stop();
  } finally { fake.server.close(); }
});

test("the orchestrator catalogs the SAP GUI server alongside VERTEX and ARC-1", async () => {
 const fake=await fakeServer();
 const schema = name => ({ name, inputSchema: {type:"object",properties:{}} });
 const debug=await fakeServer(["sap_sessions","smd_discover","sap_press","flow"].map(schema), null, undefined, false);
 try {
  const settings={"vertex.chat.mcpServer":"VERTEX Orchestrator","vertex.chat.mcpServers":[{name:"ARC-1",url:"http://127.0.0.1:${adtMcpPort}/mcp",headers:{Authorization:"Bearer ${adtMcpToken}"}},{name:"Other",command:"must-not-start"}],"vertex.chat.toolsets":[{name:"Other",server:"Other",tools:["*"]}],"adt.mcpServer.port":fake.port,"adt.mcpServer.token":"t0k"};
  const vscode={workspace:{getConfiguration:section=>({get:(key,fallback)=>settings[section+"."+key]??fallback})}};
  settings["vertex.chat.mcpServers"].push(
    {name:"GUI<->ABAP Script",url:"http://127.0.0.1:"+debug.port+"/mcp",headers:{Authorization:"Bearer t0k"}});
  const mcp=require('../mcp-external').create({vscode,active:()=>({system:{name:'ALC'}}),password:async()=>'',storage:null});
  const own={schemas:[{name:'read_sap_object'}],instructions:'own',execute:async()=> 'own'};
  const tools=mcp.wrap(own);
  assert.deepEqual(tools.schemas,own.schemas);
  const choices=tools.orchestratorServers().map(tool=>tool.name);
  assert.deepEqual(choices,["use_arc1_mcp","use_sap_debugger_mcp"]);
  assert.deepEqual(await tools.orchestratorTools(),own.schemas);
  for (const name of ["ARC-1","GUI<->ABAP Script"]) assert.equal(mcp.isRunning(name),false);
  const view=tools.guiView({explicit:true});
  assert.deepEqual(view.schemas,[]);
  assert.deepEqual(view.orchestratorServers().map(tool=>tool.name),choices.slice(1));
  const withoutSap=(await view.orchestratorTools({selectedServers:choices})).map(tool=>tool.name);
  assert.ok(withoutSap.includes("flow") && withoutSap.includes("sap_press"));
  assert.ok(!withoutSap.includes("read_sap_object") && !withoutSap.includes("abap_object_read_file"));
  assert.equal(mcp.isRunning("ARC-1"),false);
  const guiCatalog=await tools.orchestratorTools({selectedServers:choices.slice(1)});
  assert.equal(guiCatalog.length,5);
  assert.ok(guiCatalog.some(tool=>tool.name==="flow"));
  assert.deepEqual(tools.orchestratorDebuggerTools(), ["sap_sessions","smd_discover","sap_press","flow"]);
  assert.equal(mcp.isRunning("ARC-1"),false);
  assert.equal(mcp.isRunning("GUI<->ABAP Script"),true);
  const catalog=await tools.orchestratorTools({selectedServers:choices});
  assert.equal(catalog.length,8);assert.ok(!catalog.some(t=>t.name==='enable_toolset'));
  assert.match(tools.mcpNote(),/answers with status stopped_in_debugger and debugger_session: do not repeat Enter/i);
  assert.equal(tools.external('abap_object_read_file'),true);
  assert.equal(await tools.execute('abap_object_read_file',{}),'ran abap_object_read_file');
  for (const name of ['sap_press','smd_discover','flow']) assert.equal(await tools.execute(name,{}),'ran '+name);
  assert.deepEqual(debug.calls.map(t=>t.name),['sap_press','smd_discover','flow']);
  await assert.rejects(tools.execute('enable_toolset',{toolset:'Other'}),/unavailable/);
  await assert.rejects(tools.execute('other_tool',{}),/unavailable/);
  assert.deepEqual(fake.calls.map(t=>t.name),['abap_object_read_file']);mcp.stop();
 } finally {fake.server.close();debug.server.close();}
});

test("SAPManage tells the model not to create a Z package in component LOCAL", async () => {
  const fake = await fakeServer([{ name: "SAPManage", description: "Manage.", inputSchema: { type: "object", properties: { action: { type: "string" }, softwareComponent: { type: "string" } } } }]);
  try {
    const settings = { "vertex.chat.mcpServer": "VERTEX Orchestrator", "vertex.chat.mcpServers": [{ name: "ARC-1", url: "http://127.0.0.1:${adtMcpPort}/mcp", headers: { Authorization: "Bearer ${adtMcpToken}" } }], "adt.mcpServer.port": fake.port, "adt.mcpServer.token": "t0k" };
    const vscode = { workspace: { getConfiguration: section => ({ get: (key, fallback) => settings[section + "." + key] ?? fallback }) } };
    const mcp = require("../mcp-external").create({ vscode, active: () => ({ error: "not used" }), password: async () => "", storage: null });
    const tools = await mcp.wrap({ schemas: [], instructions: "", execute: async () => "" }).orchestratorTools({selectedServers:["use_arc1_mcp"]});
    const manage = tools.find(tool => tool.name === "SAPManage");
    assert.match(manage.description, /^Manage\. Before create_package .*always pass softwareComponent.*TDEVC.*ask the user/);
    assert.ok(tools.filter(tool => tool !== manage).every(tool => !/create_package/.test(tool.description || "")));
    mcp.stop();
  } finally { fake.server.close(); }
});

test("Update is offered for a newer npm version and installs nothing until asked", async () => {
  const settings = {
    "vertex.chat.mcpServer": "VERTEX", "vertex.chat.abapAdtAccess": "read-only",
    "vertex.chat.mcpServers": [{ name: "ARC-1", command: "npx", args: ["-y", "arc-1@1.10.1"] },
      { name: "mcp-abap-adt", command: "npx", args: ["-y", "${abapAdtPackage}", "--system-type=onprem"] },
      { name: "Down", command: "npx", args: ["-y", "down@1.0.0"] }]
  };
  const vscode = { ConfigurationTarget: { Global: 1 }, workspace: { getConfiguration: section => ({ get: (key, fallback) => settings[section + "." + key] ?? fallback,
    update: async (key, value) => { settings[section + "." + key] = value; } }) } };
  const latest = { "arc-1": "1.11.0", "@mcp-abap-adt/core-ro": "23.1.0" };
  const mcp = require("../mcp-external").create({ vscode, active: () => ({ error: "not used" }), password: async () => "", storage: null,
    fetchLatest: async name => { if (!latest[name]) throw new Error("offline"); return latest[name]; } });
  const found = await mcp.checkUpdates();
  assert.deepEqual(found["ARC-1"], [{ name: "arc-1", installed: "1.10.1", latest: "1.11.0" }]);
  assert.deepEqual(found["mcp-abap-adt"], []);
  assert.match(found.Down.error, /Could not check for a newer version: offline/);
  assert.equal(settings["vertex.chat.mcpVersions"], undefined, "checking installs nothing");
  await assert.rejects(mcp.update("ARC-1"), /no system|not used/i, "the update starts the server and fails loudly when it cannot");
  assert.deepEqual(settings["vertex.chat.mcpVersions"], { "arc-1": "1.11.0" });
  assert.deepEqual(mcp.overview().find(s => s.name === "ARC-1").packages, [{ name: "arc-1", version: "1.11.0" }]);
  await assert.rejects(mcp.update("mcp-abap-adt"), /No update is waiting/);
});

test("npm package specs are read from a server's command line", () => {
  const { npmSpec } = require("../mcp-external");
  assert.deepEqual(npmSpec("arc-1@1.10.1"), { name: "arc-1", version: "1.10.1" });
  assert.deepEqual(npmSpec("@mcp-abap-adt/core-ro@23.1.0"), { name: "@mcp-abap-adt/core-ro", version: "23.1.0" });
  assert.equal(npmSpec("-y"), null);
  assert.equal(npmSpec("--env-path=x"), null);
});

test("a server needs installing only while npx has not got its package at that version", () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), "vx-npx-"));
  const settings = { "vertex.chat.mcpServers": [{ name: "ARC-1", command: "npx", args: ["-y", "arc-1@1.10.1"] },
    { name: "SAP ADT", url: "http://localhost:1/mcp" }, { name: "GUI<->ABAP Script", command: "${sapGuiMcpPath}" }] };
  const vscode = { workspace: { getConfiguration: section => ({ get: (key, fallback) => settings[section + "." + key] ?? fallback }) } };
  const before = process.env.npm_config_cache;
  process.env.npm_config_cache = cache;
  try {
    const mcp = require("../mcp-external").create({ platform: "win32", vscode, active: () => ({}), password: async () => "", storage: null });
    assert.deepEqual(mcp.startInfo("GUI<->ABAP Script"), { name:"GUI<->ABAP Script", installing:false, animate:false });
    assert.equal(mcp.startInfo("ARC-1").animate, true);
    assert.equal(mcp.needsInstall("ARC-1"), true, "no npx cache at all");
    const dir = path.join(cache, "_npx", "abc", "node_modules", "arc-1");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "arc-1", version: "1.9.0" }));
    assert.equal(mcp.needsInstall("ARC-1"), true, "another version is cached");
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "arc-1", version: "1.10.1" }));
    assert.equal(mcp.needsInstall("ARC-1"), false);
    assert.equal(mcp.needsInstall("SAP ADT"), false, "a server reached by URL never installs");
  } finally {
    if (before === undefined) delete process.env.npm_config_cache; else process.env.npm_config_cache = before;
    fs.rmSync(cache, { recursive: true, force: true });
  }
});

test("the start scene writes the server's name on the hull, escaped", () => {
  const visual = require("../task-visual");
  assert.match(visual.html("start", false, "ARC-1"), />ARC-1<\/text>/);
  assert.match(visual.html("start", false, "a<b"), />a&lt;b<\/text>/);
  assert.match(visual.html("install"), /class="ig-fly ig-1"/);
});

test("started servers stay up together: switching away and back, or enabling a toolset, starts nothing again", async () => {
  const fake = await fakeServer();
  try {
    const settings = {
      "vertex.chat.mcpServer": "SAP ADT",
      "vertex.chat.mcpServers": [{ name: "SAP ADT", url: "http://127.0.0.1:${adtMcpPort}/mcp", headers: { Authorization: "Bearer ${adtMcpToken}" } }],
      "vertex.chat.toolsets": [{ name: "SAP RAP", server: "SAP ADT", description: "RAP generators", tools: ["abap_objects_generator_*"], always: true }],
      "adt.mcpServer.port": fake.port, "adt.mcpServer.token": "t0k"
    };
    const vscode = { workspace: { getConfiguration: section => ({ get: (key, fallback) => settings[section + "." + key] ?? fallback }) } };
    const mcp = require("../mcp-external").create({ vscode, active: () => ({ system: { name: "ALC" } }), password: async () => "", storage: null });
    const first = await mcp.prepare();
    settings["vertex.chat.mcpServer"] = "VERTEX";
    assert.equal(await mcp.prepare(), null);
    settings["vertex.chat.mcpServer"] = "VERTEX Orchestrator";
    const tools = mcp.wrap({ schemas: [], instructions: "", execute: async () => "" });
    assert.equal(tools.orchestrator(),settings["vertex.chat.mcpServer"]==="VERTEX Orchestrator");
    settings["vertex.chat.mcpServer"] = "VERTEX";
    const answer = await tools.execute("enable_toolset", { toolset: "SAP RAP" });
    assert.deepEqual(answer.tools, ["abap_objects_generator_list"]);
    settings["vertex.chat.mcpServer"] = "SAP ADT";
    assert.equal(await mcp.prepare(), first, "the same running copy serves the chosen server and the toolset");
    mcp.stop();
  } finally { fake.server.close(); }
});

test("calls to an external SAP server are corrected or refused before they are made", async () => {
  const { checkedArgs } = require("../mcp-external");
  const asked = [], context = { system: "E19", parentOf: async id => { asked.push(id); return id === "E19K907884" ? "E19K907883" : ""; }, conversation: { user: "create a report", answer: "" } };
  const tool = name => ({ name, inputSchema: { properties: { action: {} } } });
  const check = (name, args, more = {}) => checkedArgs(tool(name), args, { ...context, ...more });
  assert.deepEqual((await check("SAPRead", { type: "DEVC", system: "e19" })).args, { type: "DEVC" });
  await assert.rejects(check("SAPRead", { system: "QAS" }), /^Error: Invalid arguments for SAPRead: .*E19, not QAS/);
  assert.deepEqual((await checkedArgs({ name: "X", inputSchema: { properties: { system: {} } } }, { system: "QAS" }, context)).args, { system: "QAS" });
  const moved = await check("SAPManage", { action: "change_package", transport: "E19K907884" });
  assert.equal(moved.args.transport, "E19K907883"); assert.match(moved.note, /E19K907884 is a task/);
  assert.equal((await check("SAPTransport", { action: "get", id: "E19K907884" })).args.id, "E19K907883");
  assert.equal((await check("SAPTransport", { action: "release", id: "E19K907884" })).args.id, "E19K907884");
  asked.length = 0; await check("SAPManage", { action: "change_package", transport: "x' OR '1'='1" }); assert.deepEqual(asked, []);
  for (const softwareComponent of [undefined, "LOCAL"]) await assert.rejects(check("SAPManage", { action: "create_package", name: "Z_A", softwareComponent }), /LOCAL/);
  await check("SAPManage", { action: "create_package", name: "Z_A", softwareComponent: "HOME" });
  await check("SAPManage", { action: "create_package", name: "$Z_A" });
  for (const args of [{ action: "create" }, { action: "batch_create", package: "$TMP", objects: [{ type: "PROG" }] }]) await assert.rejects(check("SAPWrite", args), /naming \$TMP/);
  await check("SAPWrite", { action: "create", package: "Z_A" });
  await check("SAPWrite", { action: "update", package: "$TMP" });
  await check("SAPWrite", { action: "create", package: "$TMP" }, { conversation: { user: "да", answer: "Создать в $TMP?" } });
  await check("SAPWrite", { action: "create", package: "$TMP" }, { conversation: { user: "создай в тмп", answer: "" } });
});

test("GUI<->ABAP Script starts its server with the configured debugger script name and restarts it after a change", { skip: !["win32", "darwin"].includes(process.platform) }, async () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-gui-script-")), script = path.join(folder, "server.js");
  fs.writeFileSync(script, `
    require("readline").createInterface({ input: process.stdin }).on("line", line => {
      const m = JSON.parse(line); if (m.id === undefined) return;
      if (m.method === "server/discover") return console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } }));
      const result = m.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: {} }
        : { tools: [{ name: "smd_start", description: process.env.SMD_MCP_SCRIPT, inputSchema: { type: "object", properties: {} } }] };
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
    });`);
  const settings = { mcpServer: "GUI<->ABAP Script", mcpServers: [{ name: "GUI<->ABAP Script", command: process.execPath, args: [script] }] };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  const manager = require("../mcp-external").create({ vscode, active: () => ({ error: "unused" }), password: async () => "", storage: null, adtSystems: () => [] });
  const tools = manager.wrap({ schemas: [], instructions: "", execute: async () => "" });
  const started = async () => { await manager.prepare(); return tools.schemas.find(tool => tool.name === "smd_start").description; };
  try {
    assert.equal(await started(), "Z_SMART_DEBUGGER_MCP");
    settings.sapGuiMcpScript = "Z_MY_SCRIPT";
    assert.equal(await started(), "Z_MY_SCRIPT");
  } finally { manager.stop(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("GUI<->ABAP Script runs reports, reads their code through ADT when the GUI's system is configured, and otherwise takes the sources along", { skip: !["win32", "darwin"].includes(process.platform) }, async () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-gui-mcp-")), script = path.join(folder, "server.js");
  fs.writeFileSync(script, `
    const tools = ["sap_run_report", "smd_history", "smd_step", "sap_grid", "something_else"].map(name => ({ name, description: name, inputSchema: { type: "object",
      properties: name === "sap_run_report" ? { program: {}, sources: {} } : {} } }));
    require("readline").createInterface({ input: process.stdin }).on("line", line => {
      const m = JSON.parse(line); if (m.id === undefined) return;
      if (m.method === "server/discover") return console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } }));
      const text = value => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
      const a = m.params && m.params.arguments;
      const result = m.method === "initialize" ? { protocolVersion: "2025-11-25", capabilities: {} } : m.method === "tools/list" ? { tools }
        : m.params.name === "sap_sessions" ? text({ sessions: [{ connection: 0, system: "A4H" }, { connection: 0, busy: true }, { connection: 1, system: "S4D" }] })
        : a.screen_only ? text({ status: "selection_screen", fields: [] }) : text({ run_id: "r", status: "finished", file: "run.json", asked: a });
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
    });`);
  const settings = { mcpServer: "GUI<->ABAP Script", mcpServers: [{ name: "GUI<->ABAP Script", command: process.execPath, args: [script] }] };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  const imported = [], read = [];
  let systems = ["a4h"];
  const manager = require("../mcp-external").create({ vscode, active: () => ({ error: "unused" }), password: async () => "", storage: null,
    adtSystems: () => systems, importDebugRun: async (file, system) => { imported.push([file, system]); return { session_id: "r" }; } });
  const schema = name => ({ name, inputSchema: { type: "object", properties: {} } });
  const tools = manager.wrap({ schemas: ["read_sap_method", "modify_sap_object"].map(schema), instructions: "", execute: async (name, args) => { read.push([name, args]); return "source"; } });
  try {
    await manager.prepare();
    assert.deepEqual(tools.schemas.map(tool => tool.name), ["sap_run_report", "smd_history", "smd_step", "sap_grid", "something_else", "read_sap_method"], "all enabled GUI<->ABAP Script tools and VERTEX's own source readers");
    assert.deepEqual(Object.keys(tools.schemas[0].inputSchema.properties), ["program"], "the model does not choose where the code comes from");
    const run = async args => JSON.parse(await tools.execute("sap_run_report", args));
    assert.equal((await run({ program: "ZREP", screen_only: true })).status, "selection_screen");
    const viaAdt = await run({ program: "ZREP", connection: 0 });
    assert.equal(viaAdt.asked.sources, false); assert.match(viaAdt.source_code, /read_sap_method.*system a4h/);
    const withoutAdt = await run({ program: "ZREP", connection: 1 });
    assert.equal(withoutAdt.asked.sources, true); assert.match(withoutAdt.source_code, /smd_source/);
    assert.deepEqual(imported, [["run.json", "a4h"], ["run.json", undefined]]);
    await tools.execute("read_sap_method", { system: "a4h" });
    assert.deepEqual(read, [["read_sap_method", { system: "a4h" }]]);
    await assert.rejects(tools.execute("modify_sap_object", {}), /unavailable/);
    systems = [];
    assert.ok(!tools.schemas.some(tool => tool.name === "read_sap_method"));
  } finally { manager.stop(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
