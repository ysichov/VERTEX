"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'../../org.vertex.abap.ui/resources/tools.html'),'utf8');
const source=page.slice(page.indexOf('function wireClipboard('),page.indexOf('function connect('));
for(const key of ['metaKey','ctrlKey'])test(key+'+C copies selected review text through the host clipboard',()=>{
 const handlers={},copied=[];
 const child={document:{activeElement:null,addEventListener:(name,handler)=>handlers[name]=handler},getSelection:()=>({toString:()=> 'selected diff'}),sdeCopyText:text=>copied.push(text),addEventListener:(name,handler)=>handlers[name]=handler};
 vm.runInNewContext(source+'\nwireClipboard(child)',{child});
 let prevented=false,stopped=false;
 handlers.keydown({key:'c',[key]:true,preventDefault(){prevented=true},stopPropagation(){stopped=true}});
 assert.deepEqual(copied,['selected diff']);assert.ok(prevented&&stopped);
});
test('Copy menu also copies a selected substring in an input',()=>{
 const handlers={},copied=[];
 const child={document:{activeElement:{value:'ABCDEFG',selectionStart:1,selectionEnd:4},addEventListener:(name,handler)=>handlers[name]=handler},getSelection:()=>'',sdeCopyText:text=>copied.push(text),addEventListener:(name,handler)=>handlers[name]=handler};
 vm.runInNewContext(source+'\nwireClipboard(child)',{child});
 handlers.copy({preventDefault(){},stopPropagation(){}});assert.deepEqual(copied,['BCD']);
});

test('VS Code Save As exports large UTF-8 prompts and cancellation does not write',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../tools-window.js'),'utf8');
 const block=source.slice(source.indexOf('if(message.call === "promptFile")'),source.indexOf('return;',source.indexOf('if(message.call === "promptFile")'))+7);
 const writes=[],replies=[],text='\u041a\u043e\u0434\n'.repeat(30000);
 const vscode={Uri:{file:fsPath=>({fsPath})},window:{showSaveDialog:async opts=>opts.defaultUri},
  workspace:{fs:{writeFile:async(uri,bytes)=>writes.push([uri.fsPath,bytes.toString('utf8')])}}};
 const run=()=>vm.runInNewContext('(async()=>{'+block+'}})()', {vscode,Buffer,path,require,message:{call:'promptFile'},
  args:['K1-review-full.txt','export',text,42],panel:{webview:{postMessage:m=>replies.push(JSON.parse(m.payload))}}});
 await run();vscode.window.showSaveDialog=async()=>undefined;await run();
 assert.equal(writes.length,1);assert.equal(writes[0][1],text);assert.equal(path.basename(writes[0][0]),'K1-review-full.txt');
 assert.deepEqual(replies,[{id:42,path:writes[0][0]},{id:42,cancelled:true}]);
});
