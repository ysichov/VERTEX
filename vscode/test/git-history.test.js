'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const history=require('../git-history');

test('large untracked files open their disk URI in the standard editor',async t=>{
 const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vertex-large-editor-')),close=[],receive=[];
 t.after(async()=>{close.forEach(fn=>fn());await fs.rm(folder,{recursive:true,force:true});});
 const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true});git('init');git('config','user.email','test@example.test');git('config','user.name','Test');
 await fs.writeFile(path.join(folder,'base.txt'),'base');git('add','.');git('commit','-m','base');
 await fs.writeFile(path.join(folder,'large.json'),Array.from({length:1002},(_,i)=>String(i)).join('\n'));
 const panel={webview:{html:'',postMessage(){},onDidReceiveMessage:fn=>{receive.push(fn);return {dispose(){}};}},onDidDispose:fn=>close.push(fn),onDidChangeViewState(){}};
 let opened,shown;const vscode={ViewColumn:{Active:1,Beside:2},Uri:{file:fsPath=>({fsPath})},workspace:{openTextDocument:async uri=>{opened=uri;return {uri};}},window:{createWebviewPanel:()=>panel,showTextDocument:async(doc,options)=>{shown={doc,options};}}};
 await history.openCommit(vscode,folder,{working:true});
 const id=panel.webview.html.match(/data-file="([^"]+)" data-editor="true"/)[1];
 for(const handler of receive)await handler({action:'openEditor',file:id});
 assert.equal(opened.fsPath,path.join(folder,'large.json'));assert.equal(shown.options.viewColumn,2);assert.equal(shown.options.preview,true);
});
function fixture(){
 let html,receive,close;
 const sent=[];
 history.open({ViewColumn:{Beside:2},window:{createWebviewPanel(){return {webview:{set html(v){html=v;},onDidReceiveMessage(){},postMessage(){}},onDidDispose(fn){close=fn;}}}}},'.');
 class Element{
  constructor(){this.value='';this.textContent='';this.children=[];this.events={};}
  replaceChildren(...items){this.children=items;}
  append(...items){this.children.push(...items);}
  get lastElementChild(){return this.children.at(-1);}
  appendChild(item){this.children.push(item);}
  add(item){this.children.push(item);}
  addEventListener(name,fn){this.events[name]=fn;}
  removeEventListener(name){delete this.events[name];}
  setAttribute(){}
  querySelector(){return this===table?body:undefined;}
  focus(){}
 }
 const body=new Element(),table=new Element(),ids=Object.fromEntries(['from','to','month','author','error','folder','filters','refresh','current-branch','push-open','pr-open','stat-toggle','stat-view','stat-path','stat-bars','stat-files','stat-line-status'].map(k=>[k,new Element()]));
 const classList={toggle(){}};
 ids['stat-toggle'].classList=classList;
 ids['stat-view'].hidden=true;
 const listeners=[];receive=e=>listeners.forEach(fn=>fn(e));
  vm.runInNewContext(html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1],{document:{body:{classList},getElementById:id=>ids[id],querySelector:()=>table,createElement:()=>new Element()},window:{addEventListener(name,fn){listeners.push(fn);}},setTimeout:()=>0,clearTimeout(){},acquireVsCodeApi:()=>({postMessage:message=>sent.push(message)}),Option:function(text,value){this.text=text;this.value=value;}});
 receive({data:{folder:'.',commits:[{short:'c',date:'2024-03-01T00:00:00+02:00'},{short:'b',date:'2024-02-29T23:59:59-08:00'},{short:'a',date:'2024-02-01T00:00:00Z'}]}});
 close();return {ids,body,receive,sent};
}
test('Stat labels commits and shows messages and small diffs on a leap day, with Back navigation',()=>{
 const {ids,receive,sent}=fixture();
 const hash='a'.repeat(40);
 receive({data:{folder:'.',branch:'main',commits:[],timeline:[{hash,day:'2024-02-29',author:'Test'}]}});
 ids['stat-toggle'].onclick();
 const bars=ids['stat-bars'];
 assert.equal(bars.children[0].textContent,'2024');
 bars.children[0].onclick();
 assert.equal(bars.children.length,12);
 bars.children[1].onclick();
 const linesRequest=sent.at(-1);
 assert.equal(bars.children.length,29);
 bars.children[28].onclick();
 assert.equal(bars.children[28].children[1],'1');
 assert.equal(bars.children[28].title,'2024-02-29 · 1 commit');
 const request=sent.at(-1);
 assert.equal(request.action,'statDay');
 assert.equal(request.day,'2024-02-29');
 const commit={hash,short:'aaaaaaa',date:'2024-02-29T11:03:29+02:00',subject:'Fix output',description:'Show the full message.'};
 const earlier={hash:'b'.repeat(40),short:'bbbbbbb',date:'2024-02-29T12:00:00+03:00',subject:'Prepare output'};
 receive({data:{statDay:{request:request.request,details:[earlier,commit],files:[['sub/a.txt',[
   {hash:earlier.hash,author:'Test',added:'0',removed:'0'},{hash,author:'Test',added:'3',removed:'1'}
 ]]]}}});
 const [heading,file]=ids['stat-files'].children;
 assert.match(heading.textContent,/2 commits · 1 file/);
 assert.match(file.children[0].textContent,/sub\/a\.txt · \+3 \/ −1/);
 const row=file.children[1].children[0];
 assert.equal(row.children[0].textContent,commit.short);
 assert.equal(row.children[2].textContent,'29-02-2024 11:03:29');
 assert.equal(row.children[2].title,commit.date);
 const [fold,subject,description]=row.children[4].children;
 assert.equal(subject.textContent,commit.subject);
 assert.equal(description.hidden,true);
 fold.onclick();
 assert.equal(description.hidden,false);
 assert.equal(description.textContent,commit.description);
 file.open=true;
 file.events.toggle();
 const previewRequest=sent.at(-1);
 assert.equal(previewRequest.action,'statPatch');
 receive({data:{statPatch:{id:previewRequest.id,patch:'@@ -1 +1 @@\n-old\n+new'}}});
 assert.equal(row.children[5].hidden,false);
 assert.equal(row.children[5].children[2].className,'added');
 receive({data:{statLines:{request:linesRequest.request,totals:[{hash,added:3,removed:1}]}}});
 assert.equal(ids['stat-files'].children[1],file);
 assert.equal(file.open,true);
 row.children[0].onclick();
 assert.equal(sent.at(-1).commit.file,'sub/a.txt');
 const back=()=>ids['stat-path'].children[0];
 assert.equal(back().textContent,'← Back');
 back().onclick();
 assert.equal(ids['stat-files'].children.length,0);
 back().onclick();
 assert.equal(bars.children.length,12);
 back().onclick();
 assert.equal(back().disabled,true);
 ids['stat-toggle'].onclick();
 assert.equal(ids['stat-view'].hidden,true);
});
test('Stat Lines uses the same vertical scale for additions and removals across visible periods',()=>{
 const {ids,receive,sent}=fixture();
 const a='a'.repeat(40),b='b'.repeat(40),c='c'.repeat(40);
 receive({data:{folder:'.',branch:'main',commits:[],timeline:[
   {hash:a,day:'2024-01-02',author:'Test'},{hash:b,day:'2024-02-01',author:'Test'},
   {hash:c,day:'2024-01-15',author:'Other'}
 ]}});
 ids['stat-toggle'].onclick();
 const request=sent.at(-1);
 assert.equal(request.action,'statLines');
 const bars=ids['stat-bars'];
 const year=bars.children[0];
 assert.equal(year.children[1],'3');
 receive({data:{statLines:{request:request.request,totals:[
   {hash:a,added:100,removed:25},{hash:b,added:50,removed:20},{hash:c,added:10,removed:5}
 ]}}});
 assert.equal(bars.children[0],year);
 assert.equal(year.children[1],'3');
 assert.match(bars.children[0].title,/\+160 \/ −50 lines/);
 bars.children[0].onclick();
 const [jan, feb]=bars.children;
 assert.match(jan.title,/\+110 \/ −30 lines/);
 assert.match(feb.title,/\+50 \/ −20 lines/);
 assert.equal(jan.children[0].children[0].max,110);
 assert.equal(feb.children[0].children[2].max,110);
 assert.equal(feb.children[0].children[2].value,20);
 ids.author.value='Test';
 ids.author.events.change();
 assert.match(bars.children[0].title,/\+100 \/ −25 lines/);
 assert.equal(bars.children[0].children[1],'1');
});
test('Stat arrows navigate years and months, reuse line totals, and discard obsolete responses',()=>{
 const {ids,receive,sent}=fixture();
 const hash='a'.repeat(40);
 receive({data:{folder:'.',branch:'main',commits:[],timeline:[
   {hash,day:'2024-12-01',author:'Test'},{hash:'b'.repeat(40),day:'2023-12-01',author:'Test'}
 ]}});
 ids['stat-toggle'].onclick();
 const bars=ids['stat-bars'];
 bars.children[1].onclick();
 const arrows=()=>ids['stat-path'].children.slice(-2);
 assert.match(arrows()[0].title,/Previous year · 2023/);
 arrows()[0].onclick();
 assert.match(arrows()[1].title,/Next year · 2024/);
 arrows()[1].onclick();
 bars.children[11].onclick();
 const month=sent.at(-1);
 assert.equal(month.scope,'2024-12');
 receive({data:{statLines:{request:month.request,progress:{done:1,total:2}}}});
 assert.match(ids['stat-line-status'].textContent,/1 \/ 2/);
 assert.match(arrows()[0].title,/Previous month · 2024-11/);
 arrows()[0].onclick();
 arrows()[1].onclick();
 const returned=sent.at(-1);
 assert.equal(returned.scope,'2024-12');
 receive({data:{statLines:{request:returned.request,totals:[{hash,added:100,removed:1}]}}});
 ids['stat-path'].children[0].onclick();
 assert.match(bars.children[11].title,/\+100 \/ −1 lines/);
 ids['stat-path'].children[1].onclick();
 const all=sent.at(-1);
 assert.equal(all.scope,'');
 receive({data:{statLines:{request:month.request,totals:[{hash,added:100,removed:1}]}}});
 assert.equal(bars.children[1].title,'2024 · 1 commit');
 ids['stat-toggle'].onclick();
 assert.equal(sent.at(-1).action,'cancelStatLines');
});
test('history hides Push and shows PR when branch availability changes',()=>{
 const {ids,receive}=fixture();
 receive({data:{folder:'.',commits:[],reviewActions:{push:true,pr:false}}});
 assert.equal(ids['push-open'].hidden,false);
 assert.equal(ids['pr-open'].hidden,true);
 receive({data:{folder:'.',commits:[],reviewActions:{push:false,pr:true}}});
 assert.equal(ids['push-open'].hidden,true);
 assert.equal(ids['pr-open'].hidden,false);
});
test('history numbers, inclusive dates, leap month and validation',()=>{
 const {ids,body}=fixture();
 assert.deepEqual(body.children.slice(1).map(r=>r.children[0].textContent),[3,2,1]);
 assert.equal(body.children[1].children[2].textContent,'01-03-2024 00:00:00');
 ids.month.value='2024-02';ids.month.events.change();
 assert.equal(ids.to.value,'29-02-2024');
 assert.deepEqual(body.children.slice(1).map(r=>r.children[0].textContent),[2,1]);
 ids.from.value='29-02-2024';ids.from.events.input();assert.equal(body.children.length,2);
 ids.from.value='31-02-2024';ids.from.events.input();assert.match(ids.error.textContent,/dd-mm-yyyy/);
 ids.from.value='02-03-2024';ids.from.events.input();assert.match(ids.error.textContent,/on or before/);
 ids.month.value='';ids.month.events.change();assert.equal(body.children.length,4);
});


test('working diff includes staged, unstaged, deleted and untracked files within the folder', async t => {
 const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vertex-history-'));
 t.after(()=>fs.rm(folder,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true});
 git('init');git('config','user.email','test@example.test');git('config','user.name','Test');
 await fs.mkdir(path.join(folder,'sub'));
 for(const file of ['sub/staged','sub/unstaged','sub/deleted','outside'])await fs.writeFile(path.join(folder,file),'old');
 git('add','.');git('commit','-m','initial','-m','First paragraph.\n\nSecond paragraph: <tag> & text.');
 const commits=await history.readCommits(folder);
 assert.equal(commits[0].subject,'initial');
 assert.equal(commits[0].description,'First paragraph.\n\nSecond paragraph: <tag> & text.');
 await fs.writeFile(path.join(folder,'sub/staged'),'staged');git('add','sub/staged');
 await fs.writeFile(path.join(folder,'sub/unstaged'),'working');
 await fs.unlink(path.join(folder,'sub/deleted'));
 await fs.writeFile(path.join(folder,'sub/new file'),'new');
 await fs.writeFile(path.join(folder,'sub/empty'),'');
 await fs.writeFile(path.join(folder,'outside'),'exclude');
 const changes=await history.readWorkingChanges(path.join(folder,'sub'));
 assert.deepEqual(changes.map(c=>c.file).sort(),['deleted','empty','new file','staged','unstaged']);
 assert.equal(changes.find(c=>c.file==='staged').before,'old');
 assert.equal(changes.find(c=>c.file==='staged').after,'staged');
 assert.equal(changes.find(c=>c.file==='deleted').status,'D');
 assert.equal(changes.find(c=>c.file==='new file').status,'A');
 const disposals=[];let viewChange;
 const panel={visible:true,active:true,webview:{html:'',onDidReceiveMessage(){}},
   onDidDispose(fn){disposals.push(fn);},onDidChangeViewState(fn){viewChange=fn;}};
 const vscode={ViewColumn:{Active:1},window:{createWebviewPanel(){return panel;}}};
 await history.openCommit(vscode,path.join(folder,'sub'),{working:true});
 const snapshot=history.reviewContext();
 assert.equal(snapshot.title,'Uncommitted changes');
 assert.match(snapshot.text,/staged/);assert.match(snapshot.text,/old/);assert.match(snapshot.text,/deleted/);
 await fs.writeFile(path.join(folder,'sub/staged'),'NEW_DISK_CONTENT');
 assert.equal(history.reviewContext().text,snapshot.text,'the context stays the rendered snapshot');
 panel.visible=false;viewChange({webviewPanel:panel});assert.equal(history.reviewContext(),null);
 panel.visible=true;viewChange({webviewPanel:panel});assert.equal(history.reviewContext(),snapshot);
 disposals.forEach(fn=>fn());assert.equal(history.reviewContext(),null);
 const cleanupFrom=disposals.length;
 t.mock.method(require('../code-review'),'hunks',()=>{throw new Error('Synthetic diff allocation failure');});
 await assert.rejects(history.openCommit(vscode,path.join(folder,'sub'),{working:true}),/Synthetic diff allocation failure/);
 assert.match(panel.webview.html,/Synthetic diff allocation failure/);assert.match(panel.webview.html,/aria-busy="false"/);
 disposals.slice(cleanupFrom).forEach(fn=>fn());

});


test('Git review context marks truncation, includes deleted text and excludes binaries',()=>{
 const snapshot=history.reviewSnapshot([
  {file:'removed.js',status:'D',before:'removed content',after:''},
  {file:'image.png',status:'M',binary:true,before:'',after:''}
 ],'Commit abc','folder');
 assert.match(snapshot.text,/removed content/);assert.doesNotMatch(snapshot.text,/image.png|Binary file/);assert.equal(snapshot.file_count,1);
 const limited=history.reviewSnapshot([{file:'big.js',status:'M',before:'x',after:'y'.repeat(500)}],'Changes','folder',200);
 assert.equal(limited.truncated,true);assert.ok(limited.text.length<=200);assert.match(limited.text,/truncated/);
});


test('only commits with descriptions have a fold icon; expansion survives filtering',()=>{
 const {ids,body,receive}=fixture();
 receive({data:{folder:'.',commits:[{hash:'a',short:'a',date:'2024-03-01',subject:'Title',description:'First paragraph.\n\n<tag> & text.'},
 {hash:'b',short:'b',date:'2024-02-01',subject:'No description',description:''}]}});
 const cell=body.children[1].children[4],fold=cell.children[0],description=cell.children[2];
 assert.equal(fold.textContent,'▸');assert.equal(description.hidden,true);
 assert.equal(description.textContent,'First paragraph.\n\n<tag> & text.');
 assert.equal(body.children[2].children[4].children.length,0);
 fold.onclick();assert.equal(description.hidden,false);assert.equal(fold.textContent,'▾');
 ids.from.value='01-03-2024';ids.from.events.input();
 assert.equal(body.children[1].children[4].children[2].hidden,false);
 body.children[1].children[4].children[0].onclick();assert.equal(body.children[1].children[4].children[2].hidden,true);
});

test('history loads ten latest details and retrieves older commits only for a period',async t=>{
 const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vertex-ten-'));t.after(()=>fs.rm(folder,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true});
 git('init');git('config','user.email','test@example.test');git('config','user.name','Test');
 for(let i=1;i<=12;i++){await fs.writeFile(path.join(folder,'file'),String(i));git('add','.');git('commit','--author='+(i===12?'Other':'Test')+' <test@example.test>','-m','Commit '+i,'--date=2025-01-'+String(i).padStart(2,'0')+'T12:00:00Z');}
 const latest=await history.readCommits(folder);assert.equal(latest.length,10);assert.equal(latest[0].number,12);assert.equal(latest[9].number,3);assert.deepEqual(latest.months,['2025-01']);
 const older=await history.readCommits(folder,{from:'2025-01-01',to:'2025-01-02'});assert.equal(older.length,2);assert.deepEqual(older.map(c=>c.number),[2,1]);assert.equal(older[1].subject,'Commit 1');
 const filtered=await history.readCommits(folder,{author:'Other'});assert.equal(filtered.length,1);assert.equal(filtered[0].number,12);assert.equal(filtered[0].author,'Other');assert.deepEqual(filtered.authors,['Other','Test']);
 const combined=await history.readCommits(folder,{author:'Other',from:'2025-01-01',to:'2025-01-02'});assert.equal(combined.length,0);
});

test('uncommitted refresh updates the same panel and clears obsolete review context',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-refresh-'));let close,receive,html,panels=0;const posted=[];
 t.after(()=>{close?.();fs.rmSync(folder,{recursive:true,force:true});});
 const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true});
 git('init');git('config','user.name','Test');git('config','user.email','test@example.test');
 fs.writeFileSync(path.join(folder,'a.txt'),'base');git('add','.');git('commit','-m','base');fs.writeFileSync(path.join(folder,'a.txt'),'first');
 let reveals=0;
 const vscode={ViewColumn:{Active:1},window:{createWebviewPanel(){panels++;return {webview:{set html(v){html=v;},onDidReceiveMessage(fn){receive=fn;},postMessage(m){posted.push(m);}},onDidDispose(fn){close=fn;},onDidChangeViewState(){},reveal(){reveals++;}};}}};
 const opening=history.openCommit(vscode,folder,{working:true});assert.match(html,/data-operation="generate"/);assert.match(html,/generate-scene/);assert.match(html,/Reading files and preparing/);await opening;assert.match(html,/id="review-refresh"/);assert.match(html,/first/);
 const existingHtml=html;await history.openCommit(vscode,folder,{working:true});
 assert.equal(reveals,1);assert.equal(panels,1);assert.equal(html,existingHtml);
 fs.writeFileSync(path.join(folder,'a.txt'),'second');await receive({action:'refresh'});assert.match(html,/second/);assert.equal(panels,1);
 // A refresh asked for while another runs is answered, or the page would show its indicator for good.
 const running=receive({action:'refresh'});await receive({action:'refresh'});assert.match(posted.at(-1).reviewRefreshError,/Another Git operation is running/);await running;
 // So are a commit message and a commit: unanswered, the dialog kept "Generating commit message" on until a reload.
 for(const action of ['generateCommit','commitChanges']){const busy=receive({action:'loadBranches'});await receive({action,summary:'x'});assert.match(posted.at(-1).commitError,/Another Git operation is running/);await busy;}
 git('checkout','--','a.txt');await receive({action:'refresh'});assert.match(html,/0 files/);assert.doesNotMatch(html,/id="commit-open"/);assert.match(html,/id="review-refresh"/);
});
test('uncommitted .md and .log files are hidden until toggled, left out of the AI snapshot, and still committed',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-hidden-'));let close,receive,html;
 t.after(()=>{close?.();fs.rmSync(folder,{recursive:true,force:true});});
 const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true}).toString();
 git('init');git('config','user.name','Test');git('config','user.email','test@example.test');
 fs.writeFileSync(path.join(folder,'a.js'),'base');git('add','.');git('commit','-m','base');
 fs.writeFileSync(path.join(folder,'a.js'),'changed');fs.writeFileSync(path.join(folder,'NOTES.md'),'notes');fs.writeFileSync(path.join(folder,'run.log'),'log');
 const vscode={ViewColumn:{Active:1},window:{createWebviewPanel(){return {webview:{set html(v){html=v;},onDidReceiveMessage(fn){receive=fn;},postMessage(){}},onDidDispose(fn){close=fn;},onDidChangeViewState(){}};}}};
 await history.openCommit(vscode,folder,{working:true});
 assert.match(html,/1 file ·/);assert.match(html,/\.md, \.log \(2\)/);assert.doesNotMatch(html,/NOTES\.md<\//);
 await receive({action:"generateCommit"}).catch(()=>{});
 await receive({action:'toggleHidden'});assert.match(html,/3 files ·/);assert.match(html,/class="vertex-toggle on"/);
 await receive({action:'toggleHidden'});assert.match(html,/1 file ·/);
 await receive({action:'commitChanges',summary:'All'});
 assert.match(git('show','--name-only','--format=','HEAD'),/NOTES\.md[\s\S]*a\.js|a\.js[\s\S]*NOTES\.md/);
 assert.match(git('show','--name-only','--format=','HEAD'),/run\.log/);
});
test('Git History offers the Uncommitted changes row only when the folder has changes',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-dirty-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true});
 git('init');git('config','user.name','Test');git('config','user.email','test@example.test');fs.writeFileSync(path.join(folder,'a.txt'),'base');git('add','.');git('commit','-m','base');
 delete require.cache[require.resolve('../git-history')];const fresh=require('../git-history');
 const sent=[];let receive,html;
 fresh.open({ViewColumn:{Beside:2},window:{createWebviewPanel(){return {webview:{set html(v){html=v;},onDidReceiveMessage(fn){receive=fn;},postMessage(m){sent.push(m);}},onDidDispose(){},onDidChangeViewState(){}};}}},folder);
 const next=async()=>{const n=sent.length;for(let i=0;i<200&&sent.length===n;i++)await new Promise(r=>setTimeout(r,10));return sent.at(-1);};
 receive({action:'ready'});assert.equal((await next()).dirty,false);
 fs.writeFileSync(path.join(folder,'a.txt'),'changed');receive({action:'ready'});assert.equal((await next()).dirty,true);
 assert.match(html,/if\(dirty\)\{/);assert.match(html,/<button id="refresh" title="Refresh Git history"[^>]*>↻<\/button>/);
 fs.writeFileSync(path.join(folder,'a.txt'),'base');receive({action:'refresh'});assert.equal((await next()).dirty,false);
 const remote=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-history-remote-'));
 t.after(()=>fs.rmSync(remote,{recursive:true,force:true}));
 git('init','--bare',remote);git('remote','add','origin',remote);
 receive({action:'refresh'});
 assert.deepEqual((await next()).reviewActions,{push:true,pr:false});
 git('push','--set-upstream','origin','HEAD');
 receive({action:'refresh'});
 assert.deepEqual((await next()).reviewActions,{push:false,pr:false});
 assert.match(html,/if\(m\.pushDone\)vscode\.postMessage\(\{action:"refresh"\}\)/);
 assert.match(html,/getElementById\("push-open"\)\.hidden=!m\.reviewActions\?\.push/);
});

test("review snapshot names generated files and leaves their diff out", () => {
  const { reviewSnapshot } = require("../git-history");
  const s = reviewSnapshot([
    { file: "vscode/a.js", status: "M", before: "x=1\n", after: "x=2\n" },
    { file: "org.vertex.abap.ui/assistant/a.js", status: "M", generated: true, before: "COPY_BEFORE\n", after: "COPY_AFTER\n" }
  ], "t", "/f");
  assert.match(s.text, /M org\.vertex\.abap\.ui\/assistant\/a\.js \(generated\)/);
  assert.match(s.text, /Generated files[^]*M org\.vertex\.abap\.ui\/assistant\/a\.js/);
  assert.doesNotMatch(s.text, /COPY_AFTER/);
  assert.match(s.text, /x=2/);
});
