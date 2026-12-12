"use strict";

const model = require("./code-review-model");
const page = require("./code-review-page");
const { fileDiffHtml } = page;

async function sendFileView(panel,message,file,readonly=false){
 if(!file){await panel.webview.postMessage({fileView:{file:message.file,view:message.view==='compact'?'compact':'full',error:'This file is no longer in the review.'}});return;}
 const mode=message.view==='compact'?'compact':'full',page=Number.isSafeInteger(message.page)&&message.page>=0&&message.page<100000?message.page:0;
 await panel.webview.postMessage({fileView:{file:message.file,view:mode,page,html:fileDiffHtml(file,mode==='full',readonly,page)}});
}

module.exports = {
  ...page, sendFileView,
  hunks: model.hunks, reviewedSource: model.reviewedSource,
  askContext: model.askContext, mergeAsk: model.mergeAsk,
  askLabel: model.askLabel, askRequest: model.askRequest
};
