"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const {request}=require('../frontend-analysis');
const objects={
 ZPROG:`REPORT zprog.
AT SELECTION-SCREEN.
  APPEND INITIAL LINE TO zcl_appl=>mt_obj ASSIGNING FIELD-SYMBOL(<obj>).
  CREATE OBJECT <obj>-viewer EXPORTING i_name = 'X'.
  DATA lo_any TYPE REF TO object.
  CREATE OBJECT lo_any TYPE zcl_other.
  DATA lo_lost TYPE REF TO zcl_lost.
  CREATE OBJECT lo_lost.`,
 ZCL_APPL:`CLASS zcl_appl DEFINITION PUBLIC.
  PUBLIC SECTION.
    TYPES: BEGIN OF ty_obj, viewer TYPE REF TO zcl_viewer, END OF ty_obj.
    CLASS-DATA mt_obj TYPE STANDARD TABLE OF ty_obj WITH DEFAULT KEY.
ENDCLASS.
CLASS zcl_appl IMPLEMENTATION.
ENDCLASS.`,
 ZCL_VIEWER:`CLASS zcl_viewer DEFINITION PUBLIC INHERITING FROM zcl_base.
  PUBLIC SECTION.
    METHODS constructor IMPORTING i_name TYPE string.
ENDCLASS.
CLASS zcl_viewer IMPLEMENTATION.
  METHOD constructor.
  ENDMETHOD.
ENDCLASS.`,
 // A loaded class whose superclass is not loaded has no definition for abaplint: the superclass is read too.
 ZCL_BASE:`CLASS zcl_base DEFINITION PUBLIC.
ENDCLASS.
CLASS zcl_base IMPLEMENTATION.
ENDCLASS.`,
 ZCL_OTHER:`CLASS zcl_other DEFINITION PUBLIC.
  PUBLIC SECTION.
    METHODS constructor.
ENDCLASS.
CLASS zcl_other IMPLEMENTATION.
  METHOD constructor.
  ENDMETHOD.
ENDCLASS.`};
const api=read=>({analysisReader:()=>async({object_name,object_type})=>{
 read.push(object_name);
 if(!objects[object_name])throw new Error(object_name+' was not found');
 return {object_name,object_type,source_url:'/'+object_name,source:objects[object_name],includes:[]};
}});
test('CREATE OBJECT calls the constructor of the class its target is typed to, through another class\'s table row',async()=>{
 const read=[];
 const result=await request(api(read),'/sap/bc/adt/vertex/flow/ZPROG?mode=calls&type=PROG&all=X&depth=2');
 // ZCL_APPL is only read for the row type: at depth 2 no call of the program reaches it.
 assert.ok(read.includes('ZCL_APPL')&&read.includes('ZCL_BASE'),read.join());
 assert.match(result.mermaid,/"ZCL_VIEWER->CONSTRUCTOR"/);
 assert.ok(!result.mermaid.includes('ZCL_APPL->CONSTRUCTOR'),'the table\'s class is not the one built');
});
test('CREATE OBJECT ... TYPE calls the constructor of the class named there',async()=>{
 // A class at the last level is not read, so its constructor - as NEW's - is drawn one level deeper.
 const result=await request(api([]),'/sap/bc/adt/vertex/flow/ZPROG?mode=calls&type=PROG&all=X&depth=3');
 assert.match(result.mermaid,/"ZCL_OTHER->CONSTRUCTOR"/);
});
test('a CREATE OBJECT whose class cannot be read is drawn unresolved, not dropped and not widened',async()=>{
 const result=await request(api([]),'/sap/bc/adt/vertex/flow/ZPROG?mode=calls&type=PROG&all=X&depth=2');
 assert.match(result.mermaid,/\?\[LO_LOST\]->CONSTRUCTOR/);
 assert.match(result.mermaid,/-\. unresolved \.->\s*c\d+$/m);
 assert.ok(!/\?\[LO_LOST\][^\n]*-->/.test(result.mermaid));
});

// Smart Debugger's static path (Analysis → Methods) is the Value origin analysis from a breakpoint: its sources are
// loaded on demand, and the class a CREATE OBJECT is typed to - with its superclass - must be read there as well.
test('a breakpoint path loads the class CREATE OBJECT builds and its superclass, and calls the constructor',async()=>{
 const {createParser}=require('../value-origin-linter'),{collectDemandSources}=require('../value-origin-demand'),{analyze}=require('../value-origin');
 const parser=createParser();
 try{
  const parse=async(name,type)=>(await parser.parse({id:name,name,objectName:name,objectType:type,include:'main',text:objects[name]})).source;
  const main=await parse('ZPROG','PROG'),read=[];
  const target={source:'ZPROG',line:3,variable:'',flowPath:true,flowRange:{from:3,to:8}};
  const result=await collectDemandSources([main],target,async(name,type)=>{read.push(name);if(!objects[name])throw new Error(name+' was not found');return [await parse(name,type)];},async()=>[]);
  assert.ok(['ZCL_APPL','ZCL_VIEWER','ZCL_BASE'].every(name=>read.includes(name)),read.join());
  const graph=analyze(result.sources,target);
  const site=graph.callSites.find(s=>s.source==='ZPROG'&&s.line===4);
  assert.deepEqual(site&&site.callees,[{owner:'ZCL_VIEWER',name:'CONSTRUCTOR'}]);
 }finally{await parser.close();}
});
