"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {summarize}=require("../orchestrator-class-structure");

test("large full class reads return definition and method names, never the implementation",()=>{
  const source="CLASS zcl_example DEFINITION PUBLIC.\nPUBLIC SECTION.\n METHODS run.\nENDCLASS.\nCLASS zcl_example IMPLEMENTATION.\nMETHOD run.\n"+"secret_statement.\n".repeat(100)+"ENDMETHOD.\nENDCLASS.";
  for(const [name,args,result] of [["read_sap_object",{object_type:"CLAS",object_name:"ZCL_EXAMPLE"},{source}], ["SAPRead",{type:"CLAS",name:"ZCL_EXAMPLE"},source]]){
    const out=summarize(name,args,result);
    assert.equal(out.view,"class_structure");assert.match(out.definition,/METHODS run/);assert.deepEqual(out.implementation_methods,["run"]);
    assert.doesNotMatch(JSON.stringify(out),/secret_statement/);
  }
});

test("small, narrow, and non-class reads retain their original result",()=>{
  const source="x".repeat(1100);
  const result={source};
  assert.equal(summarize("read_sap_object",{object_type:"CLAS",object_name:"Z",include:"definitions"},result),result);
  assert.equal(summarize("SAPRead",{type:"CLAS",name:"Z",method:"DEFINE"},source),source);
  assert.equal(summarize("SAPRead",{type:"CLAS",name:"Z",grep:"CDS"},source),source);
  assert.equal(summarize("SAPRead",{type:"CLAS",name:"Z",lineStart:1,lineEnd:10},source),source);
  assert.equal(summarize("SAPRead",{type:"DDLS",name:"Z"},source),source);
  assert.equal(summarize("SAPRead",{type:"CLAS",name:"Z"},"small"),"small");
});
