"use strict";

function historyScript(jev) { return `
let historyItems=[],historyLoading=false,historyOpening=false,historyRequest=0,historyIsJev=${jev};
const historyBox=document.getElementById('conversation-history'),historyStatus=document.getElementById('history-status');
function historyTime(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';const pad=n=>String(n).padStart(2,'0'),clock=pad(date.getHours())+':'+pad(date.getMinutes());const now=new Date();return date.getFullYear()===now.getFullYear()&&date.getMonth()===now.getMonth()&&date.getDate()===now.getDate()?clock:pad(date.getDate())+'.'+pad(date.getMonth()+1)+'.'+pad(date.getFullYear()%100)+' '+clock;}
 function renderHistory(){
 const newChat=document.getElementById('new-conversation');if(newChat)newChat.disabled=historyOpening;
 const list=document.getElementById('history-list');list.replaceChildren();
 const query=document.getElementById('history-search').value.trim().toLocaleLowerCase();
 const typePicker=document.getElementById('jev-history-type');
 const type=historyIsJev?typePicker.value:'';
 const matches=historyItems.filter(item=>(!type||item.decisionType===type)&&(item.title+' '+item.lastQuestion+' '+item.providers).toLocaleLowerCase().includes(query));
 for(const item of matches){const button=document.createElement('button');button.type='button';button.className='secondary history-item';button.disabled=(historyIsJev?decisionRunning:chatRunning)||historyOpening;button.title=item.lastQuestion;
 const title=document.createElement('span');title.className='history-title';title.textContent=item.title||'(no prompt text)';
 const meta=document.createElement('span');meta.className='history-meta';meta.textContent=(item.time?historyTime(item.time)+' · ':'')+item.count+' questions · '+item.providers;
 button.append(title,meta);button.onclick=()=>{if((historyIsJev?decisionRunning:chatRunning)||historyOpening)return;historyOpening=true;historyStatus.textContent=historyIsJev?'Loading Jev request…':'Restoring conversation…';renderHistory();api.postMessage({action:historyIsJev?'continueJevHistory':'continueHistory',id:item.id});};list.appendChild(button);}
 if(!historyLoading&&!historyOpening)historyStatus.textContent=matches.length?'':query||type?'No matches.':historyIsJev?'No saved Jev requests.':'No saved conversations.';
}
const historyDateRange=document.getElementById('history-date-range');
const historyFrom=historyDateRange.querySelector('[data-date="from"]'),historyTo=historyDateRange.querySelector('[data-date="to"]');
function loadHistory(){if(historyOpening)return;historyLoading=true;if(!historyItems.length)historyStatus.textContent=historyIsJev?'Loading Jev requests…':'Loading conversations…';api.postMessage({action:historyIsJev?'jevHistory':'conversationHistory',from:historyFrom.value,to:historyTo.value,requestId:++historyRequest});}
window.vertexDateRange(historyDateRange,()=>{historyItems=[];renderHistory();if(historyBox.open)loadHistory();});
historyBox.ontoggle=()=>{if(historyBox.open){if(historyDateRange.vertexFollowToday?.())historyItems=[];renderHistory();loadHistory();}};
document.getElementById('history-search').oninput=renderHistory;
const jevTypePicker=document.getElementById('jev-history-type');if(jevTypePicker)jevTypePicker.onchange=renderHistory;
window.addEventListener('message',event=>{const data=event.data||{};
 if(data.conversationHistory){if(data.conversationHistory.requestId!==historyRequest)return;historyLoading=!!data.conversationHistory.partial;historyItems=data.conversationHistory.items||[];
 if(historyIsJev){
   const picker=document.getElementById('jev-history-type'),selected=picker.value;
   const types=[...new Set(historyItems.map(item=>item.decisionType).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
   if(selected&&!types.includes(selected))types.push(selected);
   picker.replaceChildren(new Option('All Jev types',''),...types.map(type=>new Option(type,type)));
   picker.value=selected;
 }
 renderHistory();if(data.conversationHistory.message)historyStatus.textContent=data.conversationHistory.message;}
 if(data.historyContinued){historyOpening=false;historyBox.open=false;renderHistory();}
 if(data.historyError){historyOpening=false;renderHistory();historyStatus.textContent=data.historyError;}
});
`; }

function chatScript(dateScript, nonce) { return `<script nonce="${nonce}">
${dateScript}
const api = acquireVsCodeApi();

/* Full history or Auto (Jev) is kept as the setting; a topic is a choice for the next questions only. */
let routeMode='full';
function drawTopicPicker(wanted){const picker=document.getElementById('topic-picker'),chosen=wanted||picker.value||routeMode;picker.replaceChildren();for(const t of [{id:'full',label:'Full history'},{id:'auto',label:'Auto (Jev)'}]){const option=document.createElement('option');option.value=t.id;option.textContent=/^topic_/.test(t.id)?t.id+' · '+t.label:t.label;picker.append(option);}picker.value=Array.from(picker.options).some(x=>x.value===chosen)?chosen:routeMode;paintHistory();}
/* The toggle shows the choice the hidden list holds: Full history, Auto (Jev), or the topic chosen by hand. */
function paintHistory(){const value=document.getElementById('topic-picker').value;document.querySelectorAll('[data-history]').forEach(button=>{const on=button.dataset.history===value;button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on));});}
document.querySelectorAll('[data-history="full"],[data-history="auto"]').forEach(button=>button.addEventListener('click',()=>{const picker=document.getElementById('topic-picker');picker.value=button.dataset.history;picker.onchange({target:picker});paintHistory();}));
document.querySelector('[data-history="auto"]').addEventListener('contextmenu',event=>{event.preventDefault();if(document.getElementById('topic-picker').value==='auto')api.postMessage({action:'chooseDecisionModel'});});
document.getElementById('topic-picker').onchange=event=>{const value=event.target.value;if(value==='full'||value==='auto'){routeMode=value;api.postMessage({action:'setRouteTopics',value:value==='auto'});}};
let topicCatalog=[];
let topicViewMode='current', explicitTopicSelection=false;
function refreshTopicView(){
 const box=document.getElementById('messages'),control=document.getElementById('topic-view'),select=document.getElementById('topic-view-select');
 /* AI Review steps have no topic of their own: they stay visible and do not decide the current topic. */
 const messages=[...box.children].filter(item=>(item.classList.contains('you')||item.classList.contains('vertex'))&&!item.classList.contains('review-step'));
 const topics=new Map();for(const item of messages){const id=item.dataset.topicId;if(!id)continue;const text=(topicCatalog.find(t=>t.id===id)?.label||(item.classList.contains('you')?item.textContent.replace(/^You:\\s*/,''):'')).replace(/\\s+/g,' ').trim();if(/^Build VSIX$/i.test(text))continue;if(!topics.has(id)||(!topics.get(id)&&text))topics.set(id,text);}
 control.hidden=!topics.size;
 select.replaceChildren();for(const [value,label] of [['current','Current topic'],['all','All topics'],['unassigned','Without a topic'],...Array.from(topics,([id,label])=>[id,'T'+Number(id.slice(6))+' · '+(label||'Untitled topic').slice(0,65)])]){const option=document.createElement('option');option.value=value;option.textContent=label;select.appendChild(option);}
 if(!['current','all','unassigned'].includes(topicViewMode)&&!topics.has(topicViewMode)){topicViewMode='current';explicitTopicSelection=false;}select.value=topicViewMode;
 const selected=topicViewMode==='current'?(messages.at(-1)?.dataset.topicId||''):topicViewMode==='unassigned'?'':topicViewMode;
 const visibleTopics=new Set([selected]);
 if(topicViewMode==='current'&&selected){
   const pending=[selected];
   while(pending.length){
     const id=pending.pop();
     const topic=topicCatalog.find(item=>item.id===id);
     for(const dependency of topic?.dependencies||[]){
       if(visibleTopics.has(dependency))continue;
       visibleTopics.add(dependency);
       pending.push(dependency);
     }
   }
 }
 for(const item of messages)item.hidden=topicViewMode!=='all'&&!visibleTopics.has(item.dataset.topicId||'');
 return topicViewMode==='all'?'all':topicViewMode==='unassigned'?'unassigned':selected;
}
function selectedContextTopic(){return topicViewMode==='current'&&explicitTopicSelection ? (refreshTopicView() || 'current') : topicViewMode;}
document.getElementById('topic-view-select').onchange=e=>{topicViewMode=e.target.value;explicitTopicSelection=true;const topic=refreshTopicView();api.postMessage({action:'selectContextTopic',topic});requestContextMap('syncRequestContext');};
window.addEventListener('message',e=>{const d=e.data||{};if(d.historyContinued){topicViewMode=d.viewTopic||'all';explicitTopicSelection=true;}if(d.chat||d.cleared||d.topicList||d.historyContinued)queueMicrotask(refreshTopicView);});
function setTopic(item,topic){if(!topic||!/^topic_\\d{4,8}$/.test(topic.id))return;const canonical=typeof topicCatalog!=='undefined'&&topicCatalog.find(t=>t.id===topic.id);if(canonical)topic={...topic,label:canonical.label};item.dataset.topicId=topic.id;const colors=['blue','green','orange','purple','red','yellow'];const color='var(--vscode-charts-'+colors[Number(topic.id.slice(6))%colors.length]+',var(--vscode-focusBorder))';item.style.borderLeft='3px solid '+color;/* The topic is named once, in the Conversations header. A badge on every message said it twice per exchange and the
   working status said it a third time, all repeating the question standing right there; the coloured stripe on the
   left still groups the pair. */
const now=document.getElementById('topic-now');if(now){const words=topic.label.split(/\\s+/).filter(Boolean).slice(0,6).join(' ');now.textContent=words?' · '+words+(words.length<topic.label.trim().length?'…':''):'';now.title=topic.label+(topic.dependencies?.length?' · Dependencies: '+topic.dependencies.join(', '):'');}}
window.addEventListener('message',event=>{const d=event.data||{};if(d.decisionModels){const decision=document.getElementById('decision-provider');if(decision){decision.replaceChildren();const groups=new Map();for(const m of d.decisionModels.models){let group=groups.get(m.provider);if(!group){group=document.createElement('optgroup');group.label=m.providerLabel;groups.set(m.provider,group);decision.appendChild(group);}const option=document.createElement('option');option.value=JSON.stringify([m.provider,m.model]);option.textContent=m.label;group.appendChild(option);}const selected=d.decisionModels.selected;decision.value=JSON.stringify([selected.provider,selected.model]);decision.disabled=!decision.options.length;const model=Array.from(decision.options).find(option=>option.value===decision.value);const auto=document.querySelector('[data-history="auto"]');auto.textContent=model?selected.model:'Auto (Jev)';auto.title='Decision model: '+(model?model.parentElement.label+' · '+model.textContent:'none')+' · Right-click or press Shift+F10 to choose';}}if(d.progress?.topic&&!topicCatalog.some(t=>t.id===d.progress.topic.id)){topicCatalog=[...topicCatalog,d.progress.topic];drawTopicPicker();}if(typeof d.routeTopics==='boolean'){const picker=document.getElementById('topic-picker');routeMode=d.routeTopics?'auto':'full';drawTopicPicker(routeMode);}if(typeof d.jevOn==='boolean'){/* Jev switched off in LLM Providers: no history choice, the whole history goes. */document.getElementById('topic-picker-label').hidden=!d.jevOn;document.getElementById('jev-mode').hidden=!d.jevOn;if(!d.jevOn)drawTopicPicker('full');}if(Array.isArray(d.topicList)){topicCatalog=d.topicList;drawTopicPicker();for(const item of document.querySelectorAll('[data-topic-id]')){const topic=topicCatalog.find(t=>t.id===item.dataset.topicId);if(topic)setTopic(item,topic);}} if(d.progress?.topicRouting){const r=d.progress.topicRouting;document.getElementById('context-optimization-status').textContent=r.topic?'T'+Number(r.topic.id.slice(6))+(r.basis==='manual'?' · manual':r.basis==='review'||r.basis==='review_fallback'?' · Git review':' · Jev')+(r.exchangesTotal?' · '+r.exchangesKept+' of '+r.exchangesTotal+' exchanges'+(r.savedPercent>=1?' · history '+Math.round(r.savedPercent)+'% shorter':''):''):'Full history: '+r.reason;}});
/* AI Review in the main chat. While a review is open, the input asks the review (its own conversation, no main-chat
   history, no tools); the review's settings - type, requirements, prompt files, Copy prompt - sit above the input, and
   each question and answer is a step of the chat. × closes the review; the next question goes to the chat again. */
const reviewHost=api;let reviewPageId='',reviewObject='',reviewBusy=false,reviewDrafting=false,reviewDraftSequence=0,reviewMainDraft=null;
const reviewBox=document.getElementById('ai-review-box');
const reviewSend=message=>{if(reviewPageId)reviewHost.postMessage({action:'aiReviewMessage',id:reviewPageId,message});};
function reviewStatus(text,state){const node=document.getElementById('ai-review-status');node.textContent=text||'';node.dataset.state=state||'info';}
function reviewKind(){return document.getElementById('prompt-kind').selectedOptions[0]?.textContent||'Technical review';}
function reviewIdle(){reviewBusy=false;document.getElementById('ai-review-restart').disabled=false;document.getElementById('ai-review-settings').inert=false;}
{const api={postMessage:reviewSend,getState:()=>reviewHost.getState?.()||{},setState:value=>reviewHost.setState?.(value)};const operationStatus=(node,text,state)=>reviewStatus(text,state);
${require(require("path").join(__dirname,"git-prompt-bar")).SCRIPT}}
function loadReviewPrompt(){
 document.getElementById('ai-review-settings-label').textContent='Review settings · '+reviewKind();
 const id=++reviewDraftSequence,field=document.getElementById('prompt'),previous=field.value;reviewDrafting=true;
 const receive=e=>{const m=e.data||{};if(m.draftPrompt?.id!==id)return;window.removeEventListener('message',receive);if(id!==reviewDraftSequence)return;reviewDrafting=false;
  if(field.value===previous&&typeof m.draftPrompt.text==='string'){field.value=m.draftPrompt.text;fitPrompt();}if(m.draftPrompt.error)reviewStatus(m.draftPrompt.error,'error');};
 window.addEventListener('message',receive);reviewSend({action:'draftPrompt',kind:window.promptOptions().kind,id});
}
document.getElementById('prompt-kind').addEventListener('change',loadReviewPrompt);
document.getElementById('prompt-copy').onclick=()=>reviewSend({action:'copyPrompt',text:document.getElementById('prompt').value,task:document.getElementById('ai-review-task').value,...window.promptOptions()});
document.getElementById('ai-review-restart').onclick=()=>{if(reviewBusy||chatRunning)return;reviewBusy=true;document.getElementById('ai-review-restart').disabled=true;reviewStatus('Reading the current changes…');reviewSend({action:'restart'});};
document.getElementById('ai-review-close').onclick=()=>{if(reviewPageId)reviewHost.postMessage({action:'closeAiReview',id:reviewPageId});};
/* Registered before the chat's own submit handler: with a review open, the question goes to the review. */
document.getElementById('chat').addEventListener('submit',event=>{
 if(!reviewPageId)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(chatRunning||historyOpening||reviewBusy||reviewDrafting)return;
 const field=document.getElementById('prompt'),text=field.value.trim(),requestId=++nextRequest;
 setChatRunning(true);reviewBusy=true;document.getElementById('ai-review-restart').disabled=true;document.getElementById('ai-review-settings').inert=true;reviewStatus('');
 document.querySelector('#messages .chat-empty')?.remove();
 const you=document.createElement('p');you.className='you review-step';you.textContent='You: '+(text||reviewKind())+'  [AI Review · '+reviewObject+']';
 const step=document.createElement('div');step.className='vertex task working review-step';addTaskFlow(step);
 const body=document.createElement('div');body.className='progress-body streaming-answer';body.textContent='VERTEX: Reviewing changes…';step.appendChild(body);
 document.getElementById('messages').append(you,step);progressItems.set(requestId,step);
 reviewSend({action:'send',requestId,text,task:document.getElementById('ai-review-task').value,...window.promptOptions()});
 document.getElementById('ai-review-settings').open=false;field.value='';fitPrompt();
 field.placeholder='Ask a follow-up question about this review… (Enter to send)';
 const box=document.getElementById('messages');box.scrollTop=box.scrollHeight;
});
window.addEventListener('message',event=>{const data=event.data||{};
 if(data.aiReviewOpen){const open=data.aiReviewOpen,field=document.getElementById('prompt');
  document.querySelectorAll('.review-discuss').forEach(button=>{button.disabled=true;button.title='This review was restarted or closed.';});
  if(reviewMainDraft===null){reviewMainDraft=field.value;field.value='';}
  reviewPageId=open.id;reviewObject=open.object;reviewIdle();
  document.getElementById('ai-review-title').textContent='AI Review · '+open.object;
  const scope=document.getElementById('ai-review-scope');scope.textContent=open.files.length+' file'+(open.files.length===1?'':'s')+' · '+open.blocks+' block'+(open.blocks===1?'':'s');scope.title=open.files.join('\\n');
  document.getElementById('ai-review-stale').hidden=true;document.getElementById('ai-review-settings').open=true;reviewStatus('');
  field.placeholder='Edit the selected review prompt or write your own question (Enter to send)';
  reviewBox.hidden=false;reviewSend({action:'ready'});loadReviewPrompt();field.focus();}
 if(data.aiReviewStale?.id===reviewPageId)document.getElementById('ai-review-stale').hidden=!data.aiReviewStale.stale;
 if(data.aiReviewStatus?.id===reviewPageId)reviewStatus(data.aiReviewStatus.text,data.aiReviewStatus.error?'error':'info');
 if(data.aiReviewDone&&data.aiReviewDone===reviewPageId)reviewIdle();
 if(data.aiReviewClosed&&data.aiReviewClosed===reviewPageId){const field=document.getElementById('prompt');
  document.querySelectorAll('.review-discuss').forEach(button=>{button.disabled=true;button.title='This review was closed.';});
  reviewPageId='';reviewObject='';reviewDrafting=false;reviewDraftSequence++;reviewIdle();reviewBox.hidden=true;
  field.value=reviewMainDraft||'';reviewMainDraft=null;fitPrompt();
  field.placeholder='Ask VERTEX… (Enter to send · Ctrl+Enter for a new line)';}
});
let contextMode="folder";
const requestContextChecks = Array.from(document.querySelectorAll('[data-request-context]'));
const requestContextEdits = {};
let excludedHistory = [];
const contextDialog = document.getElementById('request-context-dialog');
const contextText = document.getElementById('request-context-text');
const contextError = document.getElementById('request-context-error');
let editingContext = '';
const smartBar = document.getElementById('context-smart-bar');
const formatContextSize = ${require(require("path").join(__dirname,"request-context-panel")).formatContextSize.toString()};
let contextSizes = null;
let contextMeasurementId = 0;
let measureTimer;
function requestContextMap(action,live){
 const checks = {...Object.fromEntries(requestContextChecks.map(input=>[input.dataset.requestContext,input.checked])),__excludedHistory:excludedHistory};
 api.postMessage({action,checks,edits:requestContextEdits,topicView:selectedContextTopic(),measurementId:++contextMeasurementId,...(live?{live:true}:{})});
}
// While a turn runs its steps arrive continuously, so the measurement they trigger is
// coalesced: one live reading per interval, and none at all once the turn is over.
let liveContextTimer;
function scheduleLiveContext(){
 if(liveContextTimer)return;
 liveContextTimer=setTimeout(()=>{liveContextTimer=null;requestContextMap('measureRequestContext',true);},1500);
}
function stopLiveContext(){clearTimeout(liveContextTimer);liveContextTimer=null;}
function drawContextBar(){
 const max = 1048576;
 const enabled = row => requestContextChecks.some(input=>input.dataset.requestContext===row.key&&input.checked);
 const size = contextSizes && !contextSizes.some(row=>enabled(row)&&row.error)
   ? contextSizes.reduce((total,row)=>total+(enabled(row)?row.size:0),0) : null;
 const percent = size === null ? null : 100*size/max;
 const fill = document.getElementById('context-smart-fill');
 fill.style.width = Math.min(100,percent ?? 0)+'%';
 const percentText = percent > 0 && percent < 0.1 ? '<0.1' : Number(percent?.toFixed(1));
 document.getElementById('context-smart-label').textContent = percent===null?'Context unavailable':formatContextSize(size)+' / '+formatContextSize(max)+' · '+percentText+'%';
 smartBar.dataset.overflow=String(size!==null&&size>max);
 smartBar.title = size===null?'Open request context diagram':size.toLocaleString()+' / '+max.toLocaleString()+' characters · estimated enabled blocks';
}
smartBar.onclick=()=>requestContextMap('inspectRequestContext');
window.addEventListener('message',event=>{
 const data=event.data||{};
 if(data.cleared){contextMeasurementId++;contextSizes=null;excludedHistory=[];stopLiveContext();drawContextLevel();}
 if(data.progress&&!data.progress.auxiliary&&!data.progress.done&&!data.progress.remove)scheduleLiveContext();
 if((data.historyContinued&&data.topicList)||data.contextTurnCompleted){stopLiveContext();drawContextLevel();}
 if(data.contextMeasurement&&data.contextMeasurementId===contextMeasurementId){contextSizes=data.contextMeasurement.length?data.contextMeasurement:null;drawContextBar();}
 if(data.contextPanelUpdate){
   const update=data.contextPanelUpdate;
   if(Array.isArray(update.excludedHistory)) excludedHistory=update.excludedHistory;
   if(update.operation)manageFolder(update.operation,update.folder);
   if(update.toggleMode){document.getElementById('toggle-system-context').click();requestContextMap('syncRequestContext');}
   if(update.key&&typeof update.text==='string')requestContextEdits[update.key]=update.text;
   if(update.key&&update.reset){delete requestContextEdits[update.key];requestContextMap('syncRequestContext');}
   if(!update.operation&&!update.toggleMode)drawContextLevel();
 }
 if(data.contextPanelUpdate?.included!==undefined){
   data.contextInclusion=data.contextPanelUpdate;
   const input=requestContextChecks.find(item=>item.dataset.requestContext===data.contextInclusion.key);
   if(input){input.checked=data.contextInclusion.included;input.dispatchEvent(new Event('change',{bubbles:true}));}
 }
});
for(const link of document.querySelectorAll('[data-edit-context]')){
 link.addEventListener('click',event=>{
   event.preventDefault();
   editingContext=link.dataset.editContext;
   document.getElementById('request-context-title').textContent=link.textContent;
   contextError.textContent='';
   contextDialog.showModal();
   if(Object.hasOwn(requestContextEdits,editingContext)){
     contextText.value=requestContextEdits[editingContext];contextText.disabled=false;
   }else{
     contextText.value='';contextText.disabled=true;
     api.postMessage({action:'previewRequestContext',key:editingContext,topicView:selectedContextTopic()});
   }
 });
}
document.getElementById('request-context-save').onclick=()=>{
 if(contextText.disabled)return;
 if(editingContext==='rules'){
   try{
     const rules=JSON.parse(contextText.value);
     if(!Array.isArray(rules)||rules.some(rule=>typeof rule?.path!=='string'||typeof rule?.text!=='string'))throw new Error();
   }catch(_){contextError.textContent='Enter a JSON array of project rules with path and text fields.';return;}
 }
 requestContextEdits[editingContext]=contextText.value;
 drawContextLevel();contextDialog.close();
};
document.getElementById('request-context-reset').onclick=()=>{
 delete requestContextEdits[editingContext];
 drawContextLevel();contextDialog.close();
};
window.addEventListener('message',event=>{
 const preview=event.data?.requestContextPreview;
 if(!contextDialog.open||!preview||preview.key!==editingContext||!contextText.disabled)return;
 contextError.textContent=preview.error||'';
 if(!preview.error){contextText.value=preview.text;contextText.disabled=false;}
});
function drawContextLevel(){
 const summary=document.querySelector('#system-context > summary');
 const referenceDisabled=Array.from(document.querySelectorAll('[data-reference-context]')).some(input=>!input.checked);
 const level=contextMode==='zero'?'Void':requestContextChecks.some(input=>!input.checked)||referenceDisabled||Object.keys(requestContextEdits).length?'Partial':'Full';
 document.getElementById('context-level').textContent=level;
 summary.dataset.tooltip=level==='Void'?'Empty system context':level==='Partial'?'System context: custom selection or edited blocks':'System context: all request blocks are enabled';
 summary.setAttribute('aria-label','System context: '+level);
 drawContextBar();
 clearTimeout(measureTimer);
 measureTimer=setTimeout(()=>requestContextMap('measureRequestContext'),150);
}
requestContextChecks.forEach(input=>input.addEventListener('change',drawContextLevel));
let savedRequestContextChecks = [];
let mcpState=null;
// With SAP off only the servers that work without it are listed, and the SAP system and client are not shown.
function drawMcp(){
 const sap=contextMode==='sap'||contextMode==='both',controls=document.getElementById('sap-context-controls');
 controls.classList.toggle('no-sap',!sap);
 controls.hidden=!sap&&!mcpState?.withoutSap?.servers.length;
 if(!mcpState)return;
 const shown=sap?mcpState:mcpState.withoutSap,select=document.getElementById('mcp-select'),settings=document.getElementById('mcp-settings');
 select.replaceChildren(...shown.servers.map(name=>new Option(name,name,false,name===shown.selected)));
 if(!shown.selected){const none=new Option('SAP GUI: not used','',true,true);none.disabled=true;select.prepend(none);}
 select.title=shown.selected||(sap?'Select the MCP server for SAP tools':'Select a server that works without the SAP context');
 select.hidden=document.getElementById('mcp-servers').hidden=!shown.servers.length;
 settings.hidden=!shown.servers.length||!shown.selected;
 orchestratorSelected=shown.selected==='VERTEX Orchestrator';
 settings.title=settings.ariaLabel=orchestratorSelected?'Configure orchestrator Jev model':'Settings of the selected MCP server';
}
function applyContextMode(mode){
 const enteringVoid=mode==="zero"&&contextMode!=="zero";
 const leavingVoid=mode!=="zero"&&contextMode==="zero";
 if(enteringVoid)savedRequestContextChecks=requestContextChecks.map(input=>input.checked);
 requestContextChecks.forEach((input,index)=>{
   if(mode==="zero")input.checked=false;
   else if(leavingVoid)input.checked=savedRequestContextChecks[index]??true;
   input.disabled=mode==="zero";
 });
 if(mode!=="zero")previousContextMode=mode;
 contextMode=mode;
 syncReferenceContextChecks();
 document.getElementById("toggle-system-context").textContent=mode==="zero"?"Restore selection":"Disable all";
 drawContextLevel();
 document.querySelectorAll('[data-context]').forEach(input=>{const selected=mode==="both"?(input.dataset.context==="sap"||input.dataset.context==="folder"):input.dataset.context===mode;input.checked=selected;});
 const sap=mode==="sap"||mode==="both",folder=mode==="folder"||mode==="both";
 drawMcp();
 document.getElementById('tools').hidden=!sap;
 document.getElementById('folder-line').hidden=!folder;
}
${historyScript(false)}
let projectFileAliases=new Set(),previousContextMode='folder';
const systemContextMenu=document.getElementById('system-context');
function closeSystemContext(){
 systemContextMenu.open=false;
 systemContextMenu.querySelector('summary').focus();
}
document.getElementById('close-system-context').onclick=closeSystemContext;
systemContextMenu.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||!systemContextMenu.open)return;
 event.preventDefault();event.stopPropagation();closeSystemContext();
});
document.getElementById('toggle-system-context').onclick=()=>{
 const mode=contextMode==='zero'?previousContextMode:'zero';
 applyContextMode(mode);api.postMessage({action:'setContextMode',mode});
};
document.querySelectorAll('[data-context]').forEach(input=>input.addEventListener('change',()=>{
 const sap=document.querySelector('[data-context="sap"]').checked;
 const folder=document.querySelector('[data-context="folder"]').checked;
 const mode=sap?(folder?"both":"sap"):(folder?"folder":"zero");
 applyContextMode(mode);api.postMessage({action:'setContextMode',mode});
}));
const manageFolder=(operation,folder)=>api.postMessage({action:'manageContextFolder',operation,folder});
const folderContextInput=document.querySelector('[data-context="folder"]');
folderContextInput.closest('label').addEventListener('contextmenu',event=>{
 event.preventDefault();manageFolder('add');
});
folderContextInput.addEventListener('keydown',event=>{
 if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){
   event.preventDefault();manageFolder('add');
 }
});
function drawReferenceFolders(state){
 const root=document.getElementById('reference-folders'),picker=document.getElementById('primary-context-folder');
 const entries=(state.referenceFolders||[]).filter(entry=>entry.path!==state.contextFolder);
 picker.replaceChildren(new Option(state.contextFolder||'Select a folder',state.contextFolder||''),...entries.map(entry=>new Option(entry.path,entry.path)));
 picker.onchange=()=>manageFolder('primary',picker.value);
 root.replaceChildren();
 for(const entry of entries){
   const row=document.createElement('div');row.className='line';
   const label=document.createElement('label'),enabled=document.createElement('input');
   enabled.type='checkbox';enabled.dataset.referenceContext=String(entry.enabled);enabled.onchange=()=>manageFolder('toggle',entry.path);
   label.append(enabled,entry.path+' · Read only');
   const remove=document.createElement('button');
   remove.type='button';remove.className='secondary';
   remove.textContent='Remove';remove.onclick=()=>manageFolder('remove',entry.path);
   row.append(label,remove);root.appendChild(row);
 }
 syncReferenceContextChecks();drawContextLevel();
}
function syncReferenceContextChecks(){
 for(const input of document.querySelectorAll('[data-reference-context]')){
   input.checked=contextMode!=='zero'&&input.dataset.referenceContext==='true';
   input.disabled=contextMode==='zero';
 }
}
document.getElementById('folder-name').onclick=event=>{event.preventDefault();api.postMessage({action:'chooseContextFolder'});};
const findFileReferences=${require(require("path").join(__dirname,"file-links")).references.toString()};
// The effort levels of the chosen assistant; hidden for one that takes none (API providers, Copilot).
const EFFORTS = { 'claude-subscription': ['low', 'medium', 'high', 'xhigh', 'max'], codemie: ['low', 'medium', 'high', 'xhigh', 'max'],
  'codex-subscription': ['minimal', 'low', 'medium', 'high'] };
let effort = '';
const capabilityDefinitions = ${JSON.stringify(require(require("path").join(__dirname, "model-capabilities")).definitions)};
const priceInfo = ${require(require("path").join(__dirname, "model-capabilities")).priceInfo.toString()};
const detailLines = ${require(require("path").join(__dirname,"model-capabilities")).detailLines.toString()};
const sortModels = ${require(require("path").join(__dirname,"model-capabilities")).sortModels.toString()};
const groupModels = ${require(require("path").join(__dirname,"model-capabilities")).groupModels.toString()};
let modelCatalog = [];
const lastVercelModels=new Map();
function vercelGroups(models){
  // Stable two-pass order: input price first, output price as the tie breaker; unknown prices last.
  return groupModels(sortModels(sortModels(models,'outputPrice',false),'inputPrice',false),undefined,false,false);
}
function drawModelPickers(selected) {
  const model=document.getElementById('model-select'),sub=document.getElementById('subprovider-select');
  const vercel=['vercel-api','openrouter-api','opencode-api'].includes(document.getElementById('provider-select').value);sub.hidden=!vercel;
  const offered=modelCatalog.slice();
  if(selected&&!offered.some(m=>m.id===selected))offered.push({id:selected,label:selected+' (off)'});
  model.disabled=!offered.length;
  if(!offered.length){model.replaceChildren(new Option('Loading…',''));sub.replaceChildren(new Option('Loading…',''));sub.disabled=true;return;}
  document.body.classList.remove('models-loading');
  const chosen=selected||offered[0].id;
  if(vercel){
    const groups=vercelGroups(offered),group=groups.find(g=>g.models.some(m=>m.id===chosen))||groups[0];
    sub.replaceChildren(...groups.map(g=>new Option(g.label,g.id)));sub.value=group.id;sub.disabled=false;
    model.replaceChildren(...group.models.map(m=>new Option(m.label,m.id)));model.value=chosen;
    lastVercelModels.set(document.getElementById('provider-select').value+':'+group.id,chosen);
  }else{
    sub.replaceChildren();sub.disabled=true;model.replaceChildren(...offered.map(m=>new Option(m.label,m.id)));model.value=chosen;
  }
}
function chooseVercelProvider(){
  const sub=document.getElementById('subprovider-select');
  const group=vercelGroups(modelCatalog).find(g=>g.id===sub.value);if(!group)return;
  const saved=lastVercelModels.get(document.getElementById('provider-select').value+':'+group.id),selected=group.models.some(m=>m.id===saved)?saved:group.models[0].id;
  drawModelPickers(selected);drawModelCapabilities();document.getElementById('model-status').textContent='';
  api.postMessage({action:'setModel',model:selected});
}
document.getElementById('subprovider-select').addEventListener('change',chooseVercelProvider);
function drawModelCapabilities() {
  const target = document.getElementById('model-capabilities'); target.replaceChildren();
  const dialog = document.getElementById('model-details-dialog'); if (dialog.open) dialog.close();
  const model = modelCatalog.find(m => m.id === document.getElementById('model-select').value);
  const button = document.getElementById('model-details-button');
  button.hidden = document.getElementById('provider-select').value !== 'vercel-api';
  button.disabled = button.hidden || !model;
  if (button.hidden || !model) return;
  const line = text => { const row = document.createElement('p'); row.className = 'model-detail'; row.textContent = text; target.appendChild(row); };
  document.getElementById('model-details-title').textContent = model.label || model.id;
  detailLines(model,capabilityDefinitions,priceInfo).forEach(line);
}
document.getElementById('model-details-button').addEventListener('click', () => document.getElementById('model-details-dialog').showModal());
function drawEffort(provider) {
  const select = document.getElementById('effort-select');
  const modernCodex=provider==='codex-subscription'&&/^gpt-6(?:[.-]|$)/i.test(document.getElementById('model-select').value);
  const levels = modernCodex?['none','low','medium','high','xhigh','max']:EFFORTS[provider] || [];
  select.hidden = !levels.length;
  select.replaceChildren(new Option('default', ''), ...levels.map(level => new Option(level, level)));
  select.value = modernCodex&&effort==='minimal'?'none':levels.includes(effort) ? effort : '';
}
document.getElementById('effort-select').addEventListener('change', event => {
  effort = event.target.value;
  api.postMessage({ action: 'setEffort', effort });
});
document.getElementById('provider-select').addEventListener('change', event => {
  document.body.dataset.provider = event.target.value;
  document.body.classList.add('model-list-pending');
  drawEffort(event.target.value);
  modelCatalog = []; drawModelPickers('');drawModelCapabilities();
  api.postMessage({ action: 'setProvider', provider: event.target.value });
});
document.getElementById('model-select').addEventListener('change', event => {
  if(['vercel-api','openrouter-api','opencode-api'].includes(document.getElementById('provider-select').value))lastVercelModels.set(document.getElementById('provider-select').value+':'+document.getElementById('subprovider-select').value,event.target.value);
  drawModelCapabilities(); drawEffort(document.getElementById('provider-select').value); document.getElementById('model-status').textContent = '';
  api.postMessage({ action: 'setModel', model: event.target.value });
});
function openCurrentFlow(){const date=new Date(),key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');api.postMessage({action:'showCurrentLog',sessionId:activeLogSessionId,conversationId:activeLogConversationId,date:key});}
function addTaskFlow(item){const button=document.createElement('button');button.type='button';button.className='task-flow';button.title=button.ariaLabel='Open live Flow';button.addEventListener('click',openCurrentFlow);item.appendChild(button);
  const clock=document.createElement('span'),started=Date.now();clock.className='request-timer';clock.setAttribute('aria-label','Elapsed request time');item.appendChild(clock);
  const stop=()=>{clearInterval(timer);clock.remove();};
  const tick=()=>{if(!item.isConnected||!item.classList.contains('working')){stop();return;}const seconds=Math.floor((Date.now()-started)/1000);clock.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');};
  clock.textContent='00:00';const timer=setInterval(tick,1000);item.stopRequestTimer=stop;
}
document.querySelectorAll('button[data-action]').forEach(button => {
  button.addEventListener('click', () => {
    if(button.dataset.action==='showCurrentLog'){
      const date=new Date(),key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
      api.postMessage({action:'showCurrentLog',sessionId:activeLogSessionId,conversationId:activeLogConversationId,date:key});
    }else api.postMessage({ action: button.dataset.action });
  });
});
document.getElementById('client-select').addEventListener('change', event => {
  api.postMessage({ action: 'client', name: document.getElementById('system-select').value, client: event.target.value });
});
document.getElementById('mcp-start-go').addEventListener('click', () => {
  const box = document.getElementById('mcp-start-options'), values = {};
  for (const input of box.querySelectorAll('input[type=radio]:checked')) values[input.name] = input.value;
  api.postMessage({ action: 'mcpStart', name: box.dataset.server, values });
});
document.getElementById('mcp-start-node').addEventListener('click', () => api.postMessage({ action: 'openWebLink', url: 'https://nodejs.org' }));
document.getElementById('mcp-settings').addEventListener('click', () => api.postMessage({ action: 'mcpSettings', name: document.getElementById('mcp-select').value }));
document.getElementById('mcp-servers').addEventListener('click', () => api.postMessage({ action: 'mcpServers' }));
document.getElementById('mcp-select').addEventListener('change', event => {
  api.postMessage({ action: 'mcp', name: event.target.value });
});
document.getElementById('system-select').addEventListener('change', event => {
  api.postMessage({ action: 'system', name: event.target.value });
});
function formatQuestionTime(value) {
  const date = new Date(value), now = new Date();
  if (!Number.isFinite(date.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  const clock = pad(date.getHours()) + ':' + pad(date.getMinutes());
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
    ? clock : pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '.' + pad(date.getFullYear() % 100) + ' ' + clock;
}
function showUserMessage(item, text, time) {
  item.textContent = text;
  if (time) {
    const stamp = document.createElement('time');
    stamp.className = 'message-time'; stamp.textContent = time;
    item.appendChild(stamp);
  }
}
let nextRequest = 0;
document.getElementById('chat').addEventListener('submit', event => {
  event.preventDefault();
  if(historyOpening)return;
  const field = document.getElementById('prompt');
  const text = field.value.trim();
  if(chatRunning){
    if(!text&&!images.length)return;
    api.postMessage({action:'interjectChat',text,images:images.map(image=>({media_type:image.media_type,data:image.data})),timestamp:new Date().toISOString()});
    images=[];drawImages();field.value='';fitPrompt();
    return;
  }
  // With a review's blocks on the chip an empty question asks the default one.
  if (!text && document.getElementById('review-chip').hidden && !images.length) return;
  const selected = modelCatalog.find(m => m.id === document.getElementById('model-select').value);
  if (images.length && selected?.capabilities?.vision === false) { document.getElementById('model-status').textContent = 'This model does not accept screenshots. Choose a Vision model or remove the images.'; return; }
  const requestTopicView=selectedContextTopic();
  refreshTopicView();
  setChatRunning(true);
  const requestId = ++nextRequest;
  const optimisticUser = document.createElement('p');
  optimisticUser.className = 'you'; showUserMessage(optimisticUser, 'You: ' + text, formatQuestionTime(Date.now()));
  document.querySelector('#messages .chat-empty')?.remove();
  document.getElementById('messages').appendChild(optimisticUser);
  const optimisticTask = document.createElement('div');
  optimisticTask.className = 'vertex task working';
  const optimisticBody = document.createElement('div');
  optimisticBody.className = 'progress-body streaming-answer';
  optimisticBody.textContent = 'VERTEX: Working…';
  optimisticTask.appendChild(optimisticBody); addTaskFlow(optimisticTask);
  document.getElementById('messages').appendChild(optimisticTask);
  progressItems.set(requestId, optimisticTask);
  if(images.length)requestScreenshots.set(requestId,images.map(image=>({media_type:image.media_type,data:image.data})));
  api.postMessage({ action: 'chat', requestId, text, topicView:requestTopicView, requestContextEdits, excludedHistory, requestContext:Object.fromEntries(requestContextChecks.map(input=>[input.dataset.requestContext,input.checked])), model: document.getElementById('model-select').value,
    routeTopics:!document.getElementById('topic-picker-label').hidden&&document.getElementById('topic-picker').value==='auto',
    images: images.map(image => ({ media_type: image.media_type, data: image.data })) });
  field.value = '';
  images = []; drawImages();
  fitPrompt();
});
// Screenshots pasted from the clipboard go with the next question, as images in the message.
const IMAGE_LIMIT = 5 * 1024 * 1024;
let images = [];
function drawImages() {
  const box = document.getElementById('image-chips');
  box.replaceChildren(...images.map((image, index) => {
    const chip = document.createElement('div'); chip.className = 'image-chip';
    const img = document.createElement('img'); img.src = 'data:' + image.media_type + ';base64,' + image.data; img.alt = 'Screenshot ' + (index + 1);
    const drop = document.createElement('button'); drop.type = 'button'; drop.className = 'secondary'; drop.textContent = '×';
    drop.title = drop.ariaLabel = 'Remove screenshot ' + (index + 1);
    drop.addEventListener('click', () => { images.splice(index, 1); drawImages(); });
    chip.append(img, drop); return chip;
  }));
  box.hidden = !images.length;
}
document.getElementById('prompt').addEventListener('paste', event => {
  const files = [...(event.clipboardData ? event.clipboardData.items : [])]
    .filter(item => item.kind === 'file' && ['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(item.type)).map(item => item.getAsFile()).filter(Boolean);
  if (!files.length) return;
  event.preventDefault();
  files.forEach(file => {
    if (file.size > IMAGE_LIMIT) { document.getElementById('model-status').textContent = 'Screenshot not added: it is over 5 MB.'; return; }
    const reader = new FileReader();
    reader.onload = () => { const url = String(reader.result), comma = url.indexOf(',');
      images.push({ media_type: file.type, data: url.slice(comma + 1) }); drawImages(); };
    reader.onerror = () => { document.getElementById('model-status').textContent = 'Screenshot not added: it could not be read.'; };
    reader.readAsDataURL(file);
  });
});
// The message field grows with what is typed or pasted, up to a few lines; ⤢ lets it take most of the panel.
let chatRunning = false, chatStopping = false, activeLogSessionId = '', activeLogConversationId = '';
const stopChat = document.getElementById('chat-stop');
function setChatRunning(value) { const wasRunning=chatRunning;chatRunning=value;if(!value){chatStopping=false;activeLogSessionId='';activeLogConversationId='';}stopChat.hidden=!value;stopChat.disabled=chatStopping;document.getElementById('new-conversation').hidden=value;document.getElementById('prompt').title=value?'Send this as an addition to the active conversation; it will be included at the next model step.':'Enter sends a new message.';renderHistory();if(wasRunning&&!value&&historyBox.open)loadHistory(); }
stopChat.addEventListener('click',()=>{chatStopping=true;stopChat.disabled=true;api.postMessage({action:'stopChat'});});
const promptField = document.getElementById('prompt'), expandPrompt = document.getElementById('expand-prompt');
function fitPrompt() { promptField.style.height = 'auto'; promptField.style.height = promptField.scrollHeight + 2 + 'px'; }
promptField.addEventListener('input', fitPrompt);
expandPrompt.addEventListener('click', () => {
  const open = promptField.classList.toggle('expanded');
  expandPrompt.setAttribute('aria-pressed', String(open));
  expandPrompt.textContent = open ? '⤡' : '⤢';
  expandPrompt.title = expandPrompt.ariaLabel = open ? 'Shrink the message field' : 'Expand the message field';
  fitPrompt(); promptField.focus();
});
document.getElementById('review-clear').addEventListener('click', () => api.postMessage({ action: 'clearReview' }));
document.getElementById('prompt').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.ctrlKey) {
    event.preventDefault();
    document.getElementById('chat').requestSubmit();
  }
});
let lastCopy = null;
function copySelectedText(event) {
  const field = document.activeElement;
  const text = field && field.id === 'model-select'
    ? String(field.value || '')
    : field && typeof field.selectionStart === 'number' && field.selectionEnd > field.selectionStart
    ? String(field.value).slice(field.selectionStart, field.selectionEnd)
    : String(window.getSelection ? window.getSelection() || '' : '');
  if (!text) return;
  event.preventDefault(); event.stopPropagation();
  lastCopy = null;
  api.postMessage({ action: 'copyAnswer', text });
}
document.addEventListener('copy', copySelectedText);
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'c') copySelectedText(event);
});
const progressItems = new Map();
const requestScreenshots = new Map();
const taskVisuals=${JSON.stringify(["review", "commit", "search", "thinking", "tooling", "mcp", "start", "install", "edit", "recognize"].reduce((all, kind) =>
  Object.assign(all, { [kind]: require(require("path").join(__dirname, "task-visual")).html(kind, true) }), {}))};
function paintTaskScene(item,update){
      const reasoning=typeof update.thinking==='string'&&update.thinking&&!update.kind&&item.dataset.taskKind!=='edit';
      if(update.kind===null||reasoning){item.dataset.taskKind='thinking';delete item.dataset.taskSubject;}
      if(['review','commit','search','thinking','tooling','mcp','start','install','edit','recognize'].includes(update.kind))item.dataset.taskKind=update.kind;
      // What a search is looking for travels with the step, so its band can spell the pattern out.
      if(typeof update.subject==='string')item.dataset.taskSubject=update.subject;
      let scene=item.querySelector('.task-scene');
      if(scene&&item.dataset.taskKind==='edit'&&scene.parentElement!==item)item.appendChild(scene);
      if(update.kind==='quiet'){delete item.dataset.taskKind;delete item.dataset.taskSubject;}
      if(update.done||update.kind==='quiet'){if(scene)scene.remove();}
      else if(taskVisuals[item.dataset.taskKind]){if(!scene){scene=document.createElement('span');scene.className='task-scene';scene.setAttribute('role','button');scene.setAttribute('tabindex','0');scene.setAttribute('aria-label','Open live Flow');scene.title='Open live Flow';scene.addEventListener('click',openCurrentFlow);scene.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openCurrentFlow();}});item.appendChild(scene);}const want=item.dataset.taskKind,said=item.dataset.taskSubject||'';
        if(scene.dataset.kind!==want||scene.dataset.said!==said||(want==='recognize'&&scene.dataset.imageIndex!==String(update.imageIndex||0))){scene.dataset.kind=want;scene.dataset.said=said;scene.dataset.imageIndex=String(update.imageIndex||0);
        scene.innerHTML=want==='start'&&window.vertexTaskVisual?window.vertexTaskVisual.html('start',true,said):taskVisuals[want];
        if(want==='recognize'){
          const pictures=requestScreenshots.get(update.id),index=Math.max(0,Math.min((pictures?.length||1)-1,Number(update.imageIndex)||0));
          const picture=pictures?.[index],svg=scene.querySelector('svg'),image=scene.querySelector('.kw-screen-image');
          if(svg&&image&&picture&&/^image\\\/(?:png|jpeg|gif|webp)$/.test(picture.media_type)&&typeof picture.data==='string'){
            const source='data:'+picture.media_type+';base64,'+picture.data;
            image.setAttribute('href',source);svg.classList.add('has-screenshot');
          }
        }
        // The edit and MCP scenes change at random, which CSS cannot do: they need their driver on the node drawn.
        if(window.vertexTaskVisual)window.vertexTaskVisual.drive(scene);}}
      item.setAttribute('aria-busy',String(!update.done));
}
let orchestratorSelected=false;
document.getElementById('jev-mode').addEventListener('click',()=>api.postMessage({action:'openJev'}));
window.addEventListener('message', event => {
  if(event.data.ai?.referenceFolders)drawReferenceFolders(event.data.ai);
  if(typeof event.data.chatRunning==='boolean')setChatRunning(event.data.chatRunning);
  const selectedContext=event.data.contextMode||event.data.ai?.contextMode;if(selectedContext)applyContextMode(selectedContext);
  if(event.data.localFiles){projectFileAliases=new Set(event.data.localFiles);document.querySelectorAll('.vertex').forEach(linkProjectFiles);}
  if (event.data && typeof event.data.send === 'string') {
    // VERTEX's own message - a review's reasons - goes as a question the user can read in the chat.
    document.getElementById('prompt').value = event.data.send; fitPrompt();
    document.getElementById('chat').requestSubmit();
  }
  if (event.data && event.data.draft && !document.getElementById('prompt').value) { document.getElementById('prompt').value = event.data.draft; fitPrompt(); }
  if (event.data && typeof event.data.copied === 'boolean' && lastCopy) {
    lastCopy.textContent = event.data.copied ? 'Copied' : 'Copy failed: ' + event.data.error;
    const button = lastCopy; setTimeout(() => { button.textContent = 'Copy'; }, 2000);
  }
  if (event.data && typeof event.data.review === 'string') {
    const chip = document.getElementById('review-chip');
    chip.hidden = !event.data.review;
    document.getElementById('review-label').textContent = event.data.review;
    chip.title = event.data.review;
    const preview=document.getElementById('review-result-preview'),body=document.getElementById('review-result-body');body.replaceChildren();preview.hidden=!event.data.reviewResult;
    if(event.data.reviewResult){const result=event.data.reviewResult;const files=document.createElement('p');files.textContent=(result.files||[]).join(', ');body.appendChild(files);markdown(result.answer,body);if(result.requirements){const requirements=document.createElement('p');requirements.textContent='Review requirements: '+result.requirements;body.appendChild(requirements);}}
    const field = document.getElementById('prompt');
    field.placeholder = event.data.reviewResult ? 'Ask about the attached review… (Enter to send)' : event.data.review ? 'Ask about this change… (Enter with nothing typed: what it does and any real problem)' : 'Ask VERTEX… (Enter to send · Ctrl+Enter for a new line)';
    if (event.data.review) field.focus();
  }
  if (event.data && event.data.cleared) {
    historyRequest++;historyItems=[];historyLoading=false;historyOpening=false;historyStatus.textContent='';historyBox.open=false;renderHistory();
    topicCatalog=[];topicViewMode='current';explicitTopicSelection=false;drawTopicPicker(routeMode);document.getElementById('context-optimization-status').textContent='';
    const box = document.getElementById('messages');
    box.textContent = '';
    const hint = document.createElement('p');
    hint.className = 'chat-empty';
    hint.textContent = 'Ask anything — about SAP or any project in your folder. You can paste screenshots here too.';
    box.appendChild(hint);
    progressItems.clear();
    setChatRunning(false);
  }
  if (event.data && event.data.progress) {
    const update = event.data.progress;
    if(typeof update.logSessionId==='string')activeLogSessionId=update.logSessionId;
    if(typeof update.logConversationId==='string')activeLogConversationId=update.logConversationId;
    if(!update.auxiliary)setChatRunning(!update.done&&!update.remove);
    if(Array.isArray(update.images))requestScreenshots.set(update.id,update.images);
    if (update.toolSupport && document.getElementById('provider-select').value === update.toolSupport.provider) {
      const model = modelCatalog.find(m => m.id === update.toolSupport.model);
      if (model) { model.capabilities = { ...model.capabilities, tools:false }; model.toolSupportEvidence = update.toolSupport.evidence; drawModelCapabilities(); }
    }
    if(typeof update.userAdditionRejected==='string'){
      if(Array.isArray(update.rejectedImages)){images.push(...update.rejectedImages);drawImages();}
      const field=document.getElementById('prompt');
      field.value=[update.userAdditionRejected,field.value].filter(Boolean).join('\\n');fitPrompt();field.focus();
    }
    let item = progressItems.get(update.id);
    if(typeof update.userAddition==='string'){
      document.querySelector('#messages .chat-empty')?.remove();
      const userItem=document.createElement('p');userItem.className='you';userItem.textContent='You · added to this conversation: '+update.userAddition;
      document.getElementById('messages').insertBefore(userItem,item||null);
    }
    if (typeof update.user === 'string' && !item) {
      document.querySelector('#messages .chat-empty')?.remove();
      const userItem = document.createElement('p');
      userItem.className = update.step === 'review' ? 'you review-step' : 'you'; userItem.textContent = update.user;
      document.getElementById('messages').appendChild(userItem);
    }
    if (!item && !update.remove) {
      item = document.createElement('div'); item.className = update.step === 'review' ? 'vertex task working review-step' : 'vertex task working'; addTaskFlow(item);
      document.getElementById('messages').appendChild(item);
      progressItems.set(update.id, item);
    }
    if (item && update.remove) { item.stopRequestTimer?.(); item.remove(); progressItems.delete(update.id);requestScreenshots.delete(update.id); }
    else if (item) {
      if(update.topic){
        setTopic(item,update.topic);
        const question=item.previousElementSibling;
        if(question?.classList.contains('you'))setTopic(question,update.topic);
        if(topicViewMode.startsWith('topic_')&&topicViewMode!==update.topic.id){
          topicViewMode='current';
          explicitTopicSelection=false;
        }
      }
      if(update.topic||update.done)refreshTopicView();
      // The text first, the waiting scene right under it.
      let body = item.querySelector('.progress-body');
      if (!body) { body = document.createElement('div'); body.className = 'progress-body streaming-answer'; item.appendChild(body); }
      if(typeof update.plan==='string') addChatPlan(item,update.plan,update.planPending
        ? approved=>api.postMessage({action:'debugPlanDecision',id:update.id,approved}) : null);
      paintTaskScene(item,update);
      const requestTimer = item.querySelector('.request-timer');
      if (requestTimer) item.appendChild(requestTimer);
      function appendPart(kind, text) {
        if (!text) return;
        let part = body.lastElementChild;
        if (!part?.classList.contains(kind)) {
          if (!body.querySelector('.stream-part')) body.replaceChildren();
          else body.querySelector('.stream-placeholder')?.remove();
          part = document.createElement('div'); part.className = 'stream-part ' + kind;
          part.textContent = kind === 'thinking' ? (item.dataset.thinkingLabel || 'Thinking') + ':\\n' : 'VERTEX:\\n';
          body.appendChild(part);
        }
        part.insertBefore(document.createTextNode(text), part.querySelector('.task-scene'));
         if(kind==='thinking'&&item.dataset.taskKind==='thinking'){
           const scene=item.querySelector('.task-scene');
           if(scene)part.appendChild(scene);
         }
      }
      if (typeof update.thinking === 'string' && update.thinking) {
        if (update.thinkingLabel) item.dataset.thinkingLabel = update.thinkingLabel;
        const prior = item.dataset.thinking || '';
        appendPart('thinking', update.thinking.startsWith(prior) ? update.thinking.slice(prior.length) : update.thinking);
        item.dataset.thinking = update.thinking;
      }
      const previous = item.dataset.answer || '';
      if(update.stopped)update.answer=previous+(previous?'\\n\\n':'')+'Stopped.';
      if (typeof update.answer === 'string' && (update.answer || !previous)) {
        const answer = update.answer;
        if (!answer.startsWith(previous) && previous) body.querySelectorAll('.stream-part.answer').forEach(part => part.remove());
        appendPart('answer', answer.startsWith(previous) ? answer.slice(previous.length) : answer);
        item.dataset.answer = answer;
        item.dataset.status = '';
      }
      if (typeof update.status === 'string') item.dataset.status = update.status;
      // Before the first streamed part, the status shares the VERTEX line.
      if (!body.querySelector('.stream-part')) {
        let placeholder = body.querySelector('.stream-placeholder');
        if (!placeholder) { placeholder = document.createElement('div'); placeholder.className = 'stream-placeholder'; body.replaceChildren(placeholder); }
        placeholder.textContent = 'VERTEX: ' + (item.dataset.status || 'Working…');
      }
      let status = item.querySelector('.tool-status');
      if (item.dataset.answer && item.dataset.status && !update.done) {
        if (!status) { status = document.createElement('p'); status.className = 'tool-status'; item.appendChild(status); }
        status.textContent = item.dataset.status;
      } else if (status) status.remove();
      let limitsLine = item.querySelector('.limits');
      if (typeof update.limits === 'string') {
        if (!limitsLine) { limitsLine = document.createElement('p'); limitsLine.className = 'usage limits'; item.appendChild(limitsLine); }
        limitsLine.textContent = update.limits;
      }
      if (update.done && update.usage && limitsLine) limitsLine.remove();
      if (update.done) {
        item.querySelector('.debug-plan-actions')?.remove();
        const planSummary=item.querySelector('.debug-plan summary');
        if(planSummary)planSummary.textContent='Plan';
        requestScreenshots.delete(update.id);
        item.classList.remove('working');
        item.stopRequestTimer?.();
        const answer = item.dataset.answer || '';
        if (!body.querySelector('.stream-part.answer')) appendPart('answer', answer || 'No answer returned.');
        body.classList.remove('streaming-answer');
        body.querySelectorAll('.stream-part.answer').forEach(part => {
          const plain = part.textContent.slice('VERTEX:\\n'.length);
          part.replaceChildren(); markdown('VERTEX:\\n' + plain, part);
        });
        if (status) status.remove();
        links(item, update.choices || []);linkProjectFiles(item);linkSapNames(item);
        runLinks(item, update.runs || []);
        const copy = document.createElement('button');
        copy.className = 'secondary copy-answer'; copy.textContent = 'Copy'; copy.title = 'Copy this answer to the clipboard';
        copy.addEventListener('click', () => { lastCopy = copy; api.postMessage({ action: 'copyAnswer', text: answer }); });
        item.appendChild(copy);
        answerLogButtons(update).forEach(button=>item.appendChild(button));
        // An AI Review answer: Discuss in chat closes the review and attaches this result to the next chat question.
        if (update.discuss && update.discuss.review && update.discuss.id) {
          const discuss = document.createElement('button');
          discuss.type = 'button'; discuss.className = 'secondary copy-answer review-discuss'; discuss.textContent = 'Discuss in chat';
          discuss.title = 'Close the review and attach this result and its changes to your next chat question';
          const owner = update.discuss.review, handoff = update.discuss.id;
          discuss.addEventListener('click', () => api.postMessage({ action: 'aiReviewMessage', id: owner, message: { action: 'discuss', id: handoff } }));
          item.appendChild(discuss);
        }
        if (update.usage) {
          const line = document.createElement('p'); line.className = 'usage'; line.textContent = update.usage;
          item.appendChild(line);
        }
        progressItems.delete(update.id);
      }
      const box = document.getElementById('messages'); box.scrollTop = box.scrollHeight;
    }
  }
  if (event.data && typeof event.data.folder === 'string') {
    const folder = event.data.folder, name = document.getElementById('folder-name');
    document.getElementById('folder-line').hidden = contextMode!=='folder'&&contextMode!=='both';document.getElementById('git-history').hidden=!folder;
    name.textContent = folder.split(/[\\\\/]/).filter(Boolean).pop() || 'Choose a folder';
    name.title = folder;
  }
  if (event.data && Array.isArray(event.data.systems)) {
    const select = document.getElementById('system-select');
    const selected = event.data.system || '';
    select.replaceChildren(...event.data.systems.map((name, i) => {
      const option = new Option((event.data.labels || [])[i] || name, name);
      option.selected = name === selected;
      return option;
    }));
    if (!event.data.systems.length) select.add(new Option('No SAP systems configured', ''));
    const clientSelect = document.getElementById('client-select'), clients = event.data.clients || [];
    clientSelect.hidden = clients.length < 2;
    clientSelect.replaceChildren(...clients.map(client => { const option = new Option(client, client); option.selected = client === event.data.client; return option; }));
  }
  if (event.data && event.data.mcpOptions) {
    const dialog = document.getElementById('mcp-start-dialog'), name = event.data.mcpOptions.name, box = document.getElementById('mcp-start-options');
    document.getElementById('mcp-start-title').textContent = name + ': write access';
    document.getElementById('mcp-start-scene').innerHTML = '';
    document.getElementById('mcp-start-status').textContent = 'Choose what ' + name + ' may change in SAP, or keep the default, then press Start.';
    box.dataset.server = name;
    box.replaceChildren(...event.data.mcpOptions.options.map(option => {
      const set = document.createElement('fieldset'), legend = document.createElement('legend');
      legend.textContent = option.label; set.append(legend);
      for (const choice of option.choices) {
        const label = document.createElement('label'), input = document.createElement('input');
        input.type = 'radio'; input.name = option.setting; input.value = choice.value; input.checked = choice.value === option.value;
        label.append(input, document.createTextNode(choice.label)); set.append(label);
      }
      return set;
    }));
    const hint = document.createElement('div'); hint.className = 'mcp-start-hint';
    hint.textContent = 'Later: Settings > Extensions > VERTEX > Chat (' + event.data.mcpOptions.options.map(o => 'vertex.chat.' + o.setting).join(', ') + ').';
    box.append(hint);
    document.getElementById('mcp-start-go').hidden = false;
    document.getElementById('mcp-start-node').hidden = true;
    if (!dialog.open) dialog.showModal();
  }
  if (event.data && event.data.mcpStart) {
    document.getElementById('mcp-start-options').replaceChildren();
    document.getElementById('mcp-start-go').hidden = true;
    const dialog = document.getElementById('mcp-start-dialog'), name = event.data.mcpStart.name;
    // Installing when npx does not have the package yet, starting otherwise; the scene comes from the extension.
    const installing = !!event.data.mcpStart.installing, scene = document.getElementById('mcp-start-scene');
    document.getElementById('mcp-start-title').textContent = (installing ? 'Installing ' : 'Starting ') + name;
    scene.innerHTML = event.data.mcpStart.scene || '';
    scene.dataset.kind = installing ? 'install' : 'start';
    document.getElementById('mcp-start-status').textContent = event.data.mcpStart.running ? 'Connecting to ' + name + '…'
      : installing ? 'Installing ' + name + ' through npx: the first start downloads the package and can take a few minutes.' : 'Starting ' + name + '…';
    document.getElementById('mcp-start-node').hidden = true;
    if (!dialog.open) dialog.showModal();
  }
  if (event.data && event.data.mcpDone) {
    const done = event.data.mcpDone, dialog = document.getElementById('mcp-start-dialog'), scene = document.getElementById('mcp-start-scene');
    document.getElementById('mcp-start-options').replaceChildren();
    document.getElementById('mcp-start-go').hidden = true;
    const result = () => {
      scene.innerHTML = '';
      document.getElementById('mcp-start-title').textContent = done.error ? done.name + ' did not start' : done.name + ' is ready';
      document.getElementById('mcp-start-status').textContent = done.error || (done.name + ' now supplies the SAP tools of the chat: ' + done.tools + ' tools.');
      document.getElementById('mcp-start-node').hidden = !done.nodeMissing;
      if (!dialog.open) dialog.showModal();
    };
    // A start that worked plays its end - the lid closes, or the orbiter takes off - with the check, then the result.
    const visual = !done.error && dialog.open && scene.firstElementChild;
    if (visual) { visual.classList.add('scene-done'); setTimeout(result, scene.dataset.kind === 'install' ? 2000 : 3600); }
    else result();
  }
  if (event.data && event.data.mcp) {
    mcpState=event.data.mcp;
    drawMcp();
  }
  if (event.data && event.data.ai) {
    const select = document.getElementById('provider-select');
    if (!Array.isArray(event.data.ai.providers) || !event.data.ai.providers.length) {
      document.body.classList.add('no-providers');
      document.body.classList.remove('models-loading', 'no-choice', 'model-list-pending');
    } else {
      document.body.classList.remove('no-providers');
      if (event.data.ai.provider !== select.value) document.body.classList.add('models-loading');
      document.body.classList.remove('model-list-pending');
    }
    const previousProvider=select.value;
    select.replaceChildren(...(event.data.ai.providers || []).map(p => new Option(p.short, p.setting)));
    document.body.classList.toggle('no-providers', !select.options.length);
    document.body.classList.toggle('single-provider', select.options.length<=1);
    select.value = event.data.ai.provider;
    document.body.dataset.provider = select.value;
    if(previousProvider!==select.value){modelCatalog=[];document.body.classList.add('models-loading');drawModelPickers('');drawModelCapabilities();}
    if (typeof event.data.effort === 'string') effort = event.data.effort;
    drawEffort(select.value);
  }
  if (event.data && event.data.models) {
    const select = document.getElementById('model-select');
    const data = event.data.models;
    document.body.classList.remove('model-list-pending');
    if (data.error) {
      document.body.classList.remove('models-loading');
      modelCatalog = [];drawModelPickers('');drawModelCapabilities();
      document.body.classList.add('no-choice');
      select.replaceChildren(new Option('no models', ''));
      document.body.classList.add('no-choice');
      document.body.classList.remove('models-loading');
      // Nothing to select for this provider; the chat remains available to resolve an available configured provider model.
      select.title = data.error;
      const status = document.getElementById('model-status');
      if (status) status.textContent = data.error;
    } else if (!Array.isArray(data.models) || !data.models.length) {
      document.body.classList.remove('models-loading');
      modelCatalog = [];drawModelPickers('');drawModelCapabilities();
      document.body.classList.add('no-choice');
      select.replaceChildren(new Option('no models', ''));
      select.title = 'No models are currently offered by this provider.';
      const status = document.getElementById('model-status');
      if (status) status.textContent = 'No models are currently offered. Open LLM Providers to enable a model.';
    } else {
      select.title = 'Model';
      document.body.classList.remove('no-choice');
      const status = document.getElementById('model-status');
      if (status) {
        status.replaceChildren(); status.title = '';
        if (data.missing) status.textContent = data.missing + ' is no longer in the provider catalog. Choose another model.';
        else if (data.newCount) {
          const open = document.createElement('a'); open.href = '#'; open.textContent = 'Open LLM Providers';
          open.addEventListener('click', e => { e.preventDefault(); api.postMessage({ action: 'configModels' }); });
          const names = data.newModels || [], rest = data.newCount - Math.min(names.length, 3);
          status.title = names.join(', ');
          status.append('New, switched off: ' + names.slice(0, 3).join(', ') + (rest > 0 ? ' and ' + rest + ' more' : '') + '. ', open);
        }
      }
      // The configured model selects its Vercel subprovider automatically; off models stay visible.
      modelCatalog = data.models.filter(model=>model.modelKind!=="decision");drawModelPickers(data.models.some(model=>model.id===data.model&&model.modelKind==="decision")?"":data.model);drawModelCapabilities();drawEffort(document.getElementById('provider-select').value);
    }
  }
  if (event.data && event.data.chat) {
    document.querySelector('#messages .chat-empty')?.remove();
    const mine = event.data.chat.startsWith('You: ');
    const item = document.createElement(mine ? 'p' : 'div');
    item.className = mine ? 'you' : 'vertex';
    if (mine) { const question=event.data.chat.replace(/^You:\s*/,"");if(event.data.questionTime)showUserMessage(item,'You: '+question,event.data.questionTime);else item.textContent=event.data.chat; } else { markdown(event.data.chat, item); }
    if(!mine && typeof event.data.plan==='string')addChatPlan(item,event.data.plan,null);
    if(event.data.topic)setTopic(item,event.data.topic);
    // Each found object is a link: a click opens it, as a single match is opened.
    if (!mine) { links(item, event.data.choices || []);linkProjectFiles(item);linkSapNames(item);runLinks(item, event.data.runs || []); }
    let copy = null, logButtons=[];
    if (!mine && event.data.reasoning?.length) addReasoning(item, event.data.reasoning);
    if (!mine && event.data.ask) addAnswers(item, event.data.ask);
    if (!mine) {
      copy = document.createElement('button');
      copy.className = 'secondary copy-answer'; copy.textContent = 'Copy'; copy.title = 'Copy this answer to the clipboard';
      const text = [event.data.chat.replace(/^VERTEX:\\s*/, ''), ...(event.data.reasoning || []).map(one => (one.step ? '#' + one.step + ' ' : '') + one.text)].join('\\n');
      copy.addEventListener('click', () => { lastCopy = copy; api.postMessage({ action: 'copyAnswer', text }); });
      logButtons=answerLogButtons(event.data);
    }
    document.getElementById('messages').appendChild(item);
    if (event.data.usage) {
      const line = document.createElement('p');
      line.className = 'usage';
      line.textContent = event.data.usage;
      item.appendChild(line);
    }
    if (copy) item.appendChild(copy);
    logButtons.forEach(button=>item.appendChild(button));
    const box = document.getElementById('messages');
    box.scrollTop = box.scrollHeight;
  }
});
// The explanation of a search VERTEX ran itself: plain text, for it holds ABAP code; the number opens its recorded step.
function addReasoning(item, thoughts) {
  const list = document.createElement('div'); list.className = 'path-reasoning';
  for (const thought of thoughts) {
    const line = document.createElement('p');
    if (thought.step) {
      const link = document.createElement('a'); link.href = '#'; link.className = 'link'; link.textContent = '#' + thought.step;
      link.title = 'Open step ' + thought.step + ' in VERTEX Smart Debugger';
      link.addEventListener('click', event => { event.preventDefault(); api.postMessage({ action: 'openSession', session_id: thought.session_id, step: thought.step }); });
      line.append(link, ' ');
    }
    line.append(thought.text); list.appendChild(line);
  }
  item.insertBefore(list, item.firstChild);
}
// The question of such a search: one answer, and the buttons are gone.
function addAnswers(item, ask) {
  document.querySelectorAll('#messages .path-answers').forEach(old => old.remove());
  const actions = document.createElement('div'); actions.className = 'debug-plan-actions path-answers';
  for (const { id, label } of ask.answers) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary'; button.textContent = label;
    button.addEventListener('click', () => { actions.replaceChildren(document.createTextNode(label)); api.postMessage({ action: 'pathSearchAnswer', id: ask.id, answer: id }); });
    actions.appendChild(button);
  }
  item.appendChild(actions);
}
function addChatPlan(item,text,decide) {
  if(item.querySelector('.debug-plan'))return;
  const plan=document.createElement('details');plan.className='debug-plan';plan.open=true;
  const title=document.createElement('summary');title.textContent=decide?'Plan · waiting for approval':'Plan';
  const content=document.createElement('div');content.className='streaming-answer';content.textContent=text;
  plan.append(title,content);
  if(decide){
    const actions=document.createElement('div');actions.className='debug-plan-actions';
    for(const [label,approved] of [['Continue',true],['Stop',false]]){
      const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=label;
      button.addEventListener('click',()=>{actions.remove();title.textContent='Plan';decide(approved);});
      actions.appendChild(button);
    }
    plan.appendChild(actions);
  }
  item.insertBefore(plan,item.firstChild);
}
// Log and Flow buttons under an answer whose conversation log is known (live or restored).
function answerLogButtons(data) {
  if(!data||!data.logSessionId)return [];
  const log=document.createElement('button');log.className='secondary copy-answer';log.textContent='Log';log.title='Open this conversation in Logs & Cost';
  log.addEventListener('click',()=>api.postMessage({action:'openLogConversation',sessionId:data.logSessionId,conversationId:data.logConversationId,date:data.questionDate}));
  const flow=document.createElement('button');flow.className='secondary copy-answer';flow.innerHTML='<svg aria-hidden="true" viewBox="0 0 20 20" width="13" height="13" style="vertical-align:middle" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h4l2-4 3 8 2-4h3"/><circle cx="3" cy="10" r="1.5" fill="currentColor" stroke="none"/><circle cx="17" cy="10" r="1.5" fill="currentColor" stroke="none"/></svg>';flow.title='Open this run full screen in Flow';flow.setAttribute('aria-label',flow.title);
  flow.addEventListener('click',()=>api.postMessage({action:'showHistoricalLog',promptKey:data.logPromptKey||'',sessionId:data.logSessionId,conversationId:data.logConversationId,date:data.questionDate}));
  return [log,flow];
}
function links(item, choices) {
  const used = new Set();
  item.querySelectorAll('strong').forEach(name => {
    const li = name.closest('li');
    const type = li && li.firstChild && li.firstChild.nodeType === 3 ? li.firstChild.textContent.trim() : '';
    // The object and package may have identical visible names. Assign each
    // occurrence to the next matching destination so both remain clickable.
    const index = choices.findIndex((choice, i) => !used.has(i) && choice.object_name === name.textContent
      && (!type || choice.object_type === type));
    const object = index >= 0 ? choices[index] : null;
    if (!object) return;
    used.add(index);
    const link = document.createElement('a');
    link.href = '#'; link.className = 'link'; link.title = 'Open ' + object.object_type + ' ' + object.object_name;
    link.appendChild(name.cloneNode(true));
    link.addEventListener('click', event => { event.preventDefault(); api.postMessage({ action: 'openObject', object_type: object.object_type, object_name: object.object_name }); });
    name.replaceWith(link);
  });
}
function linkSapNames(item){
 if(contextMode!=='sap'&&contextMode!=='both')return;
 const nodes=[];const walk=node=>{if(node.nodeType===3){nodes.push(node);return;}if(node.nodeType!==1||['A','PRE','SCRIPT','STYLE','BUTTON'].includes(node.tagName))return;[...node.childNodes].forEach(walk);};walk(item);
 for(const node of nodes){const text=node.textContent;const pattern=/[/][A-Z0-9_]+[/][A-Z][A-Z0-9_/$]+|[ZY][A-Z0-9_]{2,39}/g;const candidates=node.parentElement?.tagName==='CODE'&&/^[A-Z][A-Z0-9_/$]{2,39}$/.test(text)?[{0:text,index:0}]:[...text.matchAll(pattern)];const matches=candidates.filter(m=>!(m.index&&/[A-Z0-9_/$]/.test(text[m.index-1]))&&!/[A-Z0-9_/$*]/.test(text[m.index+m[0].length]||''));if(!matches.length)continue;
 const fragment=document.createDocumentFragment();let start=0;for(const match of matches){fragment.appendChild(document.createTextNode(text.slice(start,match.index)));const link=document.createElement('a');link.href='#';link.className='link';link.textContent=match[0];link.title='Find and open SAP object '+match[0];link.onclick=e=>{e.preventDefault();api.postMessage({action:'openObject',object_type:'',object_name:match[0]});};fragment.appendChild(link);start=match.index+match[0].length;}fragment.appendChild(document.createTextNode(text.slice(start)));node.replaceWith(fragment);}
}
function linkProjectFiles(item){
 if(!projectFileAliases.size)return;
 const nodes=[];const walk=node=>{if(node.nodeType===3){nodes.push(node);return;}if(node.nodeType!==1||['A','PRE','SCRIPT','STYLE'].includes(node.tagName))return;[...node.childNodes].forEach(walk);};walk(item);
 for(const text of nodes){const matches=findFileReferences(text.textContent,projectFileAliases);if(!matches.length)continue;const fragment=document.createDocumentFragment();let cursor=0;for(const match of matches){fragment.appendChild(document.createTextNode(text.textContent.slice(cursor,match.start)));const link=document.createElement('a');link.className='link';link.href='#';link.textContent=text.textContent.slice(match.start,match.end);link.title='Show review or open '+match.reference;link.addEventListener('click',event=>{event.preventDefault();api.postMessage({action:'openProjectFile',reference:match.reference});});fragment.appendChild(link);cursor=match.end;}fragment.appendChild(document.createTextNode(text.textContent.slice(cursor)));text.replaceWith(fragment);}
}
// A citation whose id begins exactly one known session opens it at the cited step.
function runLinks(item, runs) {
  item.querySelectorAll('.run-cite').forEach(cite => {
    const matches = runs.filter(run => run.session_id.startsWith(cite.dataset.run)
      && (cite.dataset.kind !== 'run' || run.kind === 'transpiler'));
    if (matches.length !== 1) return;
    const run = matches[0], link = document.createElement('a');
    link.href = '#'; link.className = 'link'; link.title = 'Open ' + run.kind + ' session ' + run.session_id + ' at step ' + cite.dataset.step + ' in VERTEX Smart Debugger';
    // A run of this conversation reads as its number; one from elsewhere keeps the cited id.
    link.textContent = run.kind === 'transpiler' && run.number ? 'run ' + run.number + ', step ' + cite.dataset.step : cite.textContent;
    link.addEventListener('click', event => { event.preventDefault();
      api.postMessage(run.kind === 'transpiler'
        ? { action: 'openRun', run_id: run.run_id, step: Number(cite.dataset.step) }
        : { action: 'openSession', session_id: run.session_id, step: Number(cite.dataset.step) }); });
    cite.replaceWith(link);
  });
}
// Markdown built as DOM nodes with textContent only, so an answer cannot inject markup.
function inline(text, parent) {
  // Bold and italic hold inline text of their own: code inside bold is bold code, not bold backticks.
  text.split(/(\\[[^\\]\\n]+\\]\\(https?:\\/\\/[^\\s)]+\\)|\\[(?:run|session) [0-9a-f-]{6,36} step \\d+\\]|\\x60[^\\x60]+\\x60|\\*\\*[^*]+\\*\\*|\\*[^*\\s][^*]*\\*)/).forEach(token => {
    if (!token) return;
    let node;
    const cite = /^\\[(run|session) ([0-9a-f-]{6,36}) step (\\d+)\\]$/.exec(token);
    // A cited step of a transpiler run: a link once the run is known (runLinks), plain text otherwise.
    const webLink = /^\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)$/.exec(token);
    // A web link opens only through the host's openExternal, which asks for an untrusted domain. No href: VS Code
    // opens an href of a webview itself, at once, and then the host's open asked a second time. Copy Link
    // (vertex.copyLink) is in its context menu through data-vscode-context; Enter opens it from the keyboard.
    if(webLink){node=document.createElement('a');node.className='link';node.setAttribute('role','link');node.tabIndex=0;node.textContent=webLink[1];node.title=webLink[2];node.setAttribute('data-vscode-context',JSON.stringify({webviewSection:'vertex-link',url:webLink[2]}));
      const open=event=>{event.preventDefault();api.postMessage({action:'openWebLink',url:webLink[2]});};node.addEventListener('click',open);node.addEventListener('keydown',event=>{if(event.key==='Enter')open(event);});}
    else if (cite) { node = document.createElement('span'); node.className = 'run-cite'; node.dataset.kind = cite[1]; node.dataset.run = cite[2]; node.dataset.step = cite[3]; node.textContent = token; }
    else if (/^\\x60[^\\x60]+\\x60$/.test(token)) { node = document.createElement('code'); node.textContent = token.slice(1, -1); }
    else if (/^\\*\\*[^*]+\\*\\*$/.test(token)) { node = document.createElement('strong'); inline(token.slice(2, -2), node); }
    else if (/^\\*[^*\\s][^*]*\\*$/.test(token)) { node = document.createElement('em'); inline(token.slice(1, -1), node); }
    else { node = document.createTextNode(token); }
    parent.appendChild(node);
  });
}
function markdown(text, target) {
  const lines = text.replace(/\\r\\n/g, '\\n').split('\\n');
  let list = null, paragraph = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\\s*\\x60\\x60\\x60/.test(line)) {
      const code = [];
      for (i++; i < lines.length && !/^\\s*\\x60\\x60\\x60/.test(lines[i]); i++) { code.push(lines[i]); }
      const pre = document.createElement('pre'), inner = document.createElement('code');
      inner.textContent = code.join('\\n'); pre.appendChild(inner); target.appendChild(pre);
      list = paragraph = null; continue;
    }
    // A table: a row of cells between pipes, then a separator row of dashes (colons for alignment).
    const cells = row => row.trim().replace(/^\\|/, '').replace(/\\|$/, '').split('|').map(cell => cell.trim());
    if (/^\\s*\\|.*\\|\\s*$/.test(line) && i + 1 < lines.length && /^\\s*\\|?\\s*:?-{3,}:?\\s*(\\|\\s*:?-{3,}:?\\s*)*\\|?\\s*$/.test(lines[i + 1])) {
      const align = cells(lines[i + 1]).map(cell => /^:-+:$/.test(cell) ? 'center' : /-:$/.test(cell) ? 'right' : '');
      const wrap = document.createElement('div'), table = document.createElement('table');
      wrap.className = 'md-table'; wrap.appendChild(table);
      const add = (section, values, tag) => {
        const tr = document.createElement('tr');
        values.forEach((value, k) => { const cell = document.createElement(tag); if (align[k]) cell.style.textAlign = align[k]; inline(value, cell); tr.appendChild(cell); });
        section.appendChild(tr);
      };
      const head = document.createElement('thead'), body = document.createElement('tbody');
      add(head, cells(line), 'th');
      for (i += 2; i < lines.length && /^\\s*\\|.*\\|\\s*$/.test(lines[i]); i++) add(body, cells(lines[i]), 'td');
      i--;
      table.append(head, body); target.appendChild(wrap);
      list = paragraph = null; continue;
    }
    const bullet = /^\\s*[-*]\\s+(.*)$/.exec(line), numbered = /^\\s*\\d+[.)]\\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const kind = bullet ? 'UL' : 'OL';
      if (!list || list.tagName !== kind) { list = document.createElement(kind); target.appendChild(list); }
      const li = document.createElement('li'); inline((bullet || numbered)[1], li); list.appendChild(li);
      paragraph = null; continue;
    }
    list = null;
    if (!line.trim()) { paragraph = null; continue; }
    const heading = /^#{1,6}\\s+(.*)$/.exec(line);
    if (heading) {
      const p = document.createElement('p'), strong = document.createElement('strong');
      inline(heading[1], strong); p.appendChild(strong); target.appendChild(p); paragraph = null; continue;
    }
    if (paragraph) { paragraph.appendChild(document.createElement('br')); }
    else { paragraph = document.createElement('p'); target.appendChild(paragraph); }
    inline(line, paragraph);
  }
}
api.postMessage({ action: 'ready' });
</script>`; }

module.exports = { chatScript, historyScript };
