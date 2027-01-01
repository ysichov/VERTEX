"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),vm=require("node:vm"),usage=require("../usage-report"),{load}=require("./fake-dom");
test('activity subtables keep model and Jev usage and totals separate',()=>{
 const result=usage.aggregate([{provider:'codex',model:'gpt',operation:'Chat',input:100,output:10,cacheRead:20,cost:null},
  {provider:'typesafe-api',model:'jev',operation:'Topic routing with Jev',costKind:'jev',input:7,output:2,cacheRead:0,cost:0.001,estimated:true}]);
 assert.deepEqual(result.activitiesByKind.model.map(row=>row.provider),['Chat']);
 assert.deepEqual(result.activitiesByKind.jev.map(row=>row.provider),['Topic routing with Jev']);
 assert.equal(result.costs.model.input,100);assert.equal(result.costs.jev.input,7);
 assert.equal(result.costs.model.output,10);assert.equal(result.costs.jev.output,2);
 const page=usage.html('split');assert.match(page,/<h2>LLM activities<\/h2>/);assert.match(page,/<h2>Jev activities<\/h2>/);
});
test('usage report deduplicates raw and normalized usage and preserves per-model cost',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-usage-'));try{
 const folder=path.join(root,'claude_compatible');fs.mkdirSync(folder);
 const rows=[{type:'vertex_request',request:{prompt:'PRIVATE_PROMPT'}},{type:'vertex_provider_response',provider:'vercel-api',scope:'model_response',response:{id:'gen_a',model:'model-a',usage:{prompt_tokens:100,completion_tokens:10,prompt_tokens_details:{cached_tokens:30},gateway_cost:0.01}}},{type:'assistant',message:{id:'msg1',model:'model-a',usage:{input_tokens:70,output_tokens:10,cache_read_input_tokens:30,cost_usd:0.01,generation_id:'gen_a'}}},{type:'assistant',message:{id:'msg1',model:'model-a',usage:{input_tokens:70,cost_usd:0.01}}},{type:'vertex_provider_response',provider:'vercel-api',scope:'model_response',response:{id:'gen_b',model:'model-b',usage:{prompt_tokens:20,completion_tokens:5,gateway_cost:0}}},{type:'assistant',message:{id:'msg2',model:'model-b',usage:{input_tokens:20,output_tokens:5,cost_usd:0,generation_id:'gen_b'}}}].map(row=>({timestamp:'2026-11-07T10:00:00Z',...row}));
 fs.writeFileSync(path.join(folder,'vercel-api_20261107_100000_abc123.jsonl'),rows.map(JSON.stringify).join('\n'));
 fs.writeFileSync(path.join(folder,'codex_20261107_100001_abcd12.jsonl'),JSON.stringify({timestamp:'2026-11-07T10:01:00Z',type:'assistant',message:{id:'c',model:'codex-model',usage:{input_tokens:40,output_tokens:5}}}));
 const report=usage.readUsage(root);assert.equal(report.rows.length,3);assert.ok(!JSON.stringify(report).includes('PRIVATE_PROMPT'));
 const all=usage.aggregate(report.rows);assert.equal(all.total.input,130);assert.equal(all.total.output,20);assert.equal(all.total.cacheRead,30);assert.equal(all.total.cost,0.01);assert.equal(all.total.known,2);assert.equal(all.total.missing,1);assert.equal(all.models.length,3);
 const vercel=usage.aggregate(report.rows,{provider:'vercel-api'});assert.equal(vercel.total.calls,2);assert.equal(vercel.total.missing,0);assert.equal(vercel.models.find(r=>r.model==='model-b').cost,0);
 const empty=usage.aggregate(report.rows,{from:'2026-11-08',to:'2026-11-09'});assert.equal(empty.total.calls,0);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('usage report dates include both period boundaries and keep model changes separate',()=>{
 const rows=[{provider:'p',model:'a',time:new Date(2026,10,1,0,0).getTime(),input:1,cost:0.1},{provider:'p',model:'b',time:new Date(2026,10,30,23,59).getTime(),input:2,cost:null},{provider:'q',model:'c',time:new Date(2026,11,1,0,0).getTime(),input:3,cost:1}];
 const result=usage.aggregate(rows,{from:'2026-11-01',to:'2026-11-30'});assert.equal(result.total.calls,2);assert.equal(result.total.cost,0.1);assert.equal(result.total.missing,1);assert.equal(result.models.length,2);
 const html=usage.html('test');const script=html.match(/<script nonce="test">([\s\S]*?)<\/script>/)[1];assert.doesNotThrow(()=>new vm.Script(script));assert.match(html,/type="date"/);assert.match(html,/By provider/);assert.match(html,/By model/);
});

test('usage report calendar periods filter and navigate in its webview',()=>{
 const page=load(usage.html('n'),{acquireVsCodeApi:()=>({postMessage(){}})}),get=id=>page.document.getElementById(id),date=name=>page.document.querySelector('[data-date="'+name+'"]');
 const set=(name,value,event='change')=>{date(name).value=value;if(event)date(name).fire(event);};
 page.send({data:{configured:true,folder:'logs',rows:[{provider:'vercel-api',model:'a',time:new Date(2026,10,7,12).getTime(),input:10,output:2,cost:0.1}]}});
 set('period','all');assert.match(get('total').textContent,/12 tokens/);set('from','2026-11-08');assert.match(get('total').textContent,/0 tokens/);
 set('to','2026-11-07');assert.match(get('error').textContent,/on or before/);
 set('period','month');set('from','2024-03-01',null);set('to','2024-03-31',null);date('previous').click();assert.equal(date('from').value,'2024-02-01');assert.equal(date('to').value,'2024-02-29');date('next').click();assert.equal(date('to').value,'2024-03-31');
 set('period','year',null);set('from','2024-01-01',null);date('previous').click();assert.equal(date('from').value,'2023-01-01');assert.equal(date('to').value,'2023-12-31');
 set('period','all');assert.equal(date('from').value,'');assert.equal(date('next').disabled,true);
});

test('streaming native model calls are not doubled by the final CLI run and aggregate message',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-native-stream-'));
 try{const log=require('../session-log').create(root,'claude','20261107_120000',{});log.user('run');for(const [id,model,input] of [['a','m1',10],['b','m2',20]])log.providerResponse({provider:'claude',scope:'model_response',response:{id,model,usage:{input_tokens:input,output_tokens:1}}});log.providerResponse({provider:'claude',scope:'cli_run',response:{modelUsage:{m1:{inputTokens:10,outputTokens:1},m2:{inputTokens:20,outputTokens:1}}}});log.assistant({model:'m1, m2',usage:{input_tokens:30,output_tokens:2}});const result=usage.aggregate(usage.readUsage(root).rows);assert.equal(result.total.calls,2);assert.equal(result.total.input,30);assert.equal(result.models.length,2);}finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('CodeMie streamed CLI estimates match canonical models once without doubling tokens or calls',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-codemie-cost-'));
 try{
  const log=require('../session-log').create(root,'codemie','20261114_100000',{questions:true});log.user('question');
  for(const id of ['a','b'])log.providerResponse({provider:'codemie',scope:'model_response',response:{id,model:'claude-opus-5-5',usage:{input_tokens:10,output_tokens:2}}});
  const response={id:'run',total_cost_usd:1.6210562,modelUsage:{'claude-opus-5-5[1m]':{canonicalModel:'claude-opus-5-5',inputTokens:20,outputTokens:4,costUSD:1.6210562,costBasis:'list'}}};
  log.providerResponse({provider:'codemie',scope:'cli_run',response});log.providerResponse({provider:'codemie',scope:'cli_run',response});
  log.assistant({model:'claude-opus-5-5[1m]',usage:{input_tokens:20,output_tokens:4},text:'answer'});
  const data=usage.aggregate(usage.readUsage(root).rows).total;
  assert.equal(data.cost,1.6210562);assert.equal(data.estimated,1);assert.equal(data.calls,2);assert.equal(data.input,20);assert.equal(data.output,4);assert.equal(data.missing,0);
  const session=require('../log-report').readSessions(root).sessions[0];assert.equal(session.usage.cost,1.6210562);assert.equal(session.usage.costEstimated,1);assert.equal(session.usage.input,20);assert.equal(session.prompts[0].usage.cost,1.6210562);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('reported CodeMie costs take precedence over list-price CLI estimates; a subscription run is kept as an estimate',()=>{
 for(const provider of ['codemie','claude']){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-cost-source-'));
  try{
   const log=require('../session-log').create(root,provider,'20261114_100000',{questions:true});log.user('question');
   log.providerResponse({provider,scope:'model_response',response:{id:'a',model:'m',usage:{input_tokens:10,output_tokens:2,...(provider==='codemie'?{cost_usd:0.3}:{})}}});
   log.assistant({model:'m',usage:{input_tokens:10,output_tokens:2,...(provider==='codemie'?{cost_usd:0.3}:{})},text:'answer'});
   log.providerResponse({provider,scope:'cli_run',response:{total_cost_usd:9,modelUsage:{m:{costUSD:9}}}});
   // A reported cost wins over the CLI's own figure; without one the run's figure is kept, marked as an estimate.
   const total=usage.aggregate(usage.readUsage(root).rows).total;assert.equal(total.cost,provider==='codemie'?0.3:9);assert.equal(total.estimated,provider==='codemie'?0:1);
   const session=require('../log-report').readSessions(root).sessions[0];assert.equal(session.usage.cost,provider==='codemie'?0.3:9);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
 }
});

test('a CLI run is counted with the tokens the provider reports, not the streamed parts',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-run-tokens-'));
 try{
  const log=require('../session-log').create(root,'claude','20261114_100000',{questions:true});log.user('question');
  // What the stream shows for a structured answer the CLI had to retry, and what the finished run reports.
  for(const id of ['a','b','c'])log.providerResponse({provider:'claude',scope:'model_response',
   response:{id,model:'m',usage:{input_tokens:2,output_tokens:2,cache_read_input_tokens:100,cache_creation_input_tokens:10}}});
  log.providerResponse({provider:'claude',scope:'cli_run',response:{subtype:'error_max_structured_output_retries',is_error:true,
   usage:{input_tokens:10,output_tokens:6365,cache_read_input_tokens:103141,cache_creation_input_tokens:30113}}});
  const total=usage.aggregate(usage.readUsage(root).rows).total;
  assert.equal(total.output,6365);assert.equal(total.input,10);
  assert.equal(total.cacheRead,103141);assert.equal(total.cacheWrite,30113);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('Codex tokens are priced at OpenAI list rates as an estimate, with unknown models left alone',()=>{
 const price=require('../codex-pricing');
 // Short context: 100k uncached input, 50k cached, 10k output at gpt-6.1-sol's $2 / $0.10 / $10.
 const short=price.priceUsage('gpt-6.1-sol',{input_tokens:150000,cached_input_tokens:50000,output_tokens:10000});
 assert.equal(Number(short.estimated_cost_usd.toFixed(6)),0.305);
 assert.equal(short.cost_usd,undefined);
 assert.equal(short.cost_source,'openai_list_price');
 // A turn is the total of many requests: its size does not put it on the rates of one long request.
 const long=price.priceUsage('gpt-6.1-sol',{input_tokens:300000,cached_input_tokens:50000,output_tokens:10000});
 assert.equal(Number(long.estimated_cost_usd.toFixed(6)),0.605);
 // A model with no published rate, or a reported cost, is returned untouched: no invented money.
 assert.equal(price.priceUsage('gpt-6-astra',{input_tokens:10,cached_input_tokens:0,output_tokens:10}).estimated_cost_usd,undefined);
 assert.equal(price.priceUsage('gpt-6-luna',{input_tokens:10,cached_input_tokens:20,output_tokens:10}).estimated_cost_usd,undefined);
 assert.equal(price.priceUsage('gpt-6-luna',{input_tokens:10,cached_input_tokens:0,output_tokens:10,cost_usd:3}).estimated_cost_usd,undefined);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-codex-price-'));
 try{
  const log=require('../session-log').create(root,'codex','20261114_100000',{questions:true});log.user('question');
  log.providerResponse({provider:'codex',scope:'model_response',response:{id:'a',model:'gpt-6-luna',
   usage:{input_tokens:1000000,cached_input_tokens:0,output_tokens:1000000}}});
  const report=usage.aggregate(usage.readUsage(root).rows);
  assert.equal(Number(report.total.cost.toFixed(6)),0.6);
  assert.equal(report.total.estimated,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('CodeMie aggregate-only estimates and Jev estimates are labeled without being treated as bills',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-cost-estimates-'));
 try{
  const logs=require('../session-log'),log=logs.create(root,'codemie','20261114_100000',{questions:true});log.user('question');
  log.providerResponse({provider:'codemie',scope:'cli_run',response:{total_cost_usd:0.5}});
  log.assistant({model:'m',usage:{input_tokens:10,output_tokens:2},text:'answer'});
  const jev=logs.create(root,'typesafe-api','20261114_100000',{});jev.user('route');jev.assistant({model:'jev',usage:{input_tokens:100,estimated_cost_usd:0.0000042}});
  const report=usage.aggregate(usage.readUsage(root).rows);assert.equal(report.total.calls,2);assert.equal(report.total.input,110);assert.equal(report.total.cost,0.5000042);assert.equal(report.total.estimated,2);assert.equal(report.total.missing,0);
  assert.match(usage.html('n'),/not the service bill/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('model spending and Jev spending remain separate across provider and activity filters',()=>{
 const rows=[
  {provider:'codemie',model:'claude-opus-5-5',operation:'Chat',cost:1.6210562,estimated:true},
  {provider:'typesafe-api',model:'jev-1.14.0',operation:'Topic routing with Jev',cost:0.000454062,estimated:true},
  {provider:'gemini-api',model:'gemini-flash',operation:'Review block with Jev',cost:0.0001},
  {provider:'gemini-api',model:'gemini-flash',operation:'Chat',cost:0.2}
 ];
 const report=usage.aggregate(rows);
 assert.equal(report.costs.model.cost,1.8210562);
 assert.equal(report.costs.jev.cost,0.000554062);
 assert.equal(report.costs.model.estimated,1);assert.equal(report.costs.jev.estimated,1);
 assert.equal(usage.aggregate(rows,{provider:'codemie'}).costs.jev.known,0);
 assert.equal(usage.aggregate(rows,{operation:'Review block with Jev'}).costs.model.known,0);
 const records=[{type:'user',timestamp:'2026-11-14T10:00:00Z',vertex_operation:'Topic routing with Jev',message:{content:'route'}},{type:'assistant',timestamp:'2026-11-14T10:00:01Z',message:{model:'gemini-flash',usage:{estimated_cost_usd:0.0001},content:[]}}];
 const session=require('../log-report').parseSession(records.map(JSON.stringify).join('\n'),'gemini-api_20261114_120000.jsonl');
 assert.equal(session.prompts[0].costKind,'jev');
});

test('cache writes reported by OpenAI are separated from new input and never counted twice',()=>{
 const pick=({input,cacheRead,cacheWrite})=>({input,cacheRead,cacheWrite});
 assert.deepEqual(pick(usage.normalize({prompt_tokens:1000,prompt_tokens_details:{cached_tokens:300,cache_write_tokens:600}})),{input:100,cacheRead:300,cacheWrite:600});
 // The two counts can overlap: together they are more than the whole prompt.
 assert.deepEqual(pick(usage.normalize({prompt_tokens:4583,prompt_tokens_details:{cached_tokens:3945,cache_write_tokens:4580}})),{input:0,cacheRead:3945,cacheWrite:638});
 assert.deepEqual(pick(usage.normalize({input_tokens:1000,cached_input_tokens:300,cache_write_input_tokens:600})),{input:100,cacheRead:300,cacheWrite:600});
 // Anthropic keeps the parts apart already.
 assert.deepEqual(pick(usage.normalize({input_tokens:100,cache_read_input_tokens:300,cache_creation_input_tokens:600})),{input:100,cacheRead:300,cacheWrite:600});
});

test('a logged Codex answer keeps the cache reads and writes in its estimate',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-codex-cache-'));
 try{
  const log=require('../session-log').create(root,'codex','20261229_100000',{questions:true});log.user('question');
  log.providerResponse({provider:'codex',scope:'model_response',response:{id:'t:1',model:'gpt-6.1-sol',
   usage:{input_tokens:200000,cached_input_tokens:180000,cache_write_input_tokens:10000,output_tokens:1000}}});
  log.assistant({model:'gpt-6.1-sol',usage:{input_tokens:10000,output_tokens:1000,cache_read_input_tokens:180000,cache_creation_input_tokens:10000,generation_id:'t:1'},text:'answer'});
  const total=usage.aggregate(usage.readUsage(root).rows).total;
  // 10k new at $2, 10k written at $2.50, 180k read at $0.10, 1k output at $10.
  assert.equal(Number(total.cost.toFixed(6)),0.073);assert.equal(total.calls,1);
  assert.equal(total.input,10000);assert.equal(total.cacheRead,180000);assert.equal(total.cacheWrite,10000);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('a CLI run of several models keeps the tokens of each, also of one that streamed nothing',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-run-models-'));
 try{
  const log=require('../session-log').create(root,'claude','20261229_100000',{questions:true});log.user('question');
  for(const [id,model] of [['a','main'],['b','side']])log.providerResponse({provider:'claude',scope:'model_response',response:{id,model,usage:{input_tokens:1,output_tokens:2}}});
  log.providerResponse({provider:'claude',scope:'cli_run',response:{usage:{input_tokens:10,output_tokens:50,cache_read_input_tokens:1000},modelUsage:{
   'main[1m]':{inputTokens:10,outputTokens:50,cacheReadInputTokens:1000},side:{inputTokens:5,outputTokens:20,cacheReadInputTokens:7000},silent:{inputTokens:3,outputTokens:4,cacheCreationInputTokens:500}}}});
  const report=usage.aggregate(usage.readUsage(root).rows),model=name=>report.models.find(row=>row.model===name);
  assert.equal(report.total.input,18);assert.equal(report.total.output,74);
  assert.equal(report.total.cacheRead,8000);assert.equal(report.total.cacheWrite,500);assert.equal(report.total.calls,2);
  assert.equal(model('main').cacheRead,1000);assert.equal(model('side').cacheRead,7000);assert.equal(model('silent').cacheWrite,500);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
