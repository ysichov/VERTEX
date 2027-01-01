"use strict";

const { html } = require("./sidebar-page");

// The sidebar is deliberately one free-prompt surface. Tools remain internal to
// the orchestrator; it decides which SAP operation is needed.
const ACTIONS = Object.freeze({
  tools: "vertex.tools",
  selector: "vertex.open",
  metrics: "vertex.metrics",
  versions: "vertex.versions",
  logs: "vertex.showLogs",
  executionLogs: "vertex.openSapDebugRuns",
  system: "vertex.switchSystem"
});

/* Temporary: the time of each step of restoring a conversation, in the Output channel "VERTEX Restore timing",
   to find where a slow restore spends it. */
let restoreChannel;
function restoreTimer(vscode, label) {
  const start = Date.now();
  let last = start;
  const lines = [];
  return {
    step(name) { const now = Date.now(); lines.push(name + ": " + (now - last) + " ms"); last = now; },
    done() {
      if (!restoreChannel) restoreChannel = vscode.window.createOutputChannel("VERTEX Restore timing");
      restoreChannel.appendLine(new Date().toISOString() + " " + label + ": " + (Date.now() - start) + " ms - " + lines.join(", "));
    }
  };
}

function register(vscode, context, active, ask, systems, toolContext, clients = { set: async () => {}, onChange: () => ({ dispose() {} }) }, chatMcp = null) {
  let currentView, ready = false, nextRequest = 0, pendingChat = null, continuing = false;
  let reviewSurface = null;
  let contextPanel;
  const contextInspector = require("./request-context-panel");
  const showMcpStart = (view, name, running = false) => {
    const { installing, animate } = chatMcp.startInfo(name);
    return view.webview.postMessage({ mcpStart: { name, running, installing,
      scene: animate ? require("./task-visual").html(installing ? "install" : "start", false, name) : "" } });
  };
  // ASK AI of a review: the blocks on the chip above the input, attached to the next question only when it is sent.
  let reviewAsk = null;
  const review = require("./code-review");
  const showReview = () => currentView && ready ? currentView.webview.postMessage({ review: reviewAsk ? review.askLabel(reviewAsk) : "", reviewResult: reviewAsk?.review_result ? { ...reviewAsk.review_result, files: reviewAsk.files } : null, draft: reviewAsk && reviewAsk.question || "" }) : undefined;
  // AI Review lives in the main chat: closing it ends its review conversation; its steps stay in the chat.
  const closeReview = async () => {
    if (!reviewSurface) return;
    const id = reviewSurface.embedding.id;
    await reviewSurface.dispose(); reviewSurface = null;
    if (currentView) await currentView.webview.postMessage({ aiReviewClosed: id });
  };
  // Beside the gear in the panel's title: LLM providers (the SAP Systems table is extension.js's).
  context.subscriptions.push(vscode.commands.registerCommand("vertex.openModelSettings", () => ask.configModels()));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.configureOrchestrator", async () => {try{const planner=await ask.configOrchestrator();if(currentView)await currentView.webview.postMessage({planner});return planner;}catch(error){vscode.window.showErrorMessage("VERTEX orchestrator: "+error.message);}}));
  // A message VERTEX itself puts into the chat, without a model. Its buttons answer through vertex.pathSearchAnswer.
  context.subscriptions.push(vscode.commands.registerCommand("vertex.showInChat", async message => {
    if (!currentView || !ready) {
      await vscode.commands.executeCommand("vertex.launcher.focus");
      for (let waited = 0; (!currentView || !ready) && waited < 5000; waited += 100) await new Promise(resolve => setTimeout(resolve, 100));
      if (!currentView || !ready) throw new Error("The VERTEX panel did not open; open it and try again.");
    }
    currentView.show?.(true);
    await currentView.webview.postMessage(message);
  }));
  if (chatMcp) context.subscriptions.push(vscode.commands.registerCommand("vertex.mcpServers", name => require("./mcp-window").open(vscode, chatMcp, name)));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.generateCommitMessage", async (snapshot,draft) => {try{return await ask.generateCommitMessage(snapshot,draft);}catch(error){return {error:error.message,generation:error.generation};}}));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.generatePullRequest", async (snapshot,draft) => {try{return await ask.generateCommitMessage(snapshot,draft,"pr");}catch(error){return {error:error.message,generation:error.generation};}}));
  // Continue a conversation from Session Logs: a new conversation in the panel whose history is the logged questions
  // and answers; it keeps logging under the same conversation id, so its files stay together.
  context.subscriptions.push(vscode.commands.registerCommand("vertex.continueConversation", async found => {
    const timing = found?.timing;
    if (pendingChat || continuing || reviewSurface?.running) throw new Error("Stop or finish the current request before continuing another conversation.");
    if (!found || !Array.isArray(found.turns) || !found.turns.length) throw new Error("No questions to continue from.");
    if (!await ask.confirmDiscardChanges()) return;
    timing?.step("confirm discard");
    continuing = true;
    try {
    if (!currentView || !ready) {
      await vscode.commands.executeCommand("vertex.launcher.focus");
      for (let waited = 0; (!currentView || !ready) && waited < 5000; waited += 100) await new Promise(resolve => setTimeout(resolve, 100));
      if (!currentView || !ready) throw new Error("The VERTEX panel did not open; open it and try again.");
    }
    timing?.step("open panel");
    require("./session-log").reset(found.conversation || undefined, found.branch);
    await vscode.commands.executeCommand("vertex.resetTranspilerRunNumbers");
    timing?.step("reset session and transpiler numbers");
    const selectedTopic=found.topicId
         ? found.turns.find(turn=>turn.topic?.id===found.topicId)?.topic
         : found.turns.at(-1)?.topic;
    const count = ask.restoreConversation(found.turns,{topic:selectedTopic});
    timing?.step("restore into ask");
    if(selectedTopic)await vscode.workspace.getConfiguration("vertex.ai").update("context.routeTopics",true,vscode.ConfigurationTarget.Global);
    timing?.step("route topics setting");
    const restoredTopics=ask.topics?.()||[],restoredLabels=new Map(restoredTopics.map(topic=>[topic.id,topic.label]));
    reviewAsk = null;
    await closeReview();
    timing?.step("close review");
    const view = currentView;
    contextPanel?.dispose();
    await view.webview.postMessage({ cleared: true });
    timing?.step("clear page");
    const localDateKey=time=>{const date=new Date(time);return Number.isFinite(date.getTime())?date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0"):"";};
    const questionTime=time=>{const date=new Date(time);if(!Number.isFinite(date.getTime()))return "";const hhmm=String(date.getHours()).padStart(2,"0")+":"+String(date.getMinutes()).padStart(2,"0");if(localDateKey(time)===localDateKey(Date.now()))return hhmm;return String(date.getDate()).padStart(2,"0")+"."+String(date.getMonth()+1).padStart(2,"0")+"."+String(date.getFullYear()).slice(-2)+" "+hhmm;};
    const first = found.turns.find(turn => turn.time), when = first ? questionTime(first.time) : "";
    const runs = (await vscode.commands.executeCommand("vertex.knownEvidenceSessions")) || [];
    timing?.step("recordings list");

    for (const turn of found.turns) {
      await view.webview.postMessage({ ...(turn.topic?{topic:{...turn.topic,label:restoredLabels.get(turn.topic.id)||turn.topic.label}}:{}), chat: "You: " + (turn.displayQuestion || turn.question)
        + (turn.images?.length ? "  [" + turn.images.length + " screenshot(s) restored]" : "")
        + (turn.missingScreenshots ? "  [" + turn.missingScreenshots + " screenshot(s) unavailable]" : ""),questionTime:questionTime(turn.time) });
      await view.webview.postMessage({ ...(turn.topic?{topic:{...turn.topic,label:restoredLabels.get(turn.topic.id)||turn.topic.label}}:{}), chat: "VERTEX: " + (turn.answer || (turn.failed
        ? "(request did not complete; your question and available screenshots were restored for the next request)" : "(no answer was logged)")),
        ...(turn.plan ? {plan:turn.plan} : {}),logPromptKey:turn.key,logSessionId:turn.logId,logConversationId:turn.conversation,questionDate:localDateKey(turn.time),runs });
    }
    // Continue on a topic's last question: the whole conversation comes back, and the next question continues that topic.
    await view.webview.postMessage({ historyContinued: true, viewTopic: selectedTopic?.id || "all",...(selectedTopic?{routeTopics:true}:{}),topicList:restoredTopics });
    timing?.step("post turns");
    await showReview();
    timing?.step("show review");
    view.show(true);
    return count;
    } finally { continuing = false; }
  }));
  let jevPanel, jevReady=false, pendingJevDraft;
  const refreshJevModels = async panel => {
    try { await panel.webview.postMessage({decisionModels:await ask.decisionModels()}); }
    catch(error) { await panel.webview.postMessage({decisionStatus:error.message}); }
  };
  const receiveJevMessage = async (view,message) => {
    if (!message || typeof message !== "object") return;
    if (message.action === "ready") {
      jevReady=true;
      if(pendingJevDraft){await view.webview.postMessage({decisionDraft:pendingJevDraft});pendingJevDraft=null;}
      await refreshJevModels(view);
      return;
    }
    if (message.action === "stopChat") {
      if(pendingChat?.kind==="decision"&&!pendingChat.cancelled){
        pendingChat.cancelled=true;ask.stop();
        await view.webview.postMessage({decisionStatus:"Stopping…"});
      }
      return;
    }
    if (message.action === "jevHistory" || message.action === "continueJevHistory") {
      const requestId = Number(message.requestId) || 0;
      try {
        if (message.action === "continueJevHistory" && pendingChat) throw new Error("Stop or finish the current request first.");
        const date = value => /^\d{4}-\d\d-\d\d$/.test(value || "") ? value : "";
        const from = date(message.from), to = date(message.to);
        if (from && to && from > to) throw new Error("The start date must be on or before the end date.");
        const start = from ? new Date(from + "T00:00:00").getTime() : -Infinity;
        const end = to ? new Date(to + "T23:59:59.999").getTime() : Infinity;
        const entries = (await require("./log-reader").shared().decisions(vscode.workspace.getConfiguration("vertex.ai").get("logPath", ""), {from,to}))
          .filter(entry => entry.time >= start && entry.time <= end);
        if (message.action === "continueJevHistory") {
          const entry = entries.find(item => item.id === message.id);
          if (!entry) throw new Error("That Jev request is no longer in the log.");
          await vscode.commands.executeCommand("vertex.continueDecision",entry.decision);
          await view.webview.postMessage({historyContinued:true});
          return;
        }
        const items = entries.map(({id,time,operation,text,decision}) => ({
          id, time,
          decisionType: decision.questions?.vsix_version || /^Skill match/i.test(operation) ? "Skill match"
            : /^Review\b/i.test(operation) ? "Review"
            : /^Topic\b/i.test(operation) ? "Topic"
            : (operation || "Jev request").replace(/ with Jev$/i,""), title:decision.questions?.vsix_version ? "VSIX version decision" : text || operation || "Jev request",
          lastQuestion:Object.values(decision.questions || {}).map(question=>question.instructions).join(" "),
          count:Object.keys(decision.questions || {}).length,
          providers:[decision.provider,decision.model].filter(Boolean).join(" · ")
        })).sort((a,b)=>b.time-a.time);
        await view.webview.postMessage({conversationHistory:{requestId,items,message:items.length ? "" : "No saved Jev requests for this period."}});
      } catch(error) {
        await view.webview.postMessage(message.action === "jevHistory"
          ? {conversationHistory:{requestId,items:[],message:error.message}} : {historyError:error.message});
      }
      return;
    }
    if(message.action === "decision") {
      if(pendingChat||reviewSurface?.running||continuing){
        await view.webview.postMessage({decisionStatus:"Wait for the current request to finish.",decisionRunning:false});
        return;
      }
      const pending=pendingChat={id:++nextRequest,cancelled:false,kind:"decision"};
      try{
        const result=await ask.evaluate({provider:message.provider,model:message.model,state:message.state,questions:message.questions});
        await view.webview.postMessage(pending.cancelled||result.stopped?{decisionStatus:"Stopped."}:{decisionResult:result});
      }catch(error){await view.webview.postMessage({decisionStatus:pending.cancelled?"Stopped.":"Request failed: "+error.message});}
      finally{if(pendingChat===pending)pendingChat=null;await view.webview.postMessage({decisionRunning:false});}
      return;
    }
  };
  function openJev(input){
    if(input)pendingJevDraft=input;
    if(jevPanel){
      jevPanel.reveal();
      if(jevReady&&pendingJevDraft){void jevPanel.webview.postMessage({decisionDraft:pendingJevDraft});pendingJevDraft=null;}
      return;
    }
    const panel = vscode.window.createWebviewPanel("vertex.jev", "VERTEX Jev", vscode.ViewColumn.Active,
      {enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[]});
    jevPanel=panel;
    const messages=panel.webview.onDidReceiveMessage(message=>receiveJevMessage(panel,message));
    const settings=vscode.workspace.onDidChangeConfiguration(event=>{
      if(jevReady&&event.affectsConfiguration("vertex"))void refreshJevModels(panel);
    });
    panel.onDidDispose(()=>{
      messages.dispose();settings.dispose();jevPanel=undefined;jevReady=false;pendingJevDraft=null;
      if(pendingChat?.kind==="decision"){pendingChat.cancelled=true;ask.stop();}
    });
    panel.webview.html=html(require("crypto").randomBytes(16).toString("hex"),true);
  }
  context.subscriptions.push({dispose:()=>jevPanel?.dispose()});
  context.subscriptions.push(vscode.commands.registerCommand("vertex.openJev",()=>openJev()));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.continueDecision",input=>{
    if(pendingChat?.kind==="decision")throw new Error("Wait for the active Jev request to finish before restoring a step.");
    require("./jev").validate(input?.state,input?.questions);
    if(!["typesafe-api","opencode-api","gemini-api"].includes(input.provider)||typeof input.model!=="string")throw new Error("Invalid Jev provider or model in this step.");
    openJev(input);
  }));
  // Copy Link in the context menu of a link in a chat answer: the address, not the selected text.
  context.subscriptions.push(vscode.commands.registerCommand("vertex.copyLink", async target => {
    let url;
    try { url = new URL(String(target && target.url || "")); } catch (_) { throw new Error("This is not a link VERTEX can copy."); }
    if (!["https:", "http:"].includes(url.protocol)) throw new Error("Only web links are copied.");
    await vscode.env.clipboard.writeText(url.href);
  }));
  // The working copy goes when VS Code closes.
  context.subscriptions.push({ dispose: () => { if (typeof ask.dispose === "function") return ask.dispose(); } });
  // A message to the assistant that VERTEX sends itself - the reasons from a review - asked as the user's would be.
  context.subscriptions.push(vscode.commands.registerCommand("vertex.chatSend", async text => {
    if (!currentView || !ready || typeof text !== "string" || !text.trim()) {
      vscode.window.showWarningMessage("VERTEX: open the VERTEX panel to send the review's reasons to the assistant.");
      return;
    }
    await vscode.commands.executeCommand("vertex.launcher.focus");
    await currentView.webview.postMessage({ send: text });
  }));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.askReviewBlock", async blocks => {
    reviewAsk = review.mergeAsk(reviewAsk, blocks);
    // One attachment above the input at a time: an open AI Review would take the next question instead.
    if (!reviewSurface?.running) await closeReview();
    await vscode.commands.executeCommand("vertex.launcher.focus");
    await showReview();
  }));
  // Discuss in chat: the review closes and its chosen result goes, with its changes, to the next chat question.
  context.subscriptions.push(vscode.commands.registerCommand("vertex.discussAiReview", async attachment => {
    if (!currentView || !ready || !attachment?.review_result || !Array.isArray(attachment.blocks)) return;
    if (reviewSurface?.running) return;
    reviewAsk = attachment;
    await closeReview();
    await showReview();
    currentView.show(true);
  }));
  /* ASK AI on assistant changes: the review opens in the main chat. Its settings (review type, requirements, prompt
     files, Copy prompt, Check again) sit above the chat input; each question and answer is a step of the chat. The
     review keeps its own conversation: no main-chat history, no tools (ai-review.js / chat.js reviewChanges). */
  context.subscriptions.push(vscode.commands.registerCommand("vertex.openAiReview", async reviewContext => {
    await vscode.commands.executeCommand("vertex.launcher.focus");
    for (let waited = 0; (!currentView || !ready) && waited < 5000; waited += 100) await new Promise(resolve => setTimeout(resolve, 100));
    if (!currentView || !ready) throw new Error("Open the VERTEX chat and try ASK AI again.");
    if (pendingChat || continuing || reviewSurface?.running) { vscode.window.showWarningMessage("VERTEX: stop or finish the current request, then select ASK AI again."); return; }
    await closeReview();
    reviewAsk = null; await showReview();
    const receive = new Set(), dispose = new Set();
    const id = require("crypto").randomBytes(12).toString("hex");
    let active = true, round = null;
    const post = message => active && currentView ? currentView.webview.postMessage(message) : undefined;
    let label = "AI Review";
    const surface = {
      embedding: { id },
      get running() { return !!round; },
      render(shown) {
        label = "AI Review · " + shown.object;
        return post({ aiReviewOpen: { id, object: String(shown.object || ""), files: [...(shown.files || [])], blocks: (shown.blocks || []).length } });
      },
      webview: {
        onDidReceiveMessage(fn) { receive.add(fn); return { dispose: () => receive.delete(fn) }; },
        // What the review reports becomes the chat's own progress of the round being asked.
        async postMessage(message) {
          if (!active || !message) return;
          if (message.draftPrompt) return post({ draftPrompt: message.draftPrompt });
          if (message.promptFile) return post({ promptFile: message.promptFile });
          if (typeof message.stale === "boolean") await post({ aiReviewStale: { id, stale: message.stale } });
          if (!round) {
            if (message.status) await post({ aiReviewStatus: { id, text: message.status, error: !!message.error } });
            if (message.done) await post({ aiReviewDone: id });
            return;
          }
          if (message.turn) await post({ progress: { id: round.id, step: "review", kind: "review", user: "You: " + message.turn + "  [" + label + "]", status: message.status || "Reviewing changes…" } });
          else if (message.reply) { round.answered = true; await post({ progress: { id: round.id, step: "review", answer: message.reply, done: true,
            usage: "AI Review · " + (message.model || "model") + " · without the main chat history and tools", discuss: message.handoffId ? { review: id, id: message.handoffId } : null } }); }
          else if (message.status && message.error) { round.answered = true; await post({ progress: { id: round.id, step: "review", answer: "Review failed: " + message.status, done: true } }); }
          else if (message.status) await post({ progress: { id: round.id, status: message.status } });
          if (message.done) { const finished = round; round = null; if (!finished.answered) await post({ progress: { id: finished.id, step: "review", stopped: true, done: true } }); await post({ aiReviewDone: id }); }
        }
      },
      onDidDispose(fn) { dispose.add(fn); },
      async receive(message) {
        if (!active || !message || typeof message !== "object") return;
        let asked = null;
        if (message.action === "send") {
          if (pendingChat || continuing || round) return;
          const requestId = Number.isInteger(message.requestId) ? message.requestId : ++nextRequest;
          if (requestId > nextRequest) nextRequest = requestId;
          asked = round = { id: requestId, answered: false };
        }
        for (const fn of receive) await fn(message);
        // Not taken (the review was busy refreshing): the waiting step goes.
        if (asked && round === asked) { round = null; await post({ progress: { id: asked.id, remove: true } }); await post({ aiReviewDone: id }); }
      },
      stop() { if (round) { void post({ progress: { id: round.id, status: "Stopping…" } }); for (const fn of receive) void fn({ action: "stop" }); } },
      async dispose() {
        const open = round; round = null;
        if (open) await post({ progress: { id: open.id, step: "review", stopped: true, done: true } });
        active = false; for (const fn of dispose) fn();
      }
    };
    reviewSurface = surface;
    require("./ai-review").open(vscode, reviewContext, (prompt, options) => ask.reviewChanges(prompt, options), surface);
  }));
  context.subscriptions.push({ dispose: () => reviewSurface?.dispose() });
  const provider = {
    resolveWebviewView(view) {
      currentView = view;
      ready = false;
      const nonce = require("crypto").randomBytes(24).toString("hex");
      view.webview.options = { enableScripts: true, localResourceRoots: [] };
      view.webview.html = html(nonce);
      let modelsFailed = false;
      let refreshSerial = 0, contextSnapshotSerial = 0, measuredContextRows = null;
      const refresh = async (fresh = false) => {
        const chosen = active();
        const serial = ++refreshSerial;
        const ai = ask.state();
        require("./ai-availability").set(ai.providers.length > 0);
        await view.webview.postMessage({
          system: chosen.error ? "" : chosen.system.name,
          // The active system's clients, when it lists more than one, and the one in use.
          client: chosen.error ? "" : chosen.system.client, clients: chosen.error ? [] : chosen.system.clients || [],
          systems: systems().map(item => item.name),
          // What the list shows: a system reached through SAP's extension says so beside its name.
          labels: systems().map(item => item.name),
          ai,
          // Where the chat's SAP tools come from: VERTEX itself or an MCP server of vertex.chat.mcpServers.
          mcp: chatMcp ? { servers: chatMcp.choices(), selected: chatMcp.selected(), withoutSap: chatMcp.withoutSap() } : null,
          planner: ask.plannerState(),
          effort: String(vscode.workspace.getConfiguration("vertex.ai").get("effort", "") || "")
        });
        if (!ai.providers.length && !require("./model-config").offered(vscode, true).length) {
          modelsFailed = false;
          await view.webview.postMessage({ jevOn:false, decisionModels:{models:[],selected:{}}, models:{models:[],model:""} });
          return;
        }
        // Provider/model controls must not wait for Jev's separate decision-model catalogs.
        // In particular, a slow or unavailable Jev endpoint must never leave the provider list blank.
        const loadModels = (async () => {
          try {
            const models = await ask.listModels(fresh);
            if (serial === refreshSerial) modelsFailed = false;
            if (serial === refreshSerial && currentView === view) await view.webview.postMessage({ models });
          } catch (error) {
            if (serial === refreshSerial) modelsFailed = true;
            if (serial === refreshSerial && currentView === view) await view.webview.postMessage({ models: { error: error.message } });
          }
        })();
        const loadDecisions = (async () => {
          try {
            const decisions = ask.decisionModels ? await ask.decisionModels(fresh) : {models:[],selected:require("./review-jev").selection(vscode)};
            if (serial === refreshSerial && currentView === view) await view.webview.postMessage({jevOn:decisions.models.length>0,decisionModels:decisions});
          } catch (_) {
            if (serial === refreshSerial && currentView === view) await view.webview.postMessage({jevOn:false,decisionModels:{models:[],selected:require("./review-jev").selection(vscode)}});
          }
        })();
        // Keep the ready/configuration handler free even if either catalog endpoint stalls.
        void Promise.allSettled([loadModels, loadDecisions]);
      };
      // The folder Claude works in, under the SAP system, so the panel does not read as SAP-only.
      let fileLinksUpdated=0;
      const updateFileLinks=async(force=false)=>{if(!ready||!force&&Date.now()-fileLinksUpdated<3000)return;fileLinksUpdated=Date.now();try{await view.webview.postMessage({localFiles:await require("./file-links").catalog(vscode)});}catch(_){};};
      const showFolder = async () => {if(!ready)return;await view.webview.postMessage({folder:ask.state().contextFolder??require("./chat").currentWorkingFolder(vscode),contextMode:ask.state().contextMode});await updateFileLinks();};
      const clearConversation = async () => {
        await closeReview();
        const conversationId = require("./session-log").reset();
        require("./log-report").resetLiveConversation(conversationId);
        await vscode.commands.executeCommand("vertex.resetTranspilerRunNumbers");
        ask.newConversation();
        reviewAsk = null;
        contextPanel?.dispose();
    await view.webview.postMessage({ cleared: true });
        await showReview();
      };
      const messages = view.webview.onDidReceiveMessage(async message => {
        if (!message || typeof message !== "object") { return; }
        if (message.action === "closeAiReview") {
          if (message.id === reviewSurface?.embedding.id) await closeReview();
          return;
        }
        if (message.action === "aiReviewMessage") {
          if (message.id === reviewSurface?.embedding.id && message.message && typeof message.message === "object") await reviewSurface.receive(message.message);
          return;
        }
        if (message.action === "ready") {
          ready = true;
          await view.webview.postMessage({topicList:ask.topics?.()||[],routeTopics:vscode.workspace.getConfiguration("vertex.ai").get("context.routeTopics",false)});
          const folderUpdate = showFolder();
          await refresh();
          await folderUpdate;
          await showReview();
          await view.webview.postMessage({chatRunning:!!pendingChat});
          /* A server picked earlier starts with the window, without anyone pressing Start. Show that start the
             same way the manual one is shown, so the wait is visible rather than silent - but only while it is
             actually coming up: a server already serving gets no scene. In folder context the chat may never ask
             SAP anything, so neither the start nor its scene is wanted here; the first SAP question starts it. */
          if (chatMcp && ["sap","both"].includes(ask.state?.().contextMode)) {
            const name = chatMcp.selected();
            if (name && name !== chatMcp.VERTEX && name !== chatMcp.ORCHESTRATOR && !chatMcp.isRunning(name)
                && chatMcp.servers().some(server => server.name === name)) {
              await showMcpStart(view, name);
              try {
                const started = await chatMcp.prepare();
                await view.webview.postMessage({ mcpDone: { name, tools: started ? started.tools.length : 0 } });
              } catch (error) {
                await view.webview.postMessage({ mcpDone: { name, error: error.message, nodeMissing: !!error.nodeMissing } });
              }
            }
          }
          return;
        }
        if(message.action==="chooseDecisionModel"){
          await vscode.commands.executeCommand("vertex.configureOrchestrator");
          await view.webview.postMessage({decisionModels:await ask.decisionModels()});return;
        }
        if(message.action==="setDecisionModel"){
          const choices=await ask.decisionModels();
          if(!choices.models.some(m=>m.provider===message.provider && m.model===message.model))return;
          await vscode.workspace.getConfiguration("vertex.ai").update("decisionModel",{provider:message.provider,model:message.model},vscode.ConfigurationTarget.Global);
          await view.webview.postMessage({decisionModels:await ask.decisionModels()});return;
        }
        if(message.action==="setRouteTopics"){await vscode.workspace.getConfiguration("vertex.ai").update("context.routeTopics",!!message.value,vscode.ConfigurationTarget.Global);return;}
        if (message.action === "openJev") { openJev(); return; }
        if (message.action === "selectContextTopic") {
          require("./log-report").selectChatTopic(require("./session-log").activeConversationId(), message.topic);
          return;
        }
        if (message.action === "conversationHistory") {
          const requestId = Number(message.requestId) || 0;
          try {
            const place = require("./log-report").currentPlace(vscode);
            const validDate = value => /^\d{4}-\d\d-\d\d$/.test(value || "") ? value : "";
            const from = validDate(message.from), to = validDate(message.to);
            if (from && to && from > to) throw new Error("The start date must be on or before the end date.");
            const { configured, items } = await require("./log-reader").shared().conversations(vscode.workspace.getConfiguration("vertex.ai").get("logPath", ""), { place, from, to });
            await view.webview.postMessage({ conversationHistory: { requestId, items,
              message: configured ? (items.length ? "" : "No conversations for this period.")
                : "Choose a log folder in Session Logs to save and continue conversations." } });
          } catch (error) { await view.webview.postMessage({ conversationHistory: { requestId, items: [], message: error.message } }); }
          return;
        }
        if (message.action === "debugPlanDecision") {
          if(pendingChat?.id===message.id && typeof message.approved==="boolean") pendingChat.resolvePlan?.(message.approved);
          return;
        }
        if (message.action === "continueHistory") {
          try {
            if (pendingChat) throw new Error("Stop or finish the current request first.");
            const id = String(message.id || "");
            const timing = restoreTimer(vscode, "restore " + id);
            const found = await require("./log-reader").shared().turns(vscode.workspace.getConfiguration("vertex.ai").get("logPath", ""), id);
            timing.step("read log");
            Object.defineProperty(found, "timing", { value: timing });
            try { await vscode.commands.executeCommand("vertex.continueConversation", found); }
            finally { timing.done(); }
          } catch (error) { await view.webview.postMessage({ historyError: error.message }); }
          return;
        }
        if (message.action === "inspectRequestContext" || message.action === "measureRequestContext" || message.action === "syncRequestContext") {
          const serial = ++contextSnapshotSerial;
          try {
            // A live measurement runs while the turn does: it re-reads only the history block
            // and keeps the rest of the last full snapshot, which costs no disk work.
            const rows = message.live ? contextInspector.liveSnapshot(ask, measuredContextRows, message)
              : await contextInspector.snapshot(ask, toolContext, message);
            if (serial !== contextSnapshotSerial || !rows) return;
            measuredContextRows = rows;
            await view.webview.postMessage({contextMeasurement: rows.map(({key, size, excludedSize, error}) => ({key, size: Math.max(0, size - (excludedSize || 0)), ...(error ? {error} : {})})), contextMeasurementId: message.measurementId});
            // Any measurement refreshes an open Request context window; it keeps its open tile.
            if (contextPanel) await contextPanel.webview.postMessage({rows,checks:message.checks,settings:ask.state()});
            if (message.action === "inspectRequestContext") {
              contextPanel = contextInspector.open(vscode, contextPanel, rows, message.checks, ask.state(), update =>
                view.webview.postMessage({contextPanelUpdate:update}), () => { contextPanel = undefined; });
            }
          } catch (error) {
            if (serial !== contextSnapshotSerial) return;
            await view.webview.postMessage({contextMeasurement: [], contextMeasurementId: message.measurementId});
            if (message.action === "inspectRequestContext") vscode.window.showErrorMessage("VERTEX: " + error.message);
          }
          return;
        }
        if (message.action === "previewRequestContext") {
          if (!["host","code","build","agent","history","workspace","rules","logs","tabs"].includes(message.key)) return;
          try {
            const state = message.key === "workspace" ? await toolContext() : {};
            await view.webview.postMessage({requestContextPreview:{key:message.key,text:ask.previewRequestContext(message.key,state,message.topicView)}});
          } catch (error) {
            await view.webview.postMessage({requestContextPreview:{key:message.key,error:error.message}});
          }
          return;
        }
        if(message.action==="setContextMode"){try{const state=await ask.setContextMode(message.mode);await view.webview.postMessage({ai:state});await contextPanel?.webview.postMessage({settings:state});await showFolder();}catch(error){vscode.window.showWarningMessage("VERTEX: "+error.message);await view.webview.postMessage({ai:ask.state()});}return;}
        if(message.action==="manageContextFolder"){
          if(pendingChat||continuing||reviewSurface?.running)return;
          try {
            const previous=ask.state().contextFolder;
            const state=await ask.manageContextFolder(message.operation,message.folder);
            if(previous!==state.contextFolder)await clearConversation();
            await view.webview.postMessage({ai:state});await showFolder();
            await contextPanel?.webview.postMessage({settings:state});
          } catch(error){vscode.window.showWarningMessage("VERTEX: "+error.message);}
          return;
        }
        if(message.action==="chooseContextFolder"){
          if(pendingChat||continuing||reviewSurface?.running)return;
          try{
            const previous=require("./chat").currentWorkingFolder(vscode);
            const state=await ask.chooseContextFolder();
            const current=require("./chat").currentWorkingFolder(vscode);
            if(previous!==current&&!require("./chat").sameProjectFolder(previous,current))await clearConversation();
            await view.webview.postMessage({ai:state});await showFolder();
            await contextPanel?.webview.postMessage({settings:state});
          }catch(error){vscode.window.showWarningMessage("VERTEX: "+error.message);}
          return;
        }
        if (message.action === "configModels") { ask.configModels(); return; }
        if (message.action === "clearReview") {
          reviewAsk = null;
          await showReview();
          return;
        }
        if (message.action === "provider" || message.action === "model") {
          try { const state = await ask[message.action === "provider" ? "selectProvider" : "selectModel"](); await view.webview.postMessage({ ai: state }); }
          catch (error) { await view.webview.postMessage({ chat: "VERTEX: " + error.message }); }
          return;
        }
        if (message.action === "setProvider") {
          try {
            await view.webview.postMessage({ ai: await ask.setProvider(message.provider) });
            await showFolder();
            // Load the newly selected provider's catalog immediately; do not depend on
            // the configuration-change event racing the picker update.
            await refresh();
          }
          catch (error) { await view.webview.postMessage({ chat: "VERTEX: " + error.message }); }
          return;
        }
        if (message.action === "setEffort") {
          const level = String(message.effort || "");
          if (["", "none", "minimal", "low", "medium", "high", "xhigh", "max"].includes(level)) {
            await vscode.workspace.getConfiguration("vertex.ai").update("effort", level, vscode.ConfigurationTarget.Global);
          }
          return;
        }
        if (message.action === "setModel") {
          try { await ask.setModel(message.model); }
          catch (error) { await view.webview.postMessage({ chat: "VERTEX: " + error.message }); }
          return;
        }
        // Git History of the folder shown in the header, in the same window the Tools window opens.
        if (message.action === "gitHistory") {
          try { const folder=require("./chat").currentWorkingFolder(vscode);await require("./git-history").open(vscode,folder); }
          catch (error) { vscode.window.showErrorMessage("VERTEX Git History: " + error.message); }
          return;
        }
        if (message.action === "newConversation") {
          if (pendingChat || continuing || reviewSurface?.running) return;
          if (!await ask.confirmDiscardChanges()) return;
          await clearConversation();
          return;
        }
        if (message.action === "showCurrentLog") {
          if (!pendingChat || pendingChat.kind !== "chat") return;
          const sessionId=message.sessionId||pendingChat.logSessionId;
          if (!sessionId) { pendingChat.openLogWhenReady = true; return; }
          pendingChat.openLogWhenReady=false;
          const now=new Date(),date=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
          await vscode.commands.executeCommand("vertex.showLogs",{sessionId:String(sessionId),conversationId:String(message.conversationId||pendingChat.logConversationId||""),fullScreen:true,mode:"flow",live:true,date});
          return;
        }
        if (message.action === "openLogConversation") {
          const date=String(message.date||"");
          await vscode.commands.executeCommand("vertex.showLogs",{sessionId:String(message.sessionId||""),conversationId:String(message.conversationId||""),fullScreen:false,mode:"logs",date:/^\d{4}-\d\d-\d\d$/.test(date)?date:""});
          return;
        }
        if (message.action === "showHistoricalLog") {
          const date=String(message.date||"");
          await vscode.commands.executeCommand("vertex.showLogs",{sessionId:String(message.sessionId||""),conversationId:String(message.conversationId||""),fullScreen:true,mode:"flow",promptKey:String(message.promptKey||""),date:/^\d{4}-\d\d-\d\d$/.test(date)?date:""});
          return;
        }
        if(message.action==="openProjectFile"){try{await require("./file-links").open(vscode,message.reference);}catch(error){vscode.window.showWarningMessage("VERTEX: "+error.message);}return;}
        if (message.action === "openWebLink") {
          try { const url=new URL(String(message.url||""));if(["https:","http:"].includes(url.protocol)&&!url.username&&!url.password)await vscode.env.openExternal(vscode.Uri.parse(url.href)); }catch(_){}
          return;
        }
        if (message.action === "copyAnswer") {
          // The host's clipboard: a webview's own clipboard access depends on permissions VS Code may not give it.
          try { await vscode.env.clipboard.writeText(String(message.text || "")); await view.webview.postMessage({ copied: true }); }
          catch (error) { await view.webview.postMessage({ copied: false, error: error.message }); }
          return;
        }
        if (message.action === "openRun") {
          await vscode.commands.executeCommand("vertex.openTranspilerRun", { run_id: String(message.run_id), step: Number(message.step) });
          return;
        }
        if (message.action === "pathSearchAnswer") {
          await vscode.commands.executeCommand("vertex.pathSearchAnswer", Number(message.id), String(message.answer));
          return;
        }
        if (message.action === "openSession") {
          await vscode.commands.executeCommand("vertex.openDebugSession", { session_id: String(message.session_id), step: Number(message.step) });
          return;
        }
        if (message.action === "openObject") {
          try { await ask.openObject({ object_type: String(message.object_type||""), object_name: String(message.object_name) }); }
          catch (error) { await view.webview.postMessage({ chat: "VERTEX: " + error.message }); }
          return;
        }
        if (message.action === "interjectChat") {
          const pending = pendingChat, text = String(message.text || "").trim();
          const images = (Array.isArray(message.images) ? message.images : []).filter(image => image
            && /^image\/(png|jpeg|gif|webp)$/.test(image.media_type) && typeof image.data === "string" && image.data);
          if (!pending || pending.cancelled || pending.kind === "decision" || (!text && !images.length)) return;
          const timestamp = typeof message.timestamp === "string" && Number.isFinite(Date.parse(message.timestamp)) ? message.timestamp : new Date().toISOString();
          const recognitionId = "recognize-" + (++nextRequest);
          const progress = update => { if (update.remove || !pending.cancelled) Promise.resolve(view.webview.postMessage({progress:{id:recognitionId,auxiliary:true,images,...update}})).catch(() => {}); };
          if (!ask.interject?.(text, timestamp, images, progress)) {
            if(pending.started || images.length){await view.webview.postMessage({progress:{id:pending.id,userAdditionRejected:text,rejectedImages:images}});return;}
            pending.interjections ||= [];
            pending.interjections.push({ text, images, time: timestamp });
          }
          await view.webview.postMessage({ progress: { id: pending.id, userAddition: text + (images.length ? " [" + images.length + " screenshot(s)]" : "") } });
          return;
        }
        if (message.action === "stopChat") {
          if (reviewSurface?.running) { reviewSurface.stop(); return; }
          if (pendingChat && pendingChat.kind !== "decision" && !pendingChat.cancelled) {
            pendingChat.cancelled = true;
            ask.stop();
            await view.webview.postMessage(pendingChat.kind === "decision" ? {decisionStatus:"Stopping…"} : { progress: { id: pendingChat.id, status: "Stopping…" } });
          }
          return;
        }
        if (message.action === "chat") {
          if (continuing) return;
          if (pendingChat?.kind === "decision") {
            await view.webview.postMessage({progress:{id:message.requestId,remove:true,done:true}});
            await vscode.window.showWarningMessage("Wait for the Jev request to finish before sending a chat message.");
            return;
          }
          if (pendingChat || reviewSurface?.running) return;
          const requestId = Number.isInteger(message.requestId) ? message.requestId : ++nextRequest;
          if (requestId > nextRequest) nextRequest = requestId;
          // The window shows the question as written; the review's blocks go to the model with it, unseen.
          const zero = ask.state().contextMode === "zero";
          const webDecision=await ask.decideWeb(message.text,{context:{mode:ask.state().contextMode}}),web=webDecision.web;
          const asked = web || zero ? null : reviewAsk;
          if (asked) { reviewAsk = null; await showReview(); }
          const images = (Array.isArray(message.images) ? message.images : []).filter(image => image
            && /^image\/(png|jpeg|gif|webp)$/.test(image.media_type) && typeof image.data === "string" && image.data);
          const shown = String(message.text || "").trim() || (asked ? (asked.review_result ? "Check the attached review findings against the code and explain which are valid." : asked.prompt_label ? asked.prompt_label + " (VERTEX prompt)" : "What does this change do, and is there a real problem with it?")
            : images.length ? "Inspect the screenshot and identify the likely problem or task from visible evidence. If unclear, ask a specific clarifying question." : "");
          if (!shown) { return; }
          const pending = pendingChat = { id: requestId, cancelled: false, kind: "chat", started:false, interjections: [] };
          try {
          const userMessage = "You: " + shown + (asked ? "  [" + review.askLabel(asked) + "]" : "")
            + (images.length ? "  [" + images.length + " screenshot" + (images.length > 1 ? "s" : "") + "]" : "");
          let taskKind=asked?"review":"thinking";
          const initialProgress={progress:{id:requestId,kind:taskKind,user:userMessage,status:taskKind==="review"?"Reviewing changes…":taskKind==="commit"?"Preparing commit message…":"Working…"}};
          await view.webview.postMessage(initialProgress);
          // Let the webview paint the question and the initial task animation before
          // tool-context collection starts doing synchronous work.
          await new Promise(resolve => setTimeout(resolve, 0));
            const scope = asked ? { review_ask: { object: asked.object, all: asked.all, blocks: asked.blocks.map(block => block.block) } } : undefined;
            const state = web || zero ? {} : (await toolContext(scope)) || {};
            if (pending.cancelled) { await view.webview.postMessage({progress:{id:requestId,stopped:true,done:true}}); return; }
            if (asked) {
              state.review_ask = { object: asked.object, all: asked.all, blocks: asked.blocks.map(block => block.block) };
              delete state.review_source;
              delete state.selected_fragment;
            }
            pending.started=true;
            const reply = await ask(asked ? review.askRequest(asked.review_result ? shown : message.text, asked) : shown, {...(asked ? { displayQuestion: shown, gitReview: asked.system === "local" && !!asked.prompt_kind } : {}), model: message.model, state, web,webDecision,topicView:message.topicView,requestContext:message.requestContext,requestContextEdits:message.requestContextEdits,excludedHistory:message.excludedHistory,routeTopics:!!message.routeTopics,contextMode:asked?.system==="local"?"folder":asked?"sap":ask.state().contextMode,
              interjections: pending.interjections,
              confirmPlan: signal => new Promise(resolve => {
                const finish = approved => {
                  signal.removeEventListener("abort", abort);
                  delete pending.resolvePlan;
                  resolve(approved);
                };
                const abort = () => finish(false);
                if(signal.aborted) { abort(); return; }
                pending.resolvePlan = finish;
                signal.addEventListener("abort", abort, { once: true });
              }),
              ...(images.length ? { images } : {}),
              onProgress: update => {
                if(pending.cancelled)return;
                if(update.logSessionId){pending.logSessionId=update.logSessionId;pending.logConversationId=update.logConversationId||"";}
                if(pending.openLogWhenReady && update.logSessionId){
                  pending.openLogWhenReady=false;
                  const now=new Date(),date=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
                  Promise.resolve(vscode.commands.executeCommand("vertex.showLogs",{sessionId:update.logSessionId,conversationId:update.logConversationId||"",fullScreen:true,mode:"flow",live:true,date})).catch(()=>{});
                }
                Promise.resolve(view.webview.postMessage({ progress: { id: requestId, ...update } })).catch(() => {});
              } });
            if (pending.cancelled || reply.stopped) { await view.webview.postMessage({progress:{id:requestId,stopped:true,done:true}}); return; }
            if (reply.superseded) { await view.webview.postMessage({ progress: { id: requestId, remove: true } }); return; }
            await view.webview.postMessage({ progress: { id: requestId,
              answer: reply.answer + (reply.navigationError ? "\n\nVERTEX could not open the object: " + reply.navigationError : ""),
              done: true, ...(reply.topic?{topic:reply.topic}:{}), ...(pending.logSessionId?{logSessionId:pending.logSessionId,logConversationId:pending.logConversationId||"",questionDate:(d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"))(new Date())}:{}), model: reply.model, usage: usageLine(reply)+(reply.planner?" · Jev tools: "+usageLine(reply.planner):""), choices: reply.choices || [],
              runs: (await vscode.commands.executeCommand("vertex.knownEvidenceSessions")) || [] } });
            await view.webview.postMessage({topicList:ask.topics?.()||[]});
            // The answer names a VERTEX function to run - a table's data, a
            // class's diff - and the panel has no view of its own for it, so
            // a Tools window opens on it, on the panel's system.
            await updateFileLinks(true);
            if (reply.navigation) { await vscode.commands.executeCommand("vertex.tools", reply.navigation); }
          }
          catch (error) { await view.webview.postMessage({ progress: { id: requestId,
            ...(pending.cancelled ? {stopped:true} : {answer: "Request failed: " + error.message}), done: true } }); }
          // A stopped or failed turn still records its question and answer in the
          // conversation, so the context measurement is refreshed on every exit path.
          finally { if(pendingChat===pending)pendingChat=null;
            await view.webview.postMessage({contextTurnCompleted:true}); }
          return;
        }
        // The gear beside the MCP list: the server picked there in MCP Servers, where its own gear opens its settings.
        // VERTEX itself has none there, so its settings open.
        if (message.action === "mcpServers") { await vscode.commands.executeCommand("vertex.mcpServers"); return; }
        if (message.action === "mcpSettings") {
          if (!chatMcp) return;
          if(String(message.name)===chatMcp.ORCHESTRATOR){await vscode.commands.executeCommand("vertex.configureOrchestrator");return;}
          if (chatMcp.servers().some(server => server.name === message.name)) { await vscode.commands.executeCommand("vertex.mcpServers", String(message.name)); return; }
          await vscode.commands.executeCommand("workbench.action.openSettings", chatMcp.settingsQuery(String(message.name || "")));
          return;
        }
        if (message.action === "mcp") {
          if (!chatMcp) return;
          const names = chatMcp.choices();
          if (!names.includes(String(message.name))) { vscode.window.showErrorMessage("VERTEX: " + String(message.name) + " is not in vertex.chat.mcpServers."); void refresh(); return; }
          // Picked again while already selected: that is the way back to the write question.
          const reselected = chatMcp.selected() === String(message.name);
          await chatMcp.select(String(message.name));
          if (String(message.name) === chatMcp.VERTEX || String(message.name) === chatMcp.ORCHESTRATOR) return;
          /* Its write settings are asked first, in the same window; the server starts when the user presses Start.
             Asked once per system and client: when this one has already answered, the server starts straight away
             and only the start scene is shown. Picking the server that is already selected asks again, which is
             how the answer is changed. */
          const options = chatMcp.writeOptions(String(message.name));
          const asked = options.length && (reselected || !chatMcp.accessRemembered(String(message.name)));
          if (asked) { await view.webview.postMessage({ mcpOptions: { name: String(message.name), options } }); return; }
          message = { action: "mcpStart", name: String(message.name), values: {} };
        }
        if (message.action === "mcpStart") {
          if (!chatMcp || String(message.name) !== chatMcp.selected()) return;
          try {
            for (const [setting, value] of Object.entries(message.values || {})) await chatMcp.setWriteOption(setting, String(value));
          } catch (error) {
            await view.webview.postMessage({ mcpDone: { name: String(message.name), error: error.message } });
            return;
          }
          // Installing when npx does not have the package yet; starting (the orbiter with the name on its hull) otherwise.
          const name = String(message.name);
          await showMcpStart(view, name, !!chatMcp.servers().find(item => item.name === name)?.url);
          try {
            const started = await chatMcp.prepare();
            await view.webview.postMessage({ mcpDone: { name: String(message.name), tools: started ? started.tools.length : 0 } });
          } catch (error) {
            await view.webview.postMessage({ mcpDone: { name: String(message.name), error: error.message, nodeMissing: !!error.nodeMissing } });
          }
          return;
        }
        if (message.action === "client") {
          // Only a client of the active system's own list; the panel and the SAP Systems table show the same one.
          const chosen = active();
          if (chosen.error || chosen.system.name !== message.name || !(chosen.system.clients || []).includes(String(message.client))) {
            vscode.window.showErrorMessage("VERTEX: " + String(message.client) + " is not a client of " + message.name + "."); void refresh(); return;
          }
          await clients.set(message.name, String(message.client));
          return;
        }
        if (!Object.hasOwn(ACTIONS, message.action)) { return; }
        try {
          await vscode.commands.executeCommand(ACTIONS[message.action],
            ...(message.action === "system" ? [message.name] : []));
        } catch (error) {
          vscode.window.showErrorMessage("VERTEX: " + error.message);
        }
      });
      const changes = vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration("vertex")) { void refresh(); void showFolder(); }
      });
      const folderWatch = [vscode.window.onDidChangeActiveTextEditor(() => { void showFolder(); }),
        vscode.workspace.onDidChangeWorkspaceFolders(() => { void showFolder(); })];
      // A catalog the panel could not read may be read later elsewhere (LLM Providers, after signing in): show it then.
      ask.onModelsLoaded = () => { if (modelsFailed) { modelsFailed = false; void refresh(); } };
      const clientSwitch = clients.onChange(() => { void refresh(); });
      view.onDidDispose(() => { void reviewSurface?.dispose(); reviewSurface=null; currentView = undefined; ready = false; messages.dispose(); changes.dispose(); folderWatch.forEach(watch => watch.dispose()); clientSwitch.dispose(); });
    }
  };
  // The panel holds the chat: switching to Explorer and back must not wipe the conversation on screen.
  context.subscriptions.push(vscode.window.registerWebviewViewProvider("vertex.launcher", provider,
    { webviewOptions: { retainContextWhenHidden: true } }));
  context.subscriptions.push(vscode.commands.registerCommand("vertex.showPanel", () =>
    vscode.commands.executeCommand("vertex.launcher.focus")));
}

/* One line under an answer: the model and what it cost in tokens. */
// CodeMie's estimated cost keeps the precision of the reported number.
function costText(cost) {
  if (typeof cost !== "number" || !isFinite(cost)) { return ""; }
  return " · ≈ $" + cost.toLocaleString("en-US", { maximumSignificantDigits: 21, useGrouping: false });
}
function usageLine(reply) {
  const line = usageText(reply), limits = require("./openai-compatible").limitsText(reply.limits);
  return limits ? (line ? line + "\n" : "") + limits : line;
}
function usageText(reply) {
  const usage = reply.usage;
  const actual = usage && usage.cost_usd;
  const cost = typeof actual === "number" && Number.isFinite(actual) && actual >= 0
    ? " · $" + actual.toLocaleString("en-US", { maximumSignificantDigits: 21, useGrouping: false }) + (usage.cost_missing ? " (partial)" : "")
    : costText(reply.cost) || " · cost not reported";
  if (reply.direct) { return "searched the system directly · no tokens"; }
  if (!usage) { return reply.model ? reply.model + " · token usage not reported" + cost : ""; }
  const k = n => n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n || 0);
  const input = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
  return (reply.model ? reply.model + " · " : "") + k(input) + " in (" + k(usage.cache_read_input_tokens) + " from cache) · "
    + k(usage.output_tokens) + " out" + cost;
}

module.exports = { register, usageLine };
