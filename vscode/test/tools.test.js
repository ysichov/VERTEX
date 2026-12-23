"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),path=require("node:path");
const model=require("../object-tools"),workspace=require("../tools-window");
test("embedded theme follows all VS Code themes and changes without reloading",()=>{
  const source=require("node:fs").readFileSync(path.resolve(__dirname,"../../org.vertex.abap.ui/resources/tools.html"),"utf8");
  const code=source.slice(source.indexOf("function syncTheme("),source.indexOf("new MutationObserver"));
  let active; const tokens=new Map(); const styles=new Map(); const classes=new Set();
  const child={document:{body:{style:{[Symbol.iterator]:()=>styles.keys(),setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)},classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)}}}};
  const context={document:{body:{classList:{contains:k=>k===active}}},getComputedStyle:()=>({[Symbol.iterator]:()=>tokens.keys(),getPropertyValue:k=>tokens.get(k)||""})};
  vm.createContext(context);vm.runInContext(code,context);
  for(const [theme,bg,fg,insert] of [["vscode-dark","#182449","#ffffff","#17301c"],["vscode-light","#ffffff","#202020","#e8f6ea"],["vscode-high-contrast","#000000","#ffffff","#17301c"],["vscode-high-contrast-light","#ffffff","#000000","#e8f6ea"]]){
    active=theme;tokens.set("--vscode-editor-background",bg);tokens.set("--vscode-editor-foreground",fg);
    context.syncTheme(child);
    assert.deepEqual([...classes],[theme]);assert.equal(styles.get("--bg"),bg);assert.equal(styles.get("--fg"),fg);assert.equal(styles.get("--ins-bg"),insert);assert.equal(styles.get("--vscode-editor-background"),bg);
  }
});
test("objects expose valid functions and appropriate defaults",()=>{
  assert.equal(model.normalize({type:"TR",name:"devk900001"}).action,"review");
  assert.equal(model.normalize({type:"CLAS/OC",name:"zcl_test"}).action,"uml");
  assert.equal(model.normalize({type:"DEVC",name:"z_rig"}).action,"uml");
  assert.throws(()=>model.normalize({type:"PROG",name:"z_rig",action:"view"}),"View source is not a function: the source is the editor");
  assert.equal(model.normalize({type:"DEVC",name:"$TMP",action:"uml"}).type,"DEVC");
  assert.throws(()=>model.normalize({type:"TABL",action:"uml"}));
  assert.throws(()=>model.normalize({type:"CLAS",name:'x"><script>'}));
});
test("workspace embeds pages without breaking script boundaries or initial state",()=>{
  const html=workspace.html(path.resolve(__dirname,"../../org.vertex.abap.ui/resources"),{type:"DEVC",name:"ZAPP",action:"uml"});
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,1);
  new vm.Script(scripts[0][1]);
  assert.match(html,/const initial = {"type":"DEVC","name":"ZAPP","action":"uml"}/);
});
test("Tools mounts a selected view before the optional Parts request completes",()=>{
  const page=require("node:fs").readFileSync(path.resolve(__dirname,"../../org.vertex.abap.ui/resources/tools.html"),"utf8");
  const run=page.slice(page.indexOf("function run(){"),page.indexOf('document.getElementById("tsplit")'));
  assert.match(run,/mount\(service,state,applyPart\);\s*loadParts\(state,applyPart\);/);
});
test("workspace transport permits only VERTEX resources and existing review writes",()=>{
  assert.equal(workspace.allowed("/sap/bc/adt/vertex/package/%2FABC%2FAPP",null),true);
  assert.equal(workspace.allowed("/sap/bc/adt/vertex/review/DEVK123","{}"),true);
  for(const resource of ["https://evil.test/","/sap/bc/adt/vertex/../other","/sap/bc/adt/vertex/class/%2e%2e"]){
    assert.equal(workspace.allowed(resource,null),false);
  }
  assert.equal(workspace.allowed("/sap/bc/adt/vertex/class/ZCL_APP","{}"),false);
  assert.equal(workspace.allowed("/sap/bc/adt/vertex/source-scan","{}"),true);
  assert.equal(workspace.allowed("/sap/bc/adt/vertex/source-scan",null),false);
  assert.equal(workspace.allowed("/sap/bc/adt/vertex/source-scan/other","{}"),false);
});
test("source search pages results and opens a class match at its method offset",()=>{
  const page=require("node:fs").readFileSync(path.resolve(__dirname,"../../org.vertex.abap.ui/resources/tools.html"),"utf8");
  const fragment=page.slice(page.indexOf("function searchSourceScanPage("),page.indexOf("function pick(name)"));
  const buttons=[],requests=[],opened=[];
  const document={createElement(tag){return {tag,children:[],appendChild(child){this.children.push(child);child.parent=this;},
    append(...children){children.forEach(child=>typeof child==="string"?this.children.push(child):this.appendChild(child));},
    replaceWith(row){this.parent.children[this.parent.children.indexOf(this)]=row;row.parent=this.parent;},
    remove(){this.removed=true;}};}};
  const context={document,scanGroups:new Map(),scanHits:{appendChild(panel){buttons.push(panel);}},notice(){},
    requestSourceScan(input,waiting,render){requests.push({input,waiting,render});},
    sdeOpenToolSource(target){opened.push(JSON.parse(target));}};
  vm.createContext(context);vm.runInContext(fragment,context);
  context.searchSourceScanPage({package:"ZAPP",pattern:"EmployeeBasicInfoSet"});
  const next={object:"CLAS",name:"ZCL_APP"}, later={object:"CLAS",name:"ZCL_MORE"};
  requests[0].render({hits:[],next_cursor:next});
  assert.equal(requests[1].input.cursor,next);
  requests[1].render({hits:[{object:"CLAS",name:"ZCL_APP",include:"ZCL_APP===CM001",line:5,
    source:"EmployeeBasicInfoSet EmployeeBasicInfoSet",editor_type:"CLAS",method:"GET_ENTITYSET",offset:4,
    match_offset:0,match_length:20,occurrences:2,context_first_line:4,
    context:["before","EmployeeBasicInfoSet EmployeeBasicInfoSet","after"]}],next_cursor:later});
  const [summary,hit]=buttons[0].children;
  assert.equal(buttons[0].tag,"details");
  assert.equal(summary.textContent,"CLAS ZCL_APP · Occurrences found: 2");
  assert.equal(hit.children[0].textContent,"GET_ENTITYSET · Occurrences found: 2");
  const rows=hit.children[1].children;
  assert.equal(rows.length,3);
  assert.equal(rows[1].className,"scan-line selected");
  rows[1].onclick();
  assert.deepEqual(opened,[{name:"ZCL_APP",type:"CLAS",method:"GET_ENTITYSET",offset:4}]);
  assert.equal(requests[2].input.cursor,later);
  assert.equal(requests[2].input.max_hits,199);
  assert.match(requests[2].waiting,/2 batches scanned/);
  assert.match(requests[2].waiting,/Occurrences found: 2/);
  requests[2].render({hits:[{object:"CLAS",name:"ZCL_APP",include:"ZCL_APP===CM001",line:7,
    source:"EmployeeBasicInfoSet",editor_type:"CLAS",method:"GET_ENTITYSET",offset:6,
    match_offset:0,match_length:20,occurrences:1,context_first_line:5,
    context:["EmployeeBasicInfoSet EmployeeBasicInfoSet","after","EmployeeBasicInfoSet","end"]}]});
  assert.equal(buttons.length,1);
  assert.equal(buttons[0].children.length,2);
  assert.equal(summary.textContent,"CLAS ZCL_APP · Occurrences found: 3");
  assert.deepEqual(rows.map(row=>row.children[0].textContent),[4,5,6,7,8]);
  assert.equal(rows[3].className,"scan-line selected");
  rows[3].onclick();
  assert.equal(opened[1].offset,6);
});
test("VERTEX Smart Debugger is the docked panel beside the editor, not a view of the Tools window",()=>{
  assert.deepEqual(model.objects.find(o=>o[0]==="PROG")[2],["metrics","scheme","flow","diff"]);
  assert.throws(()=>model.normalize({type:"FUNC",name:"Z_FM",action:"vdebug"}));
  assert.doesNotMatch(model.instructions,/vdebug/);
  assert.ok(!model.navigationSchema.anyOf[1].properties.action.enum.includes("vdebug"));
  const page=workspace.html(path.resolve(__dirname,"../../org.vertex.abap.ui/resources"),null);
  assert.doesNotMatch(page,/enable\.apply\(null,\["vdebug"/);
  assert.doesNotMatch(page,/Click beside a line number to set a breakpoint/,"the Tools page carries no VERTEX Smart Debugger page");
  const docked=workspace.debugHtml({name:"Z_TEST",type:"PROG"});
  assert.match(docked,/Z_TEST/);
  assert.match(docked,/window\.sdeDebug=/);
  assert.match(docked,/window\.sdeAsset=/);
  assert.doesNotMatch(docked,/sdeOpenEditor/);
});
test("3D of Smart Debugger is off unless the setting is on",()=>{
  const host=value=>({workspace:{getConfiguration:()=>({get:(key,fallback)=>key==="debug.view3d"&&value!==undefined?value:fallback})}});
  assert.deepEqual([undefined,false,"yes",true].map(value=>workspace.view3d(host(value))),[false,false,false,true]);
  assert.match(workspace.debugHtml({name:"Z_TEST",type:"PROG"}),/window\.vertexView3d=false;/);
});
test("every message of the docked page says which writing of the page sent it",()=>{
  const docked=workspace.debugHtml({name:"Z_TEST",type:"PROG"},7);
  const bridge=docked.slice(docked.indexOf("<script>")+8,docked.indexOf("<\/script>"));
  const posted=[],window={addEventListener(){}};
  new Function("acquireVsCodeApi","window","document",bridge)(()=>({postMessage:message=>posted.push(message)}),window,{addEventListener(){}});
  window.sdeDebug("source",{url:"a.abap"});
  window.sdeAsset("flow");
  assert.deepEqual(posted.map(message=>[message.call,message.generation]),[["debug",7],["asset",7]]);
});
test("the VERTEX Smart Debugger page asks the debugger for nothing it has no command for",async()=>{
  const seen=[];
  const dbg={picture:()=>({ok:1}),async setBreakpointAt(a){seen.push(a);return {id:"bp1"};},async advance(k){seen.push(k);}};
  assert.deepEqual(await workspace.debugCommand(dbg,"picture",{}),{ok:1});
  assert.deepEqual(await workspace.debugCommand(dbg,"set",{url:"/u",line:3,take_over:"yes"}),{id:"bp1"});
  assert.equal(seen[0].take_over,false);
  await workspace.debugCommand(dbg,"step",{kind:"over"});
  assert.equal(seen[1],"over");
  await assert.rejects(workspace.debugCommand(dbg,"setValue",{}),/no command setValue/);
});
