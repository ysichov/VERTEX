"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const page = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
const chunk = (from, to) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));
const fn = name => chunk("function "+name+"(", "\n");
const ctx = vm.createContext({INITIAL:{name:"Z_MAIN",type:"PROG"}});
vm.runInContext([fn("poolName"),fn("recordedUnitKey"),fn("customer"),
  chunk("function callerFrames(", "\n}")+"\n}",
  chunk("function isSapStandard(", "\n}")+"\n}",
  chunk("function flameTree(", "var flameCache")].join("\n"),ctx);
const frame = (program,unit) => ({program,unit});
const main = frame("Z_MAIN","START"), parse = frame("ZCL_PARSE=====CP","PARSE");
const sap = frame("CL_GUI=====CP","DISPLAY");
const stop = (...stack) => ({stack:[...stack,main,frame("SAP_ENTRY","START")]});
const child = (n,i=0) => Array.from(n.children.values())[i];

test("Flame aggregates stack prefixes, keeps recursion and excludes outer callers",()=>{
  const t = ctx.flameTree([stop(),stop(parse),stop(parse,parse),stop(parse),stop(parse,sap)],true);
  assert.equal(t.count,5);
  const top=child(t), direct=child(top);
  assert.equal(top.owner,"Z_MAIN");
  assert.equal(top.count,5);
  assert.equal(direct.count,3);
  assert.equal(direct.first,1);
  assert.equal(child(direct).first,2);
  assert.equal(t.leaves[2],child(direct));
  assert.equal(child(child(top,1)).first,4);
  assert.equal(child(direct).parent,direct);
});
test("Flame preserves raw step totals on filtering, appends once and resets on replacement",()=>{
  const tl=[stop(parse),stop(parse,sap),stop(sap)];
  const full=ctx.flameTree(tl,true);
  const filtered=ctx.flameTree(tl,false,full);
  assert.notEqual(filtered,full);
  assert.equal(child(filtered).count,3);
  assert.equal(child(child(filtered)).count,2);
  assert.equal(filtered.leaves[2],child(filtered));
  tl.push(stop(parse));
  assert.equal(ctx.flameTree(tl,false,filtered),filtered);
  assert.equal(ctx.flameTree(tl,false,filtered).count,4);
  assert.equal(child(child(filtered)).count,3);
  assert.notEqual(ctx.flameTree(tl.slice(),false,filtered),filtered);
  tl.length=0;
  assert.equal(ctx.flameTree(tl,false,filtered).count,0);
});
test("Both Smart Debugger hosts expose the same Flame view",()=>{
  const other=fs.readFileSync(path.join(__dirname,"../../org.vertex.abap.ui/assistant/visual-debug.html"),"utf8");
  for(const html of [page,other]){
    assert.match(html,/data-pane="flamepane"/);
    assert.ok(html.includes(chunk("function flameTree(","var spaceView;")));
    new Function(html.split("<script>")[1].split("</script>")[0]);
  }
});
test("Flame gives no width to a step inside a routine switched off and rebuilds on another selection",()=>{
  const tl=[stop(),stop(parse),stop(sap,parse),stop(sap)];
  const off=s=>s.stack.indexOf(parse)+1;
  const all=ctx.flameTree(tl,true,null,"",off);
  assert.equal(all.passed,0);
  const t=ctx.flameTree(tl,true,all,"ZCL_PARSE",off);
  assert.notEqual(t,all);
  assert.equal(t.count,4);
  assert.equal(t.passed,2);
  assert.equal(child(t).count,2);
  assert.equal(child(child(t)).unit,"DISPLAY");
  assert.equal(t.leaves.length,4);
  assert.equal(t.leaves[1],t);
  assert.equal(ctx.flameTree(tl,true,t,"ZCL_PARSE",off),t);
});
