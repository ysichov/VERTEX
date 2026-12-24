"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const service=require("../review-jev"),profiles=require("../key-profiles");
const context=()=>({object:"ZCL_TEST",blocks:[{block:1,unit:"METHOD test",line:5,before:["total = amount."],after:["total = total + amount."],context_before:["LOOP AT items INTO item."],context_after:["ENDLOOP."]}]});
async function setup(){
 const values={modelConfig:{"typesafe-api":{enabled:["jev-latest"],known:["jev-latest"]}}},data=new Map();let configurationListener;
 const secrets={get:async k=>data.get(k),store:async(k,v)=>{data.set(k,v);}};
 const vscode={workspace:{getConfiguration:()=>({get:(k,f)=>values[k]??f}),onDidChangeConfiguration:listener=>{configurationListener=listener;return {dispose(){}};}}};
 service.configure(secrets);await profiles.save(secrets,"typesafe-api","TEST","synthetic-key");
 return {values,data,secrets,vscode,changeConfiguration:event=>configurationListener?.(event)};
}
function result(implementation=0.9,syntax=0.1){return {model:"jev-1.14.0",elapsedMs:120,usage:{input_tokens:100},answers:{implementation:{type:"noul",noul:implementation},syntax:{type:"noul",noul:syntax}}};}
test("ASK Jev requires a saved active key and an enabled provider/model without a prior paid check",async()=>{
 const env=await setup();assert.equal((await service.connection(env.vscode)).model,"jev-latest");
 await service.rememberSuccess("synthetic-key","jev-latest");assert.equal((await service.connection(env.vscode)).model,"jev-latest");
 await profiles.save(env.secrets,"typesafe-api","OTHER","different-key");assert.equal((await service.connection(env.vscode)).model,"jev-latest");
 await profiles.select(env.secrets,"typesafe-api","TEST");env.values.modelConfig["typesafe-api"].enabled=[];assert.equal(await service.connection(env.vscode),null);
 env.values.modelConfig["typesafe-api"].enabled=["jev-latest"];env.values.modelConfig["typesafe-api"].off=true;assert.equal(await service.connection(env.vscode),null);
 env.values.modelConfig["typesafe-api"].off=false;env.data.clear();assert.equal(await service.connection(env.vscode),null);
});
test("ASK Jev asks whether the task is met and the syntax is sound, with only the selected diff",async t=>{
 const env=await setup();await service.rememberSuccess("synthetic-key","jev-latest");let calls=0;
 t.mock.method(require("../ai-accounting"),"begin",()=>({callbacks:{},finish(){},fail(){}}));
 t.mock.method(require("../jev"),"evaluate",async(provider,key,model,state,questions)=>{
  calls++;assert.equal(provider,"typesafe-api");assert.equal(key,"synthetic-key");assert.deepEqual(Object.keys(questions),["implementation","syntax"]);
  assert.match(state,/<code>\nFile: ZCL_TEST\n- total = amount\.\n\+ total = total \+ amount\.\n<\/code>$/);assert.doesNotMatch(state,/not selected|must not send|LOOP AT/);return result();
 });
 const input=context();input.otherFiles="not selected";input.blocks[0].hiddenSource="must not send";
 const answer=await service.assess(env.vscode,input);assert.equal(calls,1);
 assert.deepEqual(answer.rows.map(row=>[row.label,row.answer,row.probability]),[[service.codeReviewQuestions.implementation.instructions,"Yes",0.9],[service.codeReviewQuestions.syntax.instructions,"No",0.9]]);
 await assert.rejects(service.assess(env.vscode,{blocks:[...context().blocks,...context().blocks]}),/one current diff block/);
});
test("review-level Jev receives the topic's user requests and all changed blocks",async t=>{
 const env=await setup();let seen;
 t.mock.method(require("../ai-accounting"),"begin",()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require("../jev"),"evaluate",async(_provider,_key,_model,state)=>{seen=state;return result();});
 const input={...context(),scope:"review",task:"1. Show percent progress for 20000 entries\n2. Improve the existing program",blocks:[context().blocks[0],{...context().blocks[0],block:2,after:["progress = percent."]}]};
 const answer=await service.assess(env.vscode,input);
 assert.ok(seen.startsWith("<requirements>\n"+input.task+"\n</requirements>"));
 assert.match(seen,/\+ total = total \+ amount\.[\s\S]*\+ progress = percent\./);
 assert.equal(answer.scope,"review");assert.equal(answer.taskProvided,true);assert.equal(answer.rows.length,2);
});
test("whole-review Jev assesses files separately and answers for each",async t=>{
 const env=await setup();const calls=[];
 t.mock.method(require("../ai-accounting"),"begin",()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require("../jev"),"evaluate",async(_provider,_key,_model,state)=>{calls.push(state);return result(/File: b\.js/.test(state)?0.3:0.9);});
 const block=context().blocks[0];const input={...context(),scope:"review",task:"Improve both files",blocks:[{...block,file:"a.js"},{...block,file:"b.js"}]};
 const answer=await service.assess(env.vscode,input);
 assert.deepEqual(calls.map(state=>state.match(/File: \S+/g)),[["File: a.js"],["File: b.js"]]);
 assert.equal(answer.files,2);assert.deepEqual(answer.rows.map(row=>[row.label.split(" · ")[0],row.answer,row.probability]),[["a.js","Yes",0.9],["a.js","No",0.9],["b.js","No",0.7],["b.js","No",0.9]]);
});
test("the weakest part answers for a file too long for one decision",async t=>{
 const env=await setup();let call=0;
 t.mock.method(require("../ai-accounting"),"begin",()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require("../jev"),"evaluate",async()=>++call===1?result(0.9,0.1):result(0.2,0.8));
 const block={...context().blocks[0],file:"a.js",after:["x".repeat(50000)]};
 const answer=await service.assess(env.vscode,{...context(),scope:"file",task:"Change the file",blocks:[block,{...block,block:2}]});
 assert.equal(call,2);assert.equal(answer.files,1);assert.equal(answer.parts,2);
 assert.deepEqual(answer.rows.map(row=>[row.answer,row.probability]),[["No",0.8],["Yes",0.8]]);
});
test("whole-review Jev accepts a diff above the former 90000-character limit",async t=>{
 const env=await setup();let calls=0;
 t.mock.method(require("../ai-accounting"),"begin",()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require("../jev"),"evaluate",async()=>{calls++;return result();});
 const block=context().blocks[0],blocks=Array.from({length:28},(_,index)=>({...block,file:`src/file${index}.js`,after:["x".repeat(4000)]}));
 assert.ok(JSON.stringify(blocks).length>90000);
 const answer=await service.assess(env.vscode,{...context(),scope:"review",blocks});
 assert.equal(calls,28);assert.equal(answer.files,28);assert.equal(answer.rows.length,56);
});
test("ASK Jev availability resynchronizes when the decision model changes",async()=>{
 const env=await setup();let dispose;const posts=[];
 const panel={webview:{postMessage:async message=>posts.push(message),onDidReceiveMessage:()=>({dispose(){}})},onDidDispose:listener=>{dispose=listener;}};
 service.bind(env.vscode,panel,()=>context());
 const changes=[];env.values.decisionModel={provider:"gemini-api",model:"gemini-decision-1"};
 env.changeConfiguration({affectsConfiguration:key=>{changes.push(key);return key==="vertex.ai.decisionModel";}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(changes,["vertex.ai.modelConfig","vertex.ai.decisionModel"]);
 assert.deepEqual(posts,[{jevAvailability:false}]);
 env.values.decisionModel={provider:"typesafe-api",model:"jev-latest"};
 env.changeConfiguration({affectsConfiguration:key=>key==="vertex.ai.decisionModel"});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(posts,[{jevAvailability:false},{jevAvailability:true}]);
 dispose();
});
test("ASK Jev prevents duplicate block requests, rejects stale results and cancels on disposal",async t=>{
 const env=await setup();await service.rememberSuccess("synthetic-key","jev-latest");
 t.mock.method(require("../ai-accounting"),"begin",()=>({callbacks:{},finish(){},fail(){}}));
 let receive,dispose,finish,started;const ready=new Promise(r=>{started=r;}),posts=[];let current=context();
 const panel={webview:{postMessage:async message=>posts.push(message),onDidReceiveMessage:fn=>{receive=fn;return {dispose(){}};}},onDidDispose:fn=>{dispose=fn;}};
 t.mock.method(require("../jev"),"evaluate",async()=>{started();return new Promise(r=>{finish=r;});});
 service.bind(env.vscode,panel,()=>current);await receive({action:"jevReady"});assert.equal(posts[0].jevAvailability,true);
 const job=receive({action:"askJev",id:"one",file:"file",hunk:0});await ready;
 await receive({action:"askJev",id:"two",file:"file",hunk:0});assert.match(posts.find(p=>p.jevReview?.id==="two").jevReview.error,/already/);
 current={...current,object:"Changed"};finish(result());await job;assert.ok(posts.some(p=>/diff changed/.test(p.jevReview?.error||"")));assert.ok(!posts.some(p=>p.jevReview?.result));
 let signal;const ready2=new Promise(r=>{started=r;});t.mock.method(require("../jev"),"evaluate",async(...args)=>{signal=args[5].signal;started();return new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(Error("aborted")),{once:true}));});
 const job2=receive({action:"askJev",id:"three",file:"file",hunk:0});await ready2;dispose();assert.equal(signal.aborted,true);await job2;
});

test('multi-file and split-file reviews retain each prompt and its own answers in order',async t=>{
 const env=await setup(),prompts=[];let call=0;
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async(_provider,_key,_model,state)=>{
  const values=[[0.9,0.1],[0.2,0.8],[0.7,0.3]][call++];
  return {model:'jev-test',elapsedMs:1,usage:{},answers:{implementation:{noul:values[0]},syntax:{noul:values[1]}}};
 });
 const block=context().blocks[0],input={...context(),scope:'review',task:'Change files',blocks:[
  {...block,file:'a.js',after:['A'.repeat(45000)]},{...block,file:'a.js',after:['B'.repeat(45000)]},{...block,file:'b.js',after:['C']}
 ]};
 const result=await service.assess(env.vscode,input,{onPrompt:prompt=>prompts.push(prompt)});
 assert.equal(prompts.length,3);assert.deepEqual(result.decisions.map(d=>d.file),['a.js','a.js','b.js']);
 assert.deepEqual(result.decisions.map(d=>d.rows.map(r=>r.answer)),[['Yes','No'],['No','Yes'],['Yes','No']]);
 assert.match(prompts[0].state,/A{10}/);assert.match(prompts[1].state,/B{10}/);assert.match(prompts[2].state,/File: b.js/);
 assert.deepEqual(result.rows.map(r=>r.answer),['No','Yes','Yes','No']);
});

test('ASK Jev receives removed and added lines and explains the resulting code',async t=>{
 const env=await setup(),prompts=[];
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async(_provider,_key,_model,state,questions)=>{
  prompts.push({state,questions});return {model:'jev-test',elapsedMs:1,usage:{},answers:{implementation:{noul:0.9},syntax:{noul:0.1}}};
 });
 const block=context().blocks[0];
 for(const [before,after] of [[['removed();'],[]],[[],['added();']],[['old();'],['new();']]]){
  await service.assess(env.vscode,{...context(),blocks:[{...block,before,after}]});
 }
 assert.match(prompts[0].state,/- removed\(\);/);
 assert.doesNotMatch(prompts[0].state,/\+ removed/);
 assert.match(prompts[1].state,/\+ added\(\);/);
 assert.match(prompts[2].state,/- old\(\);\n\+ new\(\);/);
 assert.match(prompts[0].state,/строки с префиксом - удалены/);
 assert.match(prompts[0].questions.syntax.instructions,/Не считай удалённые строки/);
});

test('ASK Jev excludes Markdown files at review, file and block scope',async t=>{
 const env=await setup(),prompts=[];
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async(_provider,_key,_model,state)=>{
  prompts.push(state);return {model:'jev-test',elapsedMs:1,usage:{},answers:{implementation:{noul:0.9},syntax:{noul:0.1}}};
 });
 const block=context().blocks[0];
 const mixed={...context(),scope:'review',blocks:[{...block,file:'docs/README.MD',after:['SECRET DOCUMENT']},{...block,file:'src/app.js',after:['const x = 1;']}]};
 const answer=await service.assess(env.vscode,mixed);
 assert.equal(prompts.length,1);assert.match(prompts[0],/src\/app\.js/);assert.doesNotMatch(prompts[0],/SECRET DOCUMENT|README\.MD/);
 assert.equal(answer.rows.length,2);
 await assert.rejects(service.assess(env.vscode,{...context(),object:'docs/README.md',scope:'file'}),/Markdown files are excluded/);
 await assert.rejects(service.assess(env.vscode,{...context(),object:'docs/README.md'}),/Markdown files are excluded/);
 assert.equal(prompts.length,1);
});

test('the selected Gemini decision provider reuses its own key independently of the chat provider',async()=>{
 const env=await setup();env.values.decisionModel={provider:'gemini-api',model:'gemini-decision-1'};await profiles.save(env.secrets,'gemini-api','GEMINI','gemini-fixture');
 const c=await service.connection(env.vscode);assert.equal(c.provider,'gemini-api');assert.equal(c.model,'gemini-decision-1');assert.equal(c.key,'gemini-fixture');
 env.values.modelConfig['typesafe-api'].off=true;assert.equal((await service.connection(env.vscode)).provider,'gemini-api');
 env.values.modelConfig['gemini-api']={off:true};assert.equal(await service.connection(env.vscode),null);
 env.values.decisionModel={provider:'typesafe-api',model:'jev-latest'};assert.equal(await service.connection(env.vscode),null);
});
