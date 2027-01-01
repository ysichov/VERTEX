"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),router=require('../orchestrator-plan');
const tools=[{name:'read',description:'Read source',inputSchema:{type:'object'}},{name:'write',description:'Change source',inputSchema:{type:'object'}}];
test('skill required tools bypass Jev decisions while other tools remain selectable',()=>{
 const list=[{name:'sap_bsp_read'},{name:'SAPRead'},{name:'extra'}],requiredTools=['sap_bsp_read','SAPRead'];
 const request=router.input('Find CDS',{},list,{requiredTools,permissions:{write:false,execute:false}});
 assert.deepEqual(request.state.baseline_tools,requiredTools);
 assert.deepEqual(request.state.tools.map(t=>t.name),['extra']);
 assert.deepEqual(Object.keys(request.questions),['tool_2']);
 assert.deepEqual(router.apply(list,{tool_2:{type:'choice',choice:'exclude'}},{requiredTools}).map(t=>t.name),requiredTools);
});
test('The MCP reading and writing package is fixed like the SAP tools; the specialities stay with Jev',()=>{
 const list=[{name:'SAPRead'},{name:'SAPSearch'},{name:'SAPWrite'},{name:'SAPActivate'},{name:'SAPTransport'},{name:'SAPGit'}];
 const request=router.input('Fix the class',{},list,{permissions:{write:true,execute:true}});
 assert.deepEqual(request.state.baseline_tools,['SAPRead','SAPSearch','SAPWrite','SAPActivate']);
 assert.deepEqual(request.state.tools.map(t=>t.name),['SAPTransport','SAPGit']);
 const kept=router.apply(list,{tool_4:{type:'choice',choice:'exclude'},tool_5:{type:'choice',choice:'exclude'}},{});
 assert.deepEqual(kept.map(t=>t.name),['SAPRead','SAPSearch','SAPWrite','SAPActivate']);
 // A request without write permission drops the writing tools, whatever the package holds.
 assert.equal(router.restrict({name:'SAPWrite',annotations:{readOnlyHint:false}},{write:false,execute:false}),null);
});
test('One decision packet contains the task and one question for every tool; all selections are validated',()=>{
 const request=router.input('Explain source',{history:[]},tools);
 assert.equal(request.state.task,'Explain source');assert.equal(request.state.tools.length,2);
 assert.deepEqual(Object.keys(request.questions),['tool_0','tool_1']);
 assert.match(request.questions.tool_1.instructions,/write/);
 assert.deepEqual(router.apply(tools,{tool_0:{type:'choice',choice:'include'},tool_1:{type:'choice',choice:'exclude'}}),[tools[0]]);
 assert.throws(()=>router.apply(tools,{tool_0:{type:'choice',choice:'include'}}),/write/);
 assert.throws(()=>router.input('x'.repeat(router.LIMIT),{},tools),/limit/);
 assert.throws(()=>router.input('task',{},[tools[0],tools[0]]),/Duplicate/);
});
test('Jev is called once and logs the exact selected tools and probabilities',async t=>{
 let calls=0,report,logged;
 t.mock.method(require('../review-jev'),'connection',async()=>({provider:'typesafe-api',model:'jev-latest',key:'test'}));
 t.mock.method(require('../ai-accounting'),'begin',(_v,_p,_m,operation)=>{assert.equal(operation,'Orchestrator tool selection');return {callbacks:{},decision:r=>logged=r,selection:r=>report=r,finish(){},fail(){}};});
 t.mock.method(require('../jev'),'evaluate',async(_p,_k,_m,state,questions)=>{calls++;assert.equal(state.task,'Explain source');assert.equal(Object.keys(questions).length,2);return {model:'jev-latest',answers:{tool_0:{type:'choice',choice:'include',probabilities:{include:0.9,exclude:0.1}},tool_1:{type:'choice',choice:'exclude'}},usage:{input_tokens:20},elapsedMs:8};});
 const result=await router.select({},'Explain source',{},tools);
 assert.equal(calls,1);assert.deepEqual(result.tools,[tools[0]]);assert.deepEqual(report.selected,['read']);assert.equal(report.answers.tool_0.probabilities.include,0.9);assert.equal(logged.state.task,'Explain source');
});
test('Missing Jev configuration and malformed decisions fail without returning unfiltered tools',async t=>{
 t.mock.method(require('../review-jev'),'connection',async()=>null);
 await assert.rejects(router.select({},'task',{},tools),/Configure/);
});
test('The connection is checked before any candidate is gathered, and a supplied one is not re-resolved',async t=>{
 let resolved=0;
 t.mock.method(require('../review-jev'),'connection',async()=>{resolved++;return null;});
 await assert.rejects(router.connect({}),/Configure/);
 assert.equal(resolved,1);
 let calls=0;resolved=0;
 t.mock.method(require('../review-jev'),'connection',async()=>{resolved++;return {provider:'typesafe-api',model:'jev-latest',key:'test'};});
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},selection(){},finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async()=>{calls++;return {model:'jev-latest',answers:{allow_write:{type:'choice',choice:'no'},allow_execution:{type:'choice',choice:'no'},tool_0:{type:'choice',choice:'include'},tool_1:{type:'choice',choice:'exclude'}},usage:{},elapsedMs:1};});
 const supplied={provider:'typesafe-api',model:'jev-latest',key:'test'};
 const result=await router.select({},'task',{},tools,{connection:supplied});
 assert.equal(calls,1);assert.deepEqual(result.tools,[tools[0]]);
 assert.equal(resolved,0,'select must not resolve the connection again when the caller supplied one');
});

test('No-execution policy retains SQL and inspection actions but blocks checks, writes and hidden broad-tool actions',()=>{
 const permissions={write:false,execute:false};
 const broad={name:'SAPDiagnose',annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{action:{enum:['object_state','atc','trace_start']}}}};
 const safe=router.restrict(broad,permissions);
 assert.deepEqual(safe.inputSchema.properties.action.enum,['object_state']);assert.ok(safe.inputSchema.required.includes('action'));
 assert.deepEqual(broad.inputSchema.properties.action.enum,['object_state','atc','trace_start']);
 assert.doesNotThrow(()=>router.assertAllowed(broad,{action:'object_state'},permissions));
 for(const args of [{action:'atc'},{action:'trace_start'},{}])assert.throws(()=>router.assertAllowed(broad,args,permissions),/not authorized/);
 assert.equal(router.restrict({name:'run_atc_check'},permissions),null);
 assert.equal(router.restrict({name:'run_abap_unit'},permissions),null);
 assert.equal(router.restrict({name:'SAPWrite',annotations:{readOnlyHint:false}},permissions),null);
 assert.ok(router.restrict({name:'run_sap_select',annotations:{readOnlyHint:true}},permissions));
 assert.throws(()=>router.assertAllowed({name:'SAPRead'},{type:'SYNTAX'},permissions),/syntax/);
});
test('Left-out functions keep the permissions, the budget and the plan rule of the request',async()=>{
 const tool=(name,readOnlyHint,actions)=>({name,description:name,...(readOnlyHint===undefined?{}:{annotations:{readOnlyHint}}),inputSchema:{type:'object',properties:actions?{action:{type:'string',enum:actions}}:{}}});
 const tools=[tool('read',true),tool('unknown'),tool('writer',false),tool('SAPDiagnose',undefined,['dumps','unittest']),tool('smd_step',false),tool('sap_screen',true)];
 const open=async(permissions,selected=['read'])=>{const schemas=[],events=[];
  const session=router.createSession({tools,schemas,options:{permissions,selection:{tools:tools.filter(t=>selected.includes(t.name)),permissions},onEvent:e=>events.push(e)}});
  session.start();return {session,schemas,events};};
 const listed=async state=>(await state.session.run(router.FIND,{},null)).functions.map(t=>t.name);
 const safe=await open({write:false,execute:false});
 assert.deepEqual(await listed(safe),['SAPDiagnose']);
 assert.deepEqual((await safe.session.run(router.FIND,{names:['SAPDiagnose']},null)).functions[0].inputSchema.properties.action.enum,['dumps']);
 const ran=[];const invoke=async(name,args)=>{ran.push(name);return 'ok '+JSON.stringify(args);};
 await assert.rejects(safe.session.run(router.USE,{name:'SAPDiagnose',arguments:{action:'unittest'}},invoke),/not authorized/);
 await assert.rejects(safe.session.run(router.USE,{name:'unknown',arguments:{}},invoke),/does not authorize/);
 await assert.rejects(safe.session.run(router.USE,{name:'smd_step',arguments:{}},invoke),/no function called/);
 await assert.rejects(safe.session.run(router.USE,{name:'read',arguments:{}},invoke),/call it directly/);
 assert.deepEqual(ran,[]);
 await safe.session.run(router.USE,{name:'SAPDiagnose',arguments:{action:'dumps'}},invoke);
 assert.deepEqual(safe.events.filter(e=>e.kind==='tool_added').map(e=>e.tool),['SAPDiagnose']);
 assert.deepEqual(await listed(await open({write:true,execute:true})),['unknown','writer','SAPDiagnose']);
 const all=await open({write:true,execute:true},['read','unknown','writer','SAPDiagnose']);
 assert.deepEqual(all.schemas.map(t=>t.name),['read','unknown','writer','SAPDiagnose']);
});

test('Only selected function guidance is exposed; hidden names are removed from nested schema descriptions',()=>{
 const selected={name:'SAPRead',description:'Read source. For dependencies use SAPContext.',inputSchema:{type:'object',properties:{name:{type:'string',description:'Discover with SAPSearch first.'}}}};
 const result=router.expose([selected],[selected,{name:'SAPContext'},{name:'SAPSearch'}]);
 assert.doesNotMatch(JSON.stringify(result),/SAPContext|SAPSearch/);assert.equal(result[0].name,'SAPRead');
 assert.match(selected.description,/SAPContext/);assert.match(result[0].description,/another capability/);
});

function openSession(tools,extra={}) {
 const stops=[],session=router.createSession({tools,schemas:[],options:{selection:{tools,permissions:{write:true,execute:true}},onLimit:reason=>stops.push(reason),...extra}});
 session.start();return {session,stops};
}
const reader={name:'Read',annotations:{readOnlyHint:true}},writer={name:'Edit'};
test('A run stops when it only repeats itself, and the model is told of the repeat first',async()=>{
 const {session,stops}=openSession([reader]);let backend=0;const read=()=>session.run('Read',{path:'a'},async()=>{backend++;return 'text';});
 assert.equal(await read(),'text');
 const again=await read();assert.match(again.note,/already made/);assert.equal(again.result,'text');
 for(let i=0;i<3;i++)await read();
 assert.equal(session.guard().reason,null);await read();
 assert.equal(backend,1);assert.equal(stops.length,1);assert.match(session.guard().reason,/No new information/);
 await assert.rejects(session.run('Read',{path:'b'},async()=>assert.fail('stopped')),/No new information/);
});
test('Ten different questions with one answer stop a run; a new answer or a change starts over',async()=>{
 const {session}=openSession([reader,writer]);let n=0;const empty=()=>session.run('Read',{mask:n++},async()=>[]);
 for(let i=0;i<10;i++)await empty();
 await session.run('Edit',{line:1},async()=>({success:true}));
 for(let i=0;i<9;i++)await empty();
 assert.equal(session.guard().reason,null);
 await session.run('Read',{mask:'hit'},async()=>['found']);
 for(let i=0;i<9;i++)await empty();
 assert.equal(session.guard().reason,null);await empty();assert.match(session.guard().reason,/No new information/);
 assert.ok(session.actions().some(a=>a.tool==='Edit' && !a.failed),'the change is reported');
});
test('Waiting for the debugger is not a repeat, and a new model run may read again',async()=>{
 const wait={name:'debug_wait',annotations:{readOnlyHint:true}};
 const {session}=openSession([reader,wait]);
 for(let i=0;i<30;i++)await session.run('debug_wait',{},async()=>'still listening');
 for(let i=0;i<8;i++){session.restart();assert.equal(await session.run('Read',{path:'a'},async()=>'text'),'text');}
 assert.equal(session.guard().reason,null);
});
test('Model replies without a usable tool call stop a run after five; a call starts the count over',async()=>{
 const {session}=openSession([reader]);
 for(let i=0;i<5;i++)session.round();
 await session.run('Read',{path:'a'},async()=>'text');
 for(let i=0;i<5;i++)session.round();
 assert.equal(session.guard().reason,null);session.round();assert.match(session.guard().reason,/No progress/);
});
test('Calls refused for their arguments have their own budget; SAPManage brings SAPTransport',async t=>{
 const tool={name:'read',annotations:{readOnlyHint:true}};
 const {session}=openSession([tool]);
 const bad=i=>assert.rejects(session.run('read',{i},async()=>{throw Error('Invalid arguments for read:\n  - Unknown parameter(s): system');}));
 for(let i=0;i<5;i++)await bad(i);
 assert.equal(session.guard().reason,null);assert.equal(session.guard().failures,0);
 await bad(5);assert.match(session.guard().reason,/invalid arguments/);
 const tools=['SAPManage','SAPTransport'].map(name=>({name,inputSchema:{type:'object',properties:{}}}));
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},selection(){},finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async()=>({model:'m',usage:{},answers:{tool_0:{type:'choice',choice:'include'},tool_1:{type:'choice',choice:'exclude',confidence:1}}}));
 const result=await router.select({},'move',{},tools,{connection:{provider:'typesafe-api',model:'m',key:'k'}});
 assert.deepEqual(result.tools.map(x=>x.name),['SAPManage','SAPTransport']);
});
test('One Jev packet chooses all needed tools, asks no execution mode, and a long run is not cut',async t=>{
 const tools=Array.from({length:5},(_,i)=>({name:'read_'+i,annotations:{readOnlyHint:true},inputSchema:{type:'object'}}));let calls=0,logged;
 t.mock.method(require('../ai-accounting'),'begin',()=>({callbacks:{},decision(){},selection:r=>logged=r,finish(){},fail(){}}));
 t.mock.method(require('../jev'),'evaluate',async(_p,_k,_m,state,questions)=>{calls++;assert.ok(!questions.execution_mode);assert.ok(questions.tool_4);assert.ok(state.tools[0].schema_characters);return {model:'jev-latest',usage:{input_tokens:10},answers:{...Object.fromEntries(tools.map((t,i)=>['tool_'+i,{type:'choice',choice:'include'}]))}};});
 const result=await router.select({},'Use the five needed capabilities',{},tools,{connection:{provider:'typesafe-api',model:'jev-latest',key:'test'}});assert.equal(calls,1);assert.equal(result.tools.length,5);assert.equal(logged.selected.length,5);
 const schemas=[],session=router.createSession({tools,schemas,options:{selection:result}});session.start();assert.equal(schemas.length,5);
 for(let call=0;call<40;call++)await session.run(tools[0].name,{call},async()=> "read "+call);
 assert.equal(session.guard().calls,40);
 assert.equal(session.guard().reason,null);
});
test("An already open SAP screen can be inspected whatever Jev selects", async t => {
 const readers = ["sap_sessions", "sap_screen"];
 const tools = [...readers, "sap_transaction", "flow"].map(name => ({name}));
 t.mock.method(require("../ai-accounting"), "begin", () => ({callbacks:{},decision(){},selection(){},finish(){},fail(){}}));
 t.mock.method(require("../jev"), "evaluate", async (_provider, _key, _model, state, questions) => {
  assert.deepEqual(state.baseline_tools, readers);
  assert.ok(readers.every((_, index) => !questions["tool_"+index]));
  return {model:"jev-latest",usage:{},answers:{
   tool_2:{type:"choice",choice:"exclude",confidence:1},tool_3:{type:"choice",choice:"include"}
  }};
 });
 const options = {connection:{provider:"typesafe-api",model:"jev-latest",key:"test"}};
 const result = await router.select({}, "Record from the current screen", {}, tools, options);
 assert.deepEqual(result.tools.map(tool => tool.name), [...readers, "flow"]);
 const schemas = [];
 const session = router.createSession({tools,schemas,options:{selection:result,permissions:{execute:false,write:false}}});
 session.start();
 assert.deepEqual(schemas.map(tool => tool.name), readers);
});

test('An exclusion counts at any confidence, a maybe stays available',()=>{
 const tools=[{name:'read_1'},{name:'read_2'},{name:'read_3'}],answers={tool_0:{type:'choice',choice:'include'},tool_1:{type:'choice',choice:'exclude',confidence:0.55},tool_2:{type:'choice',choice:'maybe'}};
 assert.deepEqual(router.apply(tools,answers).map(t=>t.name),['read_1','read_3']);
});
test('Jev gets descriptions and schema sizes instead of schemas; the baseline is not asked about, and alone needs no Jev call',async t=>{
 const base=[{name:'run_sap_select',annotations:{readOnlyHint:true}},{name:'read_sap_object',annotations:{readOnlyHint:true}}];
 const big={name:'SAPTransport',description:'Transports',inputSchema:{type:'object',properties:{action:{enum:['list','get']},value:{type:'string',description:'x'.repeat(8000)}}}};
 const request=router.input('List transports',{},[...base,big]);
 assert.deepEqual(Object.keys(request.questions),['tool_2']);assert.ok(request.state.tools[0].schema_characters>8000);assert.doesNotMatch(JSON.stringify(request),/xxxxxxxx/);
 t.mock.method(require('../jev'),'evaluate',async()=>assert.fail('No questions should be sent'));
 const result=await router.select({},'read',{},base,{connection:{provider:'typesafe-api',model:'jev-latest',key:'test'}});
 assert.equal(result.baseline_only,true);assert.deepEqual(result.tools.map(tool=>tool.name),base.map(tool=>tool.name));
});
test('Identical reads run once, also side by side; failures, another system and any write read again',async()=>{
 let scope='A4H/100',backend=0;const {session}=openSession([reader,writer],{cacheScope:()=>scope});
 const read=()=>session.run('Read',{b:2,a:1},async()=>{backend++;await new Promise(resolve=>setTimeout(resolve,5));return {items:['actual']};});
 const both=await Promise.all([read(),session.run('Read',{a:1,b:2},async()=>assert.fail('the first call answers both'))]);
 assert.equal(backend,1);assert.deepEqual(both[0],both[1]);
 assert.deepEqual((await read()).result,both[0]);assert.equal(backend,1);
 scope='A4H/200';await read();assert.equal(backend,2);
 await session.run('Edit',{},async()=>'changed');await read();assert.equal(backend,3);
 let failing=0;for(let i=0;i<2;i++)await session.run('Read',{bad:1},async()=>{failing++;return 'Unknown column BAD';});assert.equal(failing,2);
});
test('A read that races a write is not kept as evidence',async()=>{
 const {session}=openSession([reader,writer]);let finish,reads=0;
 const reading=session.run('Read',{},async()=>{reads++;return new Promise(resolve=>finish=resolve);});
 await session.run('Edit',{},async()=>'changed');finish('old source');await reading;
 assert.equal(await session.run('Read',{},async()=>{reads++;return 'new source';}),'new source');assert.equal(reads,2);
});
test('Three failures in a row stop a run, a success between them does not; a stopped or cancelled session runs nothing',async()=>{
 const {session,stops}=openSession([reader]);let n=0;
 const fail=()=>assert.rejects(session.run('Read',{n:n++},async()=>{throw Error('invalid field');}),/invalid field/);
 await fail();await fail();await session.run('Read',{n:n++},async()=>'data');await fail();await fail();assert.equal(stops.length,0);
 await fail();assert.equal(stops.length,1);assert.match(session.guard().reason,/Three tool failures/);
 await assert.rejects(session.run('Read',{n:n++},async()=>assert.fail('stopped')),/Three tool failures/);
 const controller=new AbortController(),other=openSession([reader],{signal:controller.signal}).session;controller.abort();
 await assert.rejects(other.run('Read',{},async()=>assert.fail('cancelled')),/stopped/);
});
test('The debugger plan is one JSON object with ordered steps and no unknown field',()=>{
 const step=(id,depends_on=[])=>({id,task:'Step '+id,depends_on,completion_checks:['Done']}),plan={goal:'Inspect changes',stages:[step(1),step(2,[1])]};
 assert.deepEqual(router.parsePlan(JSON.stringify(plan)),plan);
 for(const invalid of ['Here are my steps',{},{...plan,stages:[]},{...plan,stages:[step(1,[1])]},{...plan,stages:[step(2)]},{...plan,prose:'skip'},{...plan,stages:[{...step(1),operation:'read'}]}])assert.throws(()=>router.parsePlan(invalid),/JSON plan/);
 const item=router.PLAN_SCHEMA.properties.stages.items;assert.deepEqual([...item.required].sort(),Object.keys(item.properties).sort());
});
