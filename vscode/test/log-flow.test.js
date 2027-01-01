"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const flow = require("../log-flow"), logs = require("../log-report"), { load } = require("./fake-dom");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");

// Model browser clamping: an empty/new viewport cannot retain a scroll offset.
function flowHost() {
  const elements = [], observers = [], resizers = [];
  const win = { getComputedStyle: () => ({ color: "rgb(100,100,100)", backgroundColor: "rgb(30,30,30)" }),
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout, clearTimeout,
    ResizeObserver: class { constructor(fn) { resizers.push(fn); } observe() {} disconnect() {} },
    MutationObserver: class { constructor(fn) { observers.push(fn); } observe() {} disconnect() {} } };
  const doc = { defaultView: win, createElement(tag) {
    let left = 0, top = 0;
    const node = { tagName: tag.toUpperCase(), ownerDocument: doc, children: [], dataset: {},
      style: { setProperty() {} }, classList: { add() {}, toggle() {} }, listeners: new Map(),
      clientWidth: 600, clientHeight: 300, calls: [],
      setAttribute() {}, append(...items) { items.forEach(item => this.appendChild(item)); },
      appendChild(item) { item.parent = this; this.children.push(item); return item; },
      after() {}, prepend(item) { this.appendChild(item); },
      replaceChildren() { this.children = []; }, querySelectorAll() { return []; },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter(item => item !== this); },
      addEventListener(name, fn) { this.listeners.set(name, fn); },
      removeEventListener(name, fn) { if (this.listeners.get(name) === fn) this.listeners.delete(name); },
      scrollTo(options) { this.calls.push(options); this.scrollLeft = options.left; },
      get options() { return this.children; }, get offsetWidth() { return parseFloat(this.style.width) || 0; },
      get scrollLeft() { return left; }, set scrollLeft(value) {
        const width = parseFloat(this.children[0]?.style.width) || 0;
        left = Math.max(0, Math.min(value, width - this.clientWidth));
      },
      get scrollTop() { return top; }, set scrollTop(value) {
        const height = parseFloat(this.children[0]?.style.height) || 0;
        top = Math.max(0, Math.min(value, height - this.clientHeight));
      } };
    elements.push(node); return node;
  } };
  doc.body = doc.createElement("body");
  return { root: doc.createElement("div"), elements, observers, resizers,
    viewport: () => elements.find(node => node.className === "flow-viewport") };
}

test("Flow opens the requested historical prompt over the saved selection", () => {
  const host = flowHost(), state = { selectedPrompt: 1, view: "context" };
  const prompts = ["first", "last"].map(key => ({ key, text: key, model: "model" }));
  const close = flow.mount(host.root, { prompts }, { state, promptKey: "first" });
  close();
  assert.equal(state.selectedPrompt, 0);
  assert.equal(state.view, "step");
});

test("Flow restores scroll after sizing on remount and smoothly follows appended columns", () => {
  const session = count => ({ prompts: [{ text: "Fix", model: "model", flow: { eventItems:
    Array.from({ length: count }, (_, i) => ({ kind: i % 2 ? "tool" : "note", title: "Stage " + i, time: i + 1 })) } }] });
  const state = {}, first = flowHost();
  const dispose = flow.mount(first.root, session(8), { state, followRight: true });
  const old = first.viewport();
  assert.ok(old.scrollLeft > 0);
  old.scrollTop = 20;
  dispose();
  assert.equal(old.listeners.has("scroll"), false);
  const next = flowHost();
  const close = flow.mount(next.root, session(10), { state, followRight: true });
  const viewport = next.viewport();
  assert.equal(viewport.scrollTop, 20);
  assert.equal(viewport.calls.length, 1);
  assert.equal(viewport.calls[0].behavior, "smooth");
  assert.ok(viewport.calls[0].left > state.scrollLeft);
  viewport.listeners.get("scroll")();
  viewport.scrollLeft = 180; viewport.listeners.get("scroll")();
  close();
  assert.equal(state.followPaused, true);
  const paused = flowHost();
  const finish = flow.mount(paused.root, session(12), { state, followRight: true });
  assert.equal(paused.viewport().scrollLeft, 180);
  assert.equal(paused.viewport().calls.length, 0);
  paused.observers[0]();
  assert.equal(paused.viewport().scrollLeft, 180);
  finish();
});

test("live step Flow smoothly re-pins to the right edge when the panel is resized after mount", () => {
  const session = { prompts: [{ text: "Fix", model: "model", flow: { eventItems:
    Array.from({ length: 8 }, (_, i) => ({ kind: i % 2 ? "tool" : "note", title: "Stage " + i, time: i + 1 })) } }] };
  const host = flowHost(), state = {};
  const close = flow.mount(host.root, session, { state, followRight: true });
  const viewport = host.viewport();
  viewport.clientWidth = 300;
  host.resizers[0]();
  assert.equal(viewport.calls.length, 1);
  assert.equal(viewport.calls[0].behavior, "smooth");
  const pinned = viewport.scrollLeft;
  viewport.scrollLeft = 1e9;
  assert.equal(viewport.scrollLeft, pinned, "resized viewport is at the right edge");
  viewport.scrollLeft = pinned;
  assert.notEqual(state.followPaused, true);
  close();
});

test("live Flow follows each appended round after reopening, even when the width is unchanged", () => {
  const prompt = count => {
    const details = Array.from({ length: count }, (_, index) => ({ type: "tool", name: "Read", tool_id: "read-" + index, input: { file_path: "file-" + index + ".js" } }));
    return { prompts: [{ key: "conversation:0", text: "Follow up", model: "model", flow: { eventItems: Array.from({ length: count }, (_, index) => ({ kind: "tool", title: "Read " + index, time: index + 1 })) }, details,
      events: [{ kind: "request" }, { kind: "model" }, ...details.map((_, index) => ({ kind: "tool", detail: index }))] }] };
  };
  const state = {}, first = flowHost(), closeFirst = flow.mount(first.root, prompt(2), { state, followRight: true });
  const firstViewport = first.viewport();
  assert.ok(firstViewport.scrollLeft > 0);
  closeFirst();
  // A live Flow can be reopened with a stored offset that is no longer near its old right edge.
  // Unless the user explicitly scrolled left (followPaused), the new round should still be followed.
  state.scrollLeft = 0;
  state.followPaused = false;
  const reopened = flowHost(), closeReopened = flow.mount(reopened.root, prompt(4), { state, followRight: true });
  assert.equal(reopened.viewport().calls.length, 1, "new rounds trigger smooth follow even at a stale saved offset");
  assert.equal(reopened.viewport().calls[0].behavior, "smooth");
  closeReopened();
});

test("saved non-live Flow keeps both offsets without forcing follow", () => {
  const host = flowHost(), state = { scrollLeft: 450, scrollTop: 20, view: "step" };
  const dispose = flow.mount(host.root, { prompts: [{ text: "Saved request" }] }, { state });
  assert.equal(host.viewport().scrollLeft, 450);
  assert.equal(host.viewport().scrollTop, 20);
  assert.equal(host.viewport().calls.length, 0);
  dispose();
});

test("model steps link their own notes, answers and tool calls with bounded previews", () => {
  const rows = [
    { type: "user", message: { content: "Fix" } },
    { type: "vertex_provider_response", scope: "model_response", response: { id: "round-1", usage: {} } },
    { type: "vertex_provider_response", scope: "model_response", response: { id: "round-1", usage: { output_tokens: 10 } } },
    { type: "assistant", vertex_step: "local", message: { content: [{ type: "tool_use", id: "read", name: "Read", input: { file_path: "a.js" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "read", content: "file body" }] } },
    { type: "assistant", vertex_step: "claude_note", message: { content: [{ type: "vertex_note", text: "Final streamed text" }] } },
    { type: "vertex_provider_response", scope: "model_response", response: { id: "round-2" } },
    { type: "vertex_provider_response", scope: "cli_run", response: {} },
    { type: "assistant", message: { content: [{ type: "text", text: "Final answer" }] } },
    { type: "user", message: { content: "Next question" } },
    { type: "vertex_provider_response", scope: "model_response", response: { id: "round-3" } }
  ];
  const parsed = logs.parseSession(rows.map(row => JSON.stringify({ timestamp: "2026-11-23T00:00:00Z", ...row })).join("\n"), "codemie_test.jsonl");
  const prompt = parsed.prompts[0], models = flow.summary(prompt).eventItems.filter(item => item.kind === "model");
  assert.equal(models.length, 2, "duplicate metadata does not create another model round");
  assert.deepEqual(models[0].detailIndices.map(index => prompt.details[index].type), ["tool"]);
  assert.deepEqual(models[0].noteEventIndices, []);
  assert.deepEqual(models[1].detailIndices.map(index => prompt.details[index].text), ["Final answer"]);
  assert.equal(prompt.events[models[1].noteEventIndices[0]].model.text, "Final streamed text");
  assert.match(models[0].preview, /Read: a\.js/);
  assert.equal(models[1].preview, "Final answer");
  assert.doesNotMatch(JSON.stringify(models), /file body/);
  assert.deepEqual(flow.summary(parsed.prompts[1]).eventItems[0].detailIndices, []);
});

test("model links respect request boundaries and notes logged after metadata", () => {
  const prompt = { details: [{ type: "answer", text: "First" }, { type: "tool", tool_id: "x" }], events: [
    { kind: "model" }, { kind: "note", model: { text: "Reasoning" } }, { kind: "detail", detail: 0 },
    { kind: "request", details: [] }, { kind: "model" }, { kind: "tool", detail: 1 }
  ] };
  const models = flow.summary(prompt).eventItems.filter(item => item.kind === "model");
  assert.deepEqual(models.map(item => item.detailIndices), [[0], [1]]);
  assert.deepEqual(models.map(item => item.noteEventIndices), [[1], []]);
});

test("open run keeps trailing notes out of the round before the pending reply", () => {
  const events = [
    { kind: "model" }, { kind: "tool", detail: 0 }, { kind: "note", model: { text: "Next thinking" } }
  ], details = [{ type: "tool", name: "Read", tool_id: "x" }];
  const openModels = flow.summary({ open: true, details, events }).eventItems;
  assert.deepEqual(openModels.filter(item => item.kind === "model")[0].noteEventIndices, []);
  assert.equal(openModels.find(item => item.kind === "note").kind, "note", "pending note stays visible as its own step");
  const closedModels = flow.summary({ open: false, details, events }).eventItems;
  assert.deepEqual(closedModels.filter(item => item.kind === "model")[0].noteEventIndices, [2], "finished run keeps the note in its round");
});

test("model cards distinguish rounds, bounded tool purposes, text and metadata-only responses", () => {
  const prompt = { model: "gpt", details: [
    { type: "tool", name: "Bash", input: { description: "Check log updates", command: "private command" } },
    { type: "answer", text: "Final result " + "x".repeat(400) }
  ], events: [{ kind: "model", model: { usage: { input_tokens: 100, output_tokens: 0 } } },
    { kind: "tool", detail: 0 }, { kind: "model" }, { kind: "detail", detail: 1 }, { kind: "model" }] };
  const models = flow.summary(prompt).eventItems.filter(item => item.kind === "model");
  assert.deepEqual(models.map(item => item.title), ["LLM processing · round 1", "LLM processing · round 2", "LLM processing · round 3"]);
  assert.equal(models[0].preview, "Bash: Check log updates");
  assert.match(models[0].label, /1 tool call · 100 in · 0 out/);
  assert.match(models[1].label, /Text response/);
  assert.equal(models[1].preview.length, 360);
  assert.match(models[2].label, /Metadata only/);
  assert.equal(models[2].preview, "");
  assert.doesNotMatch(JSON.stringify(models), /private command/);
});

test("Flow preserves the panel model selection while retaining exact response metadata", () => {
  const rows = [
    { type: "user", message: { content: "Fix", model: "gpt-6.1-sol" } },
    { type: "vertex_request", request: { prompt: "Fix" } },
    { type: "vertex_provider_response", scope: "model_response", response: { id: "r", model: "codemie-gpt-6.1-sol-2026-09-29" } },
    { type: "assistant", message: { model: "gpt-6.1-sol-2026-09-29", content: [{ type: "text", text: "Done" }] } }
  ];
  const session = logs.parseSession(rows.map(row => JSON.stringify({ timestamp: "2026-11-23T00:00:00Z", ...row })).join("\n"), "codemie_test.jsonl");
  const prompt = session.prompts[0];
  assert.equal(prompt.model, "gpt-6.1-sol-2026-09-29");
  assert.equal(prompt.displayModel, "gpt-6.1-sol");
  prompt.flow = flow.summary(prompt);
  const steps = flow.chronologicalStages(prompt);
  assert.match(steps.find(item => item.kind === "request").title, /^gpt-6\.1-sol request/);
  assert.match(steps.find(item => item.kind === "model").label, /^gpt-6\.1-sol ·/);
  const host = flowHost(), dispose = flow.mount(host.root, session, { state: {} });
  assert.ok(host.elements.some(node => node.tagName === "STRONG" && node.textContent === "Round 1: gpt-6.1-sol"));
  assert.ok(!host.elements.some(node => /2026-09-29/.test(node.textContent || "")));
  dispose();
  const old = flow.summary({ model: "custom-v2", events: [{ kind: "model" }] });
  assert.match(old.eventItems[0].label, /^custom-v2 ·/);
});

test("Flow uses the panel catalog for older selected IDs and preserves recorded labels", () => {
  const rows = [
    { type: "user", message: { content: "Old", model: "gpt-6.1-terra-2026-10-26" } },
    { type: "vertex_provider_response", scope: "model_response", response: { model: "response-id" } },
    { type: "user", message: { content: "New", model: "gpt-6.1-terra-2026-10-26", model_label: "GPT-6.1 Terra at the time" } },
    { type: "user", message: { content: "Unknown", model: "unknown-id" } }
  ];
  const session = logs.parseSession(rows.map(row => JSON.stringify({ timestamp: "2026-11-23T00:00:00Z", ...row })).join("\n"), "codemie_20261123_071208_abcdef.jsonl");
  logs.setModelCatalog("codemie", [{ id: "gpt-6.1-terra-2026-10-26", label: "GPT-6.1 Terra" }]);
  try {
    const prompts = logs.listReport({ sessions: [session] }).sessions[0].prompts;
    assert.deepEqual(prompts.map(p => p.displayModel), ["GPT-6.1 Terra", "GPT-6.1 Terra at the time", "unknown-id"]);
    assert.equal(prompts[0].model, "response-id");
    const shown = { ...prompts[0], details: [{ type: "tool", name: "Read" }], events: [{ kind: "model" }, { kind: "tool", detail: 0 }] };
    shown.flow = flow.summary(shown);
    const host = flowHost(), close = flow.mount(host.root, { prompts: [shown] }, { state: {} });
    assert.ok(host.elements.some(node => /Round 1: GPT-6\.1 Terra/.test(node.textContent || "")));
    close();
    logs.setModelCatalog("other-provider", [{ id: "unknown-id", label: "Wrong provider" }]);
    assert.equal(logs.listReport({ sessions: [session] }).sessions[0].prompts[2].displayModel, "unknown-id");
  } finally { logs.setModelCatalog("codemie", []); logs.setModelCatalog("other-provider", []); }
});

test("Thinking cards use their available body for multiline previews, not a truncated heading", () => {
  const text = "Добавлю на карточки краткое содержание шага.\nКакие инструменты вызвала модель и что она ответила. " + "Текст ".repeat(150);
  const prompt = { text: "Fix", details: [], events: [{ kind: "note", model: { text } }] };
  prompt.flow = flow.summary(prompt);
  assert.equal(prompt.flow.eventItems[0].preview.length, 600);
  assert.match(prompt.flow.eventItems[0].preview, /Какие инструменты/);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const card = host.elements.find(node => node.className?.includes("flow-thinking-note"));
  assert.equal(card.children[0].textContent, "Round 1: Model unknown");
  assert.equal(card.children[1].className, "flow-step-preview");
  assert.equal(card.children[1].textContent, prompt.flow.eventItems[0].preview);
  assert.equal(card.style.height, "75px");
  dispose();
  const page = fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/log-report.html"), "utf8");
  assert.match(page, /\.flow-node\.flow-thinking-note \.flow-step-preview \{ -webkit-line-clamp: 10; color: var\(--vscode-charts-purple/);
});

test("Context gives each prompt a row and keeps a long question on one line", () => {
  const prompts = ["First " + "a".repeat(200), "Second " + "b".repeat(200)]
    .map((text, index) => ({ key: String(index), time: index + 1, operation: "Chat", text }));
  const page = load('<div id="root"></div>'), root = page.document.getElementById("root"), dispose = flow.mount(root, { prompts }, { state: { view: "context" } });
  const rows = root.querySelectorAll(".flow-cards-row");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.querySelector(".q").textContent.includes("a".repeat(100)) ? "First" : row.querySelector(".q").textContent.includes("b".repeat(100)) ? "Second" : ""), ["First", "Second"]);
  assert.match(page.document.getElementById("flow-cards-style").textContent, /\.flow-cards-head\{[^}]*white-space:nowrap;overflow:hidden[^}]*\}[\s\S]*\.flow-cards-head \.q\{overflow:hidden;text-overflow:ellipsis;/);
  dispose();
});

test("Step draws directional chronological connections in the non-WebGL host", () => {
  const host = flowHost(), prompt = { text: "Fix", model: "gpt", details: [
    { type: "tool", name: "Read", input: { file_path: "a.js" } }
  ], events: [{ kind: "request" }, { kind: "model" }, { kind: "tool", detail: 0 }, { kind: "model" }] };
  prompt.flow = flow.summary(prompt);
  const dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const connections = host.elements.filter(node => node.className === "flow-connection");
  assert.equal(connections.length, 4);
  assert.ok(connections.some(node => node.children.some(child => child.textContent === "↓")));
  assert.ok(connections.some(node => node.children.some(child => child.textContent === "→")));
  assert.ok(connections.every(node => /recorded order/.test(node.title)));
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node") && node.className.includes("model"));
  assert.equal(cards[0].style.height, "75px");
   assert.ok(cards[0].children.some(node => node.textContent === "1 tool call"));
   assert.ok(!cards[0].children.some(node => node.className === "flow-step-preview"));
  dispose();
});

test("Step groups the VERTEX setup stages and request as Round 0", () => {
  const prompt = { text: "Explain this", model: "panel-model", details: [
    { type: "Screenshot recognition", text: "Recognized text" }, { type: "Jev decision", text: "Answer: ABAP\nABAP: 81%\nConfidence: 72%\nNew topic" },
    { type: "Skill search", routing: { status: "none" } }, { type: "answer", text: "Done" }
  ], events: [
    { kind: "detail", detail: 0, time: 1 }, { kind: "detail", detail: 1, time: 2 },
    { kind: "detail", detail: 2, time: 3 }, { kind: "request", time: 4 }, { kind: "model", time: 5 }, { kind: "detail", detail: 3, time: 6 }
  ] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const service = cards.filter(node => node.className.includes("flow-step-service"));
  assert.deepEqual(service.map(node => node.children[0].textContent), ["Screenshot recognition", "Jev decision", "Skill search", "VERTEX → panel-model"]);
  const roundCard = cards.find(node => node.children[0]?.textContent === "VERTEX · Round 0");
  assert.ok(roundCard, "Round 0 is a separate card using the shared Step styling");
  assert.equal(roundCard.tagName, "DIV", "group card is not a fake clickable log event");
  assert.equal(roundCard.style.top, "52px");
  assert.equal(roundCard.style.left, service[0].style.left);
  assert.equal(roundCard.style.height, "75px");
  assert.equal(roundCard.children.length, 1, "group card has no model usage or cost");
  const page = fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/log-report.html"), "utf8");
  const cardStyle = /^\s*\.flow-node \{([^}]+)\}/m.exec(page)?.[1];
  assert.ok(cardStyle, "base card layout applies to the non-button Round 0 card too");
  assert.match(cardStyle, /position: absolute/);
  assert.match(cardStyle, /display: flex/);
  assert.match(cardStyle, /color: var\(--vscode-editor-foreground\)/);
  assert.match(cardStyle, /background: transparent/);
  assert.match(page, /\.flow-fallback \.flow-node \{[^}]*background: var\(--vscode-editorWidget-background/);
  assert.equal(service[0].style.top, "151px");
  const incoming = host.elements.find(node => node.className === "flow-connection" && node.style.width === "20px");
  assert.equal(incoming.style.height, "0px", "User connects to the group card, not its first service");
  assert.deepEqual(service.map(node => node.style.left), ["290px", "290px", "290px", "290px"]);
  assert.equal(cards.find(node => node.className.includes("model")).children[0].textContent, "Round 1: panel-model");
  assert.equal(cards.length, 8, "each stage renders once, plus the separate Round 0 card");
  assert.equal(host.elements.filter(node => node.className === "flow-connection").length, 7);
  dispose();
});

test("Step numbers model rounds from 1 with or without VERTEX preparation", () => {
  for (const preparation of [false, true]) {
    const prompt = { text: "Fix", model: "Sol", details: [
      { type: "Skill search", routing: { status: "none" } },
      { type: "tool", name: "Read", tool_id: "a" },
      { type: "tool", name: "Read", tool_id: "b" }
    ], events: [
      ...(preparation ? [{ kind: "detail", detail: 0 }] : []),
      { kind: "request" }, { kind: "model" }, { kind: "tool", detail: 1 },
      { kind: "model" }, { kind: "tool", detail: 2 }, { kind: "model" }
    ] };
    prompt.flow = flow.summary(prompt);
    const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
    const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
    assert.equal(cards.some(card => card.children[0]?.textContent === "VERTEX · Round 0"), preparation);
    assert.deepEqual(cards.filter(card => /^Round \d+:/.test(card.children[0]?.textContent))
      .map(card => card.children[0].textContent), ["Round 1: Sol", "Round 2: Sol", "Round 3: Sol"]);
    dispose();
  }
});

test("live Step groups preparation before the model request arrives and keeps its position", () => {
  const state = {}, children = [
    { key: "shot", operation: "Screenshot recognition", relatedTurnId: "turn", time: 1, usage: { cost: 0.006964, costEstimated: 1 } },
    { key: "shot2", operation: "Screenshot recognition", relatedTurnId: "turn", time: 1.5, usage: { cost: 0.003772 } },
    { key: "topic", operation: "Topic routing with Jev", costKind: "jev", relatedTurnId: "turn", time: 2, usage: { cost: 0.000052, costEstimated: 1 } },
    { key: "skill", operation: "Skill match with Jev", costKind: "jev", relatedTurnId: "turn", time: 3, usage: { input: 50 } }
  ];
  for (const requested of [false, true]) {
    const host = flowHost(), prompt = { key: "chat", turnId: "turn", operation: "Chat", text: "Explain", time: 0,
      screenshots: [{ description: "User image 1" }, { description: "User image 2" }], events: requested ? [{ kind: "request", time: 4 }, { kind: "model", time: 5 }] : [] };
    const originalPrompt = JSON.stringify(prompt);
    prompt.flow = flow.summary(prompt);
    const dispose = flow.mount(host.root, { prompts: [prompt, ...children] }, { state, followRight: true });
    const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
    const service = cards.filter(node => node.className.includes("flow-step-service"));
    assert.equal(service.length, requested ? 5 : 4);
    assert.deepEqual(service.slice(0, 2).map(node => node.children[0].textContent), ["Screenshot recognition", "Screenshot recognition"]);
    assert.match(service[0].children.find(node => node.className === "flow-usage").textContent, /0\.006964/);
    assert.match(service[1].children.find(node => node.className === "flow-usage").textContent, /0\.003772/);
    const roundCard = cards.find(node => node.children[0]?.textContent === "VERTEX · Round 0");
    assert.equal(roundCard.style.top, "52px");
    assert.equal(roundCard.children.find(node => node.className === "flow-usage").textContent, "Cost ≈ $0.010788 (partial)");
    assert.equal(roundCard.style.left, service[0].style.left);
    assert.equal(service[0].style.top, "151px");
    assert.ok(!host.elements.some(node => node.className === "flow-lane-heading" && node.children[0]?.textContent === "VERTEX · Round 0"));
    const userCards = cards.filter(node => / (?:user|screenshot) flow-step-node/.test(node.className));
    assert.equal(userCards.length, 3);
    assert.deepEqual(userCards.map(node => node.style.left), ["10px", "10px", "10px"], "question and screenshots share one vertical user column");
    assert.deepEqual(userCards.map(node => node.style.top), ["52px", "151px", "250px"]);
    assert.ok(service.every(node => node.style.left === "290px"), "no regrouping or sideways jump when request arrives");
    const unchangedPrompt = { ...prompt };
    delete unchangedPrompt.flow;
    assert.equal(JSON.stringify(unchangedPrompt), originalPrompt, "rendering does not rewrite log data");
    assert.equal(new Set(cards.map(node => node.style.left + ":" + node.style.top)).size, cards.length, "no overlapping duplicate stages");
    dispose();
  }
});

test("saved screenshot card opens the image through the host", () => {
  const host=flowHost(), file="C:/logs/session/screenshot-1.png";
  const prompt={key:"chat",operation:"Chat",text:"Explain",time:1,screenshots:[{file,description:"Visible screen"}]};
  prompt.flow=flow.summary(prompt);
  let opened;
  const dispose=flow.mount(host.root,{prompts:[prompt]},{state:{view:"step"},openScreenshot:value=>{opened=value;}});
  const card=host.elements.find(node=>node.className?.includes("screenshot flow-step-node"));
  assert.ok(card);card.onclick();assert.equal(opened,file);dispose();
});

test("Round 0 totals recorded preparation costs only, including zero and estimated costs", () => {
  const prompt = { key: "chat", turnId: "turn", operation: "Chat", text: "Fix", time: 0,
    usage: { cost: 20 }, events: [{ kind: "request", time: 4 }, { kind: "model", time: 5 }] };
  const children = [
    { key: "shot", operation: "Screenshot recognition", relatedTurnId: "turn", time: 1, usage: { cost: 0.018805, costEstimated: 1 } },
    { key: "topic", operation: "Topic routing with Jev", costKind: "jev", relatedTurnId: "turn", time: 2, usage: { cost: 0.000052, costEstimated: 1 } },
    { key: "skill", operation: "Skill match with Jev", costKind: "jev", relatedTurnId: "turn", time: 3, usage: { cost: 0.000056, costEstimated: 1 } },
    { key: "verify", operation: "Change verification with Jev", costKind: "jev", relatedTurnId: "turn", time: 6, usage: { cost: 5 } }
  ];
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt, ...children] }, { state: {} });
  const round = host.elements.find(node => node.children?.[0]?.textContent === "VERTEX · Round 0");
  assert.equal(round.children.find(node => node.className === "flow-usage").textContent, "Cost ≈ $0.018913");
  dispose();
  children[0].usage = { cost: 0 };
  children[1].usage = children[2].usage = {};
  const zeroHost = flowHost(), close = flow.mount(zeroHost.root, { prompts: [prompt, ...children] }, { state: {} });
  const zeroRound = zeroHost.elements.find(node => node.children?.[0]?.textContent === "VERTEX · Round 0");
  assert.equal(zeroRound.children.find(node => node.className === "flow-usage").textContent, "Cost $0");
  close();
});

test("Step stacks CLI usage, verification retries and Jev in one closing VERTEX column", () => {
  const prompt = { key: "chat", turnId: "turn", operation: "Chat", model: "model", time: 0, text: "Fix", details: [
    { type: "Provider usage (cli_run)", text: "{}" },
    { type: "tool", name: "Verification", tool_id: "v1" },
    { type: "tool result", tool_id: "v1", text: "VERTEX automatic checks: FAILED" },
    { type: "tool", name: "Verification", tool_id: "v2" },
    { type: "tool result", tool_id: "v2", text: "VERTEX automatic checks: PASSED" },
    { type: "tool", name: "Review", tool_id: "review" }
  ], events: [{ kind: "model", time: 1 }, { kind: "detail", detail: 0, time: 2 },
    { kind: "tool", detail: 1, time: 3 }, { kind: "tool_result", detail: 2, time: 4 },
    { kind: "tool", detail: 3, time: 5 }, { kind: "tool_result", detail: 4, time: 6 }, { kind: "tool", detail: 5, time: 8 }] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt,
    { key: "jev", operation: "Change verification with Jev", relatedTurnId: "turn", time: 7, costKind: "jev" }] }, { state: {} });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const closing = cards.filter(node => /Provider usage|Verification|Change verification/.test(node.children[0].textContent));
  assert.equal(closing.length, 4);
  assert.equal(new Set(closing.map(node => node.style.left)).size, 1);
  assert.deepEqual(closing.map(node => node.style.top), ["52px", "151px", "250px", "349px"]);
  assert.match(closing[0].children[0].textContent, /^VERTEX:/);
  const review = cards.find(node => /Review/.test(node.children[0].textContent));
  assert.notEqual(review.style.left, closing[0].style.left, "user review remains separate");
  dispose();
});

test("Step shows each process in its first card and stacks tool rounds beneath it", () => {
  const prompt = { text: "Fix", displayModel: "panel-model", model: "exact-model-2026", details: [
    ...["a", "b", "c", "d"].map(id => ({ type: "tool", name: "Read", tool_id: id, input: { file_path: id + ".js" } })),
    { type: "tool result", tool_id: "a", text: "read result" }, { type: "answer", text: "Done" }
  ], events: [
    { kind: "model" }, { kind: "tool", detail: 0 }, { kind: "tool", detail: 1 }, { kind: "tool", detail: 2 },
    { kind: "tool_result", detail: 4 }, { kind: "model" }, { kind: "tool", detail: 3 },
    { kind: "model" }, { kind: "detail", detail: 5 }
  ] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), selected = [];
  const dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {}, details: (...args) => selected.push(args) });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const rounds = cards.filter(node => node.className.includes("model"));
  const tools = cards.filter(node => node.className.includes("flow-operation"));
  assert.equal(rounds.length, 3);
  assert.equal(tools.length, 4);
  assert.deepEqual(tools.map(card => card.children[0].textContent), ["1. Read · a.js", "2. Read · b.js", "3. Read · c.js", "4. Read · d.js"]);
  assert.ok(rounds.every(card => !/^\d+\./.test(card.children[0].textContent)));
  assert.ok(cards.filter(card => !card.className.includes("flow-operation")).every(card => !/^\d+\./.test(card.children[0].textContent)));
  assert.ok(cards.every(card => card.style.height === "75px"), "all Step card types use the same half-height");
  assert.deepEqual(rounds.slice(0, 2).map(node => node.style.height), ["75px", "75px"]);
  assert.equal(rounds[0].children[0].textContent, "Round 1: panel-model");
  assert.equal(rounds[1].children[0].textContent, "Round 2: panel-model");
  assert.equal(rounds[2].children[0].textContent, "Round 3: panel-model");
  assert.equal(rounds[0].children[1].textContent, "3 tool calls");
  assert.equal(rounds[1].children[1].textContent, "1 tool call");
  assert.equal(rounds[0].style.left, tools[0].style.left);
  assert.equal(rounds[1].style.left, tools[3].style.left);
  assert.notEqual(rounds[0].style.left, rounds[1].style.left, "each round starts its own VERTEX column");
  assert.equal(rounds[0].style.top, "52px");
  assert.equal(tools[0].style.top, "151px");
  assert.equal(tools[2].style.top, "349px");
  assert.equal(rounds[2].style.height, "75px", "text-only rounds are compact too");
  assert.ok(!host.elements.some(node => node.tagName === "STRONG" && /^Round \d+$/.test(node.textContent)), "process captions are integrated into first cards");
  const promptHeading = host.elements.find(node => node.className === "flow-lane-heading");
  assert.equal(promptHeading.children[0].children[0].textContent, "Prompt 1:");
  assert.equal(promptHeading.children[0].children[1].textContent, " Fix");
  assert.equal(promptHeading.children[0].children[0].className, "flow-prompt-index");
  assert.equal(promptHeading.children[0].children[1].className, "flow-prompt-question");
  const dialog = host.elements.find(node => node.tagName === "DIALOG");
  dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; };
  rounds[0].onclick();
  assert.equal(selected[0][1].kind, "model");
  assert.deepEqual(selected[0][1].detailIndices, [0, 1, 2]);
  tools[0].onclick();
  assert.equal(selected[1][1].detailIndex, 0);
  assert.match(tools[0].children[1].textContent, /read result/);
  dispose();
  const timeline = flowHost(), close = flow.mount(timeline.root, { prompts: [prompt] }, { state: { view: "steps" } });
  const model = timeline.elements.find(node => node.className === "flow-node recorded model");
  assert.equal(model.style.height, "132px");
  assert.ok(model.children.some(node => node.className === "flow-step-preview"));
  assert.ok(!/^\d+\./.test(model.children[0].textContent));
  assert.deepEqual(timeline.elements.filter(node => node.className?.includes("flow-operation")).map(card => card.children[0].textContent),
    ["1. Read · a.js", "2. Read · b.js", "3. Read · c.js", "4. Read · d.js"]);
  close();
});

test("Step round headers total recorded costs, Read bytes and measured changes without inventing missing data", () => {
  const prompt = { text: "Fix", model: "model", details: [
    { type: "tool", name: "Read", tool_id: "r1" }, { type: "tool", name: "Read", tool_id: "r2" },
    { type: "tool", name: "Write", tool_id: "w" }, { type: "tool result", tool_id: "r1", resultBytes: 123 },
    { type: "tool result", tool_id: "w", changeCounts: { added: 5, removed: 2 } }
  ], events: [{ kind: "model", model: { usage: { estimated_cost_usd: 0.001 } } },
    { kind: "tool", detail: 0 }, { kind: "tool", detail: 1 }, { kind: "tool", detail: 2 },
    { kind: "tool_result", detail: 3 }, { kind: "tool_result", detail: 4 }, { kind: "model", model: { usageScope: "cli_turn", usage: { cost_usd: 9 } } }] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const rounds = host.elements.filter(node => node.className?.includes("flow-step-node") && node.className.includes("model"));
  const first = rounds[0].children.find(node => node.className === "flow-usage").textContent;
  assert.match(first, /Cost ≈ \$0\.001/);
  // Every tool that returned something counts, not Read alone: one of the three has a measured size.
  assert.match(first, /Results: 0\.1 KiB \(1\/3\)/);
  assert.match(first, /Code: \+5 \/ −2 chars \(1\/1\)/);
  assert.ok(!rounds[1].children.some(node => node.className === "flow-usage"), "no cost is shown for an unattributable CLI aggregate");
  dispose();
});

test("Step keeps Read totals when the round has no cost data", () => {
  const prompt = { text: "Read", model: "model", details: [
    { type: "tool", name: "Read", tool_id: "r" }, { type: "tool result", tool_id: "r", resultBytes: 1536 }
  ], events: [{ kind: "model" }, { kind: "tool", detail: 0 }, { kind: "tool_result", detail: 1 }] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const round = host.elements.find(node => node.children?.[0]?.textContent === "Round 1: model");
  assert.equal(round.children.find(node => node.className === "flow-usage").textContent, "Results: 1.5 KiB (1/1)");
  dispose();
});

test("live list reports update round totals as tool results arrive without exposing details", () => {
  const snapshot = count => {
    const details = [
      { type: "tool", name: "Read", tool_id: "r1" }, { type: "tool", name: "Read", tool_id: "r2" },
      { type: "tool", name: "Write", tool_id: "w" },
      { type: "tool result", tool_id: "r1", resultBytes: 1024, text: "private source" },
      { type: "tool result", tool_id: "r2", resultBytes: 2048 },
      { type: "tool result", tool_id: "w", changeCounts: { added: 5, removed: 2, addedBytes: 7, removedBytes: 3 } }
    ];
    const events = [{ kind: "model", model: { usage: { estimated_cost_usd: 0.001 } } },
      ...[0, 1, 2].map(detail => ({ kind: "tool", detail })),
      ...Array.from({ length: count }, (_, index) => ({ kind: "tool_result", detail: 3 + index }))];
    const prompt = { key: "chat", operation: "Chat", model: "model", text: "Fix", open: true, details: details.slice(0, 3 + count), events };
    return logs.listReport({ sessions: [{ prompts: [prompt] }] }).sessions[0];
  };
  for (const [count, expected] of [[0, /Cost ≈ \$0\.001/], [1, /Results: 1\.0 KiB \(1\/3\)/],
    [3, /Results: 3\.0 KiB \(2\/3\).*Code: \+5 \/ −2 chars \(1\/1\).*\+7 \/ −3 B \(1\/1\)/]]) {
    const session = snapshot(count);
    assert.equal(session.prompts[0].details, undefined);
    const host = flowHost(), dispose = flow.mount(host.root, session, { state: {} });
    const round = host.elements.find(node => node.children?.[0]?.textContent === "Round 1: model");
    assert.match(round.children.find(node => node.className === "flow-usage").textContent, expected);
    dispose();
  }
});

test("Step visually groups consecutive Edit-only rounds without Thinking and preserves their details", () => {
  const prompt = { text: "Fix", model: "Sol", details: [
    ...["a", "b", "c", "d"].map(id => ({ type: "tool", name: "Edit", tool_id: id, input: { file_path: id + ".js" } })),
    { type: "tool", name: "Read", tool_id: "r", input: { file_path: "r.js" } },
    { type: "answer", text: "Done" }
  ], events: [
    { kind: "model", model: { id: "one", usage: { cost_usd: 0.001 } } }, { kind: "tool", detail: 0 },
    { kind: "model", model: { id: "two", usage: { cost_usd: 0.002 } } }, { kind: "tool", detail: 1 },
    { kind: "model", model: { id: "three" } }, { kind: "tool", detail: 2 },
    { kind: "model" }, { kind: "tool", detail: 4 },
    { kind: "note", model: { text: "Think again" } }, { kind: "model" }, { kind: "tool", detail: 3 },
    { kind: "model" }, { kind: "detail", detail: 5 }
  ] };
  prompt.flow = flow.summary(prompt);
  const original = JSON.stringify(prompt), host = flowHost(), selected = [];
  const dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {}, details: (...args) => selected.push(args) });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const group = cards.find(card => card.children[0]?.textContent === "Edit group · Sol");
  const tools = cards.filter(card => card.className.includes("flow-operation"));
  assert.ok(group);
  assert.equal(group.children[1].textContent, "3 tool calls");
  assert.match(group.children.find(child => child.className === "flow-usage").textContent, /Cost \$0\.003 \(partial\)/);
  assert.deepEqual(tools.slice(0, 3).map(card => card.style.left), [group.style.left, group.style.left, group.style.left]);
  assert.deepEqual(tools.map(card => card.children[0].textContent), ["1. Edit · a.js", "2. Edit · b.js", "3. Edit · c.js", "4. Read · r.js", "5. Edit · d.js"]);
  assert.notEqual(tools[3].style.left, group.style.left);
  assert.notEqual(tools[4].style.left, group.style.left);
  const dialog = host.elements.find(node => node.tagName === "DIALOG");
  dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; };
  group.onclick();
  assert.deepEqual(selected[0][1].detailIndices, [0, 1, 2]);
  assert.deepEqual(selected[0][1].editRounds.map(round => [round.round, round.metadata.id]), [[1, "one"], [2, "two"], [3, "three"]]);
  assert.equal(JSON.stringify(prompt), original);
  dispose();
});

test("Step does not group Edit rounds across an interjection or a mixed tool round", () => {
  const prompt = { text: "Fix", model: "Sol", details: [
    ...["a", "b", "c", "d"].map(id => ({ type: "tool", name: "Edit", tool_id: id })),
    { type: "tool", name: "Read", tool_id: "r" }
  ], events: [
    { kind: "model" }, { kind: "tool", detail: 0 },
    { kind: "user_interjection", text: "Wait" },
    { kind: "model" }, { kind: "tool", detail: 1 }, { kind: "tool", detail: 4 },
    { kind: "model" }, { kind: "tool", detail: 2 },
    { kind: "model" }, { kind: "tool", detail: 3 }
  ] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const tools = cards.filter(card => card.className.includes("flow-operation"));
  const group = cards.find(card => card.children[0]?.textContent === "Edit group · Sol");
  assert.ok(group);
  assert.notEqual(tools[0].style.left, tools[1].style.left);
  assert.notEqual(tools[1].style.left, group.style.left);
  assert.equal(tools[2].style.left, tools[1].style.left);
  assert.equal(tools[3].style.left, group.style.left);
  assert.equal(tools[4].style.left, group.style.left);
  dispose();
});

test("Step keeps model rounds without new Thinking separate from an earlier Thinking", () => {
  for (const noteBeforeMetadata of [true, false]) {
    const note = { kind: "note", model: { text: "First round reasoning" } };
    const model = { kind: "model" };
    const prompt = { text: "Fix", model: "Sol", details: [
      ...["a", "b", "c", "d", "e"].map(id => ({ type: "tool", name: "Read", tool_id: id, input: { file_path: id + ".js" } }))
    ], events: [
      ...(noteBeforeMetadata ? [note, model] : [model, note]),
      { kind: "tool", detail: 0 }, { kind: "tool", detail: 1 },
      { kind: "model" }, { kind: "tool", detail: 2 }, { kind: "tool", detail: 3 },
      { kind: "model" }, { kind: "tool", detail: 4 }
    ] };
    prompt.flow = flow.summary(prompt);
    const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
    const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
    const rounds = cards.filter(node => /^Round \d+:/.test(node.children[0].textContent));
    const tools = cards.filter(node => node.className.includes("flow-operation"));
    assert.deepEqual(rounds.map(card => card.children[0].textContent), ["Round 1: Sol", "Round 2: Sol", "Round 3: Sol"]);
    assert.equal(new Set(rounds.map(card => card.style.left)).size, 3);
    assert.deepEqual(tools.map(card => card.style.left), [
      rounds[0].style.left, rounds[0].style.left, rounds[1].style.left, rounds[1].style.left, rounds[2].style.left
    ]);
    assert.deepEqual(tools.map(card => card.style.top), ["151px", "250px", "151px", "250px", "151px"]);
    dispose();
  }
});

test("Step keeps Thinking notes in separate rounds when tool calls occur between them", () => {
  const prompt = { text: "Fix", model: "Sol", details: [
    { type: "tool", name: "Read", tool_id: "a", input: { file_path: "a.js" } },
    { type: "tool", name: "Read", tool_id: "b", input: { file_path: "b.js" } }
  ], events: [
    { kind: "note", model: { text: "First round thinking" } }, { kind: "tool", detail: 0 },
    { kind: "note", model: { text: "Second round thinking" } }, { kind: "tool", detail: 1 },
    { kind: "model" }
  ] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const rounds = cards.filter(node => /^Round \d+:/.test(node.children[0].textContent));
  const tools = cards.filter(node => node.className.includes("flow-operation"));
  assert.deepEqual(rounds.map(card => card.children[0].textContent), ["Round 1: Sol", "Round 2: Sol", "Round 3: Sol"]);
  assert.ok(rounds[0].children.some(child => child.textContent === "First round thinking"));
  assert.ok(rounds[1].children.some(child => child.textContent === "Second round thinking"));
  assert.notEqual(rounds[0].style.left, rounds[1].style.left);
  assert.deepEqual(tools.map(card => card.style.left), [rounds[0].style.left, rounds[1].style.left]);
  dispose();
});

test("Step groups tools before the first Thinking in an inferred initial round", () => {
  const prompt = { text: "Fix", model: "Sol", details: [
    ...["a", "b", "c"].map(id => ({ type: "tool", name: "Read", tool_id: id, input: { file_path: id + ".js" } }))
  ], events: [
    { kind: "request" }, { kind: "tool", detail: 0 }, { kind: "tool", detail: 1 },
    { kind: "note", model: { text: "Filtering parsed log output" } }, { kind: "tool", detail: 2 },
    { kind: "note", model: { text: "Final thought" } }, { kind: "model" }
  ] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
  const rounds = cards.filter(node => /^Round \d+:/.test(node.children[0].textContent));
  const tools = cards.filter(node => node.className.includes("flow-operation"));
  assert.deepEqual(rounds.map(card => card.children[0].textContent), ["Round 1: Sol", "Round 2: Sol", "Round 3: Sol"]);
  assert.equal(tools.length, 3, "each recorded call appears once");
  assert.deepEqual(tools.map(card => card.style.left), [rounds[0].style.left, rounds[0].style.left, rounds[1].style.left]);
  assert.ok(Number(tools[0].style.top.replace("px", "")) > Number(rounds[0].style.top.replace("px", "")));
  dispose();
});

test("Codex Step keeps tool sections and the Edit group in live and saved logs", () => {
  const details = ["Read", "Grep", "Edit", "VERTEX Edit retry", "Read", "Edit", "Verification"].map((name, index) =>
    ({ type: "tool", name, tool_id: String(index) }));
  const tools = details.map((_, detail) => ({ kind: "tool", detail }));
  const events = [{ kind: "request" }, ...tools.slice(0, 5),
    { kind: "note", model: { text: "Revise the change" } }, ...tools.slice(5)];
  const state = {}, snapshots = [];
  for (const [open, recorded] of [[true, events.slice(0, 3)], [true, events], [false, [...events, { kind: "model", model: { usageScope: "cli_turn" } }]]]) {
    const prompt = { key: "codex-turn", provider: "codex", model: "Luna", text: "Fix", details, events: recorded, open };
    const host = flowHost(), selected = [];
    const dispose = flow.mount(host.root, { prompts: [prompt] }, { state, followRight: open, details: (...args) => selected.push(args) });
    const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
    const operations = cards.filter(node => node.className.includes("flow-operation"));
    const editGroups = cards.filter(node => node.children[0]?.textContent === "Edit group · Luna");
    const toolGroup = cards.find(node => node.children[0]?.textContent === "Tool group · Luna");
    assert.ok(toolGroup, "the initial inferred tool group has a descriptive header");

    assert.equal(operations[0].style.left, operations[1].style.left);
    if (recorded.length > 3) {
      assert.equal(editGroups.length, 2);
      assert.deepEqual(operations.slice(2, 4).map(node => node.style.left), [editGroups[0].style.left, editGroups[0].style.left]);
      assert.notEqual(operations[4].style.left, editGroups[0].style.left);
      assert.equal(operations[5].style.left, editGroups[1].style.left);
      const dialog = host.elements.find(node => node.tagName === "DIALOG");
      dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; };
      editGroups[0].onclick();
      assert.deepEqual(selected[0][1].detailIndices, [2, 3]);
    }
    snapshots.push(operations.map(node => node.style.left));
    dispose();
  }
  assert.deepEqual(snapshots[0], snapshots[1].slice(0, 2));
  assert.deepEqual(snapshots[1], snapshots[2]);
});

test("each report run groups its own calls under a card that opens its recording", () => {
  const call = (name, tool_id, input, recording) => ({ type: "tool", name, tool_id, text: name + "\n" + JSON.stringify(input), ...(recording ? { recording } : {}) });
  const first = { kind: "sap", id: "aaaaaaaa-1111" }, second = { kind: "transpiler", id: "bbbbbbbb-2222" };
  const details = [call("read_sap_object", "0", { object_name: "ZDEMO" }), call("sap_run_report", "1", { program: "ZDEMO", selection: { P_ONE: "X" } }, first),
    call("smd_history", "2", { run_id: "aaaaaaaa" }), call("run_abap_transpiler", "3", { object_name: "ZDEMO", selection: { P_N: 5 } }, second),
    call("read_abap_transpiler_history", "4", { run_id: second.id }), call("read_sap_object", "5", { object_name: "ZDEMO" }),
    { type: "tool result", tool_id: "1", text: JSON.stringify({ recorded_steps: 12 }) }];
  const tools = details.slice(0, 6).map((_, detail) => ({ kind: "tool", detail }));
  const layouts = {
    codex: [{ kind: "request" }, ...tools],
    "anthropic-api": [{ kind: "request" }, { kind: "model" }, ...tools],
    "claude-subscription": [{ kind: "request" }, ...tools, { kind: "model" }]
  };
  for (const [provider, events] of Object.entries(layouts)) {
    const prompt = { key: "q", provider, model: "Model", text: "Compare", details, events }, opened = [];
    prompt.flow = flow.summary(prompt);
    const host = flowHost(), state = {};
    const dispose = flow.mount(host.root, { prompts: [prompt] }, { state, details() {}, openRecording: recording => opened.push(recording) });
    const cards = host.elements.filter(node => node.className?.includes("flow-step-node"));
    const operations = cards.filter(node => node.className.includes("flow-operation")).sort((a, b) => parseInt(a.children[0].textContent) - parseInt(b.children[0].textContent));
    const left = operations.map(node => node.style.left);
    const one = cards.find(node => node.children[0]?.textContent === "ZDEMO · P_ONE"), other = cards.find(node => node.children[0]?.textContent === "ZDEMO · P_N=5");
    assert.equal(one.children[1].textContent, "aaaaaaaa · 12 steps", provider);
    assert.deepEqual([left[1], left[2]], [one.style.left, one.style.left], provider);
    assert.deepEqual([left[3], left[4]], [other.style.left, other.style.left], provider);
    assert.ok(![one.style.left, other.style.left].includes(left[0]) && ![one.style.left, other.style.left].includes(left[5]), provider + ": other calls stay outside");
    one.onclick(); other.onclick();
    assert.deepEqual(opened, [first, second]);
    dispose();

    const timeline = flowHost();
    flow.mount(timeline.root, { prompts: [prompt] }, { state: { view: "steps" }, details() {}, openRecording() {} })();
    const frames = timeline.elements.filter(node => node.className === "flow-thinking-group");
    const titles = frames.map(frame => frame.children[0]?.className === "flow-thinking-heading" ? frame.children[0].textContent : "");
    assert.deepEqual(titles.filter(title => title.startsWith("ZDEMO")), ["ZDEMO · P_ONE", "ZDEMO · P_N=5"], provider);
  }
});

test("tool numbering restarts per request and ignores non-tool events", () => {
  const makePrompt = text => ({ text, details: [
    { type: "tool", name: "Read", tool_id: "r" }, { type: "tool result", tool_id: "r", text: "ok" },
    { type: "answer", text: "done" }, { type: "tool", name: "Bash", tool_id: "b" }
  ], events: [{ kind: "request" }, { kind: "model" }, { kind: "tool", detail: 0 },
    { kind: "tool_result", detail: 1 }, { kind: "note", model: { text: "Thinking" } },
    { kind: "detail", detail: 2 }, { kind: "model" }, { kind: "tool", detail: 3 }] });
  for (const prompt of [makePrompt("first"), makePrompt("second")]) {
    const cards = flow.chronologicalStages({ ...prompt, flow: flow.summary(prompt) });
    assert.deepEqual(cards.filter(card => card.kind === "tool").map(card => card.toolNumber), [1, 2]);
    assert.ok(cards.filter(card => card.kind !== "tool").every(card => card.toolNumber === undefined));
  }
});

test("tool cards prefer paired results to requests, including Bash output and unsuccessful edits", () => {
  const details = [
    { type: "tool", name: "Bash", tool_id: "b", input: { command: "secret-command", description: "Run checks" } },
    { type: "tool result", tool_id: "b", text: JSON.stringify({ purpose: "command", code: 0, stdout: "tests 50\nfail 2", stderr: "", output_truncated: true }) },
    { type: "tool", name: "Bash", tool_id: "f", input: { command: "bad" } },
    { type: "tool result", tool_id: "f", text: JSON.stringify({ code: 2, stdout: "partial output", stderr: "permission denied" }), failed: true },
    { type: "tool", name: "Grep", tool_id: "g", input: { pattern: "request-pattern" } },
    { type: "tool result", tool_id: "g", text: "matched result" },
    { type: "tool", name: "Edit", tool_id: "e", input: { old_string: "old", new_string: "new" } },
    { type: "tool result", tool_id: "e", text: "Edit rejected", failed: true },
    { type: "tool", name: "Read", tool_id: "pending", input: { file_path: "pending.js" } },
    { type: "tool", name: "Read", tool_id: "empty" },
    { type: "tool result", tool_id: "empty", text: "" }
  ];
  const prompt = { text: "Fix", details, events: details.map((detail, index) => ({ kind: detail.type === "tool" ? "tool" : "tool_result", detail: index })) };
  prompt.flow = flow.summary(prompt);
  const cards = prompt.flow.eventItems.filter(item => item.kind === "tool");
  assert.equal(cards[0].operationPreview, "Result: Exit code: 0 · Output truncated · tests 50 fail 2");
  assert.equal(cards[1].operationPreview, "Result: Exit code: 2 · permission denied");
  assert.equal(cards[2].operationPreview, "Result: matched result");
  assert.equal(cards[3].operationPreview, "Result: Edit rejected");
  assert.equal(cards[3].operationDiff, undefined);
  assert.equal(cards[4].operationPreview, "Result not recorded");
  assert.equal(cards[5].operationPreview, "Result recorded (empty)");
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: {} });
  const bash = host.elements.find(node => node.className?.includes("flow-operation") && node.children.some(child => /Exit code: 0/.test(child.textContent || "")));
  assert.ok(bash);
  // The command itself is shown, then what came of it; its description would say the same again.
  assert.match(bash.children.map(child => child.textContent).join(" "), /Command: \$ secret-command .*Result: Exit code: 0/);
  assert.doesNotMatch(bash.children.map(child => child.textContent).join(" "), /Run checks/);
  dispose();
});

test("CLI usage cards show recorded aggregate and model values while empty details stay compact", () => {
  const rows = [
    { type: "user", message: { content: "Fix" } },
    { type: "vertex_provider_response", provider: "codemie", scope: "cli_run", response: {
      total_cost_usd: 0.25, usage: { input_tokens: 100, output_tokens: 0 },
      modelUsage: { "model-a": { inputTokens: 100, outputTokens: 0, cacheReadInputTokens: 25, costUSD: 0.25 } }
    } },
    { type: "vertex_provider_response", provider: "codemie", scope: "cli_run", response: {} }
  ];
  const parsed = logs.parseSession(rows.map(row => JSON.stringify({ timestamp: "2026-11-23T00:00:00Z", ...row })).join("\n"), "codemie_test.jsonl");
  const prompt = parsed.prompts[0]; prompt.flow = flow.summary(prompt);
  const previews = prompt.flow.eventItems.filter(item => item.usagePreview);
  assert.equal(previews.length, 1);
  assert.deepEqual(previews[0].usagePreview, ["Estimated run cost · $0.25", "Run tokens · 100 input · 0 output", "Run model · model-a", "model-a · 25 cache read"]);
  const host = flowHost(), dispose = flow.mount(host.root, parsed, { state: {} });
  const cards = host.elements.filter(node => node.className?.includes("flow-step-node") && node.className.includes("detail"));
  assert.equal(cards[0].style.height, "98px");
  assert.ok(cards[0].children.some(node => /Estimated run cost/.test(node.textContent || "")));
  assert.equal(cards[1].style.height, "75px");
  dispose();
  assert.deepEqual(flow.providerUsage({ type: "Provider usage (cli_run)", text: "not JSON" }), []);
  assert.deepEqual(flow.providerUsage({ type: "Provider usage (cli_run)", text: JSON.stringify({ provider: "claude", response: { total_cost_usd: 0 } }) }), ["Provider-reported run cost · $0"]);
});

test("CLI usage suppresses only identical single-model fields", () => {
  const detail = response => ({ type: "Provider usage (cli_run)", text: JSON.stringify({ provider: "codemie", response }) });
  const one = { total_cost_usd: 0.1, usage: { input_tokens: 1093, output_tokens: 831 },
    modelUsage: { terra: { inputTokens: 1093, outputTokens: 831, costUSD: 0.1 } } };
  assert.deepEqual(flow.providerUsage(detail(one)), ["Estimated run cost · $0.1", "Run tokens · " + (1093).toLocaleString() + " input · 831 output", "Run model · terra"]);
  one.modelUsage.terra.outputTokens = 832;
  one.modelUsage.terra.costUSD = 0.2;
  assert.deepEqual(flow.providerUsage(detail(one)).slice(-1), ["terra · 832 output · estimated $0.2"]);
  one.modelUsage.other = { inputTokens: 5, costUSD: 0.1 };
  const multiple = flow.providerUsage(detail(one));
  assert.ok(multiple.some(line => line.startsWith("terra ·")));
  assert.ok(multiple.some(line => line.startsWith("other ·")));
  assert.ok(!multiple.some(line => line.startsWith("Run model ·")));
  const modelOnly = flow.providerUsage(detail({ modelUsage: { terra: { inputTokens: 4, costUSD: 0 } } }));
  assert.deepEqual(modelOnly, ["Run model · terra", "terra · 4 input · estimated $0"]);
});

test("live Flow shows newly recorded tool batches immediately", () => {
  const state = {}, prompt = { key: "live", text: "Fix", flow: { eventItems: [{ kind: "model", title: "Thinking", time: 1 }] } };
  const first = flowHost(), stop = flow.mount(first.root, { prompts: [prompt] }, { state, followRight: true });
  stop();
  prompt.flow.eventItems.push(...["a", "b", "c"].map((title, i) => ({ kind: "tool", title, time: i + 2 })));
  const host = flowHost(), close = flow.mount(host.root, { prompts: [prompt] }, { state, followRight: true });
  const lane = host.elements.filter(node => node.className?.includes("flow-step-lane")).pop();
  assert.equal(lane.children.filter(node => node.className?.includes("flow-operation")).length, 3);
  close();
});

test("screenshot recognition previews unwrap structured answers without altering plain text", () => {
  for (const text of [JSON.stringify({ answer: "A visible dialog", navigation: null, build_command: "" }), "A visible dialog"]) {
    const prompt = { operation: "Screenshot recognition", details: [{ type: "answer", text }], events: [{ kind: "model" }, { kind: "detail", detail: 0 }] };
    const index = flow.summary(prompt);
    assert.equal(index.answerPreview, "A visible dialog");
    assert.equal(index.eventItems.find(item => item.kind === "model").preview, "A visible dialog");
    assert.equal(index.eventItems.find(item => item.title === "Response").preview, "A visible dialog");
  }
});

test("absent stages are omitted, not drawn as successful or empty steps", () => {
  assert.deepEqual(flow.stages({text:"Hello",details:[],timeline:[]}).map(s=>s.kind),["prompt"]);
  assert.deepEqual(flow.stages({text:"Hello",details:[{type:"answer",text:"Hi"}],timeline:[]}).map(s=>s.kind),["prompt","answer"]);
});

test("routing reduction shows included content and hides excluded blocks", () => {
  const prompt={text:"Explain",details:[{type:"Topic routing (Jev)",routing:{contextReduction:{beforeCharacters:1200,afterCharacters:400,
    estimatedSavedTokens:200,method:"characters/4",blocks:[{index:0,role:"user",sourcePromptNumber:1,topicId:"topic_0001",topic:"Current task",included:true,estimatedTokens:50,preview:"Explain"},{index:1,role:"user",sourcePromptNumber:2,topicId:"topic_0002",topic:"Old build task",included:false,estimatedTokens:200,preview:"Build"}]}},text:"private routing state"}],timeline:[]};
  const index=flow.summary(prompt),steps=flow.contextStages({...prompt,flow:index},3);
  assert.equal(index.contextReduction.estimatedSavedTokens,200);
  assert.match(steps[0].label,/102 \/ 302 tokens/);
  assert.match(steps[0].label,/200 saved/);
  assert.deepEqual(steps.map(step=>step.kind),["prompt","section","included","included"]);
  assert.match(steps[2].title,/^1\. Prompt 3 · Included/);
  assert.doesNotMatch(JSON.stringify(steps),/Old build task|From prompt 2/);
  assert.equal(steps[1].title,"Included · 2 blocks");
  assert.equal(flow.stages({...prompt,flow:index}).some(step=>step.kind==="excluded"),false);
  assert.doesNotMatch(JSON.stringify(index),/private routing state/);
});

test("first request shows its question as fully included context", () => {
  const stages=flow.contextStages({text:"First question",flow:{contextReduction:{beforeCharacters:2,afterCharacters:2,
    currentPromptCharacters:14,estimatedSavedTokens:0,blocks:[]}}});
  assert.deepEqual(stages.map(stage=>stage.kind),["prompt","section","included"]);
  assert.match(stages[0].label,/100% included/);
  assert.match(stages[0].label,/0 saved/);
  assert.match(stages[2].label,/First question/);
});

test("Context totals measure cumulative savings across covered requests", () => {
  const groups=[
    {prompt:{text:"1234",flow:{contextReduction:{beforeCharacters:396,afterCharacters:196}}}},
    {prompt:{text:"1234",flow:{contextReduction:{beforeCharacters:196,afterCharacters:96,reconstructed:true}}}},
    {prompt:{text:"No context record"}}
  ];
  assert.deepEqual(flow.contextStats(groups),{before:150,after:75,saved:75,percent:50,duplicateSaved:0,topicSaved:50,skillSaved:0,
    unattributedSaved:25,covered:2,total:3,reconstructed:1});
});

test("Context totals split topic and duplicate savings when the routing stages are recorded",()=>{
  const groups=[{prompt:{text:"1234",flow:{contextReduction:{beforeCharacters:396,topicAfterCharacters:196,afterCharacters:96}}}}];
  assert.deepEqual(flow.contextStats(groups),{before:100,after:25,saved:75,percent:75,duplicateSaved:25,topicSaved:50,skillSaved:0,
    unattributedSaved:0,covered:1,total:1,reconstructed:0});
});

test("Context totals attribute relevance exclusions without calling them topic selection",()=>{
  const groups=[{prompt:{text:"1234",flow:{contextReduction:{beforeCharacters:396,afterCharacters:196,
    blocks:[{reason:"relevance",estimatedTokens:20}]}}}}];
  const totals=flow.contextStats(groups);assert.equal(totals.duplicateSaved,20);assert.equal(totals.topicSaved,30);
});

test("prompt lane keeps executor usage separate from linked Jev usage",()=>{
  const usage=flow.groupUsage({prompt:{usage:{input:36269,cacheRead:223872,output:620}},
    children:[{costKind:"jev",usage:{input:461,output:22,cost:0.000019362,costEstimated:1}}]});
  assert.equal(usage.input,36269);
  assert.equal(usage.cacheRead,223872);
  assert.equal(usage.output,620);
  assert.equal(usage.costMissing,true);
  const lines=flow.usageLines(usage);
  assert.match(lines[0],/260\D141 in \(36\D269 new, 223\D872 cache read\) · 620 out/);
  assert.equal(lines[1],"Cost not reported");
  assert.match(flow.usageLines({input:10,cacheRead:20,cacheWrite:5,output:1})[0],/35 in \(10 new, 20 cache read, 5 cache write\) · 1 out/);
  const jev=flow.groupUsage({prompt:{usage:{input:36269}},children:[{costKind:"jev",usage:{input:461,output:22,cost:0.000019362,costEstimated:1}}]},"jev");
  assert.equal(jev.input,461);assert.equal(jev.output,22);assert.equal(jev.cost,0.000019362);
  assert.equal(flow.usageLines(flow.groupUsage({prompt:{usage:{input:10}}}))[1],"Cost not reported");
});

test("skill search and topic choice have distinct flow titles",()=>{
 const prompt={time:1,details:[{type:"Skill search",routing:{status:"skill",skill:"build-vertex-vsix"}}],events:[{kind:"detail",detail:0,time:2}]};
 const stages=flow.chronologicalStages(prompt,[{operation:"Topic routing with Jev",time:2}]);
 assert.equal(stages.find(stage=>stage.kind==="jev"&&stage.prompt).title,"Choose topic · Jev");
 assert.equal(stages.find(stage=>stage.title==="Skill search").label,"Matched build-vertex-vsix · previous messages excluded");
});

test("step timing separates tool intervals without double-counting overlap",()=>{
  const prompt={time:1000,end:11000,details:[{tool_id:"a"},{tool_id:"b"},{tool_id:"a"},{tool_id:"b"}],
    events:[{kind:"tool",detail:0,time:2000},{kind:"tool",detail:1,time:4000},
      {kind:"tool_result",detail:2,time:6000},{kind:"tool_result",detail:3,time:7000}]};
  assert.deepEqual(flow.timeBreakdown(prompt),{totalMs:10000,toolMs:5000,modelHostMs:5000,incompleteTools:false});
});

test("matched skill excludes every prior prompt and attributes savings to skill",()=>{
  const prompt={text:"Rebuild",flow:{contextReduction:{skill:"build-vertex-vsix",beforeCharacters:400,topicAfterCharacters:400,afterCharacters:0,skillCharacters:40,
    currentPromptCharacters:7,estimatedSavedTokens:100,blocks:[]}}};
  const stages=flow.contextStages(prompt,2);
  assert.equal(stages.length,1);
  assert.match(stages[0].title,/Skill matched · build-vertex-vsix/);
  assert.equal(stages[0].label,"100% of previous conversation excluded");
  const totals=flow.contextStats([{prompt}]);
  assert.equal(totals.skillSaved,100);
  assert.equal(totals.duplicateSaved,0);
  assert.equal(totals.topicSaved,0);
});

test("Context omits a removed repetition from its visible blocks",()=>{
  const prompt={text:"Rebuild",flow:{contextReduction:{beforeCharacters:100,afterCharacters:20,estimatedSavedTokens:20,
    blocks:[{index:0,role:"user",sourcePromptNumber:2,included:false,reason:"duplicate",preferredPromptNumber:4,estimatedTokens:20,preview:"Build again"}]}}};
  const stages=flow.contextStages(prompt,5);
  assert.deepEqual(stages.map(stage=>stage.kind),["prompt","section","included"]);
  assert.doesNotMatch(JSON.stringify(stages),/Build again|Represented by prompt 4/);
});

test("Flow numbers only tool calls in the chronology, including around linked Jev and paired results", () => {
  const prompt={key:"chat:0",text:"Fix",time:10,contextSize:{estimatedTokens:120},details:[{type:"tool",name:"Read",tool_id:"x",input:{file_path:"main.js"}},
    {type:"tool result",tool_id:"x",text:"result"},{type:"answer",text:"Done"}],
    events:[{kind:"request",details:[],time:11},{kind:"tool",detail:0,time:12},{kind:"tool_result",detail:1,time:13},{kind:"detail",detail:2,time:15}]};
  const child={operation:"Change verification with Jev",time:14,flow:{jevOutcome:"Passed"}};
  const steps=flow.chronologicalStages({...prompt,flow:flow.summary(prompt)},[child]);
  assert.deepEqual(steps.map(step=>step.toolNumber),[undefined,undefined,1,undefined,undefined]);
  assert.deepEqual(steps.map(step=>step.title),["User question","Model unknown request with system prompt and tools","Read","Change verification with Jev","Response"]);
  assert.match(steps[1].label,/120 context tokens/);
  assert.equal(steps[2].detailIndex,0);
});

test("older routing indices reconstruct context only when saved history matches", () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"vertex-flow-history-"));
  try {
    const log=require("../session-log").create(root,"test","older",{questions:true,answers:true});
    log.user("First question");log.assistant({model:"m",usage:{},text:"First answer"});
    log.user("Second question");log.routing({status:"routed",beforeMessages:2,keptIndices:[0],topic:{id:"topic_0001",label:"First",scope:"test"}});
    const prompt=logs.readSessions(root).sessions[0].prompts[1],index=flow.summary(prompt);
    assert.equal(index.contextReduction.reconstructed,true);
    const steps=flow.contextStages({...prompt,flow:index},2);
    assert.deepEqual(steps.map(item=>item.kind),["prompt","section","included","included"]);
    assert.match(steps[3].title,/From prompt 1/);
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});

test("graph index preserves verification retries, Jev and review without bodies", () => {
  const prompt={key:"s:0",text:"Change",details:[
    {type:"Topic routing (Jev)",text:"sensitive routing state"},
    {type:"tool",name:"Read",tool_id:"r",text:"secret file body"},
    {type:"tool",name:"Verification",tool_id:"v1"},
    {type:"tool result",tool_id:"v1",text:"VERTEX automatic checks: FAILED",failed:true},
    {type:"tool",name:"Verification",tool_id:"v2"},
    {type:"tool result",tool_id:"v2",text:"VERTEX automatic checks: PASSED"},
    {type:"answer",text:"The answer. "+"large answer body ".repeat(100)},{type:"tool",name:"Review",tool_id:"review"}
  ],timeline:[{kind:"model",usageScope:"cli_turn"}],events:[{kind:"detail",detail:0,time:2},{kind:"tool",detail:1,time:3},
    {kind:"tool",detail:2,time:4},{kind:"tool_result",detail:3,time:5},{kind:"tool",detail:4,time:6},{kind:"tool_result",detail:5,time:7},
    {kind:"detail",detail:6,time:8},{kind:"tool",detail:7,time:9}]};
  const report=logs.listReport({sessions:[{prompts:[prompt]}]}),index=report.sessions[0].prompts[0];
  assert.equal(index.details,undefined);assert.equal(index.timeline,undefined);
  assert.deepEqual(index.flow.checks.map(c=>c.state),["failed","passed"]);
  assert.equal(index.flow.tools,1);assert.equal(index.flow.cliTurns,1);
  assert.doesNotMatch(JSON.stringify(index.flow),/sensitive|secret/);
  const answer=index.flow.eventItems.find(item=>item.title==="Response");assert.match(answer.preview,/^The answer\./);assert.equal(answer.preview.length,180,"an answer is shown by its beginning only");
  const steps=flow.chronologicalStages(index);
  assert.equal(steps.length,7);
  assert.deepEqual(steps.filter(s=>s.title.startsWith("Verification")).map(s=>s.state),["failed","passed"]);
  assert.equal(steps.at(-1).title,"Review");
});

test("operation groups carry a bounded first-line note preview and portable file names", () => {
  const prompt = { details: [{ type: "tool", name: "Read", input: { file_path: "C:\\src\\main.js", description: "Inspect source" } },
    { type: "tool", name: "Edit", input: { path: "src/view.js" } }], events: [
    { kind: "note", model: { text: "\nInspect the source\nFull explanation" } }, { kind: "tool", detail: 0 },
    { kind: "note", model: { text: "Update the view" } }, { kind: "tool", detail: 1 }] };
  const items = flow.summary(prompt).eventItems;
  assert.deepEqual(items.map(item => item.kind), ["note", "tool", "note", "tool"]);
  assert.deepEqual(items.filter(item => item.kind === "tool").map(item => item.notePreview), ["Inspect the source", "Update the view"]);
  assert.deepEqual(items.filter(item => item.kind === "tool").map(item => item.noteEventIndex), [0, 2]);
  assert.deepEqual(items.filter(item => item.kind === "tool").map(item => item.fileName), ["main.js", "view.js"]);
  const stages = flow.chronologicalStages({ ...prompt, flow: flow.summary(prompt) });
  assert.deepEqual(stages.filter(item => item.kind === "note" || item.kind === "tool").map(item => item.kind), ["note", "tool", "note", "tool"]);
  assert.equal(items[0].preview, "Inspect the source Full explanation");
  assert.doesNotMatch(JSON.stringify(items.filter(item => item.kind === "tool")), /Full explanation/);
});

test("missing check outcomes remain unknown and tool failures remain failed", () => {
  assert.equal(flow.summary({details:[{type:"tool",name:"Verification",tool_id:"u"},{type:"tool result",tool_id:"u",failed:true,text:"VERTEX automatic checks: UNVERIFIED"}]}).checks[0].state,"unverified");
  assert.equal(flow.summary({details:[{type:"tool",name:"Verification",tool_id:"x"}]}).checks[0].state,"unknown");
  const parsed=logs.parseSession([
    {type:"user",message:{content:"Fix"}},
    {type:"assistant",message:{content:[{type:"tool_use",id:"c",name:"Verification",input:{}}]}},
    {type:"user",message:{content:[{type:"tool_result",tool_use_id:"c",is_error:true,content:"failed to start"}]}}
  ].map(r=>JSON.stringify({timestamp:"2026-11-15T01:00:00Z",...r})).join("\n"),"codex_test.jsonl");
  assert.equal(flow.summary(parsed.prompts[0]).checks[0].state,"failed");
});

test("A step's window names the file in its title and shows the request separately", () => {
  const prompt = { text: "not found", details: [{ type: "tool", name: "Edit", input: { file_path: "/work/vscode/sap-code.js" } }],
    events: [{ kind: "tool", detail: 0 }] };
  prompt.flow = flow.summary(prompt);
  const host = flowHost(), dispose = flow.mount(host.root, { prompts: [prompt] }, { state: { view: "step" }, details() {} });
  const dialog = host.elements.find(node => node.tagName === "DIALOG"); dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; };
  host.elements.find(node => node.className?.includes("flow-node") && /sap-code\.js/.test(node.children.map(child => child.textContent).join(" ") + node.title)).onclick();
  const head = host.elements.find(node => node.className === "flow-dialog-head");
  assert.equal(head.children[0].textContent, "Edit · sap-code.js");
  assert.equal(host.elements.find(node => node.className === "flow-dialog-prompt").textContent, "Prompt: not found");
  dispose();
});
