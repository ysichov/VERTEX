"use strict";
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const { reviewHtml } = require('../code-review');

test('Jev review places each decision beside its own prompt, including split files',()=>{
 const source=require('node:fs').readFileSync(require.resolve('../code-review-page'),'utf8');
 const ui=source.slice(source.indexOf('function reviewJevUi(api)'),source.indexOf('const JEV_REVIEW_CSS'));
 function run(result,prompts){
  class Element{
   constructor(tag){this.tag=tag;this.children=[];this.style={};this.dataset={};this.classList={add(){}};this.isConnected=true;}
   appendChild(child){this.children.push(child);return child;}
   append(...children){children.forEach(child=>this.appendChild(child));}
   replaceChildren(){this.children=[];}
   setAttribute(){} scrollIntoView(){} after(child){output=child;}
  }
  let click,receive,output;const sent=[],root=new Element('section'),button=new Element('button');
  root.dataset.hunk='0';root.querySelector=()=>null;
  button.dataset.jevScope='block';button.closest=selector=>selector==='.ask-jev'?button:selector==='.hunk'?root:null;
  const document={body:{},querySelectorAll:()=>[],createElement:tag=>new Element(tag),createTextNode:text=>({textContent:text}),addEventListener:(_,fn)=>click=fn};
  const window={addEventListener:(_,fn)=>receive=fn},api={postMessage:message=>sent.push(message)};
  vm.runInNewContext(ui+'\nreviewJevUi(api);',{document,window,api,MutationObserver:class{observe(){}}});
  receive({data:{jevAvailability:true}});click({target:button,preventDefault(){},stopImmediatePropagation(){}});
  const id=sent.find(message=>message.action==='askJev').id;
  receive({data:{jevReview:{id,result,prompts}}});
  return {output,sent,id};
 }
 const prompt=state=>({state,questions:{check:{instructions:'Question'}}});
 const rows=answer=>[{label:'Question',answer}];
 const decisions=[{file:'a.js',rows:rows('Yes')},{file:'a.js',rows:rows('No')},{file:'b.js',rows:rows('Yes')}];
 const {output,sent,id}=run({decisions,rows:rows('combined'),scope:'review',model:'jev',elapsedMs:1,parts:3,files:2,taskProvided:true},[prompt('A'),prompt('B'),prompt('C')]);
 assert.deepEqual(output.children.map(node=>node.tag),['div','strong','table','strong','table','details','strong','table','details','strong','table','details','p']);
 assert.equal(output.children[3].textContent,'Jev result 1 · a.js');assert.equal(output.children[5].children[0].textContent,'Jev Prompt 1 · a.js');
 assert.equal(output.children[6].textContent,'Jev result 2 · a.js');assert.equal(output.children[8].children[0].textContent,'Jev Prompt 2 · a.js');
 assert.equal(output.children[9].textContent,'Jev result 3 · b.js');
 assert.equal(output.children[4].children[0].children[1].textContent,'Yes');assert.equal(output.children[7].children[0].children[1].textContent,'No');
 const toolbar=output.children[0];toolbar.children[1].value='1';toolbar.children[2].onclick();assert.equal(sent.at(-1).action,'testJevPrompt');assert.equal(sent.at(-1).id,id);assert.equal(sent.at(-1).index,1);
 const singleRun=run({rows:rows('No'),scope:'block',model:'jev',elapsedMs:1,taskProvided:true},[prompt('single')]),single=singleRun.output;
 single.children[0].children[1].onclick();assert.equal(singleRun.sent.at(-1).index,0);
 assert.deepEqual(single.children.map(node=>node.tag),['div','strong','table','details','p']);
});

test('editor-only new files retain review actions but do not embed source or mode toggles',()=>{
 const r=require('../code-review'),file={id:'new',label:'large.json',path:'large.json',kind:'new',openInEditor:true,before:'',after:'PRIVATE_NEW_FILE',parts:r.hunks('','PRIVATE_NEW_FILE')};
 const html=r.filesReviewHtml([file],{readonly:{title:'Changes'}});
 assert.match(html,/data-editor="true"/);assert.match(html,/Open in editor/);assert.doesNotMatch(html,/PRIVATE_NEW_FILE|data-view="full"/);assert.match(html,/ASK AI/);
});

test('large Git previews are lazy, paginated and new files are shown without whole-file diff colour',async()=>{
 const review=require('../code-review'),after=Array.from({length:65000},(_,i)=>'unique_row_'+i).join('\n');
 const file={id:'large',path:'catalog.json',label:'catalog.json',kind:'new',before:'',after,parts:review.hunks('',after)};
 const shell=review.filesReviewHtml([file],{readonly:{title:'Large preview'}});assert.doesNotMatch(shell,/unique_row_100/);
 const page=review.fileDiffHtml(file,false,true,1);assert.equal((page.match(/<tr class=/g)||[]).length,1000);assert.match(page,/unique_row_1000</);assert.doesNotMatch(page,/unique_row_999</);assert.doesNotMatch(page,/<tr class="added"/);assert.match(page,/Page 2 \/ 65/);
 let response;await review.sendFileView({webview:{postMessage:m=>{response=m;}}},{file:'large',view:'compact',page:64},file,true);
 assert.equal(response.fileView.view,'compact');assert.equal(response.fileView.page,64);assert.match(response.fileView.html,/unique_row_64999</);assert.doesNotMatch(response.fileView.html,/unique_row_63999</);
});

test('large additions, deletions and unrelated replacements have bounded diff memory and exact results',()=>{
 const {hunks,reviewedSource}=require('../code-review');
 const large=Array.from({length:30000},(_,i)=>'row '+i).join('\n');
 for(const [before,after] of [['',large],[large,''],[large,large.replace(/row/g,'new row')]]){
  const parts=hunks(before,after);assert.equal(parts.length,1);assert.equal(reviewedSource(before,parts,[0]),after);assert.equal(reviewedSource(before,parts,[]),before);
 }
 const a='same\n'+large+'\ntail',b='same\n'+large.replace(/row/g,'new row')+'\ntail';
 const parts=hunks(a,b);assert.equal(parts[0].beforeFrom,1);assert.equal(parts[0].beforeTo,30001);assert.equal(reviewedSource(a,parts,[0]),b);
});
test('review escapes source and metadata, uses nonce CSP and emits valid script', () => {
  const hostile = '</script><img src=x onerror="alert(1)">';
  const html = reviewHtml([{ beforeFrom: 0, beforeTo: 1, afterFrom: 0, afterTo: 1,
    before: ['REPORT demo.'], after: [hostile] }], { before: 'REPORT demo.', after: hostile,
    objectName: hostile, objectType: 'PROG', system: hostile });
  assert.equal(html.includes(hostile), false);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /&lt;img/);
  assert.equal(html.includes('Add Comment'), false);
  assert.equal(html.includes('<textarea'), false);
  const scripts = [...html.matchAll(/<script nonce="([a-f0-9]+)">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0][2]));
});
test('both editor actions are scoped to SAP files', () => {
  const { contributes } = require('../package.json');
  for (const id of ['vertex.saveAndActivate', 'vertex.reviewCodeChanges']) {
    assert.ok(contributes.commands.some(c => c.command === id));
    assert.ok(contributes.menus['editor/context'].some(c => c.command === id && c.when === 'resourceScheme == vertex-sap'));
  }
});

test('read-only Git preview folds files and bounds long display lines',()=>{
 const review=require('../code-review');const line='x'.repeat(10000);
 const html=review.filesReviewHtml([{id:'f1',path:'bundle.js',label:'bundle.js',kind:'new',after:line,parts:review.hunks('',line)}],{readonly:{title:'Changes'}});
 assert.match(html,/foldAll\(false\)/);assert.match(html,/content-visibility:auto/);
 assert.match(html,/long line shortened in preview/);assert.ok(!html.includes(line));
});

test('commit header preserves small charges, zero and unavailable prices',()=>{
 const review=require('../code-review'),vm=require('node:vm');const html=review.filesReviewHtml([{id:'f',path:'x',label:'x',kind:'new',parts:review.hunks('','x'),after:'x'}],{readonly:{title:'Changes',commit:true}});assert.match(html,/id="commit-generation"/);
 const fn=html.match(/function generationInfoText\(info\)\{[\s\S]*?\n \}/)[0],context={};vm.runInNewContext(fn,context);
 assert.match(context.generationInfoText({model:'ling',usage:{input_tokens:40964,output_tokens:461},cost_usd:0.00088929}),/\$0\.00088929/);assert.match(context.generationInfoText({model:'free',cost_usd:0}),/\$0(?: ·|$)/);assert.match(context.generationInfoText({model:'unknown',cost_usd:null}),/cost not reported/);
});

test('review tree nests folders and binary files have no text counters',()=>{
 const review=require('../code-review');const files=['README.md','INSTALL.md','docs/nested/index.html'].map((path,i)=>({id:'f'+i,path,label:path.split('/').at(-1),kind:'new',after:'x',parts:review.hunks('','x')}));
 files.push({id:'b',path:'docs/file.jar',label:'file.jar',binary:true,parts:[],after:''});
 const html=review.filesReviewHtml(files,{readonly:{title:'Changes',commit:true,refresh:true,subtitle:'C:/repos/project',hidden:{count:2,exts:['md','log']}}});
 assert.match(html,/<div class="review-heading"><span class="muted">C:\/repos\/project<\/span><\/div>/);
 assert.match(html,/id="branch-menu"[^>]*role="menu"[^>]* hidden><button[^>]*id="branch-new"[^>]*>New branch…<\/button><button[^>]*id="branch-delete" role="menuitem" disabled hidden/);
 assert.match(html,/<div class="review-ai-actions"><button id="askall"[^>]*>ASK AI<\/button><button[^>]*>ASK Jev<\/button><button id="commit-open"[^>]*>Commit…<\/button><button id="push-open"[^>]*>Push…<\/button><button id="pr-open"[^>]*>PR…<\/button><\/div>/);
 assert.match(html,/data-view="full"[^>]*>Full<\/button><\/span><span class="file-view-status[^>]*><\/span><button[^>]*data-review-wrap/);
 assert.match(html,/<nav class="review-tree"[^>]*><div class="tree-total"[^>]*>[^]*?<\/div><button[^>]*id="hidden-files"/);
 assert.match(html,/<nav class="review-tree"/);assert.doesNotMatch(html,/<table class="ave groups"/);assert.match(html,/<summary>docs<\/summary>[\s\S]*?<summary>nested<\/summary>/);
 const row=html.match(/<div class="tree-file">(?:<input[^>]*>)?<button[^>]*data-open="b"[\s\S]*?<\/div>/)[0];assert.match(row,/>Binary<\/span>/);assert.doesNotMatch(row,/tree-count/);
 assert.match(html,/function selectFile/);assert.match(html,/grid-template-columns:var\(--tree-width,minmax/);assert.match(html,/id="tree-split"/);assert.match(html,/border-radius:3px;color:white;cursor:pointer/);
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];assert.doesNotThrow(()=>new (require('node:vm').Script)(script));
});

test('one-block files have one ASK AI bar; text counts include blocks and binary rows stay clean',()=>{
 const review=require('../code-review');const parts=review.hunks('old','new');
 const html=review.filesReviewHtml([{id:'f',path:'one.js',label:'one.js',parts,after:'new'}],{readonly:{title:'Changes'}});
 assert.equal((html.slice(html.indexOf('</style>')).split('<script')[0].match(/data-action="ask"/g)||[]).length,1);assert.doesNotMatch(html,/<header class="hunk-tools">|<span class="kind">/);assert.match(html,/1 block<\/span>/);
 assert.doesNotMatch(html.match(/<div class="tree-file">[\s\S]*?<\/div>/)[0],/block/);
 assert.doesNotMatch(html.match(/<nav[\s\S]*?<\/nav>/)[0],/>Open<|tree-decision/);
 const before=Array.from({length:30},(_,i)=>'line '+i).join('\n'),lines=before.split('\n');lines[1]='changed first';lines[28]='changed last';const after=lines.join('\n'),many=review.hunks(before,after);assert.equal(many.length,2);
 const multi=review.filesReviewHtml([{id:'f',path:'many.js',label:'many.js',parts:many,after}],{readonly:{title:'Changes'}});
 assert.equal((multi.match(/<header class="hunk-tools">/g)||[]).length,2);assert.match(multi,/2 blocks<\/span>/);assert.doesNotMatch(multi,/<span class="kind">/);
 assert.deepEqual(review.askContext(parts,null,'new','local','one.js').blocks[0].before,['old']);
});

test('Compact is default, Full is lazy and preserves all unchanged file context',()=>{
 const review=require('../code-review'),lines=Array.from({length:40},(_,i)=>'unique-line-'+i),before=lines.join('\n');lines[20]='modified';const after=lines.join('\n'),file={id:'f',path:'a.js',label:'a.js',before,after,parts:review.hunks(before,after)};
 const compact=review.fileDiffHtml(file,false,true),full=review.fileDiffHtml(file,true,true);assert.doesNotMatch(compact,/unique-line-0</);assert.match(full,/unique-line-0</);assert.match(full,/unique-line-39</);assert.equal((full.match(/unique-line-15</g)||[]).length,1);
 const html=review.filesReviewHtml([file],{readonly:{title:'Review'}});assert.match(html,/data-view="compact" class="active"/);assert.match(html,/<div class="full-view" hidden><\/div>/);assert.match(html,/Total: 1 files/);assert.match(html,/.vertex-segment-toggle button/);assert.match(html,/.hunk-actions\{display:flex/);
 assert.ok(html.indexOf('class="file-name"')<html.indexOf('class="hunk-actions"'));
});


test('new SAP and folder files use neutral rows while existing file additions stay highlighted', () => {
 const r=require('../code-review');
 const after='REPORT demo.\nWRITE 1.',parts=r.hunks('',after);
 const sap=r.reviewHtml(parts,{before:'',after,objectName:'DEMO',objectType:'PROG',system:'TEST'});
 const folder=r.filesReviewHtml([{id:'new',path:'demo.abap',label:'demo.abap',before:'',after,parts,abap:true}]);
 for(const html of [sap,folder]){
  assert.doesNotMatch(html,/<tr class="added"|<mark>/);
  assert.match(html,/<tr class="context"/);
  assert.match(html,/data-action="approve"/);
  assert.match(html,/data-action="ask"/);
 }
 const before='REPORT demo.',updated=before+'\nWRITE 1.';
 const changed=r.fileDiffHtml({before,after:updated,parts:r.hunks(before,updated),abap:true});
 assert.match(changed,/<tr class="added"/);
 assert.equal(r.reviewedSource('',parts,[0]),after);
});

test('readonly and worktree file trees tick every text file for AI and send unticked ones as exclude', () => {
  const review = require('../code-review');
  const files = [{ id: 'f1', path: 'a.sh', label: 'a.sh', parts: [{ before: [], after: ['x'] }], after: 'x' },
    { id: 'f2', path: 'b.png', label: 'b.png', parts: [], after: '', binary: true }];
  for (const options of [{ readonly: { title: 'Commit' } }, { worktree: true }]) {
    const html = review.filesReviewHtml(files, options);
    assert.match(html, /class="tree-include" data-include="f1" checked/);
    assert.match(html, /data-include="f2" disabled/);
    assert.match(html, /action:'ask',all:true,exclude:window\.reviewExclude\(\)/);
  }
  assert.doesNotMatch(review.filesReviewHtml(files, {}), /class="tree-include"/);
});


test('large ABAP insertions preserve following declarations and separate change blocks',()=>{
 const r=require('../code-review');
 const original=Array.from({length:20000},(_,i)=>'CLASS zcl_original_'+i+' DEFINITION DEFERRED.');
 const inserted=Array.from({length:1000},(_,i)=>'INTERFACE zif_added_'+i+' DEFERRED.');
 const next=[...original.slice(0,33),...inserted,...original.slice(33),...inserted];
 const before=original.join('\n'),after=next.join('\n'),parts=r.hunks(before,after);
 assert.equal(parts.length,2);assert.ok(parts.every(p=>p.before.length===0));
 assert.equal(r.reviewedSource(before,parts,[0,1]),after);
});

test('different ABAP class and interface identities never become inline modifications',()=>{
 const r=require('../code-review');
 for(const [before,after] of [
  ['INTERFACE zif_smd_ai_agent_types DEFERRED.','INTERFACE zif_smd_formula_src DEFERRED.'],
  ['CLASS zcl_smd_window DEFINITION DEFERRED.','INTERFACE zif_smd_ai_agent_types DEFERRED.'],
  ['CLASS zcl_smd_text_viewer DEFINITION DEFERRED.','CLASS zcl_smd_window DEFINITION DEFERRED.']
 ]) {
  const file={id:'f',path:'source.abap',label:'source.abap',before,after,abap:true,parts:r.hunks(before,after)};
  const html=r.fileDiffHtml(file,false,true);
  assert.doesNotMatch(html,/<tr class="changed-line">/);
  assert.match(html,/<tr class="removed">/);assert.match(html,/<tr class="added">/);
 }
});


test('local object bodies only align with the same named object',()=>{
 const r=require('../code-review');
 for(const kind of ['CLASS','INTERFACE']) {
  const before=kind+' local_a'+(kind==='CLASS'?' DEFINITION':'')+'.\n  METHODS run.\nEND'+kind+'.';
  const after=before.replace('local_a','local_b');
  const parts=r.hunks(before,after);
  assert.equal(parts.length,1);assert.equal(parts[0].before.length,3);assert.equal(parts[0].after.length,3);
  const html=r.fileDiffHtml({before,after,parts,abap:true},false,true);
  assert.doesNotMatch(html,/<tr class="changed-line">|<tr class="context">/);
  assert.equal(r.reviewedSource(before,parts,[0]),after);
 }
});
