"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const visual=require("../task-visual"),review=require("../code-review"),{load}=require("./fake-dom");

test("review and commit scenes are distinct, theme-aware and static under reduced motion",()=>{
 assert.match(visual.html("review"),/review-lens/);assert.match(visual.html("commit"),/commit-link/);
 assert.doesNotMatch(visual.css,/filter:/);assert.match(visual.css,/prefers-reduced-motion/);assert.match(visual.css,/vscode-reduce-motion/);assert.match(visual.css,/var\(--vscode-/);
 const failed=review.waitingHtml("Review","Could not read changes",true);assert.doesNotMatch(failed,/<svg/);assert.match(failed,/aria-busy="false"/);
});

test("chat review scene survives progress updates and is removed on completion or error",()=>{
 const page=load(require("../sidebar-page").html("test"),{acquireVsCodeApi:()=>({postMessage(){},getState(){},setState(){}})});
 const item=page.document.createElement("div"),paint=update=>page.paintTaskScene(item,update),scene=()=>item.querySelector(".task-scene"),shows=name=>assert.ok(scene().querySelector(name),name+" in "+scene().querySelectorAll("[class]").map(node=>node.className).join(", "));
 paint({kind:"review"});const first=scene();shows('.commit-scene');assert.equal(scene().querySelector('.task-wide-host').dataset.operation,"generate");assert.equal(item.getAttribute("aria-busy"),"true");
 paint({status:"Model request"});assert.equal(scene(),first);
 paint({done:true,answer:"Request failed"});assert.equal(scene(),null);assert.equal(item.getAttribute("aria-busy"),"false");
 paint({kind:"commit"});shows(".commit-scene");assert.equal(scene().querySelector(".task-wide-host"),null);paint({done:true});assert.equal(scene(),null);
 paint({kind:"edit"});shows('[class^="hx-"]');paint({kind:null,status:"Bash"});assert.equal(item.dataset.taskKind,"thinking");paint({thinking:"Reading logs"});assert.equal(item.dataset.taskKind,"thinking");
 paint({kind:"search"});assert.equal(item.dataset.taskKind,"search");paint({thinking:"Reasoning after Grep"});assert.equal(item.dataset.taskKind,"thinking");
});

test("commit waiting visual covers generation and commit, and stops after success or failure",()=>{
 const html=review.filesReviewHtml([{id:"f",path:"a.js",label:"a.js",after:"new",parts:review.hunks("old","new")}],{readonly:{title:"Changes",commit:true}});
 const page=load(html,{acquireVsCodeApi:()=>({postMessage(){},getState(){},setState(){}})}),id=name=>page.document.getElementById(name);
 const working=id("commit-working"),status=id("commit-status"),dialog=id("commit-dialog");
 assert.equal(working.hidden,true);assert.match(working.querySelector(".vertex-task-visual").className,/task-commit/);
 id("commit-generate").click();assert.equal(working.dataset.operation,"generate");assert.match(status.textContent,/reviewing the diff fragments together/);assert.equal(status.dataset.operationStatus,"working");assert.equal(working.hidden,false);assert.equal(dialog.getAttribute("aria-busy"),"true");
 page.send({commitError:"Network error"});assert.equal(status.dataset.operationStatus,"error");assert.equal(working.hidden,true);assert.equal(id("commit-close").disabled,false);
 id("commit-generate").click();page.send({commitDraft:{summary:"Update code",description:"Details"}});assert.equal(working.hidden,true);
 id("commit-form").fire("submit");assert.equal(working.dataset.operation,"commit");assert.match(status.textContent,/Creating a local Git commit/);assert.equal(working.hidden,false);
 page.send({commitDone:{hash:"abc"}});assert.equal(working.hidden,true);assert.equal(dialog.getAttribute("aria-busy"),"false");assert.equal(status.dataset.operationStatus,"success");assert.equal(status.getAttribute("aria-atomic"),"true");
 page.send({commitDone:{hash:"abc",warning:"Post-commit warning"}});assert.equal(status.dataset.operationStatus,"warning");
});

test("search uses a compact lens with seamless scrolling code", () => {
  const visual = require("../task-visual");
  const lens = visual.html("search");
  assert.match(lens, /task-search-icon/);assert.match(lens, /search-lens/);
  assert.equal((lens.match(/<i><\/i>/g)||[]).length,16);
  assert.match(visual.css,/vertex-search-code/);assert.match(visual.css,/translateY\(-28px\)/);
  assert.doesNotMatch(lens,/task-band|sw-bit/);
});

test("reasoning uses the AI mark", () => {
  const visual = require("../task-visual");
  assert.match(visual.html("thinking"),/ai-core">AI/);
  assert.match(visual.css,/vertex-ai-breathe/);
});

test("local commands use an animated terminal mark", () => {
  const visual = require("../task-visual");
  assert.match(visual.html("tooling"),/task-tooling-icon/);
  assert.match(visual.html("tooling"),/tool-terminal/);
  assert.match(visual.html("tooling"),/tool-gear/);
  assert.match(visual.css,/vertex-tool-spin/);
});

test("screenshot recognition erases the miniature while bytes descend with the beam", () => {
  const visual = require("../task-visual");
  const scene = visual.html("recognize");
  assert.match(scene,/class="kw-screen-image"/);
  assert.match(scene,/class="vertex-task-visual task-recognize"/);
  assert.match(scene,/class="kw-wipe"/);assert.match(scene,/class="kw-beam"/);
  assert.match(scene,/class="kw-bitflow"/);
  assert.equal((scene.match(/class="kw-bit(?: kw-bit-\w+)?"/g)||[]).length,5);
  assert.match(visual.css,/vertex-kw-descend 8s/);
  assert.match(visual.css,/vertex-kw-wipe 8s/);
});

test("recognition scene fills the miniature from the current screenshot", () => {
  const page=load(require("../sidebar-page").html("test"),{acquireVsCodeApi:()=>({postMessage(){},getState(){},setState(){}})});
  const item=page.document.createElement("div");
  vm.runInContext('requestScreenshots.set(17,[{media_type:"image/png",data:"AAAA"}])',page);
  page.paintTaskScene(item,{id:17,kind:"recognize",imageIndex:0});
  assert.equal(item.querySelector(".kw-screen-image").getAttribute("href"),"data:image/png;base64,AAAA");assert.ok(item.querySelector("svg").classList.contains("has-screenshot"));
});
