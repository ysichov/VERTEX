const fs = require('fs'), path = require('path'), { load } = require('./fake-dom');
const test = require('node:test'), assert = require('node:assert/strict');
test('grouped page offers one continuation from the end and selects every provider file', () => {
  const html = fs.readFileSync(path.join(__dirname,'../../org.vertex.abap.ui/resources/log-report.html'),'utf8'), messages = [], now = Date.now();
  const page = load(html,{vertexCanContinue:true,acquireVsCodeApi:()=>({postMessage:m=>messages.push(m)})}), all = selector => page.document.querySelectorAll(selector);
  const session = (id,provider,time) => ({id,provider,conversation:'shared',models:[provider+'-model'],start:time,end:time+1000,usage:{input:3,output:1},prompts:[{key:id+':0',branch:'main',time,end:time+1000,text:'Question '+id,operation:'Chat',model:provider+'-model',usage:{input:3,output:1},details:[{type:'answer',text:'Answer'}],timeline:[]}]});
  page.send({action:'data',usageRows:[],report:{configured:true,folder:'fixture',sessions:[session('a','claude',now-5000),session('b','codex',now-2000)]}});
  assert.equal(all('.conversation-row').length,1,'two provider files of one conversation are one row');
  assert.match(page.document.getElementById('status').textContent,/1 conversations/);
  assert.match(all('.session-models')[0].title,/claude-model · claude\ncodex-model · codex/);
  const check=all('.select-session')[0];check.checked=true;check.fire('change');
  page.document.getElementById('clear-conversations').click();assert.deepEqual(Array.from(messages.at(-1).ids),['a','b']);
  all('.conversation-title')[0].click();
  const buttons=page.document.getElementById('conversation-screen').querySelectorAll('button').filter(n=>/^Continue/.test(n.textContent));assert.equal(buttons.length,1);
  buttons[0].click();
  assert.equal(messages.at(-1).action,'continueConversation');
  assert.equal(messages.at(-1).point,undefined);
});
