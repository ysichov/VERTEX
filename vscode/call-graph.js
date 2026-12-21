"use strict";
// Shared execution-call contract for Calls, Value Origin and VERTEX Smart Debugger.
// Loading and rendering are host adapters; enumeration/resolution/walk are shared.
const upper=s=>String(s||'').toUpperCase();
function create(index,units=index.procedures){
 const model=require('./value-origin-model'),resolve=model.resolver(index);
 const byId=model.firstBy(units,q=>q.id),forms=new Map(),functions=new Map(),headers=new Map();
 for(const q of units){
  if(!q.unitType&&!headers.has(q.source))headers.set(q.source,model.firstBy(q.source.aceStatements||[],s=>s.offset));
  const kind=q.unitType||upper(headers.get(q.source).get(q.start)?.tokens[0]?.value);
  if(kind!=='FORM'&&kind!=='FUNCTION')continue;
  const table=kind==='FORM'?forms:functions;
  const key=kind==='FORM'?q.source.objectName+':'+q.name:q.name;
  if(!table.has(key))table.set(key,[]);
  table.get(key).push(q);
 }
 // The syntax check behind CREATE OBJECT runs once per graph, on the first one met, over every source of the index.
 let constructedClass;
 const constructedBy=()=>constructedClass??=require('./abap-constructed').constructed([...new Set(index.procedures.map(q=>q.source))]);
 function calls(p,s){
  const found=model.callsIn(s.tokens),t=s.tokens.map(t=>upper(t.value));
  let classic;
  // PERFORM f IN PROGRAM prog and its short form PERFORM f(prog) - the program in parentheses right at the name - call a
  // form of another program, which the walk then reads.
  if(t[0]==='PERFORM'&&/^[\w/]+$/.test(t[1]||'')){const at=t.indexOf('PROGRAM'),tk=s.tokens,short=t[2]==='('&&t[4]===')'&&tk[2].offset===tk[1].endOffset&&/^[\w/]+$/.test(t[3]||'');classic={method:t[1],owner:at>=0?t[at+1]:short?t[3]:'',receiver:'',kind:'FORM'};}
  else if(t[0]==='CALL'&&t[1]==='FUNCTION'&&/^'[^']+'$/.test(t[2]||''))classic={method:t[2].slice(1,-1),owner:'',receiver:'',kind:'FUNCTION',destination:destinationOf(s)};
  else if(t[0]==='CALL'&&t[1]==='METHOD'&&!found.length){const at=t.findIndex(v=>v==='->'||v==='=>');if(at>1)classic={method:t[at+1],owner:t[at]==='=>'?t[at-1]:'',receiver:t[at-1],arrow:t[at]};else if(/^[\w~]+$/.test(t[2]||''))classic={method:t[2],owner:'',receiver:''};}
  else if(s.parserKind==='CreateObject'){
   /* CREATE OBJECT calls the constructor of the class it builds, as abaplint types it (abap-constructed). A target typed
      up to a customer class not loaded yet, or a class whose superclass is not loaded, puts those in missing, for the
      walk to load; a standard class is not loaded and stands as the class. With no class the call stays unresolved: no
      loaded constructor is a target of it. */
   const made=constructedBy()(p.source,s);
   const owner=made.owner||(made.voided&&!model.customerObject(made.voided)?made.voided:'');
   classic={method:'CONSTRUCTOR',owner,receiver:made.target||'',arrow:'->',created:true,missing:owner?[]:made.voided?[made.voided]:made.missing||[]};
  }
  if(classic)found.unshift(classic);
  return resolved(p,s,found).filter(({call,targets})=>!builtin(call,targets));
 }
 // A handler is often inherited (a popup's ON_CLOSE): looked for up the superclasses. One that is not loaded is in missing.
 let parents;
 const parentOf=name=>{
  if(!parents){
   parents=new Map();
   for(const source of new Set(index.procedures.map(q=>q.source)))for(const s of source.aceStatements||[]){
    if(s.parserKind!=='ClassDefinition')continue;
    const t=s.tokens.map(x=>upper(x.value)),at=t.indexOf('INHERITING');
    if(at>0&&t[at+1]==='FROM')parents.set(t[1],t[at+2]);
   }
  }
  return parents.get(name);
 };
 const handlers=(p,s)=>resolved(p,s,handlersIn(s)).map(record=>{
  const missing=[];
  for(const owner of record.targets.length?[]:record.owners){
   const met=new Set();
   for(let name=parentOf(upper(owner));name&&!met.has(name);name=parentOf(name)){
    met.add(name);
    const found=resolve({...record.call,owner:name,receiver:''},p,-1,{}).map(q=>byId.get(q.id)||q);
    if(found.length)return {...record,targets:found};
    if(!index.procedures.some(q=>upper(q.owner)===name))missing.push(name);
   }
  }
  return {...record,missing};
 });
 function resolved(p,s,found){
  return found.map(call=>{
   if(call.created&&!call.owner)return {call,owners:[],targets:[],missing:call.missing};
   const owners=call.kind==='FORM'?[call.owner||p.source.objectName]:call.kind==='FUNCTION'?[call.method]:resolve.owners(call,p,s.offset).filter(Boolean);
   const targets=call.kind==='FORM'?forms.get(owners[0]+':'+call.method)||[]
     :call.kind==='FUNCTION'?functions.get(call.method)||[]
     :resolve(call,p,s.offset,{}).map(q=>byId.get(q.id)||q);
   return {call,owners,targets};
  });
 }
 // lines( ), xsdbool( ), condense( ): ABAP's built-in functions are no calls - unless the routine has a method of that name.
 function builtin(call,targets){
  return !call.kind&&!call.owner&&!call.receiver&&!targets.length&&!!require('@abaplint/core').BuiltIn.searchBuiltin(upper(call.method));
 }
 return {calls,handlers};
}
// CALL FUNCTION 'F' ... DESTINATION dest: where the module runs, as written (LV_DEST, 'NONE', IN GROUP X); '' without one.
// A parameter named DESTINATION stands after the first of the parameter keywords, a task named so after NEW TASK.
function destinationOf(s){
 const tk=s.tokens,t=tk.map(x=>upper(x.value)),end=t.findIndex(v=>/^(EXPORTING|IMPORTING|TABLES|CHANGING|EXCEPTIONS|PERFORMING|CALLING|PARAMETER-TABLE|EXCEPTION-TABLE)$/.test(v));
 const at=t.findIndex((v,i)=>i>2&&(end<0||i<end)&&v==='DESTINATION'&&!(t[i-1]==='TASK'&&t[i-2]==='NEW'));
 if(at<0)return '';
 // The value is one operand, however many tokens it has (LS_RFC-DEST, LO->DEST): they stand with no space between.
 const operand=from=>{let text=tk[from]?.value||'';for(let i=from+1;i<tk.length&&t[i]!=='.'&&tk[i].offset===tk[i-1].endOffset;i++)text+=tk[i].value;return /^['`]/.test(text)?text:upper(text);};
 return t[at+1]==='IN'&&t[at+2]==='GROUP'?'IN GROUP '+operand(at+3):operand(at+1);
}
// SUBMIT prog runs the events of another report. The program, or '' for any other statement and for SUBMIT (name).
function submitted(s){
 const t=s.tokens;
 return upper(t[0]?.value)==='SUBMIT'&&/^[\w/]+$/.test(t[1]?.value||'')?upper(t[1].value):'';
}
// SET HANDLER a ref->b class=>c FOR ... names methods an event will run: no call here, the framework makes it later. The
// methods as calls to resolve; none for any other statement and for one that takes the handlers off (ACTIVATION space).
function handlersIn(s){
 if(s.parserKind!=='SetHandler')return [];
 const t=s.tokens,end=t.findIndex(x=>upper(x.value)==='FOR'),off=t.findIndex(x=>upper(x.value)==='ACTIVATION');
 if(off>=0&&/^(SPACE|' ?'|ABAP_FALSE)$/.test(upper(t[off+1]?.value)))return [];
 const names=[];
 for(const x of t.slice(2,end<0?off<0?undefined:off:end)){
  const last=names[names.length-1];
  if(last&&x.offset===last[last.length-1].endOffset)last.push(x);else names.push([x]);
 }
 return names.map(parts=>{
  const text=parts.map(x=>upper(x.value)),at=Math.max(text.lastIndexOf('->'),text.lastIndexOf('=>'));
  if(at<0)return {method:text.join(''),owner:'',receiver:''};
  const before=text.slice(0,at).join('');
  return {method:text.slice(at+1).join(''),owner:text[at]==='=>'?before:'',receiver:before,arrow:text[at]};
 });
}
async function walk(entries,options){
 const limit=options.maxDepth??Infinity,visited=new Set(),queue=entries.map(p=>({p,depth:1,entry:true}));
 for(let at=0;at<queue.length;at++){
  if(options.cancelled?.())throw new Error('Analysis cancelled.');
  const item=queue[at],{p,depth}=item;
  if(visited.has(p.id)||depth>=limit)continue;
  visited.add(p.id);options.onLevel?.(depth);
  for(const s of p.body){
   if(options.cancelled?.())throw new Error('Analysis cancelled.');
   if(item.entry&&options.range&&(!options.range.source||p.source.id===options.range.source)&&(s.line<options.range.from||s.line>options.range.to))continue;
   options.onStatement?.(p,s,item);
   const records=await options.calls(p,s,depth);
   for(const record of records){
    options.onCall?.(p,s,record,item);
    if(depth+1<limit)for(const target of record.targets)if(target.source.objectType!=='INTF')queue.push({p:target,depth:depth+1,entry:false});
   }
  }
 }
 return visited;
}
module.exports={create,walk,submitted,handlersIn};
