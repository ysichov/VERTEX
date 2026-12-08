"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),vm=require("node:vm");
const {execFileSync}=require("node:child_process"),helper=require("../git-branches");
test("new task branch retains local edits; switching existing branches never discards them",async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-branches-"));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const git=(...args)=>execFileSync("git",args,{cwd:folder,windowsHide:true,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 git("init","-b","main");git("config","user.name","Test");git("config","user.email","test@example.test");fs.writeFileSync(path.join(folder,"a.txt"),"base");git("add",".");git("commit","-m","base");
 const original=await helper.info(folder);fs.writeFileSync(path.join(folder,"a.txt"),"edit");
 const created=await helper.switchBranch(folder,{branch:"vertex/task",create:true,expectedHead:original.head,expectedBranch:original.branch});assert.equal(created.branch,"vertex/task");assert.equal(created.head,original.head);assert.equal(fs.readFileSync(path.join(folder,"a.txt"),"utf8"),"edit");
 await assert.rejects(helper.switchBranch(folder,{branch:"main",expectedHead:created.head,expectedBranch:created.branch}),/Commit or stash/);
 git("add",".");git("commit","-m","task");const updated=await helper.info(folder);
 await assert.rejects(helper.switchBranch(folder,{branch:"main",expectedHead:created.head,expectedBranch:created.branch}),/HEAD or branch changed/);
 await helper.switchBranch(folder,{branch:"main",expectedHead:updated.head,expectedBranch:updated.branch});assert.equal(fs.readFileSync(path.join(folder,"a.txt"),"utf8"),"base");assert.equal(git("rev-parse","vertex/task"),updated.head);
});
test("only merged local branches outside all worktrees can be deleted",async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-delete-branch-")),folder=path.join(root,"repo");
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(folder);
 const git=(...args)=>execFileSync("git",args,{cwd:folder,windowsHide:true,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 git("init","-b","main");git("config","user.name","Test");git("config","user.email","test@example.test");
 git("commit","--allow-empty","-m","base");git("branch","merged");git("branch","checked-out");
 git("worktree","add",path.join(root,"other"),"checked-out");
 git("switch","-c","not-merged");git("commit","--allow-empty","-m","unmerged");
 git("switch","main");git("update-ref","refs/remotes/origin/merged","HEAD");
 const current=await helper.info(folder);
 const expected={expectedHead:current.head,expectedBranch:current.branch,branchHead:current.head};
 assert.deepEqual(current.deletion,{base:"main",branches:[{name:"merged",head:current.head}]});
 for(const branch of ["main","checked-out","not-merged"]){
   await assert.rejects(helper.deleteBranch(folder,{...expected,branch}),/no longer eligible/);
 }
 await assert.rejects(helper.deleteBranch(folder,{...expected,branch:"merged",branchHead:"stale"}),/no longer eligible/);
 const updated=await helper.deleteBranch(folder,{...expected,branch:"merged"});
 assert.ok(!updated.branches.includes("merged"));
 assert.equal(git("rev-parse","refs/remotes/origin/merged"),current.head);
});
test("GitHub PR URL requires a published source branch and allows local commits to remain unpushed",async()=>{
 assert.equal(helper.githubRepository("git@github.com:owner/repo.git"),"https://github.com/owner/repo");assert.equal(helper.githubRepository("https://github.com/owner/repo.git"),"https://github.com/owner/repo");assert.throws(()=>helper.githubRepository("https://example.com/owner/repo"),/github.com/);
 const module={exports:{}};let remoteHead="abc";
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../git-branches.js"),"utf8"),{module,URL,require:()=>({info:async()=>({head:"abc",branch:"task",remotes:["origin"]}),git:async(folder,args)=>args[0]==="remote"?"git@github.com:owner/repo.git":args[0]==="ls-remote"&&remoteHead?remoteHead+"\trefs/heads/task":""})});
 const request={remote:"origin",baseBranch:"main",sourceBranch:"task/test",expectedHead:"abc",expectedBranch:"task"};
 const compare="https://github.com/owner/repo/compare/main...task%2Ftest?expand=1";
 assert.equal(await module.exports.prUrl("folder",request),compare);remoteHead="old";assert.equal(await module.exports.prUrl("folder",request),compare);
 remoteHead="";await assert.rejects(module.exports.prUrl("folder",request),/not on GitHub yet.*Use Push/);
 await assert.rejects(module.exports.prUrl("folder",{...request,baseBranch:request.sourceBranch}),/must be different/);
});
test("review actions follow published refs independently of pending working changes",async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-review-actions-"));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const git=(...args)=>execFileSync("git",args,{cwd:folder,windowsHide:true,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 git("init","-b","main");git("config","user.name","Test");git("config","user.email","test@example.test");
 const source=path.join(folder,"a.txt");
 fs.writeFileSync(source,"base");git("add",".");git("commit","-m","base");
 assert.deepEqual(await helper.reviewActions(folder),{push:false,pr:false});
 git("remote","add","origin","https://github.com/owner/repo.git");
 git("update-ref","refs/remotes/origin/main","HEAD");
 git("switch","-c","task");
 assert.deepEqual(await helper.reviewActions(folder),{push:true,pr:false});
 fs.writeFileSync(source,"published");git("add",".");git("commit","-m","published task commit");
 git("update-ref","refs/remotes/origin/task","HEAD");
 fs.writeFileSync(source,"uncommitted");
 assert.deepEqual(await helper.reviewActions(folder),{push:false,pr:true});
 git("add",".");git("commit","-m","private local commit");
 fs.writeFileSync(source,"another uncommitted edit");
 assert.deepEqual(await helper.reviewActions(folder),{push:true,pr:true});
 const snapshot=await helper.prSnapshot(folder,{remote:"origin",baseBranch:"main",sourceBranch:"task",expectedHead:git("rev-parse","HEAD"),expectedBranch:"task"});
 assert.match(snapshot.text,/published task commit/);
 assert.doesNotMatch(snapshot.text,/private local commit|another uncommitted edit/);
});
