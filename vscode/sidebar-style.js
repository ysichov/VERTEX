"use strict";

function css(LOGO) { return `
html, body { height: 100%; margin: 0; }
/* Native checkboxes follow the theme: a dark scheme in dark and high-contrast themes, the focus colour when ticked (as in SAP Systems). */
body.vscode-dark, body.vscode-high-contrast { color-scheme: dark; }
input[type=checkbox] { accent-color: var(--vscode-focusBorder); }
body { background:var(--vscode-editor-background); box-sizing: border-box; display: flex; flex-direction: column; padding: 16px 16px 8px; color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
h2 { font-size: 12px; text-transform: uppercase; margin: 8px 0 12px; }
p { line-height: 1.5; color: var(--vscode-descriptionForeground); }
#system { overflow-wrap: anywhere; margin-bottom: 16px; }
#messages { flex: 1 1 auto; min-height: 80px; overflow-y: auto; white-space: pre-wrap; }
/* Reuse the review view's offscreen containment: old answers need no layout on every resize. */
#messages > .vertex, #messages > .you { content-visibility: auto; contain-intrinsic-size: auto 180px; }
/* The question box and VERTEX DevTools stay at the bottom; the answers scroll. */
.dock { flex: none; }
/* The attached review context: a quiet tag above the input, its name cut with an ellipsis, × to drop it. */
#review-chip { display: flex; align-items: center; gap: 6px; box-sizing: border-box; max-width: 100%; width: fit-content; margin-bottom: 6px;
  padding: 2px 2px 2px 8px; border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent)); border-left: 3px solid var(--vscode-focusBorder);
  border-radius: 4px; background: var(--vscode-editorWidget-background, var(--vscode-input-background)); color: var(--vscode-foreground); font-size: 12px; }
#review-chip[hidden] { display: none; }
#review-result-preview{max-height:220px;overflow:auto;margin:4px 0 8px;padding:6px 8px;border:1px solid var(--vscode-panel-border);background:var(--vscode-editorWidget-background)}
#review-result-preview[hidden]{display:none!important}
#review-result-preview>summary{cursor:pointer}
/* Pasted screenshots: the review chip's tag, one per image, a thumbnail and × to drop it. */
#image-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
#image-chips[hidden] { display: none; }
.image-chip { display: flex; align-items: center; gap: 4px; padding: 2px; border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent));
  border-left: 3px solid var(--vscode-focusBorder); border-radius: 4px; background: var(--vscode-editorWidget-background, var(--vscode-input-background)); }
.image-chip img { display: block; height: 48px; max-width: 96px; object-fit: cover; border-radius: 2px; }
#chat .image-chip button { flex: none; width: auto; margin: 0; padding: 0 6px; line-height: 18px; border-radius: 3px; background: transparent; color: var(--vscode-foreground); opacity: .7; }
#chat .image-chip button:hover { opacity: 1; background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground)); box-shadow: none; }
#review-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#chat #review-chip button { flex: none; width: auto; margin: 0; padding: 0 6px; line-height: 18px; border-radius: 3px; background: transparent; color: var(--vscode-foreground); opacity: .7; }
#chat #review-chip button:hover { opacity: 1; background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground)); box-shadow: none; }
#messages .copy-answer { margin: -0.6em 0 1em; padding: 2px 8px; font-size: 11px; }
#messages .review-discuss { margin-left: 6px; }
#messages p.usage { font-size: 11px; opacity: .7; margin: -0.6em 0 1em; white-space: pre-line; }
#messages p.tool-status { font-size: 11px; opacity: .8; }
#messages p.you { color: var(--vscode-charts-blue); }
#messages .you .message-time { display: block; text-align: right; color: var(--vscode-descriptionForeground); font-size: .8em; white-space: nowrap; }
#messages .vertex { color: var(--vscode-charts-green); white-space: normal; line-height: 1.5; margin: 1em 0; }
/* Fixed logo slot: the existing VERTEX mark rotates slowly only while this request is active. */
#messages .vertex.task { position: relative; min-height:36px; padding-left: 42px; }
/* Active status and its 32px logo must be laid out before scrolling to the bottom. */
#messages > .vertex.task.working { content-visibility:visible; }
#messages .md-table { overflow-x: auto; margin: 6px 0; }
#messages .md-table table { border-collapse: collapse; font-size: inherit; }
#messages .md-table th, #messages .md-table td { border: 1px solid var(--vscode-panel-border); padding: 3px 8px; text-align: left; vertical-align: top; }
#messages .md-table th { background: var(--vscode-editorWidget-background,var(--vscode-sideBar-background)); font-weight: 600; }
#messages .vertex.task::before { content: ""; position: absolute; left: 0; top: 2px; width: 32px; height: 32px; background: url("${LOGO}") center/contain no-repeat; transform-origin: center; }
#messages .vertex.task:not(.working)::before { visibility: hidden; }
#messages .vertex.task.working::before { animation: vertex-task-turn 6s linear infinite; }
@keyframes vertex-task-turn { to { transform: rotate(360deg); } }
/* Without motion - vertex.animations off, or auto when Windows or VS Code ask for reduced motion - the turning logo
   and the waiting scenes are not shown at all: a still one says nothing. */
body.vscode-reduce-motion:not(.vertex-motion-on) #messages .vertex.task::before { display: none; }
body.vscode-reduce-motion:not(.vertex-motion-on) #messages .vertex.task { padding-left: 0; }
@media (prefers-reduced-motion: reduce) { body:not(.vertex-motion-on) #messages .vertex.task::before { display: none; } body:not(.vertex-motion-on) #messages .vertex.task { padding-left: 0; } }
body.vertex-motion-off #messages .vertex.task::before { display: none; }
body.vertex-motion-off #messages .vertex.task { padding-left: 0; }
body.vertex-motion-off *, body.vertex-motion-off *::before, body.vertex-motion-off *::after { animation: none !important; }
${require(require("path").join(__dirname,"task-visual")).css}
#messages .vertex.task[data-task-kind]::before{display:none}
#messages .vertex.task .task-scene{display:block;width:100%;margin-top:6px;cursor:pointer}
#messages .vertex.task:is([data-task-kind="thinking"],[data-task-kind="search"],[data-task-kind="tooling"]) .task-scene{position:absolute;left:0;top:0;width:36px;height:36px;margin:0}
#messages .vertex.task[data-task-kind="thinking"] .stream-part.thinking{position:relative;padding-left:42px}
#messages .vertex.task[data-task-kind="thinking"] .stream-part.thinking .task-scene{left:0;right:auto;top:auto;bottom:0}
#messages .vertex.task:is([data-task-kind="thinking"],[data-task-kind="search"],[data-task-kind="tooling"]) .task-timed{width:36px;height:36px}
#messages .vertex.task:is([data-task-kind="thinking"],[data-task-kind="search"],[data-task-kind="tooling"]) .task-timed>.vertex-task-visual{flex:none}
#messages .vertex.task .task-scene .task-timer{display:none}
#messages .request-timer{display:inline-flex;align-items:center;gap:8px;margin-top:6px;color:var(--vscode-foreground);font:600 12px/1 var(--vscode-editor-font-family,monospace);font-variant-numeric:tabular-nums;letter-spacing:.08em}
#messages .request-timer::before{content:"";flex:none;width:6px;height:6px;border:1px solid var(--vscode-focusBorder);transform:rotate(45deg);box-shadow:0 0 5px var(--vscode-focusBorder);animation:vertex-timer-signal 2s ease-in-out infinite}
@keyframes vertex-timer-signal{50%{opacity:.35;box-shadow:none}}
@media (prefers-reduced-motion:reduce){body:not(.vertex-motion-on) #messages .request-timer::before{animation:none}}
body.vscode-reduce-motion:not(.vertex-motion-on) #messages .request-timer::before{animation:none}
#vercel-row-break { display:none; }
body[data-provider="vercel-api"] #vercel-row-break, body[data-provider="opencode-api"] #vercel-row-break, body[data-provider="openrouter-api"] #vercel-row-break { display:block; flex-basis:100%; height:0; }
#subprovider-select[hidden] { display:none; }
/* No provider offered (none ticked in LLM Providers): there is nothing to choose, so the choice is not shown. */
body.no-providers #provider-select, body.no-providers #vercel-row-break, body.no-providers #subprovider-select, body.no-providers .model-picker, body.no-providers #effort-select, body.no-providers #model-status { display:none !important; }
/* Hide model controls while the catalog is pending or unavailable. Keep provider switching available. */
body.models-loading #vercel-row-break, body.models-loading #subprovider-select, body.models-loading .model-picker, body.models-loading #effort-select { display:none !important; }
body.no-choice #vercel-row-break, body.no-choice #subprovider-select, body.no-choice .model-picker, body.no-choice #effort-select { display:none !important; }
body.no-providers #context-smart-bar, body.no-providers #system-context, body.no-providers #jev-mode, body.no-choice #context-smart-bar, body.no-choice #system-context, body.no-choice #jev-mode, body.no-choice.single-provider #provider-select { display:none !important; }
body.model-list-pending #vercel-row-break, body.model-list-pending #subprovider-select, body.model-list-pending .model-picker, body.model-list-pending #effort-select { display:none !important; }
body[data-provider="vercel-api"] #subprovider-select, body[data-provider="opencode-api"] #subprovider-select, body[data-provider="openrouter-api"] #subprovider-select { flex:0 1 150px; max-width:45%; }
body[data-provider="vercel-api"] .model-picker, body[data-provider="opencode-api"] .model-picker, body[data-provider="openrouter-api"] .model-picker { flex:1 1 170px; }
.model-picker { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; }
.model-picker #model-select { flex: 1 1 auto; min-width: 0; }
.line #model-details-button[hidden], .line #mcp-settings[hidden], .line #mcp-servers[hidden] { display: none; }
.line #model-details-button, .line #mcp-settings, .line #mcp-servers { flex: none; margin: 0; padding: 3px 8px; }
#context-smart-bar { position:relative; isolation:isolate; overflow:hidden; min-width:175px; color:var(--vscode-foreground); background:var(--vscode-editorWidget-background); border:1px solid var(--vscode-panel-border); }
#system-context[hidden] { display:none !important; }
#context-smart-bar[data-overflow="true"] { color:var(--vscode-errorForeground); border-color:var(--vscode-errorForeground); }
#context-smart-label { position:relative; z-index:1; }
#context-smart-fill { position:absolute; z-index:0; pointer-events:none; inset:0 auto 0 0; width:0; background:var(--vscode-progressBar-background); opacity:.35; }
 #context-smart-bar[data-overflow="true"] #context-smart-fill { background:var(--vscode-errorForeground); opacity:.23; }
#request-context-dialog,#model-details-dialog { box-sizing: border-box; width: calc(100% - 24px); max-width: 560px; max-height: 80vh; overflow: auto; padding: 14px 18px; color: var(--vscode-foreground); background: var(--vscode-editorWidget-background,var(--vscode-editor-background)); border: 1px solid var(--vscode-widget-border,var(--vscode-contrastBorder,var(--vscode-panel-border))); box-shadow: 0 4px 18px var(--vscode-widget-shadow,transparent); }
#request-context-dialog::backdrop,#model-details-dialog::backdrop { background: var(--vscode-widget-shadow,transparent); }
#mcp-start-dialog { box-sizing: border-box; width: calc(100% - 24px); max-width: 560px; padding: 14px 18px; color: var(--vscode-foreground); background: var(--vscode-editorWidget-background,var(--vscode-editor-background)); border: 1px solid var(--vscode-widget-border,var(--vscode-contrastBorder,var(--vscode-panel-border))); box-shadow: 0 4px 18px var(--vscode-widget-shadow,transparent); }
#mcp-start-dialog::backdrop { background: var(--vscode-widget-shadow,transparent); }
#mcp-start-dialog .mcp-start-scene { display: block; margin: 10px 0; }
#mcp-start-dialog .mcp-start-scene .vertex-task-visual { min-height: 48px; }
#mcp-start-status { margin: 8px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
#mcp-start-dialog form { display: flex; gap: 8px; margin-top: 12px; }
#mcp-start-options fieldset { margin: 10px 0 0; padding: 6px 10px; border: 1px solid var(--vscode-panel-border); }
#mcp-start-options label { display: flex; gap: 6px; align-items: center; margin: 4px 0; }
#mcp-start-options .mcp-start-hint { margin-top: 8px; color: var(--vscode-descriptionForeground); }
#model-details-dialog .model-detail { margin: 8px 0; white-space: normal; overflow-wrap: anywhere; }
#model-details-dialog form { margin-top: 12px; }
#messages .streaming-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
#messages .debug-plan { margin: 0 0 .65em; }
#messages .debug-plan summary { cursor: pointer; }
#messages .path-reasoning p { margin: .3em 0; overflow-wrap: anywhere; }
#messages .debug-plan-actions { display: flex; gap: .4em; margin-top: .4em; }
#messages .vertex p, #messages .vertex ul, #messages .vertex ol { margin: .4em 0; color: inherit; }
#messages .vertex ul, #messages .vertex ol { padding-left: 1.4em; }
#messages .vertex code { font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); padding: 0 3px; border-radius: 3px; }
#messages .vertex pre { white-space: pre; overflow-x: auto; background: var(--vscode-textCodeBlock-background); padding: 6px 8px; border-radius: 3px; }
#messages .vertex pre code { background: none; padding: 0; }
#messages .stream-part { white-space: pre-wrap; overflow-wrap: anywhere; }
#messages .stream-part + .stream-part { margin-top: .55em; }
#messages .stream-part.thinking { color: var(--vscode-charts-purple, var(--vscode-descriptionForeground)); }
#messages .stream-part.answer { color: var(--vscode-charts-green, var(--vscode-editor-foreground)); }
textarea, select { box-sizing: border-box; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border, ButtonBorder)); border-radius: 4px; font: inherit; }
textarea { width: 100%; resize: vertical; padding: 8px; }
#prompt { min-height: 5.5em; max-height: 14em; overflow-y: auto; padding-right: 30px; }
#prompt.expanded { min-height: 60vh; max-height: 70vh; }
.prompt-box { position: relative; }
.chat-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;padding-top:6px}
.chat-actions #topic-picker-label{min-width:0;max-width:100%}
#history-mode{max-width:100%;flex-wrap:wrap}
#history-mode button{flex:0 0 auto;width:auto;min-width:max-content;padding-left:6px;padding-right:6px}
#chat #new-conversation,#chat #chat-stop,#chat #jev-mode{display:inline-flex;align-items:center;width:auto;margin:0}
#chat #chat-stop,#chat #jev-mode{gap:6px}
#chat #chat-stop[hidden],#chat #new-conversation[hidden]{display:none}
.chat-actions #topic-picker-label{margin-right:auto}
#messages .task-flow { position:absolute;left:0;top:2px;width:32px;height:32px;padding:0;margin:0;background:transparent;border:0;cursor:pointer; }
body.vscode-reduce-motion:not(.vertex-motion-on) #messages .task-flow,body.vertex-motion-off #messages .task-flow { position:static;width:auto;height:auto;padding:2px 6px;color:var(--vscode-button-foreground);background:var(--vscode-button-background); }
body.vscode-reduce-motion:not(.vertex-motion-on) #messages .task-flow::after,body.vertex-motion-off #messages .task-flow::after { content:'Flow'; }
@media (prefers-reduced-motion: reduce) { body:not(.vertex-motion-on) #messages .task-flow { position:static;width:auto;height:auto;padding:2px 6px;color:var(--vscode-button-foreground);background:var(--vscode-button-background); } body:not(.vertex-motion-on) #messages .task-flow::after { content:'Flow'; } }
#messages .task:not(.working) .task-flow { display:none; }
#chat #expand-prompt { position: absolute; top: 4px; right: 4px; width: auto; margin: 0; padding: 0 6px; font-size: 14px; line-height: 20px; opacity: .75; }
#chat #expand-prompt:hover { opacity: 1; }
button { margin: 8px 0; padding: 8px 12px; border: 0; border-radius: 4px; cursor: pointer; font: inherit; color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
button:hover { background: var(--vscode-button-hoverBackground); }
#chat button { width: 100%; }
/* The outline of vertex-controls.css's plain button and the toggles: a secondary button stays a button on a background like its own. */
.secondary { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-input-border, var(--vscode-panel-border, ButtonBorder));
  border-bottom: 2px solid var(--vscode-input-border, var(--vscode-panel-border, ButtonBorder)); }
.secondary:hover { background: var(--vscode-button-secondaryHoverBackground, var(--vscode-button-secondaryBackground)); box-shadow: inset 0 0 0 1px var(--vscode-focusBorder); }
.link { color: var(--vscode-textLink-foreground); text-decoration: none; cursor: pointer; }
.link:hover { color: var(--vscode-textLink-activeForeground); text-decoration: underline; }
/* The AI and SAP logs are the view's title actions, beside the settings (the user's choice, for the space); the
   working folder stands in the SAP system line. */
#folder-line { margin-left: 6px; overflow-wrap: anywhere; }
.context-check { display:inline-flex; align-items:center; gap:3px; white-space:nowrap; }
.context-check input { margin:0; accent-color:var(--vscode-focusBorder); }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.line button { margin: 4px 0; padding: 4px 10px; }
.line select { padding: 3px 4px; }
/* EPAM CodeMie, while it is the chosen provider: its indigo-violet-magenta on the provider list and on
   VERTEX DevTools, darkened for white text (4.7:1 at
   least) in light and dark themes; a high-contrast theme keeps its own colours. The open list stays the theme's. */
body.vscode-dark[data-provider="codemie"] #provider-select, body.vscode-light[data-provider="codemie"] #provider-select,
body[data-provider="codemie"] #provider-select option { color: var(--vscode-dropdown-foreground, var(--vscode-input-foreground)); background: var(--vscode-dropdown-background, var(--vscode-input-background)); }
.chat-head { margin-bottom: 4px; }

#system-context summary{cursor:pointer;list-style:none;width:max-content;gap:4px;border-radius:4px}
#request-context-text{display:block;width:100%;resize:vertical}
.context-block{display:flex;align-items:baseline;gap:4px}
#system-context .system-context-actions{justify-content:flex-end}
#request-context-blocks{display:grid;gap:4px;border:1px solid var(--vscode-panel-border)}
.context-tooltip{position:relative}
.context-tooltip:is(:hover,:focus-visible)::after{content:attr(data-tooltip);position:absolute;z-index:10;inset-inline-end:0;top:100%;width:max-content;max-width:min(260px,80vw);white-space:normal;text-align:start;padding:5px 8px;color:var(--vscode-editorHoverWidget-foreground,var(--vscode-foreground));background:var(--vscode-editorHoverWidget-background,var(--vscode-editorWidget-background));border:1px solid var(--vscode-editorHoverWidget-border,var(--vscode-panel-border));pointer-events:none}
#system-context summary.context-tooltip::after{inset-inline-end:auto;inset-inline-start:0}
#system-context select{max-width:100%}
#reference-folders label{overflow-wrap:anywhere}
#chat-header{flex:none;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.folder-context-controls,#sap-context-controls{min-width:0}
.sap-launcher-row{margin-inline-start:auto;min-width:0;flex-wrap:nowrap}
#context-controls{flex:1;min-width:0}
.sap-launcher-row:has(#sap-context-controls[hidden]){display:none}
#chat-header:has(#sap-context-controls:not([hidden])) .sap-launcher-row{flex:1 1 100%}
#sap-context-controls{flex:1;flex-wrap:nowrap}
#sap-context-controls select{min-width:0;text-overflow:ellipsis}
#sap-context-controls #mcp-select{width:108px;flex:0 1 108px}
#sap-context-controls[hidden]{display:none}
#sap-context-controls.no-sap #system-select,#sap-context-controls.no-sap #client-select{display:none}
#sap-context-controls.no-sap #mcp-select{width:auto;flex:0 1 auto}
.window-launchers{margin-inline-start:auto;flex:none}
#jev-mode{padding:2px 8px;white-space:nowrap}
#jev-mode.context-tooltip::after{top:auto;bottom:100%}
/* AI Review in the main chat: its settings above the input, its questions and answers as chat steps. */
#ai-review-box,.prompt-overlay{--bg:var(--vscode-sideBar-background,var(--vscode-editor-background));--fg:var(--vscode-foreground);--border:var(--vscode-panel-border);--muted:var(--vscode-descriptionForeground)}
#ai-review-box{margin:0 0 6px;padding:6px 8px;border:1px solid var(--vscode-panel-border);border-left:3px solid var(--vscode-focusBorder);border-radius:4px;background:var(--vscode-editorWidget-background,var(--vscode-sideBar-background))}
#ai-review-box[hidden]{display:none}
.ai-review-head{display:flex;align-items:center;gap:6px;min-width:0}
#ai-review-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ai-review-scope{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#chat #ai-review-box button{width:auto;margin:0}
#chat #ai-review-close{flex:none;width:28px;height:28px;padding:0;line-height:24px;font-size:20px;font-weight:700;color:var(--vscode-errorForeground,var(--vscode-foreground));background:var(--vscode-inputValidation-errorBackground,var(--vscode-editorWidget-background));border:1px solid var(--vscode-errorForeground,var(--vscode-focusBorder));border-radius:4px}
#chat #ai-review-close:hover{color:var(--vscode-button-foreground);background:var(--vscode-errorForeground,var(--vscode-button-background))}
#ai-review-stale{margin:6px 0 0;padding:4px 8px;border-left:3px solid var(--vscode-editorWarning-foreground)}
#ai-review-stale[hidden]{display:none}
#ai-review-settings{margin:6px 0 0}#ai-review-settings>summary{cursor:pointer;color:var(--vscode-descriptionForeground)}
#ai-review-settings .prompt-bar{margin:6px 0}#ai-review-settings .vertex-segment-toggle{max-width:100%;flex-wrap:wrap}
.ai-review-task{display:flex;flex-direction:column;gap:4px;margin:6px 0;font-size:12px}
#ai-review-task{max-height:160px}
#ai-review-status{margin:4px 0 0;white-space:pre-wrap;color:var(--vscode-descriptionForeground)}#ai-review-status:empty{display:none}
#ai-review-status[data-state="error"]{color:var(--vscode-errorForeground)}
#messages .review-step{border-left:3px solid var(--vscode-focusBorder);padding-left:8px}
#topic-view{flex:none}#topic-view[hidden]{display:none}#topic-view-select{flex:1;min-width:0;max-width:100%}
#topic-now{color:var(--vscode-descriptionForeground,var(--vscode-foreground));font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#topic-picker{max-width:100%}#topic-picker-label{display:inline-flex;align-items:center;gap:6px;margin:4px 14px 4px 0;vertical-align:middle}#topic-picker-label[hidden]{display:none}
#topic-picker-label{min-width:0;max-width:100%}#history-mode{width:max-content;min-width:0;max-width:100%;box-sizing:border-box;flex:none;flex-wrap:wrap}#history-mode button{flex:0 0 auto;width:auto;min-width:max-content;overflow:visible;text-overflow:clip;white-space:nowrap}#history-mode button[data-history="full"]{flex:0 0 auto}#history-mode button[data-history="auto"]{flex:0 0 auto}
#conversation-history{flex:none;margin:6px 0;border-bottom:1px solid var(--vscode-panel-border)}
#conversation-history>summary{cursor:pointer;padding:6px 0;color:var(--vscode-foreground)}
.history-controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0}
#history-date-range{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
#history-date-range label[hidden],#history-date-range [hidden]{display:none}
#history-date-range .log-context{font:inherit;padding:3px 6px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--vscode-panel-border))}
#history-search{flex:1 0 100%;box-sizing:border-box;min-width:0;font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--vscode-panel-border));padding:5px}
#history-list{max-height:30vh;overflow:auto;margin:4px 0}
button.history-item{display:block;width:100%;text-align:left;margin:3px 0;padding:7px 9px}
.history-title,.history-meta{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.history-title{font-weight:600}.history-meta,#history-status{font-size:.9em;color:var(--vscode-descriptionForeground)}
#tools { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; font-size: 1em; }
#tools[hidden] { display: none; }
#tools .tools-logo { position: relative; flex: none; width: 18px; height: 18px; }
#tools .tools-logo::before { content: ""; position: absolute; inset: 0; background: url("${LOGO}") center/contain no-repeat; transform-origin: center; animation: vertex-task-turn 18s linear infinite; }
body.vscode-reduce-motion #tools .tools-logo::before { animation: none; }
@media (prefers-reduced-motion: reduce) { #tools .tools-logo::before { animation: none; } }
${require(require("path").join(__dirname,"git-prompt-bar")).CSS}
${require(require("path").join(__dirname,"code-review")).controlsCss}
${require(require("path").join(__dirname,"jev-panel")).css}
`; }

module.exports = { css };
