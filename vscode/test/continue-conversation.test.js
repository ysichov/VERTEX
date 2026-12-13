"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test("sidebar history groups chat files, keeps the latest failed question and excludes utility operations", () => {
  const {conversationList}=require('../log-report');
  const prompt=(key,time,text,operation='Chat')=>({key,time,text,operation});
  const report={sessions:[
    {id:'a',conversation:'one',provider:'claude',prompts:[prompt('a:0',10,'First question')]},
    {id:'b',conversation:'one',provider:'codex',prompts:[{...prompt('b:0',30,'Last screenshot question'),failed:true}]},
    {id:'jev',conversation:'one',provider:'typesafe-api',prompts:[prompt('j:0',40,'Review block','Review block with Jev')]},
    {id:'other',conversation:'two',provider:'claude',prompts:[prompt('o:0',20,'Another chat')]}
  ]};
  const items=conversationList(report);
  assert.equal(items.length,2);
  assert.equal(items[0].id,'b');
  assert.equal(items[0].count,2);
  assert.equal(items[0].title,'First question');
  assert.equal(items[0].lastQuestion,'Last screenshot question');
  assert.equal(items[0].providers,'claude · codex');
});

test("restored review turns show the reader's question while retaining model context", () => {
  const report = require('../log-report');
  const review = require('../code-review');
  const raw = review.askRequest('Show Push after commit', {
    instruction: 'Check this change.', system: 'local', object: 'changes', blocks: [{ block: 1, after: ['source'] }]
  });
  const records = [
    { timestamp: '2026-12-03T08:00:00Z', type: 'user', vertex_operation: 'Chat', message: { role: 'user', content: raw } },
    { timestamp: '2026-12-03T08:00:01Z', type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Done' }] } }
  ];
  for (const display of [undefined, 'Show Push after commit']) {
    const rows = structuredClone(records);
    if (display) rows[0].vertex_display_question = display;
    const session = report.parseSession(rows.map(JSON.stringify).join('\n'), 'codex_20261203_100000_a.jsonl');
    assert.equal(session.prompts[0].text, 'Show Push after commit');
    assert.equal(report.conversationList({ sessions: [session] })[0].title, 'Show Push after commit');
    const turn = report.conversationTurns({ sessions: [session] }, session.id).turns[0];
    assert.equal(turn.displayQuestion, 'Show Push after commit');
    assert.equal(turn.question, raw);
  }
  const ordinary = report.parseSession(JSON.stringify({ timestamp: '2026-12-03T08:00:00Z', type: 'user', message: { content: 'An ordinary question' } }), 'codex_test.jsonl');
  assert.equal(ordinary.prompts[0].text, 'An ordinary question');
});

test("review log keeps the displayed question and the full model request", () => {
  const logs = require('../session-log');
  const report = require('../log-report');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-review-history-'));
  try {
    const log = logs.create(root, 'codex', 'review', { questions: true, answers: true });
    log.user('Full review instructions and context', [], 'model', '', 'Show Push after commit');
    log.assistant({ model: 'model', text: 'Done' });
    const session = report.readSessions(root).sessions[0];
    assert.equal(session.prompts[0].text, 'Show Push after commit');
    const turn = report.conversationTurns({ sessions: [session] }, session.id).turns[0];
    assert.equal(turn.question, 'Full review instructions and context');
    assert.equal(turn.displayQuestion, 'Show Push after commit');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a conversation continued on a later day is found in that day's history", () => {
  const report = require('../log-report');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-history-date-'));
  const folder = path.join(root, 'claude_compatible');
  fs.mkdirSync(folder);
  const file = path.join(folder, 'codex_20261202_212343_abc.jsonl');
  const context = { mode: 'folder', folder: '/project' };
  const rows = [
    { timestamp: '2026-12-02T19:30:00Z', type: 'user', vertex_context: context, vertex_operation: 'Chat', message: { role: 'user', content: 'First question' } },
    { timestamp: '2026-12-03T08:38:00Z', type: 'user', vertex_context: context, vertex_operation: 'Chat', message: { role: 'user', content: 'Add Push' } }
  ];
  fs.writeFileSync(file, rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  fs.utimesSync(file, new Date('2026-12-03T09:00:00Z'), new Date('2026-12-03T09:00:00Z'));
  try {
    for (const listOnly of [true, false]) {
      const found = report.readSessions(root, { from: '2026-12-03', to: '2026-12-03', place: context, listOnly });
      const items = report.conversationList(found, context);
      assert.equal(items.length, 1);
      assert.equal(items[0].lastQuestion, 'Add Push');
    }
    assert.equal(report.readSessions(root, { from: '2026-12-04', to: '2026-12-04' }).sessions.length, 0);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a conversation that changed provider is continued from all its files, in order", async () => {
  const sessionLog = require("../session-log"), report = require("../log-report");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vx-continue-"));
  const include = { questions: true, answers: true };
  sessionLog.reset();
  const claude = sessionLog.current(root, "claude", include);
  claude.user("first question");
  claude.assistant({ model: "opus", text: "first answer" });
  await pause(15);
  const codex = sessionLog.current(root, "codex", include);
  codex.user("second question");
  codex.assistant({ model: "gpt", text: "second answer" });
  await pause(15);
  claude.user("third question");
  claude.assistant({ model: "opus", text: "third answer" });
  const commit = sessionLog.create(root, "claude", "commit_1", include, "Commit message");
  commit.user("Generate a commit message for the reviewed changes");
  commit.assistant({ model: "opus", text: "Fix things" });
  // Another conversation, which must stay out; log file names change by the second.
  await pause(1100);
  sessionLog.reset();
  sessionLog.current(root, "claude", include).user("other conversation");

  const read = report.readSessions(root);
  const codexSession = read.sessions.find(s => s.provider === "codex");
  const found = report.conversationTurns(read, codexSession.id);
  assert.equal(found.files, 3, "both providers' chat files and the commit file share the id");
  assert.deepEqual(found.turns.map(t => [t.question, t.answer, t.provider]), [
    ["first question", "first answer", "claude"],
    ["second question", "second answer", "codex"],
    ["third question", "third answer", "claude"]]);

  const continued = found.conversation;
  sessionLog.reset(continued);
  sessionLog.current(root, "claude", include).user("fourth question");
  const again = report.readSessions(root);
  assert.equal(report.conversationTurns(again, codexSession.id).turns.length, 4, "the question asked after continuing joins the same conversation");
  assert.ok(again.sessions.filter(s => s.conversation === continued).length >= 4, "the continued conversation keeps logging under its id");
});

test("a question with no answer record can be restored after an unexpected restart", () => {
  const sessionLog = require("../session-log"), report = require("../log-report");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vx-restart-"));
  try {
    sessionLog.reset();
    const log = sessionLog.current(root, "codex", { questions: true, answers: true });
    log.user("A question interrupted before its answer");
    const id = path.basename(log.file, ".jsonl");
    const scoped = report.readSessions(root, { conversationSessionId: id });
    const [turn] = report.conversationTurns(scoped, id).turns;
    assert.equal(turn.question, "A question interrupted before its answer");
    assert.equal(turn.answer, "");
    assert.equal(turn.failed, true);
  } finally {
    sessionLog.reset();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a conversation logged without answers or questions says so instead of continuing", () => {
  const sessionLog = require("../session-log"), report = require("../log-report");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vx-continue-"));
  sessionLog.reset();
  const log = sessionLog.current(root, "claude", { questions: true, answers: false });
  log.user("asked");
  log.assistant({ model: "opus", text: "not kept" });
  const read = report.readSessions(root);
  assert.throws(() => report.conversationTurns(read, read.sessions[0].id), /without its answers.*vertex\.ai\.log\.answers/);

  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "vx-continue-"));
  sessionLog.reset();
  const quiet = sessionLog.current(root2, "claude", { questions: false, answers: true });
  quiet.user("hidden");
  quiet.assistant({ model: "opus", text: "kept" });
  const read2 = report.readSessions(root2);
  assert.throws(() => report.conversationTurns(read2, read2.sessions[0].id), /without its questions.*vertex\.ai\.log\.questions/);
  assert.throws(() => report.conversationTurns(read2, "gone"), /no longer in the log folder/);
});

test("the chat takes the turns as its history", () => {
  const settings = {};
  const vscode = { ConfigurationTarget: { Global: 1 }, window: {},
    workspace: { workspaceFolders: [], onDidChangeConfiguration: () => ({ dispose() {} }),
      getConfiguration: section => ({ get: (key, fallback) => settings[section + "." + key] ?? fallback, update: async () => {}, inspect: () => ({}) }) } };
  const ask = require("../chat").create(vscode, { schemas: [], execute: async () => "" }, null, {}, null, null, null);
  assert.equal(ask.restoreConversation([{ question: "q1", answer: "a1" }, { question: " ", answer: "dropped" }, { question: "q2", answer: "" }]), 2);
});

test('continuation preserves failed questions without treating diagnostic errors as answers', () => {
  const logger=require('../session-log'), report=require('../log-report');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'vx-failed-history-'));
  try {
    logger.reset();const log=logger.current(root,'openrouter-api',{questions:true,answers:true});
    log.user('failed question');log.providerResponse({provider:'openrouter-api',scope:'request_error',response:{status:429,error:'free-models-per-day'}});
    log.assistant({model:'free',text:'Request failed: free-models-per-day'});
    log.user('successful question');log.assistant({model:'paid',text:'real answer'});
    const read=report.readSessions(root), session=read.sessions[0];
    assert.equal(session.prompts.length,2);
    const turns=report.conversationTurns(read,session.id).turns;
    assert.deepEqual(turns.map(t=>t.question),['failed question','successful question']);
    assert.deepEqual(turns.map(t=>t.answer),['','real answer']);
    assert.equal(turns[0].failed,true);
  } finally {logger.reset();fs.rmSync(root,{recursive:true,force:true});}
});

test('Continue restores the latest screenshot after quota failure even without a completed answer', () => {
  const logger=require('../session-log'), report=require('../log-report');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'vx-quota-screenshot-'));
  try {
    logger.reset();const log=logger.current(root,'claude',{questions:true,answers:true});
    const image={media_type:'image/png',data:Buffer.from('test screenshot').toString('base64')};
    log.user('What is in this screenshot?',[image]);
    log.providerResponse({provider:'claude',scope:'request_error',response:{error:'Session limit reached'}});
    const read=report.readSessions(root), found=report.conversationTurns(read,read.sessions[0].id);
    assert.equal(found.turns.length,1);
    assert.equal(found.turns[0].answer,'');
    assert.deepEqual(found.turns[0].images.map(({file,...content})=>content),[image]);
    assert.ok(found.turns[0].images[0].file);
    const shot=read.sessions[0].prompts[0].screenshots[0];
    shot.file=path.join(root,'outside.png');fs.writeFileSync(shot.file,'private file');
    const unsafe=report.conversationTurns(read,read.sessions[0].id).turns[0];
    assert.equal(unsafe.images,undefined);
    assert.equal(unsafe.missingScreenshots,1);
  } finally {logger.reset();fs.rmSync(root,{recursive:true,force:true});}
});
