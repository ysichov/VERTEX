"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),checks=require('../task-verification');
test('Codex write refusal is untested only when reviewed edits are offered and untried',()=>{
 const refusal='Текущий режим доступа разрешает только чтение файлов. Попыток редактирования не было.';
 const evidence=checks.createEvidence().snapshot(), schemas=[{name:'Edit'}];
 assert.equal(checks.untestedWriteClaim(refusal,evidence,schemas),true);
 assert.equal(checks.untestedWriteClaim(refusal,{...evidence,change_attempted:true},schemas),false);
 assert.equal(checks.untestedWriteClaim(refusal,evidence,[{name:'Read'}]),false);
});
test('successful local reads disprove a claimed connection error',()=>{
 const evidence={tools:[{tool:'Read',arguments:{file_path:'vscode/log-flow.js'},result:{text:'source'}}],omitted_tools:0,pending:0};
 assert.equal(checks.falseLocalConnectionClaim('Чтение завершилось ошибкой соединения с локальным инструментом VERTEX.',evidence),true);
 assert.equal(checks.falseLocalConnectionClaim('Чтение завершилось ошибкой соединения с локальным инструментом VERTEX.',{...evidence,tools:[{...evidence.tools[0],error:true}]}),false);
 assert.equal(checks.falseLocalConnectionClaim('Для локальных серверов прокси отключается. Ошибки соединения и некорректный JSON превращаются в сообщение о недоступном сервере.',evidence),false);
 assert.equal(checks.falseLocalConnectionClaim('For local servers the proxy is disabled. Connection errors become a message.',evidence),false);
 assert.equal(checks.falseLocalConnectionClaim('The local file tool failed with a connection error.',evidence),true);
});
const connection={provider:'typesafe-api',model:'jev-latest',key:'test'};
test('recovery is bounded by an actionable decision, completed tools and existing user approval',()=>{
 assert.equal(checks.canRecover({status:'failed'},{tools:[{error:true,result:'old_string is not in file'}]}),true);
 assert.equal(checks.canRecover({status:'unverified',error:'Jev unavailable'},{tools:[]}),false);
 assert.equal(checks.canRecover({status:'failed'},{pending:1,tools:[]}),false);
 assert.equal(checks.canRecover({status:'failed'},{tools:[{error:true,result:'The user declined this action.'}]}),false);
 assert.equal(checks.canRecover({status:'unverified',checks:[{status:'unverified',probabilities:{passed:0.6,failed:0.05}}]},
   {tools:[{tool:'Edit',result:{changed:true}}]},{state:'passed'}),false);
 assert.equal(checks.canRecover({status:'unverified'}, {tools:[
   {tool:'Edit',error:true,arguments:{file_path:'C:/project/view.html'},result:'old_string is not in file'},
   {tool:'Edit',arguments:{file_path:'C:/project/view.html'},result:{changed:true}},
   {tool:'Verification',result:'PASSED'}]},{state:'passed'}),false);
 assert.equal(checks.canRecover({status:'unverified'},
   {tools:[{tool:'Edit',error:true,arguments:{file_path:'C:/project/view.html'},result:'old_string is not in file'}]},{state:'passed'}),true);
});
function decision(t,implementation=0.95,syntax=0.05){
 let input,operation,finished,scope;
 t.mock.method(require('../ai-accounting'),'begin',(_v,_p,_m,op,given)=>{operation=op;scope=given;return {callbacks:{},decision:value=>{input=value;},finish:value=>{finished=value;},fail(){}};});
 t.mock.method(require('../jev'),'evaluate',async()=>({model:'jev-latest',answers:{implementation:{type:'noul',noul:implementation},syntax:{type:'noul',noul:syntax}},usage:{input_tokens:11,output_tokens:3}}));
 return ()=>({input,operation,finished,scope});
}
test('change verification asks about the changed code in its own operation and logs the actual decision',async t=>{
 const capture=decision(t);const evidence={changes:[{file:'index.js',before:'const x=1;',after:'const x=2;'}],tools:[{tool:'Edit',result:{changed:true}}]};
 const result=await checks.verifyTask({},'Build','Done',evidence,{connection,logContext:{mode:'folder',folder:'C:/project'}});
 assert.equal(result.status,'passed');assert.equal(result.usage.input_tokens,11);assert.equal(capture().operation,'Change verification with Jev');
 assert.equal(capture().input.state,'<requirements>\nBuild\n</requirements>\n\n<code>\nFile: index.js\nconst x=2;\n</code>');
 assert.deepEqual(capture().input.questions,checks.CODE_QUESTIONS);assert.match(capture().finished.plan.answer,/passed/);
 assert.deepEqual(capture().scope.context,{mode:'folder',folder:'C:/project'});
});
test('large unchanged source is narrowed to changed lines and nearby context',async t=>{
 const capture=decision(t),context='/* context */\n'.repeat(15000);
 await checks.verifyTask({},'Change the colour','Done',{changes:[{file:'view.js',before:context+'colour("gray");',after:context+'colour("blue");'}]},{connection});
 const {state}=capture().input;
 assert.match(state,/15001: colour\("blue"\);/);assert.match(state,/14995: \/\* context \*\//);assert.doesNotMatch(state,/14994: /);
 assert.ok(state.length<12500);
});

test('pre-review check receives every changed line and excludes unrelated task context and final-answer claims',async t=>{
 const capture=decision(t),body='x'.repeat(800);
 await checks.verifyTask({},'Show dates only for custom range','Build not run',{changes:[{file:'view.js',before:'old',after:body+'\nfrom.hidden = !custom;'}],context:'UNRELATED_HISTORY',hostChecks:{state:'passed'},tools:[]},{connection});
 const {state}=capture().input;assert.match(state,/Show dates only for custom range/);assert.ok(state.includes(body+'\nfrom.hidden = !custom;'));assert.doesNotMatch(state,/UNRELATED_HISTORY|Build not run/);
});
test('Jev judges the code alone: neither commands nor their output are sent',async t=>{
 const capture=decision(t);
 await checks.verifyTask({},'Fix deletion totals','Done',{changes:[{file:'review.js',before:'old',after:'new'}],tools:[
   {tool:'Edit',result:{changed:true}},
   {tool:'Bash',arguments:{command:'node --test vscode/test/review-live.test.js'},result:{code:0,stdout:'25 passed'}},
   {tool:'Bash',arguments:{command:'git status --short'},result:{code:0,stdout:'M review.js'}}
 ]},{connection});
 assert.doesNotMatch(JSON.stringify(capture().input),/node --test|25 passed|git status/);
});
test('decision input keeps the code and leaves tests and documentation out',async t=>{
 const capture=decision(t);
 await checks.verifyTask({},'Fix count','Done',{changes:[
   {file:'src/count.js',before:'return 0;',after:'return total;'},
   {file:'test/count.test.js',before:'old test',after:'new test'},
   {file:'history.md',before:'old note',after:'new note'}
 ]},{connection});
 const {state}=capture().input;
 assert.match(state,/File: src\/count\.js\nreturn total;/);assert.doesNotMatch(state,/count\.test\.js|new test|history\.md|new note/);
});
test('uncertain or unavailable verification stays unverified',async t=>{
 const evidence={changes:[{file:'a.js',before:'old',after:'new'}]};
 decision(t,0.5);assert.equal((await checks.verifyTask({},'Build','Done',evidence,{connection})).status,'unverified');
 t.mock.method(require('../review-jev'),'connection',async()=>null);
 const result=await checks.verifyTask({},'Build','Done',evidence);assert.equal(result.status,'unverified');assert.match(checks.format(result),/Configure an enabled Jev/);
 assert.match(checks.format(await checks.verifyTask({},'Build','Done',{},{connection})),/No changed JavaScript, HTML or ABAP source/);
});
test('Jev cannot override failed host checks and cancellation does not become a verdict',async t=>{
 const changes=[{file:'a.js',before:'old',after:'new'}];
 decision(t);const failed=await checks.verifyTask({},'Fix','Done',{changes,hostChecks:{state:'failed'}},{connection});assert.equal(failed.status,'failed');assert.equal(failed.jev_status,'passed');
 const pending=await checks.verifyTask({},'Build','Done',{changes,pending:1},{connection});assert.equal(pending.status,'unverified');assert.equal(pending.host_override,true);
 const controller=new AbortController();controller.abort();await assert.rejects(checks.verifyTask({},'Build','Done',{changes},{connection,signal:controller.signal}),/stopped|cancel/i);
});
test('change verification never sends Markdown and skips a Markdown-only change',async t=>{
 const inputs=[];
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async(_provider,_key,_model,state)=>{
  inputs.push(state);return {model:'jev-test',usage:{},answers:{implementation:{noul:0.9},syntax:{noul:0.1}}};
 });
 const markdown={file:'docs/README.MD',before:'old',after:'SECRET DOCUMENT'};
 const code={file:'src/app.js',before:'old',after:'const x = 1;'};
 const mixed=await checks.verifyTask({},'Fix code','Done',{changes:[markdown,code]},{connection});
 assert.equal(mixed.status,'passed');assert.equal(inputs.length,1);assert.match(inputs[0],/src\/app\.js/);assert.doesNotMatch(inputs[0],/SECRET DOCUMENT|README\.MD/);
 const only=await checks.verifyTask({},'Edit docs','Done',{changes:[markdown]},{connection});
 assert.equal(only.status,'unverified');assert.equal(inputs.length,1);
});

test('evidence preserves exit status and persistent log paths without forwarding full command output',()=>{
 const evidence=checks.createEvidence();evidence.step({kind:'use',id:'x',name:'Bash',input:{command:'build'}});
 assert.equal(evidence.snapshot().pending,1);
 evidence.step({kind:'result',id:'x',name:'Bash',content:JSON.stringify({code:7,output_file:'C:/logs/output.log',stdout:'x'.repeat(100000),stderr:'failed'})});
 const saved=evidence.snapshot();assert.equal(saved.pending,0);assert.equal(saved.tools[0].result.code,7);assert.equal(saved.tools[0].result.output_file,'C:/logs/output.log');assert.ok(JSON.stringify(saved).length<2500);
});
