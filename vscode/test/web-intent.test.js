"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{decide}=require("../web-intent");

test("Web intent stays off without a configured Jev decision model",async()=>{
 const vscode={workspace:{getConfiguration:()=>({get:()=>null})}};
 assert.deepEqual(await decide(vscode,"Какие курсы ПриватБанка?"),{web:false,status:"unavailable"});
});

test("a search for SAP objects in a SAP chat is not a web search", () => {
 const { sapOnly } = require("../web-intent");
 for (const text of ["поищи транспорт с пакетом", "найди Z_ADNOC_DEMO", "E19K907884"]) assert.equal(sapOnly(text, "sap"), true, text);
 assert.equal(sapOnly("найди Z_ADNOC_DEMO", "both"), true);
 for (const [text, mode] of [["поищи в интернете Z_ADNOC_DEMO", "sap"], ["курс доллара", "sap"], ["latest npm package", "both"], ["найди транспорт", "folder"]]) assert.equal(sapOnly(text, mode), false, text);
});
