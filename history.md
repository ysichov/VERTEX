## Find the cause of a wrong value in SAP, led by the chat

**VERTEX Smart Debugger** has a new button in its **More** menu, **Find cause in SAP**, for a value after *Analyze flow path*. The VERTEX chat then leads through a run with the right result and one with the wrong one, and explains how the search came to the statement that makes the difference. No model is used. Each sentence links to the recorded step it speaks about, VERTEX Smart Debugger shows the whole search as a recording, and a question with buttons settles whether a difference is the cause or as it should be. The debug session in SAP stays open, and the next steps recorded in it go into the same recording.

It works through **GUI<->ABAP Script**, and through **SAP GUI DIAG** where GUI scripting is switched off. Both need the current Smart Debugger script in SAP, the first also the current `sap-gui-mcp.exe`.

## Path of a value for Smart Debugger

**VERTEX Smart Debugger** has a new button, **Copy path for Smart Debugger**, for a value after *Analyze flow path*; the Value origin window of Eclipse has it too. Smart Debugger walks along this path in SAP with its **Path** button: first in a run with the right result, then in the wrong one, where it goes into the call that made the difference and stops at the cause. Over **SAP GUI DIAG** the chat can do the same with the tool `smd_path`.

## Value origin: tables filled by APPEND

**Value origin** and the path of a value in VERTEX Smart Debugger now follow a table that is filled by `APPEND`: to the row that is added, the lines of another table or the fields of a `VALUE`, and on to where these come from. Before, the trail ended at the table.

## Value origin: conditions of an early exit

**Value origin** and the path of a value in VERTEX Smart Debugger now include the condition of an early exit: `IF … RETURN`, `CHECK`, `EXIT` or `CONTINUE` above a statement decides whether that statement runs. Before, only the conditions around a statement were shown.

## Large classes and programs in the chat

The chat can now work with classes and programs that were too large for it, up to reports of several megabytes with hundreds of local classes. A report is read with its INCLUDE programs, a function group with all its includes and modules, and a class with its local and test classes. The model gets the structure first and reads only the methods it needs, which takes about half the tokens. Who calls a method is worked out by VERTEX, not by the model. Changes are sent back by method, so a large class can be changed from the chat too. Before, Claude Code did not get a source of more than 50,000 characters at all, and the API providers only its first 24,000.

## VERTEX Orchestrator no longer splits a task into stages

The `staged` mode is removed. Jev still selects the tools for a task, and the model works on the whole task with them. The plan before SAP GUI debugging (`vertex.chat.sapGuiPlan`) stays.

## The orchestrator stops when it stands still, not after 34 rounds

A task of **VERTEX Orchestrator** is no longer cut off after a fixed number of model rounds. It stops when the model repeats itself or gets nothing new, and then still answers: what was done, what is not finished and why it stopped. Before, a task that reached the limit ended with an error and no answer.

## Web search with Antigravity and Codex

Web search now works in the chat with Google Antigravity, which was refused with “Web search is available with…”, and with Codex, where the request failed to start.

## Cache tokens in usage and cost

**Usage** and Session Logs now show the cache writes that OpenAI models and Codex report; they were counted as new input before. The estimate for Codex includes cache reads and writes and no longer doubles the rates of a long turn made of short requests. A Claude Code run of several models keeps the tokens of each model. The **Spent** line in **Flow** names cache writes, so its parts add up to the total. Existing logs are recounted when the report is opened; cache writes appear where the log kept the provider's response.

## Dups in Versions

Turning **Dups** off now shows identical versions of methods and class sections too. When a part is read from class history, revisions where it does not exist remain hidden.

## VSIX 0.9.167

The VS Code extension version is 0.9.167. The VSIX is built on a separate request.

## VSIX 0.9.166

The VS Code extension version is 0.9.166. The VSIX is built on a separate request.

## Local runs calculate DECFLOAT34 as SAP does

**Run with ABAP Transpiler** now uses the abaplint transpiler 2.15.7. `DECFLOAT34` keeps all 34 digits: the freight demo gives `11302.0036424476576744186046511628`, the same as in SAP, where it stopped at about 16 digits before. The library of SAP's standard classes for local runs is updated with it. The new version checks ABAP more strictly, so code the old one let through can now stop with a syntax error.

## Recording through GUI Scripting without AI

VERTEX Smart Debugger can now record a program stopped in the SAP GUI debugger through SAP GUI Scripting too, without the chat and without an AI provider. **DIAG recording** in **Calls** is now **SAP GUI recording**: choose **GUI Scripting** or **DIAG** there, then **Find debugger**, **Trial run** and **Record** work alike. With GUI Scripting, Smart Debugger is loaded in the debugger by itself, and a list the program shows is left with Back, so the recording reaches the end of the program unattended. It needs the current `Z_SMART_DEBUGGER_MCP` and, on Windows, the current `sap-gui-mcp.exe`; an older one is named in the error. A profile SAP does not accept now stops the recording instead of recording everything, both ways.

## A stopped command no longer hangs the chat

When a local command ran out of time or was stopped, a program it had started could keep running, and the chat waited for it without end. The whole command is now ended and the chat goes on.

In **Flow**, the window of a step showed your request right after the step name, as in "Edit · not found", which read as an error. The title now names the file, and the request stands below it as **Prompt**.

## CDS names open from the chat

A click on the name of a CDS view in a chat answer said **SAP object not found**. The view now opens as its source, read only. A deleted view is still reported as not found. **VERTEX → Diff** in the context menu of that tab shows the versions of the view, and **VERTEX: Version Stack** shows them as a stack. **Open as Stack** has a **Versions** button that opens that stack for the card in front, of a CDS view, a program or a method.

## Stack instead of 3D

**Flow → 3D** of Smart Debugger is now **Flow → Stack**, and **Open in 3D** is **Open as Stack**: the running routine and its callers stand as cards one behind the other, in letters as sharp as in the editor. Text of the front card can be selected and copied. **Variables** hides the panels beside the cards. A click opens a card in its place and hides none: the earlier ones stand above it, the later ones wait below. In **Open as Stack** a card goes only when you close it with its cross, which the first and the last one have. Both need no setting and no graphics card any more. The glass sphere around the cards is gone; **Overview** shows the stack from its side.

The setting `vertex.debug.view3d` now only draws **Constellations** on the graphics card.

## Generating a commit message no longer hangs

**Generate with AI** or **Commit** chosen while another Git operation of the review was still running, for example during a VSIX build, left the dialog waiting until VS Code was reloaded. It now says that another Git operation is running, and you can try again.

## Version Stack

**VERTEX: Version Stack** in the context menu of a SAP tab shows the versions of a source or method as a stack, the newest in front, with the difference to the version before shown in the code: new lines green, deleted ones red. **Only diff** hides the unchanged code. **Skip identical** and **Skip TOCs** leave versions out. Mark a line and choose **Blame**: the cards light up one after the other into the depth, and the one that brought the line is pulled out to the front. Each card names its request and the request's description.

## Blame of selected lines in the editor

Select lines in a SAP tab and choose **VERTEX: Blame Selection**. Coloured strips in the gutter mark changes; the default summary shows the author and date once at the start of each consecutive version block. Hover the marked source text for the author, date, transport and comparison with the version before. **Blame: Summary / Full** switches between that summary and details beside each line. Only as many old versions are read as the selected lines need. Blame in the transport review is unchanged.

## VERTEX Orchestrator can reach a tool that was left out

When the tools Jev selected are not enough, the model can now find another one and call it in the same answer, also in Claude Code and Codex. Before, it could only report that the tool was missing, and you had to ask again. What the request may do does not change: a read-only question still cannot write or run anything. Tools of a server that was not started for the request are not included.

## Clear instructions in VERTEX Orchestrator

VERTEX Orchestrator no longer changes words of its instructions to the model. Before, a word such as "Read" or "flow" was replaced when a tool of the same name had not been selected, and the sentence lost its meaning.

## VSIX 0.9.165

The VS Code extension version is 0.9.165. The VSIX is built on a separate request.

## MCP servers of the new protocol

The chat in VS Code now also works with external MCP servers that speak only the protocol version 2026-07-28. Servers of the earlier versions work as before; nothing has to be set. If a server and VERTEX have no version in common, the error names the versions of both.

## Claude Code requests use less of the limit

Commit messages, AI reviews, screenshot recognition and other single requests through Claude Code or EPAM CodeMie no longer write a prompt cache that nothing reads. Chat runs keep the cache for five minutes instead of an hour, which costs less to write. If a run waits longer than five minutes for you, its next request writes the cache again.

## SAP standard off means no standard steps

With **SAP standard** off, the player of a recording no longer stops at the entry of each standard section: only steps in your own code are counted and shown. With it on, standard routines look in **Flow → 3D** like your own. If a citation asks for a step in hidden standard code, VERTEX says so and shows the next own step.

Events and forms of a program, such as its selection screen, and function modules of SAP GUI recordings now appear in 3D, Constellations and Board. Before, 3D called such steps SAP standard code even in your own program.

## A structure is one row

In **Flow → 3D** a structure is one line of the panel, which opens its fields under it when clicked. The row count of a table opens its rows below the scene, so neither covers the code; the history of a variable opens there too. A field that changed last keeps a line of its own.

**Variables** also shows a structure of a SAP GUI recording as one row that opens, and its tables as rows and columns instead of raw text. Only what changed at the shown step is marked; before, every value of such a recording was. A variable cleared at that step is shown too, although its value is initial. Structures of a transpiler run no longer open by themselves: every structure is closed until you click it.

## Variables docked to their code window in 3D

In **Flow → 3D**, the variables stand in a panel docked to the code window, one line each, in letters of the size of the code. Every window of the stack has its own: click a caller, or place several windows side by side, and each shows the variables of its own level. A clicked window becomes active at its own place; the windows of the routines it called no longer disappear, and a click on them goes back. SY-SUBRC, SY-TABIX and SY-INDEX come first, then the variable changed last, marked, which stays marked until another one changes. Click a variable for its history: every recorded value with its step, routine and line.

**Search** of Watch now also finds the fields of a structure in recordings that keep it field by field.

## Double-click follows a name in Open in 3D

A double click on a name in **Open in 3D** goes into it, in a plate in front of the earlier ones, as Ctrl+click does. To open a line in the editor, double-click its line number.

Opening a recording no longer reports methods such as `CX_AMC_ERROR=>CONSTRUCTOR` as not found: a method is now read also when a pragma, `BY KERNEL MODULE` or `BY DATABASE PROCEDURE` follows its name.

## Tables as tables, and Show for every view

In **Variables**, a recorded table opens as a table with columns, below the list, instead of a tree of rows. Click its row count; several tables stand in tabs, follow the steps and mark the cells that changed. In VS Code the rows of a table at a live stop open there too: before, the table was drawn beside the hidden source and could not be seen.

The **Show** menu now rules the lists and **Flow → 3D** alike. **SYST** and **Initials** are off when a recording or a transpiler run opens. With **SYST** on, the system fields are one structure that opens, not separate variables. With **Initials** off, empty variables, tables and structures are left out, unless they were cleared at the shown step. SY-SUBRC, SY-TABIX and SY-INDEX stand above the code, also for recordings made with Smart Debugger.

## Place the windows of the stack in 3D

In **Flow → 3D** and **Open in 3D**, a window dragged by its heading now moves instead of leaving a second one like it in the stack, and stays exactly where you let it go. Every window of the stack can be placed this way. Dragged back to the front place, it returns to the stack. A click on a window brings it to the top. The view starts nearer, so the code is readable without zooming.

## Sharper code in 3D

The code, headings and variables in **Flow → 3D** and **Open in 3D** are easier to read: small letters are no longer blurred or dimmed at their edges, and the faint second copy behind the text is gone. The picture keeps its full resolution while it moves, also on a slow machine, where it used to get blurred. In fast playback windows and variables change at once instead of fading through each other, and with **Zoom** right of the middle the camera no longer shakes at every step: it moves only when the running line leaves the view.

The streaks of light on the windows and the reflections on the sphere are gone. Windows are no longer see-through, and the dim plates on the wall of the sphere show only when you zoom out. In the whole window (**⤢**) the modes and the tools of 3D share one row, which leaves more room for the scene.

## Anthropic API: prompt cache

A chat request to the Anthropic API that uses tools now turns on the prompt cache, so its later steps read the unchanged part of the conversation at the cache price instead of the full input price. The usage figures already show cache reads and writes. Claude by subscription and Codex have their own cache.

## Problems: a list of potential problems of a local ABAP package

VERTEX DevTools has a new function, **Problems**, for a local folder of ABAP files. It follows the calls between routines and lists what one routine alone does not show: a database access, a remote call or a COMMIT below a loop, a COMMIT in a routine that another object calls, a CATCH that does nothing or only writes the log, and an exception raised without its cause. Every finding shows the statements that lead to it, how to fix it and when the code is fine as it is. The end of the list says what was not read.

abapGit folders in which two classes have a local or test class of the same name now open in VERTEX DevTools; they used to stop with "occurs in multiple folders". The local classes of a class are shown with that class. Test classes in a file of their own are no longer part of UML and Metrics of a local folder.

## Recordings read their missing code through ADT

A recording made with Smart Debugger that lacks the code of some classes, function modules or includes used to open with a warning, and the steps there showed no code. VERTEX now reads that code through ADT as you open the recording from **SAP & Transpiler Logs**, from a citation in the chat or after a DIAG recording. Where only a few lines around some stops were recorded, it adds the rest. A recording that has all its code is opened as it is. Missing code of SAP standard is not read then, but when you switch **SAP standard** on, so opening is faster and no longer warns about standard classes.

The code comes from the system the recording was made on, whichever system is selected; new recordings name their system. Older ones do not, and use the selected system. The line above the tabs says **missing code read from** that system, since it is the code of today. Recorded lines are kept. A warning appears only when an include cannot be read, or when its code no longer matches the recording.

## VSIX 0.9.164

The VS Code extension version is 0.9.164. The VSIX is built on a separate request.

## VSIX 0.9.163

The VS Code extension version is 0.9.163. The VSIX is built on a separate request.

## Faster analyses, logs and reviews

The first analysis after opening VS Code still loads the ABAP grammar; the ones after it no longer do. Metrics, Calls, Scheme, UML, code folding, Path to This Line and usage analysis of an object read for the first time start about 1.7 seconds sooner.

The chat's list of saved conversations, continuing one of them, the Jev request history and **ASK Jev** in a Git review read the logs in a thread of their own, so VS Code stays responsive with thousands of log files. The Logs & Cost list is drawn faster, and with **All dates** of a large folder the open page looks for changes every few seconds instead of four times a second.

The summary of a saved review with thousands of blocks no longer delays each step of a build.

**Logs & Cost** shows the logs again when no log folder is chosen: since 2026-12-23 it asked for a folder although VERTEX keeps its own.

In **Flow**, the heading of a group of tools opens the reasoning before them again; since 2026-11-23 it opened nothing.

When you add an instruction while Claude Code or CodeMie is answering, the usage and cost of the interrupted run are counted once, also after a second addition. If you then press Stop, the last run is counted too.

## Your edits and the assistant's in one file

In a file with Windows line ends, a change you made while the assistant's change to it waited for review was taken for an overlap, even elsewhere in the file, and the chat stopped with "Decide that review first". Line ends no longer count: the two changes are merged and the file keeps its line ends. The same line changed on both sides is still an overlap, and yours is not overwritten.

## Blame with several developers in one request

When tasks of several developers were released before the request's next version, that version holds the work of all of them, and **Blame** gave all its lines to the one released last. The request number in the change comments now tells them apart: a history line gives the number to its user - also a number of another system - and a number without such a line is its owner's. The code marked with the number and the rest of its block go to that developer. Only developers whose tasks hold the object are taken. A change carried over from another system often names someone else, with no task here: it goes to the developer whose task brought it, when that is the only one no other number names. A line no number settles goes to the task released last, as before; the Build log lists these lines under UNNAMED, and what the numbers gave under COMMENTS. Rebuild a saved review with **Blame** on to correct it.

The blocks in a developer's view and in the view of all changed objects are drawn on one background again: with **Blame** on, the names stood in dark boxes and the buttons ran into the block's title. Long code scrolls inside its block.

## Compare a review with another system

A saved transport review in VS Code has **Compare with system**: pick another system from **SAP Systems** and VERTEX reads the request's objects there and shows the code that moving the request would overwrite - lines only that system has, and lines deleted there that would come back. The request's own changes, and earlier requests that system does not have yet, are not reported. Nothing is written, and the saved review and its verdicts stay as they are. No VERTEX ABAP is needed on either system. Tables, domains and data elements are not compared.

## Technical documentation of the chosen request only

The built-in **Technical documentation** prompt of a transport review tells the assistant to leave out **Created objects** when the request creates none, instead of writing that there are none. Your own text saved under **Prompts...** is not changed.

The prompt also leaves out what other requests brought into this one, such as a colleague's change carried over from another system: a block whose change comments name only other request numbers. The page says how many blocks were left out and which requests they name, also for **ASK AI** with this prompt. The review and the **Code review** prompt still have every block, as all of it moves with the request. A block without a request number stays in, and a created object is documented whole. The prompt says that gaps in the block numbers are intended, so the assistant does not ask for a complete diff. Saved reviews need no rebuild.

## Selection screen of a transpiler run: three corrections

A parameter whose DEFAULT is a name, such as `DEFAULT sy-datum`, keeps that DEFAULT when its field is left empty, also when it is OBLIGATORY. SELECT-OPTIONS with such a DEFAULT show the name as a hint and keep it while the row is unchanged; if you change the row, fill in that value too. `SELECT-OPTIONS ... DEFAULT -5 TO -1` runs with its negative upper value. Fields after a tabbed block stay inside the frame around it.

## Logs & Cost no longer freezes VS Code

Reading a long period, such as **All dates**, now runs in the background, with the turning VERTEX logo while it loads. A newly chosen period replaces the one still loading. The first read of a large log folder still takes time.

## Global topics across conversations

**Logs & Cost** in VS Code has a **Topics** view: one subject with all the saved conversations about it, from every folder and SAP system. **Group topics (Jev)** goes through the old conversations, after asking: the chat model reads each one and says what it was about, and Jev links those topics to each other. Every topic has a glossary of the classes, methods, transactions, tables, files and other artifacts its conversations dealt with. All glossaries are one growing collection, **Glossary of all topics**: a term is kept once with the notes of every conversation, stands in a group, and new conversations add to it. The groups come from your own conversations and can be renamed and merged. A topic that has grown gets a title that fits all of it. Rename, merge, or move a conversation to another topic; your corrections stay through later passes. The logs are not changed, and nothing from the topics is added to chat requests.

## Open in 3D: read code from inside its class

With `vertex.debug.view3d` turned on, the context menu of an ABAP editor in VS Code has **Open in 3D**. It opens a tab with the class or program as a sphere and the routine under the cursor in front, without a debugger or a recording. Ctrl+click a name to follow it, also into SAP standard classes: each jump puts a plate in front of the earlier ones, and **←** takes it away. **Where used** lists the uses, own code first. Double-click a line to open it in the editor.

## Calm stack of windows in 3D

Inside a class, **Flow → 3D** no longer flies from one routine to the next. The running routine is always the front window, and its callers stand behind it, half transparent and dimmer with each level, showing the line of their call. Click a caller to bring it to the front with its own variables. Drag a window by its heading to the left or right to keep it beside the stack.

## SAP & Transpiler Logs opens faster

The list of recordings no longer takes many seconds to appear the first time after VS Code starts: with 63 SAP recordings (90 MB) and 112 transpiler runs, reading it went from about 18 seconds to 1. Opening it again is immediate.

## Debugging from GUI<->ABAP Script no longer hangs

With an updated `sap-gui-mcp.exe`, a press that stops the program in the ABAP Debugger answers at once and names the debugger window; before, that call and all later ones hung. A report recorded with `sap_run_report` is saved again instead of ending with "The debugger did not end with the report". Table rows of the current Smart Debugger are read, and the recording ends with the report, without the steps of leaving it for SE38.

## The DIAG router stays while VS Code is open

With **SAP GUI DIAG** chosen in the SAP tools dropdown, the DIAG router no longer ends after 30 minutes without a SAP GUI logon: it stays as long as a VS Code window is open, so a SAP Logon entry through `127.0.0.1` works at any time. After VS Code closes, or another server is chosen, it ends after 30 minutes without a SAP GUI connection, as before.

## 3D is a setting

**Flow → 3D** in VERTEX Smart Debugger is off by default, because it is slow on weak machines. Constellations is then drawn in 2D as before. To have both back, turn on `vertex.debug.view3d` in VS Code, or **Window → Preferences → VERTEX Smart Debugger** in Eclipse, and open Smart Debugger again.

## VSIX 0.9.161

The VS Code extension version is 0.9.161. The VSIX is built on a separate request.

## New Claude models

**Claude subscription** in LLM Providers now lists Claude Opus 5.6, Sonnet 5.6, Sonnet 5.5, Haiku 5.5 and Fable 5.2. Until you save your own selection, Haiku 5.5, Sonnet 5.6, Opus 5.6 and Fable 5.2 are ticked, and a new window starts with Haiku 5.5. A saved selection stays as it is. Costs are also shown for Opus 5.6 and Sonnet 5.6.

## Constellations with WebGL

Constellations in VERTEX Smart Debugger is now drawn by the graphics card: the same glass spheres as in 3D, with the class name on the shell, glowing calls and a starry background. A sphere that is large enough shows its routines as plates with their source. Custom classes are turquoise, SAP classes blue, and orange marks the current call. Click a routine to go inside its class, where **3D** opens at the routine's first step. Double-click a sphere to fly up to it, and again to go inside. Calls run as bright orange lights that grow with the sphere, and in 3D the light keeps running along the current call. Filters, playback, Lightning, labels and tooltips work as before, and Board is unchanged. A window without WebGL keeps the 2D drawing.

## VSIX 0.9.160

The VS Code extension version is 0.9.160. The VSIX is built on a separate request.

## Smart Debugger in 3D

**Flow → 3D** in VERTEX Smart Debugger shows a run from inside the class: a glass sphere whose routines are plates with their source. The recording's slider and step buttons move it in **History**, the slider of the static calls in **Static**. A call sends a light along its beam and the camera follows, also into another class. Values stand beside the running routine as cards, the latest change first; click one to go to the step that set it, or a line to go to its next step. **Zoom** follows the running line or leaves the sphere; zoomed out, the view stands still while the steps go on. Available in the VS Code and Eclipse pages; needs WebGL.

## More room for file names in Assistant changes

The file tree of a change review shows a file's decision as ✓ or ✕ alone, with the word on hover, and no longer counts blocks in each row. The counts of added, changed and deleted lines stay, as do the blocks in the total and in the file's own header.

## Choose the objects before a rebuild

**Rebuild from ADT ...** now first shows the request's objects, with those already in the review ticked. Remove or add ticks and press **Rebuild selected objects**; no version is read before that, and there is no need to delete a review to change its objects. Classes SAP generated are no longer read at all while **Ignore SAP generated** is on, which shortens the build of a large request.

## VSIX 0.9.159

The VS Code extension version is 0.9.159. The VSIX is built on a separate request.

## A review leaves out other requests' releases

When another request was released between two versions of the reviewed request, its changes appeared in the review, and with **Blame** under the name of whoever saved next. They are now left out: only the request's own changes are reviewed, also inside a method both requests changed. Edits made after the other request's release are now reviewed too; before, the comparison stopped at the request's version before that release. The Build log lists the versions left out on an OTHERS line. Rebuild a saved review to correct it.

## Owner in a review follows Blame

With **Blame** on, the **Owner** column of a transport review names the developers who wrote the object's changed lines, most lines first. Before, it named whoever saved the class last, so one changed method put every method of the class under your name. A review already saved with Blame shows it without a rebuild.

## VSIX 0.9.158

The VS Code extension version is 0.9.158. The VSIX is built on a separate request.

## Choose the objects before building a review

A transport request without a saved review now lets you tick the objects to build, as AVE's picker does. **Find objects** narrows a long list, the tick in the table head takes every row found, and **Build selected objects** reads only those. With nothing ticked, **Build review** builds the whole request as before.

## Delete a saved review, find in its Build log

In VS Code, **Delete review** removes a saved transport review: in the list of found requests, or beside **Rebuild from ADT** in the review itself. It first asks, naming who saved the review and how many verdicts and comments go with it. Afterwards the request opens again with **Build review**. Deleting a review kept in SAP's `ZAVE_REVIEW` needs `src/` pulled again with abapGit; a review kept in a file needs nothing.

**Build log** has a search field, **Find in log**: type a class, a method or `SKIP` to keep only the matching lines with their details, and copy just those.

## Changed methods missing from a transport review

A transport review again shows every changed method and section of a class the request carries whole. Before, once the request or an open task also named a single method of that class, only the named method was reviewed and the class's other changes were left out. Build the review again to see them.

## VSIX 0.9.157

The VS Code extension version is 0.9.157. The VSIX is built on a separate request.

## VSIX 0.9.156

The VS Code extension version is 0.9.156. The VSIX is built on a separate request.

## Analysis boxes choose what Flow and Flame show

The boxes in **Analysis → Methods** and **Classes**, which leave code out of a recording, now also hide it in **Flow** (Calls, Constellations and Board, Static and History) and in **Flame**. A cleared method goes with everything only it calls; what another method calls too stays. After analyzing a whole class, clear every method but one to see that one's calls alone. Each view says how many calls or steps are switched off.

In **Constellations**, group labels no longer cover each other. The current call, the selection and the sphere under the pointer always have a label; the others show only where there is room.

## Find in code and Go to step in a recording

The **Source** pane of VERTEX Smart Debugger has a search field, **Find in code** (Ctrl+F). In a recorded run, right-click a line and choose **Go to step** to move the slider to the step that ran it. For a statement that ran several times, a list of its steps opens, with SY-TABIX and SY-INDEX when they were recorded. The breakpoint window, which a right-click opened before, is now **Breakpoint…** in that menu; with nothing recorded it still opens at once.

## Colours and DESTINATION in the Analysis tree

The **Classes** and **Methods** trees now show what each entry is by its colour: function modules are green, forms purple, programs and their events orange, classes and methods blue. A function module called with `DESTINATION` has the destination after its name, as written in the code: `Z_FM DESTINATION LV_DEST`. The code shown for it is the one of the connected system.

## Import a Smart Debugger file while SAP objects are open

In **SAP & Transpiler Logs**, importing a Smart Debugger JSON from a file failed with "File system provider for abap:/… is not available" when the workspace came from SAP's ADT extension. The file dialog now opens in your home folder on this computer. So do **Open…** and **Save…** of the recording profile in **DIAG recording**.

## Event handlers in the Analysis tree

Methods that a program registers with `SET HANDLER` (a double click in an ALV grid, a toolbar button, a click in an HTML page) now appear in **Analysis → Methods** in a branch of their own, **Event handlers**, with everything they call below them. No statement calls them, so before they were only counted as "Not drawn". When a DIAG recording can be made, the branch has one checkbox for all handlers, and each handler has its own. The classes that only handlers use are now read too.

## Leave events out of a recording

In VERTEX Smart Debugger, **Analysis → Methods** now has a checkbox for each event of a report (INITIALIZATION, AT SELECTION-SCREEN and so on) when a DIAG recording can be made. Clear it and the event runs without being recorded, together with everything it calls. The last statement of the event is still recorded. This needs the current Z_SMART_DEBUGGER_DIAG from Smart Debugger; VERTEX refuses to record with an older one. The interactive Smart Debugger refuses such a profile.

`AT SELECTION-SCREEN ON VALUE-REQUEST FOR …` and `ON HELP-REQUEST FOR …` are now events of their own in **Analysis**. Before, their code was shown under the event written above them.

## INCLUDEs in the Analysis tree

The static analysis in VERTEX Smart Debugger and Forward Usage Analysis now read the INCLUDEs of a report, nested ones too. Their events, forms and local classes appear in **Analysis**, and a click opens the include at the right line. SAP standard includes are not read. If a customer include cannot be read, Smart Debugger names it above the tree. Local classes are no longer hidden as SAP standard code in **Analysis**.

## Analyze an object without a breakpoint

**Analysis** in VERTEX Smart Debugger has a new button, **Analyze object**. It analyzes the whole open report, class or function module from its source, with no breakpoint and no run. Breakpoints that are set do not cut this flow. **Analyze flow path** on a breakpoint still starts from that line.

## Reports and function modules in the Analysis tree

In VERTEX Smart Debugger, a path analyzed from a breakpoint with no value chosen now goes into the function modules it calls (`CALL FUNCTION 'Z…'`), the reports it starts (`SUBMIT`) and the forms of other programs (`PERFORM … IN PROGRAM`). **Analysis → Classes** shows them next to the classes. **Analysis → Methods** shows the function modules, and the events and forms of those programs. When recording is available they have the same checkboxes, so they can be left out of it. As with classes, only customer objects are read. Forward Usage Analysis follows these calls too.

## CodeMie sign-in message

When CodeMie returns a sign-in page instead of the model list, VERTEX now says you are not signed in and shows the `codemie profile login` command instead of a JSON error.

## Smart Debugger: leave large tables out

Smart Debugger's **Settings** has a new number, **Table rows**. A table variable with more rows than this is not read or recorded, so big tables cost nothing on each step. `0` leaves out every table, and empty (the default) reads them all. The recording profile takes the same limit as `table_rows`, set by **Table rows** in VERTEX's DIAG panel, so the MCP and DIAG scripts leave large tables out too.

## One recording profile for every Smart Debugger script

The profile VERTEX builds from a recorded run, or from static analysis, is saved to a file, and every Smart Debugger script loads that file. In the interactive Smart Debugger, the fastest recorder, press **Profile** and choose the file. The MCP script takes the file name in its request field, and the DIAG script takes `PROFILE <file>`. A recording opened from **SAP & Transpiler Logs** now has **DIAG recording** as well, to build and save the profile from that run. The interactive script reads every value, so it refuses a profile with `variables` or `skip_rfc`.

## Faster DIAG recording through wide tables

A DIAG recording that stood in a loop over a wide table (a field catalog) recorded one step per block: 600 steps took about ten minutes. Each block now records until the values it adds fill it, and table rows are written about ten times smaller. Both changes need the current Z_SMART_DEBUGGER_DIAG from Smart Debugger. With an older script, VERTEX says so instead of reading its rows.

## Switch classes and methods off before recording

In VERTEX Smart Debugger, the static Analysis → Methods tree has checkboxes when a DIAG recording can be made from the window. Each class row has one, and each method row has two: one for its class and one for the method itself. Clear a box to leave that class or method out of the recording. It goes into the profile as `skip` (a class by name, a method as `CLASS=>METHOD`, a form as `PROGRAM=>FORM`, a function module by name). The methods of a cleared class stay off. This way a launch profile is built from static analysis before any trial run. It needs a Smart Debugger whose DIAG and MCP scripts match `CLASS=>METHOD` and `PROGRAM=>FORM`.

## Calls follow CREATE OBJECT

The Calls tree and diagram (Analysis → Methods in VERTEX Smart Debugger, Calls in the Tools window) now go into the constructor called by `CREATE OBJECT`, as they already did for `NEW`. The class is the one after `TYPE`, otherwise the declared type of the target, including a component of a field symbol whose row comes from another class's table (`CREATE OBJECT <obj>-viewer`). That class is read for the purpose even when no call reaches it. When the class cannot be determined, the call is shown as an unresolved link to `?[target]->CONSTRUCTOR` instead of being left out.

The static path of VERTEX Smart Debugger (a path from a breakpoint) reads that class too, along with its superclass, so the constructor appears there as well. Before, only the Calls tree read it.

In the Analysis → Methods tree a method called twice from the same method (for example `REFRESH` for two grids) is now drawn once under it. The tree is also as compact as Impulse: a method is opened once, where it is first reached, and elsewhere it stands as one line marked ↑ (Shown above). The Impulse view still shows every call.

## Faster conversation restore

Continuing a saved conversation no longer re-reads every SAP debug recording each time: after the first time, only new or changed recordings are read. For now each restore also writes the time of its steps to the Output channel **VERTEX Restore timing**; send it if restoring still takes long.

## SAP GUI DIAG: the debugger without GUI scripting

The new server **SAP GUI DIAG** (Windows) runs Smart Debugger in the ABAP debugger of SAP GUI for Windows even where GUI scripting is switched off. SAP GUI logs on through VERTEX's own DIAG router on this computer: add a SAP Logon entry with `/H/127.0.0.1/S/3296` at the start of its SAProuter string (the port is `vertex.chat.sapGuiDiagPort`). In the paused debugger, load `Z_SMART_DEBUGGER_DIAG` in the Script Wrapper (New Tool, Special Tools, Script Wrapper, Load). The chat can then step with F5, F6, F7 (several F5 steps in one go, answered once at the end), record a block with F8, continue with FAST and run to a line; the recordings appear in SAP & Transpiler Logs. Start does not have to be pressed by hand. When a step ends the program, the chat says so at once instead of waiting. Breakpoints by line, F8_STEPS and flow are not available on this server.

## GUI<->ABAP Script on macOS

On macOS, **GUI<->ABAP Script** now works with SAP GUI for Java. Choose it in the SAP tools dropdown and ask, for example, "Run all scenarios of ZMY_REPORT and find out why the totals differ". The chat opens the report in its own SAP GUI window, records the run with Smart Debugger, and the recording opens in **SAP & Transpiler Logs**, as on Windows. Nothing needs to be downloaded: VERTEX starts its bridge in the running SAP GUI by itself.

When a debugged report writes a list, the recording now leaves the list with Back and keeps its text, so the debugger does not wait for you. VERTEX Orchestrator can use GUI<->ABAP Script beside another SAP GUI server on macOS too, also outside the SAP context.

## VSIX 0.9.154

The VS Code extension version is 0.9.154. The VSIX is built on a separate request.

## VS Code MCP picker

On macOS and Linux, VS Code hides the Windows SAP GUI executable and hides the MCP picker and its buttons when no server is available. VERTEX Orchestrator remains available for ADT.

## Smart Debugger Flow

Board packs sparse call levels into the same grid around the core. Long call chains leave less empty space and chips appear larger at fit zoom.

Board groups methods by visibility and uses the editor background.

Constellations shows a membrane only for groups with visible private methods. Internal calls and recursive loops stay inside the sphere.

Smart Debugger groups Calls, Constellations and Board under Flow. Switch between Static and History in any view. The former Flow tab is now Analysis.

## Impulse layout

In Impulse, Spheres is now called Constellations.

Sphere and method dot sizes now reflect lines of code. Hover to see the count and whether all displayed routines were measured. Repeated calls count once.

Impulse → Board now places the inferred main method at the centre. Rings show how many calls separate each class from the core. Click a chip to isolate its connections. Constellations keeps the stack layout, with first calls ordered from left to right and shared endpoints at the bottom right.

## Static calls in Smart Debugger

After Analyze flow path, Impulse animates possible calls in Spheres and Board without a recording. Open source jumps to the call site. Calls shows the analyzed graph with its own step controls and playback speed.

## VSIX 0.9.153

The VS Code extension version is 0.9.153. The VSIX is built after the version changes are approved.

## Faster analysis and transport reviews

Metrics and Logic handle large classes and routines more efficiently. Calls and Value Origin reuse analysis as they discover dependencies. Code Review shares task ownership lookups across changed parts and spends less time attributing lines. Source searches skip subpackages already covered by a parent.

## SAP navigation without AI

All providers can now be switched off in LLM Providers. SAP object searches still work, including function groups, which open in Object Navigator.

## VSIX 0.9.152

The VS Code extension version is 0.9.152. The VSIX is built on a separate request.

## Review timing

The review toolbar shows elapsed time and an estimate of time left for full and selected builds.

## Review prompt export

AI prompt diff prints overlapping context once and keeps all selected changes. File export shows the saved prompt size.

Choose **Clipboard** (default) or **File** beside **Prompts…**, then click **AI prompt diff** or **AI prompt full**. **File** opens **Save As** for the generated UTF-8 text. The prompt template stays unchanged.

## Large transport reviews

Large transport reviews reuse class history and source reads across methods. Rebuilding reads the active source again.

## VSIX 0.9.151

Opening an incomplete Smart Debugger JSON recording now retries the source read on the matching SAP system and client. Coverage can highlight continuation lines of a restored statement.

The VS Code extension version is 0.9.151. The VSIX is built on a separate request.

## Transport Review and Diff

Review now uses the previous release for every object type, including class includes. If only earlier copies remain, the build log identifies the fallback copy.

Review and Diff now skip unsupported transport entries such as TEXT and TABU. A failed object lookup no longer blocks the remaining objects.

## Function module names in Smart Debugger

The Source header in Smart Debugger now shows the function module name instead of its generated include, such as `LZGROUPU01`.

## VSIX 0.9.149

The VS Code extension version is 0.9.149. The VSIX is built after the version changes are approved.

## Impulse across ABAP routines

Impulse now connects methods, functions, forms and screen modules in Board and Spheres. Select a call and use **Go to step** to inspect the recorded transition.

## VSIX 0.9.148

The VS Code extension version is 0.9.148. The VSIX is built after the version changes are approved.

## Gemini Decision 2

Gemini Decision 2 now works as a decision model: LLM Providers checks it through the Decisions API instead of failing with 404, marks it with ◇, and Auto (Jev), the Jev tab and review assessments offer it. Later Gemini Decision versions are recognised the same way.

## Import a Smart Debugger recording

**SAP & Transpiler Logs** in VS Code imports runs recorded by Smart Debugger in SAP GUI: **Import file** reads a saved JSON file, **Paste JSON** reads the clipboard after **Copy JSON**. The imported run replays like any other recording, with its stack, values and SAP source, and **Watch** finds where a variable or a structure field changed. Importing the same run again refreshes it.

Replay shows SY-SUBRC, SY-TABIX and SY-INDEX above the tabs, green for a SUBRC of 0 and red otherwise, where the recording has them. Variables lists system fields one per row, marks the structure component that changed, gives names more room and treats an empty date as initial.

**Coverage** beside **Source** colours the code a recorded run executed.

## VSIX 0.9.147

The VS Code extension version is 0.9.147. The VSIX is built after the version changes are approved.

## VSIX 0.9.146

The VS Code extension version is 0.9.146. The VSIX is built after the version changes are approved.

## VERTEX DevTools

The VS Code extension, Eclipse ADT plugin and tools windows now share the name **VERTEX DevTools**. SAP MCP appears in the descriptions.

## Smart Debugger Impulse

Pulses on frequently repeated calls no longer appear to move backwards in Spheres or on Board; every pulse runs from the caller to the called method. The ring around the called method appears when the pulse arrives. Recursive calls are purple in Spheres, as on Board.

Impulse now identifies a call’s recorded step and its corresponding slider position when SAP steps are filtered.


Source starts hidden. Flow loads its graph before filtering. Visibility lookup uses the working folder and then SAP, including unpacked replay stacks.

Filtering keeps playback running. Board shows visibility dots and longer internal pulses. Live SAP runs can resolve missing class declarations.

Spheres places public and private methods on opposite sides of a translucent membrane.

Light Board shows custom classes in blue, SAP standard in green and classes with BSE matches in red. A red stripe marks each matching method. Filtering dims the glass while keeping method labels readable.

Spheres and Board follow the editor theme, including labels, links, pulses and legend colours.

Timeline playback animates each recorded call through intermediate debugger steps. Board draws the cached chips and method pins beneath the pulses.

Spheres starts playback on opening. The projection, trails, arrival rings and paused preview follow the ACE Impulse pilot.

Impulse reports frame rate and peak frame interval during playback and rotation. Playback updates a single text node and leaves toolbar controls untouched.

Impulse shows recorded calls in a rotating 3D view or on a circuit board. Switch views without losing the selected call or filters. Follow calls between methods, isolate a class or a group and jump to the selected call in replay.

## Smart Debugger Flame Graph

Open Flame next to Calls to compare recorded stack paths by step count, zoom into a branch and replay its first visit. The active replay path is underlined.

## VSIX 0.9.145

The VS Code extension version is 0.9.145. The VSIX is built after the version changes are approved.

## VSIX 0.9.144

The VS Code extension version is 0.9.144. The VSIX is built after the version changes are approved.

## GUI<->ABAP Script replaces MCP GUI

The MCP server **MCP GUI** is now called **GUI<->ABAP Script**. It covers SAP GUI navigation, input, report recording and the debugger, and the orchestrator uses it alone. The early prototype `vertex_sap_gui` is no longer supported as a SAP GUI server; remove its entry from `vertex.chat.mcpServers`. A saved choice, switched-off tools or a `vertex.chat.mcpServers` entry under the name MCP GUI must be set again under the new name.

## More than one SAP GUI server

Mark an entry of `vertex.chat.mcpServers` with `"sapGui": true` to use it as a SAP GUI server: it stays available with **SAP** off, and VERTEX Orchestrator can use it together with GUI<->ABAP Script in one request. Such a server logs on with the system active in VERTEX.

## SAP GUI action plan is optional

VERTEX Orchestrator no longer shows an action plan with **Continue** and **Stop** before a SAP GUI request. Turn on `vertex.chat.sapGuiPlan` to get it back.

## SAP GUI and the orchestrator in every chat context

GUI<->ABAP Script and VERTEX Orchestrator work with any combination of the **SAP** and **Folder** checkboxes, including both off. VERTEX, ARC-1 and the other ADT servers still need **SAP**: with it off, the orchestrator does not see them and uses only GUI<->ABAP Script and the folder's tools. Both are also offered when no SAP system is configured. The MCP list stays visible with **SAP** off and then offers only these two.

## VSIX 0.9.143

The VS Code extension version is 0.9.143. The VSIX is built after the version changes are approved.

## VSIX 0.9.142

The VS Code extension version is 0.9.142. The VSIX is built after the version changes are approved.

## VSIX 0.9.141

The VS Code extension version is 0.9.141. The VSIX is built after the version changes are approved.

## SAP GUI in VERTEX Orchestrator

The orchestrator can inspect fields and control IDs on an already open SAP GUI screen, including SA38, in both direct and staged execution.

The orchestrator selects tools once per request. Every stage can use that same set, including all enabled MCP GUI tools for debugging.

Long SAP GUI recordings use compact replay checkpoints to reduce the work of saving each block. Existing recordings still open normally.

A chat request can use MCP GUI for Smart Debugger and `vertex_sap_gui` for SAP GUI navigation and input. Both can work on the same SAP GUI session in sequence.

When Jev selects the Smart Debugger server, all enabled tools from that server are available for the task. Jev still selects individual tools from the other servers.

Jev now chooses the external MCP servers before startup. A request that uses VERTEX tools or only the GUI servers no longer starts ARC-1 automatically.

The first analytical pass in SAP GUI can use **Rec steps** to measure the recorded path and stack depth without capturing variable values.

SAP & Transpiler Logs shows one replay per debugger session, with continuous step numbers across trace blocks. Rec steps records custom ABAP and SAP standard code. The 3D graph colors standard calls separately and can hide them without changing the replay. Replay source comes from ADT when available and from the SAP debugger on systems without ADT.

VERTEX Orchestrator shows an action plan before using the SAP GUI debugger MCP, even for direct execution. The chat waits for Continue or Stop and keeps the plan above the answer.

The SAP GUI session replay updates after each observed debugger movement, including manual steps and blocks stopped by a limit.

MCP servers started from an executable show a text status without a launch animation.

For Enter-driven debugging, the navigation MCP can dispatch Enter in the background so VERTEX can attach to the debugger while the report window is busy.

Fixed: requests through Claude Code and EPAM CodeMie could fail with `error_max_structured_output_retries`, including before a SAP GUI debugger plan was shown.

## Smart Debugger call diagram

**Calls** reuses one Mermaid layout during replay. **Auto fit** follows the visible calls and links at the selected step. Manual zoom turns off **Auto fit**. Replay at **max** shows a step per browser animation frame when rendering keeps up.

**Calls** has Mermaid controls for layout direction, magnification, zoom, fitting and call depth.

**SAP standard** is off by default and applies across the debugger views. Open a recording in **SAP & Transpiler Logs** to replay it in the same tab. The back arrow returns to the filtered list.

The **Source** toggle hides or restores the code pane. Opening a recorded method from Flow shows its SAP class and method in the source heading.

Flow opens recorded sessions even when some stack frames have no readable source.

The **Calls** tab beside **Flow** uses Mermaid to draw call blocks and links as replay reaches them. The **Stack depth** slider limits which recorded call levels are visible. Use **Next recorded step** to advance one position, or click a routine to jump to its next recorded entry.

## Metrics table selection and sorting

Exclude routines or method groups with checkboxes. The table totals, Map and City follow the selection. Sort the table and method groups by a metric in either direction. The 2D Map draws its tiles without a separate WebGL pass.

## VSIX 0.9.140

The VS Code extension version is 0.9.140. The VSIX is built after the version changes are approved.

## VSIX 0.9.139

The VS Code extension version is 0.9.139. The VSIX is built after the version changes are approved.

## Metrics: Map and City

The Visual view of Metrics is now called **Map**. A third view, **City**, draws each method, form or event as a tower in 3D, grouped by object in a package. The base follows LOC, the height and colour follow the selected indicator. The object's name is written on its platform, where no tower hides it if there is such a place, the unit's name on the tower where it fits and the value on the roof. Long names run along tall towers. **⤢** gives the view the whole VERTEX window. It can be rotated, moved and zoomed; a double-click opens the source.

## VSIX 0.9.138

The VS Code extension version is 0.9.138. The VSIX is built after the version changes are approved.

## VSIX 0.9.137

The VS Code extension version is 0.9.137. The VSIX is built after the version changes are approved.

## Transpiler runs of methods with a constructor

The assistant now knows how to pass constructor arguments to the ABAP transpiler separately from the method's own. A wrongly placed argument is answered with the expected form and the argument names instead of a message that the value is missing.

## Switch MCP servers and tools on and off

**VERTEX: MCP Servers** now has a tick for each server and, in its opened table, for each tool, as LLM Providers has for models. The gear beside the MCP list opens it at the picked server; each server's own settings are behind the gear on its row. **Update** for a newer server version is there too and no longer in the chat panel.

## SAP Logon entry for MCP servers

An MCP server that drives SAP GUI can take the active system's SAP Logon entry with `${sapLogonName}` in `vertex.chat.mcpServers`, so it logs on to the same system as the user and password it receives.

## Google Antigravity in the VS Code chat

The provider picker offers Antigravity immediately after ChatGPT. VERTEX uses the signed-in Antigravity CLI for its model catalog and passes the selected VERTEX tools to it.

## Source names in SAP GUI recordings

When a SAP GUI recording is replayed in VERTEX Debug, the **Source** line names the code as `ZCL_CALC_FACADE=>RUN`. It showed an internal address full of `%3D`.

## Session links work in a restored conversation

When a conversation is continued from history, citations such as `[session 6db9a788 step 114]` are links again and open VERTEX Smart Debugger at that step. They were plain text. A citation stays plain text when its recording is no longer saved.

## Longer SAP GUI recordings

Long SAP GUI reports keep recording past 80 seconds with the updated SAP-GUI-MCP executable. Restart the server to pick up the change.

## MCP picker without ADT connections

When no VERTEX ADT system is available, the chat MCP picker shows only MCP GUI and uses it for SAP GUI requests. Adding an ADT system restores the full list and the saved server choice.

## The assistant in Eclipse finds all its files

In Eclipse, an answer failed with *Cannot find module ./context-protection* when the assistant read from SAP or when the chat was logged. The plugin now carries every file the assistant needs. The fix takes effect with the next build of the Eclipse plugin.

## Refreshing uncommitted changes shows progress

In the review of uncommitted changes, **↻** now shows *Refreshing review…* until the list is updated. If another Git operation is still running, the review says so and the button can be used again; before, it stayed disabled.

## VSIX 0.9.136

The VS Code extension version is 0.9.136. The VSIX is built after the version changes are approved.

## Choose the name of the debugger script for MCP GUI

If the Smart Debugger script is saved in your SAP system under a name other than `Z_SMART_DEBUGGER_MCP`, set that name in `vertex.chat.sapGuiMcpScript`. It needs the current [`sap-gui-mcp.exe`](https://github.com/ysichov/SAP-GUI-MCP/raw/main/sap-gui-mcp.exe) from SAP-GUI-MCP.

## One SAP GUI mode in the chat

MCP GUI and MCP Smart Debugger are now one entry, MCP GUI. It works with any SAP screen or transaction, runs reports and controls the ABAP debugger. It can choose radio buttons, boxes and list values, open tabs and menu entries, fill rows of a table and read ALV grids. Only `sap-gui-mcp.exe` is needed; Python is not. If you used either mode, choose MCP GUI in the MCP list and set `vertex.chat.sapGuiMcpPath` to the executable. It replaces `vertex.chat.smartDebuggerPath`, `vertex.chat.sapGuiPython` and `vertex.chat.sapGuiScript`.

## SAP objects open with any MCP server picked

Clicking an object in an answer or a log, and typing just its name in the chat, now opens it in VERTEX while MCP GUI is picked. It failed with "Tool is unavailable in MCP GUI: open_sap_object". The ABAP transpiler likewise stays available to Claude Code and Codex outside VERTEX.

## Recorded SAP GUI runs open from the session log

In Session Logs, a report run made through MCP GUI now links to its own SAP debug recording. The link treated it as a transpiler run.

When an answer took several report runs, Flow shows each run separately: its calls stand under a card with the report, the chosen selection, the recording and its number of steps. Click the card to open the recording. Transpiler runs are grouped the same way.

## The chat runs SAP reports and reads their debug history

In MCP GUI mode the chat can now run a report itself. It opens the report from SE38, reads its selection screen, fills it, runs the report and records every step to the end. Ask it to check all scenarios of a report and it makes one run for each, reads the recorded values and compares the runs. Each run is one replay in SAP & Transpiler Logs, and a step cited in the answer opens there.

The code is read through ADT when the SAP system is configured in VERTEX. Without ADT, Smart Debugger supplies the source of the code the run went through.

## Replay Smart Debugger F8 in VERTEX

Each recorded F8 block from Smart Debugger appears in SAP & Transpiler Logs for replay.

## SAP GUI modes in VERTEX chat

The SAP tools dropdown offers MCP GUI for work in open SAP GUI sessions and MCP Smart Debugger for ABAP debugger scripting.

## Local runs recover from an interrupted setup

If VS Code was closed while a local ABAP run was copying its runtime, the next run of the same program no longer uses the half-copied files: it copies them again.

## Fewer database reads in SAP source search

A page of the SAP source search (the ABAP side of VERTEX) now reads the program directory once instead of once for every program, class, interface and function group on the page.

## Long local runs finish

A long recorded local run no longer fails at its end with "Invalid string length": its steps reach VS Code as they happen instead of being written out in one piece when the program ends. A loop of 20,000 iterations with a growing table now finishes with its 40,001 steps. Watchpoints in Local Debug and in a recorded run's replay no longer copy the run's history at every step.

Value Origin on large classes is much faster: a class with 1,000 methods is analysed in under a second instead of about ten.

Value Origin no longer tries to read an SAP object named after a table or reference type, such as `STANDARD TABLE OF ZIF_T`, and no longer warns that it could not be read.

## Local debugging of recursion and Value Origin calls

A recursive FORM or method in a local run now shows each call as its own frame on the stack, so Step Over and Step Out stay in the call where you started. An object that two variables share is shown in both places instead of as `[circular]`. A WRITE whose text looks like VERTEX's own trace messages no longer breaks a live local debug session. With no watchpoints set, each step no longer copies the whole history of the run, so long runs stay fast.

In Value Origin's execution flow, a method called from the same class source appears once, at its call, and is no longer drawn again after the calling method. Breakpoints that limit the flow no longer remove its statements.

## VSIX 0.9.135

The VS Code extension version is 0.9.135. The VSIX is built after the version changes are approved.

## VSIX 0.9.134

The VS Code extension version is 0.9.134. The VSIX is built after the version changes are approved.

## Safer SAP work through ARC-1

Before the chat creates objects in `$TMP` through ARC-1 it now has to ask, unless you named the local package yourself. A transport task's number is replaced by its request. A Z or Y package is no longer sent with software component `LOCAL`. A parameter ARC-1 does not know no longer stops the work after three tries, and a search for SAP transports, packages or Z objects in a SAP chat does not go to the internet unless you say so.

## New models are named

The chat's note about models new in the provider's catalog now names them: the first three in the text, all of them in its tooltip.

## Why the chat has no model list

When the provider's models cannot be listed, the chat panel now says why instead of only hiding the list. The list comes back by itself once the models are read in LLM Providers.

## Short replies stay in the conversation

A name SAP does not know, such as a transport request number, now goes to the model instead of ending in "No program, class, function module or package named …". A short reply that repeats a name from the current topic, such as "E19K907883 запрос", continues that topic instead of starting a new one without its history.

## Creating Z packages through ARC-1

When the chat creates a Z or Y package through ARC-1, the model is now told to take the software component and transport layer from the existing packages of the system, and to ask when they are not clear, instead of sending `LOCAL`, which SAP refuses with TR/462.

## Debugger context for any AI chat

**⋯ → Copy context** in Smart Debugger puts the run on the clipboard as one text written for an AI chat, as *To buffer* does in Smart Debugger for SAP GUI: how to read it, the trace - a stop per line with its statement, a value only where it changed - the formula, the values it shows red, the analysis and the source the run stood in. Paste it into a chat VERTEX has no assistant in. The VERTEX chat in VS Code and VERTEX Assistant in Eclipse are given the same text with every question; before, the VS Code chat got only a reference to the session and the Eclipse chat nothing, so neither could see the run. Technical type names and values that did not change are left out: a recording of 174 stops now gives 43,000 characters with its source, where the earlier context took 63,000 without it. A transpiler run's text carries the statement of every stop, the source of every class it went through and whole SELECTs. A structure's type is written before its fields, and a SAP run recorded without SY says so. The last stop of a recorded SAP run is no longer kept twice - the second copy carrying the values the first lacked. A SAP recording with Steps & values now keeps SY-SUBRC, SY-TABIX, SY-INDEX, SY-DBCNT and the message fields wherever one changed, without the SYST switch, and a run that steps past the program's end into the code of the transaction that started it lets the program go instead of leaving it stopped in SAP's code, where the next start found it. A value under a credential's name, such as a password or a token, is masked.

## A simpler Smart Debugger panel

The panel shows one tab at a time over its full height: Variables, Flow and Breakpoints, and Dump, Output and Log once there is something in them. Run, the steps and the player share one line; everything used less often - Recompile, Exit program, Detach, Clear, Visual, Z only, the record, the replay, diagnostics and help - is in the **⋯** menu at its end. The stack is one line with the calls and the current line, and **Stack** opens the table. Watched variables stand first in Variables, with **+ add** for a new one, and the groups shown are chosen under **Show**. The same in VS Code and Eclipse.

## Watched variables stop a run in SAP

**F8** in Smart Debugger now stops when a watched variable of a method gets a value its condition holds for, with **No record**, **Rec steps** and **Steps & values** alike. Before, such a variable stayed "not set" and the run passed it. With **No record** the program runs straight to the places where the value analysis says they change, instead of step by step; changes made through field symbols or dynamic calls are not seen there. The same in Eclipse, where a watch also sets an ADT watchpoint, and a watch that stopped the run is marked in a tint of the theme's focus colour rather than pale yellow.

## Variables and stack at a recorded stop

**Filter** and **Initials** in Smart Debugger now work at recorded stops too, in a transpiler run and in a saved SAP recording. As at a live SAP stop, a SAP recording hides variables with an initial value until **Initials** is switched on. The heading of the variables names the stop they were read at. The stack of a transpiler run shows whether a routine is a method, a form, a function module or an event. Setting or clearing a breakpoint no longer replaces the stack of the recorded stop shown.

## Watch window in Smart Debugger

**Watch** tracks variables in Variables. A double click on a variable adds it, and another removes it. It lists each watched variable with its condition, value and state. **Search** finds the recorded stops where the variable changed, and a click on a result opens that stop. The eye beside a variable (**Watch Follow**) also watches the other names of the same value, without starting the program; they are folded under the variable until its arrow opens them. The transpiler stops once for each new value, whichever name gets it first. A click on a condition changes it. Watches stay when a run reloads the window. A transpiler run stops at them from its start; in SAP they are set again at the next stop. **Clear** removes every watch.

## The debugger uses the source tab already open

A stop is shown in the tab its source is already open in, also when the program window or another tab covers it, instead of in a second copy beside it. Classes the program calls open in the same column. A run that ends without a stop leaves the list of the program window in front.

## Variable values in the debugged source

In VS Code, hovering a variable in the source the debugger stands in shows its value at that step: in a transpiler run, at a stop in SAP and in a SAP recording. The transpiler now also records parameters passed on unchanged, field symbols, class attributes and every variable of a `DATA:` chain.

**Show Values in Lines** in the editor's context menu writes the values at the ends of the lines, **Hide Values in Lines** removes them. **Watch Variable...** in the same menu, and **Watch** in the menu of Variables, ask for the condition of the watch in one window.

## Empty chat footer without a usable model

When no chat model can be used in VS Code, the chat footer no longer shows the provider list (when it is the only one), the context bar, the context settings, **Jev Decisions** or the provider error. The error stays in LLM Providers. **Jev Decisions** is also hidden whenever no decision model is enabled.

## Code review without a review folder

When reviews are saved to files and `vertex.review.folder` is not set, the VS Code review page says so before the build: the built review is not saved and has to be built again every time. **Build review** now shows the built review instead of replacing it with the folder error.

## Metrics: open local classes of a program in Eclipse

In Eclipse, double-clicking a program's local class method in the metrics map or table opens it in the program again instead of failing with "MAIN (Include) does not exist". Opening a unit from the map no longer redraws the map.

## VSIX 0.9.133

The VS Code extension version is 0.9.133. The VSIX is built after the version changes are approved.

## Commit activity in Git History

The **Stat** toggle beside refresh opens a timeline with commit counts and line changes in the same view. Select a year, month and day to explore messages and file diffs. Expanding a file shows dated commit cards, newest first, with previews for small diffs. **Back** moves up one level and the arrows move to adjacent years or months.

## Search ABAP source in VERTEX Tools

Search active ABAP code by package, object mask and text or regex. Matches link to the editor or show the matching line in the physical include. Install the VERTEX source search resource to use this mode.

## Pilot WITH queries in Run Select

VS Code and Eclipse can send a `WITH … SELECT` statement to the optional VERTEX ADT backend and display the result. The pilot reads authorized `T002` data and returns up to 100 rows.

## Static and History in Smart Debugger

The Static / History switch now changes the source of FLOW, Formula and Expression in VS Code and Eclipse.

## SELECT previews in Smart Debugger

The Formula tree in VS Code and Eclipse shows up to five rows from SAP under each supported SELECT. Static uses available filter values and names omitted filters. History uses recorded parameters and watched values from the SELECT stop and earlier stops in scope.

## FLOW opens branches when switching readings

Classes, Methods, Logic and Statements open their branches up to the selected Depth in Tree and Diagram.

## Run Select reads a recorded SELECT again with the values the run had

**Run Select** takes the SELECT at the cursor to the database through ADT's data preview. A condition that reads a program value could not be run, so it was left out, and the rows came back wider than the read itself: `WHERE matnr = @lv_matnr` became no condition at all.

Given a record of the run, those conditions are now filled with the values the run had at that stop - `matnr = '000000000000000042'` - and the rows page says which conditions were filled and with what, above the statement as it ran. A component of a structure (`@ls_key-werks`) is resolved like any other name. What the record is silent about is still left out and still named. The same values fill the selection lines when the read opens in **SelecTor**, so a read that was refused there before - an OR or a NOT holding a program value - now opens with its lines ready and can be read again from the window.

The rows are the database as it is now, read again with the recorded inputs; they are not the rows the run saw.

The recorded values reach Run Select from whoever holds a record of the run. VERTEX Smart Debugger does not offer the replay on a recorded SELECT of its own yet.

## The assistant is given one trace of the run, with each value under its stop

What **VERTEX Smart Debugger** hands the chat about a recording used to be two lists: the stops of the run, and the recorded values by stop. Nothing joined them - the steps carried no stop number - and a stop the depth control or the repeat collapse left out took the stop of its values with it, so a value could not be placed in the run at all.

It is one `trace` now: the stops in order, oldest first, each with its number in the record and the values read at it listed under it. A stop something was recorded at is listed even where the window itself would not show it, and how to read the values is said with them rather than in a section of its own.

## The recorded derivation names what a call passed, and says each step once

In **VERTEX Smart Debugger**, the Formula and Expression read back from a recording:

- A parameter is no longer derived from whatever else its call happens to read. Where a call names its arguments and the value is not among them, the line now says *the call brings nothing in for it: it came into scope here*, instead of pointing at an operand that never touched the value - a tax read before the tax step had run was traced back to the scenario that way. Where a call hands one value over by place, that one is followed, but only while the recorded value bears it out. A function module's `EXPORTING` arguments are followed into the caller too.
- `MOVE-CORRESPONDING` is read as the write it is: the value is traced to that statement, and on into the component of the structure it was copied from. Before, a value set by it was reported as never written in the record, or the line ended at the whole structure.
- A walk that stops because the same value is already being derived above it now says *being derived above this line*, instead of *not changed in the record*. The two were one note, and a value carried into a routine and read again inside it stood in one tree both as written at its line and as never written at all. Such a line is also no longer counted among the statements that ran, nor listed under *Where the values come from*: it names no statement of its own.
- An argument of a call the walk went into is no longer read a second time on the call's own line. The value's path already runs through the parameter the call passed that argument to, and naming it again under the call drew a second, coarser line to the same place - the scenario hanging straight under every call that carried it. Where the record holds nothing for the value inside the call, the arguments are all there is and they stay.
- A value that several statements read is derived once. The next line that comes to it keeps its name, its value and the link to its step, and says *derived above, not written out again*. A derivation of seventeen statements drew 3 193 lines and took over a minute; it now draws 31 and is there at once.

## The context figure follows the turn as it runs

The context size under the VS Code chat, and an open **Request context** window, now grow while VERTEX works: each step the agent takes is counted as it arrives, about once a second and a half, instead of appearing in one jump when the answer lands. The window keeps the tile you opened while it updates. What the latest reading added is shown on the theme's own inserted-text background, so the newest step stands out as it lands.

## Commit, Push and PR sit beside ASK Jev in the Git review

In the VS Code review of uncommitted changes, **Commit…**, **Push…** and **PR…** now follow **ASK AI** and **ASK Jev** in the row under the title, instead of the end of the top toolbar where a narrow panel cut them off.

## Project search covers the whole project

A search of the project no longer stops part way through and no longer spends its budget on files it cannot read. The generated copy of the Eclipse pages under `vscode/resources` is left out, since the pages themselves are searched in their own bundle. When a search does have to stop early, it now reports where it stopped and what that leaves unsearched, instead of only saying that the result is incomplete.

## Keep the context size current after a turn

The context size under the VS Code chat is measured again when a turn ends, including a turn you stop and a turn that fails. An open **Request context** window is refreshed with every measurement and keeps the tile you opened.

## Move Jev Decisions to the chat footer

**Jev Decisions** is now beside the Auto (Jev) model at the bottom of the VS Code chat.

## Fix VSIX skill startup on Windows

The VSIX skill can start packaging when PowerShell script execution is disabled.

## VSIX 0.9.132

The VS Code extension version is 0.9.132. The VSIX is built after the version changes are approved.

## Manage local branches from the Git review

The Branch menu creates branches and offers deletion of local branches already merged into the default branch. The current and default branches are protected.

## Hide unavailable Git actions in Git History and Uncommitted changes

Commit, Push and PR appear only when applicable. A PR draft uses the published branch, so local edits and unpushed commits stay out of its description. Git History highlights the Uncommitted changes row in green.

## Exclude objects from package metrics

Clear an object's checkbox in the Metrics table for a local folder or SAP package to update the totals and Visual map. All objects start checked.
The Metrics table and Visual object filter list objects by name.

## Jump to ABAP class boundaries in VS Code

Use Ctrl+Shift+O, Outline or the breadcrumbs to jump to the implementation and to either ENDCLASS, including in standalone ABAP files.
Standalone ABAP files also support direct editor navigation to methods and matching blocks, navigation back, and local implementation, type and reference lookups.

## Open the VERTEX panel without waiting for SAP

The chat panel appears as soon as the window loads, including the folder name and the GIT button, instead of waiting for the SAP connection layer. A window used for folder work only never loads it at all; the first SAP request loads it then.

## Save all transpiler debugger steps

Continue and step commands update the same entry in SAP & Transpiler Logs with the steps collected so far.

## Show the executed derivation for transpiler runs

After a transpiler run finishes, Derivation follows the dependencies from that recording, including when opened from history.

## Open transpiler history at the final step

Opening a saved transpiler run from SAP & Transpiler Logs now shows its final recorded state, including the values in Formula.

## Show recorded values in Derivation

In VERTEX Smart Debugger, With values shows the operands and results recorded for each step in the Derivation tree.

## Compare local ABAP objects by identity

Code review compares local classes and interfaces only with the same named object and class section. Added objects no longer shift the comparison onto neighbouring declarations. Large reviews preserve matching lines instead of collapsing into one positional replacement.

## Read the flow diagram in a dark theme

Routine boxes in the VERTEX Smart Debugger and Value origin flow diagram follow the editor's background: dark in a dark theme, the familiar light tint in a light one. The colour of a routine kind is unchanged.

## VSIX 0.9.131

The VS Code extension version is 0.9.131. The VSIX is built after the version changes are approved.

## Select files for AI review

In Git and working-copy reviews, clear a file's checkbox to exclude it from questions about all files. Binary files are excluded automatically.

## Inspect request context and Jev decisions

The log Flow presents request context in proportional groups, shows omitted history and lets you inspect cards and open available sources. Jev decision inputs are recorded for restoration, including web-search intent and review triage.

## Improve OData usage scans

UI5 usage scans use the registered external service name and version when requesting metadata, and report services that could not be scanned.

## Generate commit messages with Claude Code again

Generating a Summary and Description with Claude Code or EPAM CodeMie no longer fails with "error_max_structured_output_retries". The draft is requested as plain text, as it already is for the other providers.

## Use the selected topic as conversation context

Selecting a topic in the chat updates the context estimate, the next request’s history and the Flow filter for the same conversation.

## Show request context in a new conversation

The context bar reports the enabled system and project blocks in KB before the first chat message and updates when the context selection changes.

## Keep Git reviews in their own topic

A Git review sent to the main chat starts a Git review topic with clean conversation context. Follow-up questions in that topic use the review's own history.

## Restore review conversations clearly

Continued conversations show the reader's review question without expanding the review instructions and selected changes into the chat message. The full request remains available in the log and model context.

## Keep the post-commit Push action compact

After a commit, Push appears in place of Commit and disappears after a successful push.

## Keep continued conversations visible in logs

Conversations continued on a later day appear in the selected day's logs and chat history. The open history refreshes after a chat response, and the assistant can read the configured VERTEX log folder through local read-only tools.

## VSIX 0.9.130

The VS Code extension version is 0.9.130. The VSIX is built after the version changes are approved.

## VSIX 0.9.129

The VS Code extension version is 0.9.129. The VSIX is built after the version changes are approved.

## VSIX 0.9.128

The VS Code extension version is 0.9.128. The VSIX is built after the version changes are approved.

## Restore MF0.AI chat in VS Code

MF0.AI is available again in LLM Providers. Its text models can request VERTEX tools and use the returned results to answer in chat.

## VSIX 0.9.127

The VS Code extension version is 0.9.127. The VSIX is built after the version changes are approved.

## VSIX 0.9.126

The VS Code extension version is 0.9.126. The VSIX is built after the version changes are approved.

## Show the orchestrator stop in Session Logs

The session log and Flow show one stop event with its reason, including when opening older logs. Direct execution can make more than 32 tool calls.

## Keep chat controls visible in light themes

The chat input, selectors and System context control use theme borders.

## Keep the MCP selector compact

The chat MCP selector keeps its width compact and retains full server names in the list and hover text.

## Keep the Jev context field visible in light themes

The Context field uses the theme’s panel border when the input border is undefined.

## Open Jev in its own tab

The Jev form and history open in a dedicated editor tab. The model picker sits inside the form, and question fields grow with their text. Folder controls stay together and SAP selectors sit to their right.

## Compact the SAP controls in the chat header

**Jev Decisions** sits at the right of the first row. When SAP is enabled, its selectors and the SAP Tools launcher share the second row. The selector labels appear on hover, and their borders follow the active theme.

## Show the decision model in Auto

The chat shows the selected Jev model on the **Auto (Jev)** button.

## Show the SAP tools button in SAP context

With SAP enabled, the chat header shows **SAP Tools** beside the Jev launcher.

## Clear context checkboxes in Void

Disable all clears the visible context checkboxes. Restore selection brings back the previous choices. Close the menu with **Close** or Escape.

## Rename the VS Code extension

The VS Code extension is displayed as **VERTEX AI Agent + SAP MCP/TOOLS**. The VERTEX sidebar view is titled **AI Agent + SAP MCP/TOOLS**.

## Keep the edit animation across successive changes

The chat keeps the edit animation visible across consecutive Edit and Write calls.

## Restore Skill match requests in Jev history

Previous Jev requests can reopen the skill match and VSIX version decision separately. The Jev history also offers a request type filter. Use **← Back to chat** to leave Jev and keep the draft. Right-click **Folder** to add reference folders.

## Open Jev and manage system context from chat

Use Jev to open the decision form and restore saved requests. The model picker shows why a decision provider is unavailable. Use SAP and Folder at the top of the chat to enable those sources. The system context icon beside the model selector manages the primary folder and reference folders. In Jev mode the conversation history becomes **Previous Jev requests**, with the same search, period picker and list. The System context button shows Full, Partial, or Void and lets you turn request blocks on or off and open them for editing. The Jev and context buttons show help on hover and keyboard focus.

## Refresh the chat request timer

The VS Code sidebar shows the active request time in a compact themed display.

## Choose a period for previous conversations

Previous conversations use the same date periods and navigation as Session Logs.

## Open Jev review requests for testing

Use **Test in Jev chat** beside **Rerun** in a review result to edit its request in the Jev panel.

## Show Jev which code changed

ASK Jev receives removed and added lines with their change markers when assessing a review.

## Report edits that leave files unchanged

The VS Code chat tells the assistant when Edit or Write leaves the file unchanged.

## Report missing file paths in Read

The VS Code chat's project Read tool now asks the assistant for a file path when its call omits one.

## Keep provider switching available

The VS Code chat keeps the provider selector visible while models load or when the selected provider has no available models. Review actions stay available when one provider’s model catalog fails. A message returned to the chat input remains a draft without a notice under the model selector.

## Choose a date for conversations

The sidebar opens today’s conversations by default. Use the date picker or arrows to browse another day.

## Open the current VSIX run in live Flow

The progress animation opens the current request even when it is a VSIX skill request hidden from the normal log list.

## Keep the request timer running

The chat timer now counts continuously until the response finishes, including while the assistant changes tasks.

## Open live Flow from progress animation

Selecting the progress animation opens the current live Flow, including during reasoning and tool activity.

## Open live Flow from the running prompt

The history mode controls are below the message field. During a request, Stop replaces New conversation; click the animated VERTEX logo to open live Flow.

## Show live Flow steps promptly

Live Flow shows recorded tool calls immediately and labels inferred Codex tool groups without an empty model round.

## VSIX 0.9.125

The VS Code extension version is 0.9.125. The VSIX is built after the version changes are approved.

## Choose the Jev model from Auto

Right-click the selected Auto (Jev) control to choose its decision model. The selected model appears in its tooltip; Shift+F10 opens the choice from the keyboard.

## Keep Codex Flow sections in live and saved logs

Codex tool calls stay in the same sections as a request runs and when it is reopened from history. Consecutive Edit calls appear in a dedicated Edit group.

## Report a missing path when editing project files

Edit and Write now tell the assistant to supply the target file path when it is missing.

## Hide VSIX skill requests in conversation logs

The Logs list hides recorded skill requests and standalone VSIX commands by default. Enable Skill requests to show them.

## Clarify project edit access for Codex in Folder mode

When Edit or Write is available, VERTEX tells Codex to use those tools for project changes under VERTEX review.

## Check technical reviews for hangs and infinite loops

The built-in Technical review prompt now requires checking hangs, infinite loops, cyclic traversal and recursion, unbounded retries, unresolved waits and blocked UI work. It explicitly asks for progress and exit checks, including empty data and error paths, plus cancellation or timeouts for long-running work.

## Show models in the Session Logs conversation list

Conversation rows now show model names instead of provider names. Hover a model name to see its provider; conversations that used several models show each name once. The separate Jev link remains available.

## Fix VS Code freeze when opening VERTEX chat

The VERTEX panel now opens with an empty conversation history. The current-topic filter shows related topics when their metadata is available.

## Keep existing reviews available without a save folder

An unset `vertex.review.folder` no longer blocks links to reviews already saved in SAP or the earlier default `.vertex/reviews` location. A folder is still required when saving new file based reviews.

## Choose a required folder for file reviews

File based code reviews now require `vertex.review.folder`. **VERTEX: Choose Review Folder** opens a folder picker, and a missing-folder message offers a direct link to the setting.

## MCP update button follows the selected server

The chat toolbar shows **Update** only when the selected MCP server has a newer package version. Updates for other servers remain available in the MCP Servers window.

## VSIX 0.9.124

The VS Code extension version is 0.9.124. The VSIX is built after the version changes are approved.

## VSIX 0.9.123

The VS Code extension version is 0.9.123. The VSIX is built after the version changes are approved.

## VSIX 0.9.122

The VS Code extension version is 0.9.122. The VSIX is built after the version changes are approved.

## 2026-11-25 — Restore new conversations in Session Logs

New conversations remain visible when Session Logs or chat history is filtered by their folder, SAP system or Zero context. Existing logs hidden after the web-intent change are readable again without rewriting the files.

## 2026-11-25 — Authorize native web tools

Claude Code and CodeMie now authorize their built-in web-search tools when VERTEX routes a request to live web search, preventing unavailable-tool replies.

## 2026-11-25 — Native web search providers

Web mode no longer uses Vercel AI Gateway. Codex uses live search and Gemini API uses Google Search grounding.

OpenAI API now uses its native Responses API web search and returns source links.

## 2026-11-25 — Jev chooses Web mode

Jev now decides whether a request needs current public-web data, replacing fixed keyword rules for weather, prices and other live information.

## 2026-11-25 — Search live weather by default

A direct weather question, such as “Какая погода в Ромнах?”, now starts Web search automatically. Climate and typical-weather questions remain ordinary chat.

## 2026-11-25 — Native web tools for Claude Code and CodeMie

In VS Code, live-web questions sent through Claude Code or CodeMie now receive Claude’s built-in `WebSearch` and `WebFetch` tools. This does not require a Vercel AI Gateway key; other providers retain the Gateway search route. “Без интернета” and equivalent opt-out wording still keeps the request in ordinary chat.

## 2026-11-25 — Current weather opens Web search

In VS Code, a request for the current weather now opens Web search automatically, so the answer can use live sources. Claude Code and CodeMie use their built-in web tools; other providers use the configured Vercel AI Gateway model and key. “Без интернета” and equivalent opt-out wording still keeps the request in ordinary chat.

## 2026-11-25 — Web search in Zero context

In VS Code, explicit web searches now work in Zero context with Vercel AI Gateway, without exposing project or SAP context. Search remains a separate, potentially billed operation.

## 2026-11-25 — Compare short replies with topic choices

For short requests, Jev selects from existing topics or a new task while considering the full preceding question and answer, including offers to continue. History remains available after this check.

## 2026-11-25 — Preserve context when topic comparison is uncertain

Topic routing compares each topic's label and bounded initial and latest exchanges. If no topic matches a short request, a second Jev check compares it with the full previous question and answer. A matched or new topic is assigned; history is retained when the second check runs or an exclusion is uncertain.

## 2026-11-25 — Show automatic first-topic creation in Logs

Logs & Cost and Flow now identify the first topic as automatically created when there is no prior conversation, and state that Jev was not called. Existing recorded logs are supported.

## 2026-11-25 — Jev topic assignment in every context mode

When the selected Jev decision model is enabled and available, chat requests receive topic assignments even with Full history or Zero context selected. These modes retain their complete-history behavior; Auto (Jev) alone filters history by the selected topic.

## 2026-11-25 — Hide skill requests in Logs

Requests matched to a skill are hidden by default in Logs & Cost. The **Skill requests** checkbox shows them again; their usage remains included in totals.

## 2026-11-25 — Simpler topic-routing input

Topic routing compares the current request with each earlier topic in a separate decision question. The shared request contains only the current prompt, its screenshot recognition and review file names; earlier questions and answers are in the comparison questions. The comparison no longer offers an uncertain answer: when several topics match, the most recently active one is selected and the other matches remain as context.

## 2026-11-25 — Provider usage in Logs

Logs now show CLI provider usage in the same table as Flow, with the original record available below. When one model repeats the run's values, identical figures appear only once; differing values remain visible.

## 2026-11-25 — Correct provider usage numbers

The Flow provider-usage table keeps locale-formatted token counts together in the Value column instead of splitting off their first digit group.

## 2026-11-25 — Round totals and Write previews in Flow

Flow round headers show available model cost, Read result sizes and measured Edit/Write totals, including as results arrive in live Flow. Round 0 also sums recorded preparation costs such as Jev and screenshot recognition; rounds without cost data omit the cost line. New local Write calls can also show a small preview of the actual change when local code logging is enabled.

## 2026-11-25 — Check earlier exchanges for relevance

When Auto (Jev) selects follow-up context, Jev compares previous prompts and answers with the new request rather than looking only for repeated attempts. Session Logs shows each relevance decision and whether the exchange was kept or excluded.

## 2026-11-25 — Read context optimization by exchange

The Jev context-optimization log groups each exchange with its questions, answers and recorded keep/exclude outcome, including the replacement when excluded.

## 2026-11-25 — Keep source rather than old tool logs in follow-ups

Follow-up context retains recognized source-code tool history, while omitting non-source tool details such as old Bash output and logs. The agent can read them again when needed.

## 2026-11-25 — Open Bash output from Flow

Bash result details now offer a link to open the recorded stdout and stderr, or the saved full output file for large commands. Partial recordings are identified.

## 2026-11-24 — Inspect follow-up tool history and avoid a false error

With request logging enabled, follow-up request logs now retain historical tool calls and results, including source; protect these logs as sensitive data. An explanation of application connection errors no longer triggers the local-tool error correction just because it mentions local servers in another sentence.

## 2026-11-24 — Carry tool results into follow-up questions

The active chat now includes recorded tool calls, arguments and results with selected earlier exchanges, so follow-up questions can reuse prior findings. Topic selection and context optimization still determine which exchanges are sent.

## 2026-11-24 — Move Stop to the left of the action row

While a response is running, **Stop** appears at the left of the chat action row.

## 2026-11-24 — Group consecutive Edit rounds in Flow

Flow's Step view groups consecutive Edit-only rounds without recorded Thinking into one visual Edit group, while keeping individual edits and original round details available.

## 2026-11-24 — Exclude Markdown from Jev code review

ASK Jev and Jev block sorting skip Markdown files. They remain available for human review and ASK AI. Automatic code-change verification does not send Markdown either.

## 2026-11-24 — Keep Jev review prompts beside their answers

ASK Jev now places each review decision next to the prompt that produced it. When a file is split into several decisions, the combined file result remains visible as well.

## 2026-11-24 — Number Flow model rounds after VERTEX preparation

Flow reserves Round 0 for VERTEX preparation and numbers model rounds from 1 onward, avoiding duplicate Round 0 cards.

## 2026-11-24 — Keep Context prompt headings in their columns

Long prompt headings in Flow's Context view are now truncated within their own columns instead of overlapping adjacent prompts. The full prompt remains available on hover.

## 2026-11-24 — Group initial Flow tools into a model round

When a CLI log starts with tool calls before its first Thinking entry, Flow groups those calls beneath an inferred initial model round instead of displaying them as separate horizontal cards. Later rounds keep their sequence.

## 2026-11-24 — Keep delayed Flow metadata from merging tool rounds

Flow now keeps tool and Thinking sequences in their own rounds when a provider records response metadata only after the tools finish.

## 2026-11-24 — Keep separate Thinking rounds in Flow

Flow keeps separate model rounds when tool calls occur between their Thinking notes, matching the chronological log.

## 2026-11-24 — Move AI magic beside Stop

The chat keeps **AI magic** in the action row below the message field, beside **Stop** while a response is running.

## 2026-11-24 — Show original Grep and Glob calls in Flow cards

Grep and Glob cards show the original LLM tool call with its arguments and an approximate shell equivalent inside the card, alongside the VERTEX tool result. Model rounds start at 0.

## 2026-11-24 — Keep first-round tools beneath their LLM card

Flow now places first-round tool calls below the matching LLM round when a provider records response metadata after the tools finish.

## 2026-11-24 — Save every tool result in session logs

Session logs now retain complete tool results by default, including Read output, with program source sanitized. Tool calls are recorded with source-free arguments so each result can be paired in Flow. Turn off `vertex.ai.log.toolResults` to keep result summaries only.

## 2026-11-24 — Measure local tool results and code changes in Flow

New folder logs show measured local-result bytes on tool cards, prepared-context bytes on the request card and recorded code-change counts in characters and UTF-8 bytes on Edit/Write cards and the user card. The request details also show sizes of supplied project-rule files and named editor source or selected fragments, including partial texts. With `vertex.ai.log.request`, direct API sessions also retain each serialized outgoing request body and its exact UTF-8 byte size; complete Read results are omitted and counted. Program source and secrets are sanitized. Read content remains omitted from other logs; full other local results are optional. Measurements describe VERTEX's boundary; subscription CLI and Copilot request bodies are not exposed to VERTEX.

## 2026-11-24 — Show VERTEX Round 0 as its own Flow card

AI magic Flow now shows VERTEX · Round 0 in a separate card matching the other diagram cards, with screenshot recognition and Jev stacked below it. The group card has no cost; service cards retain their individual costs. The shared card layout also applies to this non-clickable group: its label stays inside the card instead of appearing above the prompt heading, including when WebGL is unavailable.

## 2026-11-24 — Separate the VERTEX Round 0 heading from service costs

AI magic Flow shows VERTEX · Round 0 as a separate heading above screenshot recognition, Jev and the remaining preparation steps. Each recognition keeps its own name and cost; the heading no longer looks like a recognition card or a cost total.

## 2026-11-24 — Stack user screenshots vertically in AI magic

Flow now keeps the user question and its screenshots in one vertical User column, before VERTEX Round 0, instead of starting a horizontal column for every attachment. This changes only diagram layout; recorded logs and chronological Steps are unchanged.

## 2026-11-24 — Preserve separate model rounds in AI magic

AI magic Flow no longer stacks tools from later LLM rounds under an earlier Thinking card when those rounds have no new Thinking text. Each recorded model round keeps its own column and tool calls, matching the round boundaries in the chronological log.

## 2026-11-24 — Keep AI magic VERTEX groups stable during live updates

AI magic Flow groups preparation immediately, before the first model request is recorded, and aligns its first card with the other columns. CLI usage, automatic verification and Jev change verification share one closing VERTEX column. Review details show file links only in the decision table, without repeating the same list below it.

## 2026-11-24 — Refresh ASK Jev when its decision model changes

An open code review now updates ASK Jev availability immediately when the selected decision provider or model changes.

## VSIX 0.9.121

The VS Code extension version is 0.9.121. The VSIX is built after the version changes are approved.

## VSIX 0.9.120

The VS Code extension version is 0.9.120. The VSIX is built after the version changes are approved.

## 2026-11-24 — Group VERTEX preparation in Flow as Round 0

AI magic Flow now groups screenshot recognition, topic choice, skill search and the prepared model request into one vertical VERTEX · Round 0 column before the model's Round 1. The setup label sits slightly below the lane heading, with service-stage titles in a distinct theme color.

## 2026-11-24 — Focus Jev code review on requirements and syntax

ASK Jev in code reviews now receives the linked requirements and current code in tagged blocks, and asks whether the code implements a requirement and whether it has syntax errors. Multi-file reviews keep their per-file assessments.

ASK Jev results now show saved requirements and code in the review prompt disclosure. Session Logs show Jev's actual question text and render context-optimization inputs as policy, current request and expandable prior exchanges.

Diffs no longer pair unrelated lines just because they occupy the same position. Inline replacements require at least two shared non-whitespace characters at the start or end; otherwise removal and insertion are shown separately.

## 2026-11-23 — Space and distinguish the prompt heading in AI magic Flow

AI magic Flow now adds a small inset above the prompt heading and colors the “Prompt N:” label separately from the question text.

## 2026-11-23 — Keep chronological tools visible as separate operations

Steps (chronological) now shows each LLM round and each tool call/result as separate numbered entries. Tool operations are indented one level beneath the round; their arguments and result remain available by opening the operation, instead of hiding the operation itself inside the round.

## VSIX 0.9.119

The VS Code extension version is 0.9.119. The VSIX is built after the version changes are approved.

## 2026-11-23 — Put Flow process labels on their first cards

AI magic Flow now keeps “Prompt N: question” on one line, removes the separate prompt/question captions, and raises the Step cards to the top of the lane. Round/model and Vertex processing labels are shown in the first card of each process instead of as detached captions.

## VSIX 0.9.117

The VS Code extension version is 0.9.117. The VSIX is built after the version changes are approved.

## 2026-11-23 — Restore LLM rounds with their tool calls in Flow

AI magic again shows each tool-calling LLM round as its own processing step, with the tools launched by that round stacked beneath it instead of placing the LLM card in one column and its tools in a separate VERTEX column.

## 2026-11-23 — Restored chat questions show the timestamp like new ones

Questions restored from a historical conversation in the chat now show their time on the right, in the same muted style as a newly sent question, instead of inline as “You · HH:MM: …”.

## 2026-11-23 — AI magic updates an open log window

Clicking AI magic while the Logs & Cost window is already open now brings that window to the current chat run's live Flow, including a run started after **New conversation**. Before, the open window stayed on the previous conversation.

## 2026-11-23 — Timestamp user questions in chat

Chat questions show a small, muted timestamp aligned to the right of “You”; questions from earlier calendar days also show the date. The conversation list of historical chats and the “Continued from the session log” line use the same format: HH:MM for today, DD.MM.YY HH:MM for earlier days.

## 2026-11-23 — Keep chat responsive and follow new AI magic rounds

Chat submissions are no longer blocked while the model catalog is loading; model selectors stay hidden until the available choices are known. Live AI magic smoothly follows newly added rounds to the right unless the user has manually paused following; a panel resize no longer makes that movement jump instantly.

## 2026-11-23 — Keep chat available when no AI model is configured

When no provider or model is available, the model controls no longer obstruct the chat input or prevent sending a question. Model-only controls stay hidden while the provider catalog loads and after an empty/error response.

## 2026-11-23 — VERTEX diff alignment in transport reviews

Transport review code views offer **Standard diff / VERTEX diff**. VERTEX alignment keeps repeated statements in order when a block is commented or uncommented, instead of greedily matching a later statement. Whole commented blocks no longer revert to Standard pairing above 64 lines. Switching does not rebuild the review or change saved decisions.

## 2026-11-23 — Rebuild selected objects in a transport review

Tick objects in a saved transport review and choose **Rebuild selected objects** to recalculate just those objects. Other review results and decisions remain intact.

The VS Code extension version is 0.9.116. The VSIX is built after the version changes are approved.

## VSIX 0.9.115

The VS Code extension version is 0.9.115. The VSIX is built after the version changes are approved.

## 2026-11-23 — Consistent tool-call numbering in Flow

AI magic and Flow now number only tool calls within a request, alongside the existing round numbers. Other event cards and the chat's working status no longer show conflicting step numbers.

## 2026-11-23 — Clear AI magic for a new conversation

An open live AI magic view clears when you start a new conversation and shows its first prompt as it is logged. Pressing **AI magic** again reloads the open window for the current request; explicitly opened historical views remain pinned until you choose AI magic.

## 2026-11-23 — Compact Step cards

All Step cards are half as tall, leaving more steps visible; select a card to see its full details.

## 2026-11-23 — Clearer AI magic details

Provider usage is displayed as a table, and screenshot recognition shows its description instead of structured JSON. Step cards share a consistent height; newly recorded tool batches appear in sequence in live Flow.

## 2026-11-23 — AI magic during screenshot recognition

The running chat's full-screen Flow button is now **AI magic**. It can be selected before or during screenshot recognition: the live log opens as soon as the session is available and updates as recognition proceeds.

## 2026-11-23 — Show operation results on Flow cards

Flow tool cards now prioritize the recorded result instead of the request. Bash cards show the exit code and output when available; select a card to see the command and full recorded details. Edit cards retain their change preview when a result is recorded.

## 2026-11-23 — Show panel model names in Flow

Flow shows the model's panel name, such as `GPT-6.1 Terra`, rather than its technical ID when that name is available. Older logs use the loaded provider catalog when it has an exact match; otherwise they keep the recorded ID. Tool-round cards also have more room for their text.

## 2026-11-23 — Readable Flow cards and provider usage

Step cards have more visible theme-aware borders and compact empty event cards. Provider usage cards show recorded run cost and token counts instead of a generic label; select a card for model breakdown and the original JSON. CodeMie prices are identified as estimates.

## 2026-11-23 — Honor shell autoapproval in the selected project

With `vertex.ai.shellWithoutAsking` enabled, Code Agent commands and builds in the selected project no longer ask for Allow, including before a review copy exists. Working-copy commands also remain automatic. Other execution folders still ask; file review and the requirement to Apply pending edits before a project build are unchanged.

## 2026-11-23 — Follow new chats in the live log window

The live Logs & Cost view opened from a running chat switches to the new conversation when its first prompt is logged after **New chat**, keeping the selected Logs or Flow mode. Explicitly opened historical conversations stay pinned instead of following the active chat.

## VSIX 0.9.114

The VS Code extension version is 0.9.114. The VSIX is built after the version changes are approved.

## VSIX 0.9.113

The VS Code extension version is 0.9.113. The VSIX is built after the version changes are approved.

## 2026-11-23 — Compact Flow tool rounds

Step groups each model round that calls tools into one VERTEX column, headed **Round N**. A short model-processing card shows the panel model name and tool-call count above the calls, without repeating their requests. Tool and model details still open on selection; text-only model rounds retain their previews.

## 2026-11-23 — More text in Flow cards and panel model names

Thinking cards now use their body for a longer text preview instead of squeezing the excerpt into the heading. Model response previews also show more text. Flow uses the model selection recorded from the panel (for example, `gpt-6.1-sol`), rather than replacing it with the provider's dated response ID; exact response metadata remains available in details. Logs without a recorded selection retain their recorded model name.

## 2026-11-23 — Distinguish Flow model rounds and connect steps

**LLM processing** cards now show a round number, a short tool-purpose or response preview, the response type and recorded input/output tokens. Metadata-only rounds are identified explicitly. Step connects consecutive cards with directional lines, including transitions between User, model and VERTEX columns; these indicate recorded order, not inferred dependencies.

## 2026-11-23 — Screenshots during processing and readable command approvals

Screenshots sent while chat is working now use the existing recognition animation in a separate progress item, and their factual descriptions reach the next model step. Screenshot-only additions are accepted; if the current request cannot accept an attachment, it is restored in the input instead of lost. Command approval keeps a short heading and places the full command and folder in the native dialog's detail area instead of its oversized heading.

## 2026-11-23 — Open model response details in Flow

The **LLM processing** card now opens the associated logged model text and tool calls with their results, instead of reporting that no detail body was logged. Response metadata remains available; metadata-only steps explicitly explain that no associated text or tool calls were recorded.

## 2026-11-23 — Keep Flow positioned during live log updates

Flow Step retains its horizontal and vertical position when session logs refresh instead of jumping back to the beginning. Live following continues smoothly toward newly added columns; scrolling back to read earlier steps still pauses following.

## 2026-11-23 — Screenshot animation in Zero context

Attached screenshots now start the existing recognition animation in Zero context before the model request. This mode still sends images directly to the selected model without tools, project/SAP context or Jev routing.

## 2026-11-22 — Label Flow steps by user and model

Flow Step now starts with a **User** column, shows each screenshot as its own compact tile after the question, and labels model-side steps with the model recorded for that request. Screenshot recognition and other technical operations remain under **VERTEX**.

## 2026-11-22 — Continue a topic from Session Logs

Continuing a saved topic keeps its conversation visible while it is restored. After sending a follow-up, the chat returns to Current topic so the new exchange remains visible even if Jev routes it elsewhere. The thinking animation stays beside the latest thinking text as it grows.

## VSIX 0.9.112

The VS Code extension version is 0.9.112. The VSIX is built after the version changes are approved.

## Flow Step view

Flow's **Step** mode now has a prompt list, so any request in the conversation can be inspected as a left-to-right sequence of user input, VERTEX operations, model requests, tool calls and results, and the final response. The user prompt starts the flow and includes compact screenshot tiles when observations were logged. Screenshot recognition and Jev operations group with VERTEX work; the LLM request is the final handoff card in that group. Other consecutive events on the same side share a vertical level. Cards keep a readable width and scroll horizontally when a request has many steps. Tool cards show Edit previews as line-by-line diffs with removed and added lines visually distinguished, or show a short request/result excerpt when available, instead of the generic “Tool call and result” label. LLM request cards include the user prompt, and Response cards show the model answer in green. Image-recognition requests show their recorded result at the end.

## VSIX 0.9.110

The VS Code extension version is 0.9.110. The VSIX is built after the version changes are approved.

## VSIX 0.9.109

The VS Code extension version is 0.9.109. The VSIX is built after the version changes are approved.

SAP and Folder can now be enabled together in the chat. A request can use local project files and Git reviews alongside the selected SAP system, editor and MCP tools, without switching modes between requests. Zero context remains exclusive.

Jev results in Session Logs now include **Rerun** and **Test in Jev chat** actions when their saved decision input is available.

## VSIX 0.9.108

The VS Code extension version is 0.9.108. The VSIX is built after the version changes are approved.

## 2026-11-21 — Wait for MF0.AI text results

MF0.AI text requests now follow the asynchronous generation through HTTP 202 and poll its generation ID until the result or a terminal error arrives. Completed text, returned cost and generation ID are recorded; polling uses GET without an idempotency key.

## 2026-11-21 — Add MF0.AI model IDs manually

Removed MF0.AI's fixed model catalog and all model availability checks. In LLM Providers, enter a model ID and select Add; adding is local and does not call MF0.AI. Previously prefilled MF0 model selections are cleared once so only IDs added by the user remain. The chat continues to use the asynchronous generation endpoint.

## 2026-11-21 — Show MCP startup animation on first SAP request

When Folder mode delayed an MCP server start until the first SAP request, the chat showed only its generic working indicator. It now shows the same server startup animation (including the server name) while `prepare()` starts the selected MCP server, then returns to the thinking scene after connection.

## 2026-11-21 — Discard assistant changes from review

Decline now discards a selected assistant file change when Apply is selected, without sending a rework request. Delete Declined removes only the marked files while leaving others pending. Decline All marks every file, and Delete All Changes removes all pending assistant edits after confirmation. Closing a review offers deletion even if no files were marked; a multi-file review can choose which files to delete while keeping the others for later. These actions leave the user's folder unchanged for declined files.

An explicit correction to the preceding task now stays in that task's topic when it is the only retained topic despite a low routing confidence. Git History can also recover that link from existing logs. ASK Jev assesses the latest requested change in the current diff, with earlier requests as constraints, so a small follow-up is not judged as though it had to recreate all earlier work.

## 2026-11-21 — Project picker and topic-aware Jev review

Folder mode can now choose a project from the VERTEX panel without opening that folder as the VS Code workspace. The picker offers workspace folders, recently chosen folders and automatic selection from the active file. Git History and builds use the selected project.
Assistant change reviews now offer ASK Jev for the whole review and each file, alongside block checks. Jev receives the user requests in that conversation topic and judges the visible diff against the latest refined task. A request to restore the previous task after a pull stays in that task's topic, so its prompts remain together. Git History ASK Jev finds the latest saved Edit, Write or approved Review for each changed file, then sends all user requests in the recorded topic and its dependencies; a whole diff can include multiple linked topics. This also keeps the original task visible for older logs that recorded a restoration as a separate topic, including after reopening a project with an empty current chat. A continuation of an unassigned exchange now gives the preceding unassigned chain the same topic, including low-confidence continuation decisions. Flow colors the LLM request blue and the response green.

## 2026-11-21 — Recover an Edit with escaped quotes

If an assistant sends literal JSON quote escapes in `Edit.old_string`, VERTEX keeps the failed Edit in the log, checks whether removing those escapes produces one exact match, and records a separate retry. The retry result tells the assistant what VERTEX changed; a failed retry returns its actual error. Recovery prompts also state the last tool error and that folder tools remain available.
Jev's change check now receives the earlier user requests in the routed topic along with a short follow-up such as “repeat the changes”, so it can judge the diff against the actual requested edit.

## 2026-11-20 — Compact Logs & Cost header

Refresh now sits beside the Logs & Cost heading. Log Settings is a gear button with a hover tooltip.

## VSIX 0.9.107

The VS Code extension version is 0.9.107. The VSIX is built after the version changes are approved.

## VSIX 0.9.106

The VS Code extension version is 0.9.106. The VSIX is built after the version changes are approved.

## 2026-11-20 — Keep pending review available on Windows

VERTEX now recognizes the same project folder across Windows path casing and aliases, so a pending review no longer blocks further edits in that folder as though it were a different project.
When a model reports a local connection error after successful file-tool calls, VERTEX sends it back to finish the task using the recorded results.

## VSIX 0.9.105

The VS Code extension version is 0.9.105. The VSIX is built after the version changes are approved.

## 2026-11-20 — Group Flow operations under Thinking

Flow Steps now places each Thinking entry and the following tool operations in the same block, with compact, clickable operation cards. Each new Thinking entry starts a new block.

## 2026-11-20 — Count deleted rows in review developer totals

Reviews built from ADT with blame enabled now include deleted rows in each developer's totals, so deletion counts agree with the object totals. Modified rows continue to count once as modifications.

## 2026-11-20 — Show chat request duration

The chat shows elapsed seconds beside its working status while a prompt is running, then hides the timer when the response arrives.

## 2026-11-19 — Build the VSIX without a second model call

In the VERTEX repository, a VSIX request now lets Jev choose whether to build the current version or increase it first. VERTEX itself computes the new version and shows the file diff for Apply; after all version files are applied, it runs the packaging wrapper. An explicit version in the request is used as written.

## 2026-11-19 — Correct Codex model and effort selection

For GPT-6 Codex models, the former minimal effort selection now maps to the supported none value, and the picker offers none through max. A request sent while the model picker still says Loading uses the configured model instead of sending the placeholder to Codex.

## 2026-11-19 — Keep generated answers complete in logs

With answer logging enabled, Logs & Cost now retains a model's complete response, including code generated only in chat. Such code is not replaced with a placeholder or a link to a nonexistent repository object. Secret masking still applies.

## 2026-11-19 — Prepare review copies only when editing

Folder chat now reads the main project immediately. A Git review copy is prepared on the first Edit or Write, or before an in-place `sed -i` command. Later reads of changed files use the copy; unchanged files continue to come from the main folder. A folder without a review copy rejects `sed -i` instead of changing the original source.

## 2026-11-19 — Show project preparation in chat

Folder chat now says when VERTEX is preparing its review working copy and syncing project changes. Long Git preparation no longer appears as unexplained model thinking.

## 2026-11-19 — More context for Jev change checks

Before a code review, Jev now receives the resulting source of changed text files alongside their complete diff when it fits the decision limit. This lets it inspect surrounding code instead of judging isolated changed lines. Oversized source is marked as omitted; the diff remains complete.

## 2026-11-19 — Avoid redundant recovery after uncertain review

When automatic file checks pass and there is no unresolved tool failure, an uncertain Jev verdict no longer starts a second agent attempt or asks the user to continue. An earlier failed edit followed by a successful edit of the same file counts as resolved. The change still waits for the normal human diff review and remains marked unverified until there is enough evidence.

## 2026-11-19 — Long Codex tasks stay active while progressing

VERTEX now restarts the assistant timeout whenever Codex sends an update. Approvals, tests and other long tasks can continue past the original 20-minute total limit when the agent remains active. A silent run still times out, and Stop remains available.

## 2026-11-19 — Live conversation logs in VS Code

An open Logs & Cost window now refreshes automatically as conversation logs change, including new questions, answers, recorded steps and usage. The selected conversation, Logs/Flow mode, prompt page and open disclosures are retained. Hidden windows catch up when shown again.

## 2026-11-19 — Expired command approvals and chat status

When Codex finishes before a command approval is answered, VERTEX now retires that approval. Pressing Allow later cannot start the old command. The chat also shows one Working status instead of two while the first progress update arrives.

## 2026-11-19 — Codex reasoning summaries

VERTEX now requests an available reasoning summary from Codex CLI and shows it in the chat's colored thought stream. The summary is labeled as such; the model's private reasoning remains unavailable.

## 2026-11-19 — One chat stream for model thoughts and answers

The chat now shows streamed model thoughts and answer text in arrival order in one response. Thoughts use a separate theme color; answers keep the usual green styling and formatting.

## 2026-11-19 — Skill matching follows the routed topic

A short follow-up such as «еще раз» now resolves its conversation topic before project skill matching. When the topic is Build VSIX, the skill matcher can recognize a request to repeat the build without requiring the user to name VSIX again.

## 2026-11-19 — Full-window conversation logs

Clicking a conversation in Logs & Cost now opens its prompts across the report window. Logs | Flow switches between details and graph in the full-window view. Back returns to the list with filters and scroll position intact; Refresh reloads the open conversation, keeping its view; the compact header also retains Continue and Tag topics (Jev).

## 2026-11-18 — Push and PR in Git History

The Git History header has **Push…** and **PR…** buttons beside Refresh. They open the same dialogs as on the Uncommitted changes page: Push sends the committed current branch to a remote, PR opens GitHub's pull request page with a title and description (AI can draft them). Unpushed commits are marked before the hash; the list reloads after a push. Included in 0.9.103.

## 2026-11-18 — Technical documentation prompt

The built-in Technical documentation prompt is rewritten in the form the team uses: it starts with the Business Requirement, then Solution, Created objects, Modified objects and rules for documenting objects, and ends with `TR details: TR name`. Diff evidence is still read from `+` and `-` lines only. The line appended to the prompt now reads `TR details:` instead of `TR Details:`. A user `technical-documentation.txt` still overrides the built-in text.

## 2026-11-18 — 0.9.103: Release

Advanced the VS Code and Eclipse version metadata to 0.9.103. The entries above this heading are the changes in this release.

## 2026-11-17 — Chat Stop in the log

Stopping a chat request is no longer logged as a failed request with empty usage. The session log now says the request was stopped by the user and which completed calls carry cost; for OpenRouter the key-limit (cost) figures are refreshed after a stop.

With an API provider, Stop no longer cuts a model call that is already running. VERTEX lets that call finish, skips its tool calls, tells the model the user is pausing and asks for a short wrap-up, so the call's usage and cost are counted and logged. Other assistants, and any call that has not finished after 90 s, still stop at once.

With Claude Code and EPAM CodeMie, a stopped request now records the tokens of the model calls that finished before Stop. The log no longer says that no usage was reported. For CodeMie, the log and **Logs & Cost** also show an estimated cost (≈) at Anthropic list prices. This is not the CodeMie bill.

The final assistant message in a stopped request now carries the actual token counts and cost, not all zeros. **Logs & Cost** displays the correct usage and estimated cost for stopped CodeMie conversations.

## 2026-11-18 — 0.9.102: Release

Advanced the VS Code and Eclipse version metadata to 0.9.102. The entries above this heading are the changes in this release.

## 2026-11-17 — 0.9.101: Release

Advanced the VS Code and Eclipse version metadata to 0.9.101. Rebuilt the VSIX.

## 2026-11-17 — 0.9.100: Release

Object Navigator for packages and transport requests now has **Copy context**. It copies the loaded tree for pasting into an external assistant on systems without AI; folded branches and truncated output are called out so partial context is clear.

Advanced the VS Code and Eclipse version metadata to 0.9.100.

Session logs now keep each streamed Claude Code/CodeMie thinking or reply-text block together as one chronological part, rather than splitting it into timer-sized fragments. Parts are saved at block/type boundaries, before tools, and when a run ends, including stopped or failed runs. Logs → Steps (chronological) displays Thinking and Assistant text between tools. Answer logging must be enabled. Every new JSONL record also carries a monotonic sequence number for unambiguous ordering when timestamps are equal.

Logs' Providers column now shows the model's own name. Before, it showed the route a proxy adds to the name, so CodeMie conversations listed `codemie-gpt-6-luna-2026-09-22` or `openai.gpt-5.6-sol` next to the provider that was already shown.

Logs now automatically re-sorts the conversation list by last prompt time after changing the Commit message or other technical-conversation filters. Previously, newly shown conversations appeared in their original order until manual column sorting.

AI Review is now part of the main chat; the separate Main / AI Review mode is gone. ASK AI in Assistant changes opens an **AI Review** box above the chat input. It has the same settings as before: review type with its prompt, requirements, Copy prompt, Prompts… and Check again. Each review question and answer appears in the chat as a step marked **[AI Review · …]**. The review still has its own conversation without the main chat history or tools. **×** closes it, and **Discuss in chat** hands an answer to the next chat question. In Logs, each AI Review question is a row of the conversation, marked **AI Review**, between the chat questions in time order. It is no longer hidden inside a question's Steps.

Flow now shows the price of each technical step (screenshot recognition, Jev routing and similar) on its own block, with the token breakdown in the tooltip. Historical logs use the same view, so they show it too when the step recorded usage.

The VSIX build skill now uses one packaging command for an unchanged version. On success VERTEX returns the verified artifact path without sending the noisy packaging preview to the agent; the full output stays in VERTEX Build and its log file. Failed builds keep diagnostic previews.

Flow now shows actual new input, cache-read input, output tokens, and available cost for each request lane. It marks unavailable or partial prices instead of treating the context-saving estimate as money spent. Skill matching remains an extra decision; normal Jev topic routing still assigns the topic, then the skill takes priority over conversation history sent to the model.

Flow Context now hides excluded history blocks for every request, including topic and duplicate routing. It keeps the included blocks and summarizes omitted history by percentage. Skill-matched requests continue to show a single percentage card.

Logs now shows Previous/Next beneath each 30-question page as well as above it, so later questions remain reachable after scrolling through a long conversation.

Experimental VERTEX project skill: Jev matches the current request against skill names and descriptions. When the VSIX build skill matches, VERTEX sends its procedure and the current request with no previous chat prompts. Flow attributes estimated conversation-history reduction to the skill separately from topic and duplicate selection. No VSIX was built.

Replay of the actual 15:24 Jev answer found the runtime bug: binary noul answers have a Yes probability but no separate confidence field. Removing the nonexistent-field requirement yields 20 excluded exchanges. The first failed build had 67% replacement probability, so a narrower resolved-failure rule (failed-success probability <=20%, representative-success >=90%, replacement >=65%) removes it while the ordinary threshold remains 80%. The final replay retains exchanges 1, 2, 4 and 25: review, fix, version change and one successful build. It excludes 21 of 25 exchanges, saving approximately 2,672 history tokens. The --recorded --assert-vsix replay gate passes; 55 targeted tests pass. A fresh extension run is still needed to confirm the installed build reflects this fix.

The latest saved Jev audit exposed a binary-answer integration bug: Jev returned Yes probabilities but no separate confidence field. Requiring both made verifiedCandidates=0 and kept all 25 exchanges. The selector now uses the Yes probability for binary decisions. Replaying that actual recorded Jev response selects exchange 25, drops exchanges 5–24, retains five exchanges, and estimates 2,542 history tokens saved. The previous successful audit removed nine exchanges; this replay improves the same repeated-build case. A regression test covers responses without confidence. A fresh extension run is still needed to verify the corrected runtime path.

The duplicate audit now asks independent binary Jev questions for verified success and supersession, then selects the best verified representative in code. This avoids a low-confidence choice among many similar successful exchanges. The saved 22-exchange build replay presents 22 candidates, including unanswered and untagged attempts; the human-labelled oracle removes 14 build repeats and retains only exchange 22 of the 15 build-related exchanges. The live Jev response remains to be measured with a configured key.

The replay stand now includes incomplete attempts and legacy untagged exchanges. On the saved 22-exchange build history, human-labelled Jev decisions remove 14 repeated build attempts and leave one verified build result (exchange 22), while retaining eight exchanges in total. Jev now receives separate binary success and replacement questions, avoiding a low-confidence choice among many similar successes. Future assistant turns record their tool-step count so a verified result with fewer steps can be preferred; older logs do not have that count. This is still an offline oracle, not a live Jev outcome.

The duplicate audit now asks Jev to select one verified successful representative before making binary replacement decisions for the other exchanges. It prefers fewer documented attempts or steps when that evidence exists, then stronger verification and recency. It does not infer an iteration count from a short answer. The saved VSIX audit replays with nine human-labelled duplicate build attempts removed; this is an offline oracle, not a live Jev result.

The saved 2026-11-16 VSIX-build audit had 22 exchanges, 17 comparable candidates and zero high-confidence removals in its latest run. Added a local replay harness for that decision input and a nine-exchange human oracle. The Jev decision now validates the latest completed result and uses independent binary replacement questions, reducing 17-way choice ambiguity; an unverified reference cannot erase history. The oracle replay removes nine repeated build exchanges and retains 13; live Jev quality is not asserted by that offline result.

Context savings now separates topic selection, duplicate removal, and older reconstructed estimates. The Jev duplicate audit treats repeated attempts at one task as superseded by the latest verified success or best-supported result, while preserving distinct requirements and unresolved errors. Earlier audit logs showed only one removal among 14–15 candidates per check; the previous aggregate 27% mixed topic pruning with duplicate removal.

The Context summary now emphasizes total saved tokens and percent with a comparison bar. Each prompt shows its own savings bar; included content has a green section and green cards, then excluded content has a red section and red dashed cards.

Flow Context now totals estimated LLM context savings above the graph. Each request column separates included and excluded content into vertical sections with block counts and token estimates.

## 2026-11-16 — Flow Context

Flow now has a Context view beside Steps. It shows which earlier conversation messages Jev included or excluded for each request, with topic colors, proportional block heights, token figures and the existing Flow zoom controls. Savings compare selected history with the full history for that request.

Older conversations with recorded Jev routing indices and matching saved questions and answers can now display a reconstructed Context view. It is marked as reconstructed; incomplete histories remain unavailable.

Flow now shows a zoom percentage and supports Ctrl + wheel or trackpad pinch around the pointer, from 25% to 300%. Context columns show their request number, topic and question above the token comparison.

Context includes the current question in each column. A first request with no earlier history shows 100% included and zero saved tokens.

Flow Steps now numbers the complete chronological sequence within each user request, matching Logs: linked Jev calls, tools and their paired results, request snapshots, responses, checks and review.

Flow now shows up to 48 requests together in one horizontally scrollable strip, so ordinary conversations no longer stop after 12 columns. Paging remains for longer conversations.

The Logs table now numbers questions within a conversation, continuing from 31 on the second page of a 36-question conversation. Sorting renumbers the displayed order.

Context blocks now identify the source prompt number for each included or excluded user message and answer. The current question carries its own prompt number.

The top of every Flow column now names the prompt number and question. Steps keep the user input and the prepared LLM request as separate numbered blocks. Context numbers its content blocks before showing the source prompt and included/excluded status.

When a topic contains multiple completed exchanges, an additional Jev check can identify repeated attempts and retain the best-supported exchange. Distinct requirements and uncertain comparisons stay in context. Context marks omitted repetitions as Duplicate and links them to the prompt retained in their place.

## 2026-11-16 — 0.9.99: Release

Advanced the VS Code and Eclipse version metadata to 0.9.99.

Logs & Cost displays actual dates directly in the period dropdown: DD.MM.YYYY for days, MM.YYYY for months, YYYY for years, and DD.MM.YY - DD.MM.YY for Monday–Sunday weeks. The selected date updates when navigating with the arrows.

## 2026-11-15 — 0.9.97: reviewed folder commands

The working VERTEX indicator remains visible after an Edit or Write step finishes while the chat continues to run.

VERTEX MCP can now find BSP applications by name or description with `sap_bsp_search`, including the BSP behind a Fiori screen title such as Manage Risks.

The VERTEX chat and standalone MCP can now list BSP folders, read UI5 text resources and find labels or i18n keys in those files. This lets an assistant trace visible text to its source after identifying the BSP.

In Logs, a conversation's Providers column now shows the providers that handled chat prompts. Linked Jev calls remain in the chronological steps and usage totals.

When Jev is unsure which topic a follow-up belongs to, VERTEX retains only the related or uncertain topic exchanges. A correction can also retain its earlier screenshot evidence without pulling in unrelated topics.

VERTEX can now label edited JavaScript blocks with the provider and model that made the change. The markers are added by VERTEX and shown in the normal Review diff. This first pass applies only to `.js` source files.

Steps now shows one flat timeline, sorted by recorded time: screenshot recognition, user request, routing, tool calls with their results, checks and answer. Flow uses the same recorded time order, including recovery after the tool runs that led to it; tool cards show their arguments without model-call hierarchy or repeated labels. The Logs placeholder loads one timeline without a phantom User row, and tool step titles name the operation before its target. Expanding a linked operation shows its recorded result directly, including screenshot recognition text and Jev answers with probabilities. Flow cards show short recognition and Jev result summaries; Continue stays with chats and topics. The chronological list restores separate user, tool, answer and Jev colours and indents expanded details. Opening a chat row loads its timeline immediately. Flow cards open the same recorded details in a theme-aware dialog. Provider usage-only events remain in totals without extra cards in the timeline. Flow marks each prompt topic with a coloured T badge and shows each recorded tool call as a block, with theme colours for user, answer, tools, Jev and VERTEX. Flow now shows Jev change verification and recorded orchestrator decisions as separate blocks; it matches legacy technical calls to the nearest user request by time. Flow now places technical calls inside the user request column, instead of giving each a separate prompt column. Request rows include their linked technical usage and cost; conversation totals are unchanged. New logs give each user request a turn ID and attach screenshot recognition, Jev topic routing and change verification to that ID. Older logs still group by time. Logs lists user requests inside a conversation and merges linked technical operations into their time-sorted timeline, without rewriting old log files. Git working-copy chats offer Bash for commands and builds. VERTEX compares Git snapshots of the real project before and after each Bash command; if files changed there, it opens a read-only diff of just those command changes. Changes in the assistant copy continue through Apply. A project build now stops while working-copy edits await Review/Apply, so it cannot verify an older version of the files. Codex is explicitly told that its native read-only sandbox does not disable VERTEX Edit and Write.

## 2026-11-15 — 0.9.96: chronological steps and scoped change checks

Prompt logs now show recorded events in one chronological Steps view with time and actor labels for LLM, tools, lint/checks, Jev and the global/MCP orchestrators. Legacy repeated-verdict recovery records become explicit orchestrator events; their positions remain intact. New recovery records contain only state metadata. Historical files do not need rewriting, and unrecorded CLI internals are not invented.

Lazy-loaded prompts now start with User and Steps (chronological), rather than displaying the obsolete repeated section list before opening a detail.

Jev's shared check is restricted to performed code changes before human diff review: lint first, then the complete changed hunks and the edit instruction. It no longer judges whole-task readiness or demands a later build, deployment or Apply. Ordinary answers and standalone builds without edits do not invoke this check. Topic routing is separate.

## 2026-11-15 — 0.9.96: recover incomplete tasks and render Jev verdicts

An unsuccessful Jev task check now returns actionable failures to the executor for one recovery attempt under the original permissions and tool limits. Exact Edit failures require rereading the actual file. Static-check repair and task recovery share the same single repair budget. If recovery still fails, the chat explains the stop and asks whether to continue; users can reply in the same chat or switch models first. Task-verification log details use the existing Jev decision table instead of raw JSON, including confidence/probabilities when recorded and readable legacy verdicts.

## 2026-11-15 — 0.9.96: global task completion check with Jev

The VS Code chat now checks final task results with Jev independently of the selected MCP server or MCP orchestrator. Folder builds without edits, SAP tasks, ordinary answers, Web searches and direct navigation receive a separate task verdict. Jev uses recorded tool results and host checks; unavailable or inconclusive verification is shown as unverified. The global VERTEX model workflow and the MCP tool orchestrator are separate layers: staged MCP execution keeps its stage checks, while a direct task gets one final global check. Decisions and usage are logged inside the parent conversation.

## 2026-11-15 — 0.9.96: reliable command results and stage verification

Long local command output no longer stops a build at 128 KB. Output up to 8 KB stays inline; larger output is retained in a permanent file under the VERTEX log folder's `command-output/`, with a compact preview and a clickable file reference in the conversation log. Files are not automatically removed. The chat waits for active local tools before finishing and asks the agent to incorporate results if its reply arrived early. Jev checks each orchestrator stage against its completion checks and recorded evidence; failed or unverified stages cannot silently advance. Orchestrator selection and verification calls are grouped with their parent conversation, including existing logs.

## 2026-11-15 — 0.9.96: graphical conversation flow

Logs & Cost has a new Flow mode alongside Logs and Usage & Cost. Pick a conversation above the graph; requests appear as vertical columns, with their recorded Prompt, Jev, LLM steps, Checks, Answer and Review stages. Stages absent from the log are omitted. Clicking a block opens its original details. Search/date/place filters, prompt paging, zoom and a readable WebGL fallback support long conversations.

## 2026-11-15 — 0.9.96: automatic checks for Code Agent changes

The VS Code Code Agent now checks changed JavaScript, JSON and inline webview scripts before review, whichever model is selected. Project-specific commands can add linters and tests for other languages. Failures go back to the model for one repair attempt; the final answer and log retain the actual passed, failed or unverified result. Unsupported and dynamically generated code is explicitly identified rather than silently called verified.

## 2026-11-15 — 0.9.96: chat sending restored

Fixed Enter and form submission stopping before the question reached the assistant and leaving the chat in its working state.

## 2026-11-14 — 0.9.96: builds in Folder mode

Fixed local builds being blocked when VERTEX Orchestrator is selected as the SAP toolset. Folder mode now keeps the Code Agent file and command tools available, including PowerShell commands on Windows. Existing edit review and command approval remain in force.

## 2026-11-14 — VS Code 0.9.95: Jev selectable again, new topics visible, one model filter

**Jev is selectable in the chat again.** TypeSafe Jev had dropped out of the chat provider list and the **Select AI provider** list on 2026-11-13, so the Jev decision interface could not be opened any more unless it was already in use. It is back, and decision models are now offered in the chat model list of every provider that has them: choosing any Jev model — TypeSafe Jev, Gemini Decision or OpenCode Jev — switches the chat to the Jev decision interface.

**Auto (Jev) is offered for every decision provider.** The **Full history / Auto (Jev)** switch checked for TypeSafe or Gemini by name, so someone whose decision model came from OpenCode never saw it and could not turn topic routing on. It now appears whenever an enabled decision model exists.

**A new conversation topic is visible again.** After **Continue a chat** the panel pinned the restored topic, so an exchange that Jev put under a new topic was filtered out of the message list and showed only in Logs & Cost. The view now follows the new topic as soon as one appears; a topic chosen by hand in **Show conversation** is unaffected.

Config models now uses the same **Hide unavailable** checkbox for every provider. OpenRouter and OpenCode had a three-way **All / Available / Free** switch instead, which behaved and looked differently from the rest; it is gone, and their lists are filtered the same way as Vercel AI Gateway and the others. The separate "Free" view is no longer offered. Eclipse version is bumped with VS Code; the update site is unchanged.

## 2026-11-14 — VS Code 0.9.93: screenshots in chat

Recognising a screenshot no longer fails with "Screenshots need the streaming chat; nothing was sent" for Claude Code and CodeMie. Eclipse version and build are unchanged.

## 2026-11-14 — Logs & Cost, build targets and project rules for the assistant

**Session Logs and Usage & Cost are one window, Logs & Cost**, in VS Code and Eclipse. A **Logs | Usage & Cost** switch and one date range serve both views: the selected day, week, month or year is shown as a real date or named period, alongside calendar inputs and a custom range; previous/next moves through periods. Dates and provider filters survive switching views. Conversation rows show Model and Jev costs separately; CodeMie CLI totals are marked as estimates (≈), not the service bill or project budget spending. Claude subscription estimates are excluded from recorded USD totals. The chat's log button in Eclipse has a new icon and title. Usage & Cost tables support sorting by any column and display USD amounts to at most six decimal places.

**Assistant, local folder work.**
- Bash takes an explicit purpose (`command`, `build`, `artifact`) and target (working copy, real project, or a folder you name). Builds default to the real project and warn that unapplied changes are not included; the log records the folder actually used.
- A build you ask for in the current task (for example without tests) overrides the saved build command for that review.
- The assistant receives the complete AGENTS.md/CLAUDE.md rules and the real log locations with each request, and does not claim a rule is missing from a partial read.
- The working copy is snapshotted through a private Git index: your index, stash and branches are untouched, and unresolved merge conflicts are reported first.
- CodeMie with an empty model catalog now tells you to run `codemie profile login` instead of offering a default model.
- The changes review has **Files** and **Wrap** toggles (file tree, long-line wrapping).
- The editing animation now follows host-controlled file operations rather than an announced CLI tool call. It clears when Edit/Write finishes or a shell command starts, so reading logs does not keep a stale editing spiral.

## 2026-11-14 — Run an MCP tool from the Tools window

The VERTEX Tools window now offers **MCP** as an object type. The name field lists the
servers of `vertex.chat.mcpServers`, and the function picker lists the chosen server's
tools, grouped by the toolsets they belong to. The page that opens builds its form from
the tool's own schema: parameter names as the server writes them, required ones first,
a list where the schema offers a choice, a checkbox for an on/off option, numeric bounds
and defaults filled in. The tool's description is behind **?** beside its name, and every
parameter carries its own.

**Run** calls the tool and shows the answer by its shape, not by the tool's name: rows as
a table, SQL and fenced code with their language, an image as an image, other JSON as its
structure, and anything else as the server's own text. A query answer carries its rows under
a key, beside `columns`, `totalRows` and the statement that ran; that is the same table, in
the column order the answer states, with the counts above it. **Table | Raw** switches between
the view and the server's own text, so a view can always be checked against what arrived. Because nothing is tied to a
particular tool, every tool of every configured server can be run this way, and a new
server needs no further work.

A server offers its tools here once VERTEX has read them - after it has been used in the
chat, or after **Read tools** in the MCP Servers window; until then the window says so
rather than starting the server behind your back. Eclipse runs no external MCP servers,
so the type does not appear there.

## 2026-11-14 — Release 0.9.92: readable tool results and independent Git drafts

Commit and pull request drafts generated with an empty chat now appear as separate log entries. With chat history present, they retain the conversation link. Session Logs shows SAP operation, object and part in call headings, and SQL headings name the source tables. Serialized tool results display normalized text; columns/rows results display as tables with their metadata. Existing log files are read without modification. Tool calls are numbered. Codex turn totals are labelled separately from individual model API calls. SQL links reopen the query in SelecTor, including its joins and filters. Complete rows surviving older clipped JSON results are shown as a partial table; new table logs retain valid JSON when capped. In VS Code, revision links use the original SAPRead VERSION_SOURCE tool and open the result read-only. Chat query responses send up to 100 rows to the LLM by default, configurable with vertex.chat.queryMaxRows, and distinguish provider totals, fetched rows and sent rows; interactive SelecTor is unchanged.

## 2026-11-14 — VS Code 0.9.91: comparable input counts

Session Logs now includes cache creation in New in for conversation and prompt rows, including sorting. Existing logs are recalculated when opened; the original usage counters and cache-write details are preserved. Eclipse version and build are unchanged.

## 2026-11-13 — Release 0.9.90: Jev selects orchestrator tools

Jev now chooses the execution mode together with the function set in one request. Direct execution is the default and runs the whole task without preliminary planning or limiting a five-function task to a small stage set. Staged execution remains available when Jev finds a substantial context or discovery benefit. Logs record the mode. Fixed a repeated operation field that made Codex reject the staged-plan schema before any SAP action.

Stage boundaries now restrict operations as well as function names. Each stage stops after six actions or three consecutive failures. Successful identical reads are reused, including across stages, and cached attempts still count toward the stage budget. Missing capabilities get one bounded recovery; incomplete evidence remains explicit. The plan receives the configured SAP identity, and the log labels counts as tool calls.

VERTEX Orchestrator requires a JSON plan before execution. The host runs its narrow stages in order, keeping SQL SELECT and code reading as a baseline, with at most one specialized VERTEX/ARC-1 function selected by Jev for each stage. Jev uses a compact catalog; the executor receives only selected full schemas and relevant dependency summaries, without full prior stage conversations. Stage results are JSON-validated; blocked or invalid stages do not advance. Original authorization remains fixed, including prohibitions on checks and writes. Logs show the JSON plan, stage results, decisions, deferred tools and usage. Other MCP servers remain excluded.

Every model can now be given its tier's rate limits by hand, in its own row of the model table in LLM Providers: input tokens per minute, requests per minute, or both. Providers state different ones - Gemini's free tier refused a decision with "limit: 50000 input tokens per minute", while a provider that counts calls needs the requests field - so each model carries both numbers and a request waits for whichever is not ready. VERTEX keeps requests for that model inside its limits instead of provoking a rate limit, so the model finishes the work. Each model counts its own minute: one model's spending never delays another, and nothing crosses between providers. It applies to decision models and ordinary chat models alike. An empty cell means that limit is not enforced. A rate limit that states its own delay is still waited out once and asked again, within a minute's cap. Every wait is shown while it runs and recorded with the request, so a measurement can subtract it.

What a budget cannot promise: VERTEX counts only what it spent itself. Another window, another tool or another machine on the same key spends the same quota unseen, a provider may also cap requests per minute or per day, and a restart starts the minute empty. The provider's own answer remains the last word.

A task sent without a configured Jev decision model is now refused at once, before the ARC-1 MCP server is started, instead of after the wait that starting it costs. A model that a failed check marked unavailable is no longer hidden for good: a successful re-check clears the mark, so a decision model an earlier build probed through the wrong endpoint - Gemini Decision 1 among them - returns to Auto (Jev) without editing settings by hand.

## 2026-11-13 — Release 0.9.89

Continuing a log now keeps each answer’s Copy button and usage line inside that answer, so topic filtering hides the whole message. Continue opens the full conversation; continuing a topic shows that topic. The empty-chat hint disappears when restored messages arrive.

Auto (Jev) now offers all enabled decision models grouped by provider, including Gemini Decision 1. The selected provider/model is shared by routing, topic tagging and block assessments independently of the chat model. Decision models show ◇ in LLM Providers only. TypeSafe is omitted from the ordinary chat provider menu. Gemini costs are displayed only when reported by its API.

Related AI Review, block review and commit/PR generation are grouped with the chat without sharing model histories. Separate technical filters start off; only chats and manual Jev evaluation are visible by default. Removed the unused legacy Context optimization mode and its setting; Auto (Jev) continues to use topic routing.

Session Logs now groups screenshot recognition and Jev topic routing/tagging inside their parent conversation, includes their usage in conversation totals, and removes their separate type filters. Jev list-price estimates are included and marked with ≈.

Preserved the tested conversation context filtering and Anthropic cost/image fixes while merging the remote branch. MCP servers on macOS can find Node.js in NVM and Homebrew installations. Eclipse Session Logs packaging excludes host-only model transports from its browser bundle.

## 2026-11-13 — Release 0.9.88: whole tool results, kept questions and a folder filter

Direct Anthropic screenshot recognition now receives the attached image pixels, fixing replies that no image was attached.

Anthropic API cost now appears in Session Logs, Usage & Cost and the chat panel, calculated from actual token usage at published model rates, including cache reads/writes and the Haiku 5.5 long-context tier. Existing Anthropic logs gain calculated costs when opened.

A large tool result is no longer thrown away. A list longer than 100 entries now arrives cut to its first 100 with the number of entries left out, and a result that is still too long is cut with the count of what was not sent, so the assistant narrows its request instead of repeating it under another mask. Previously such a result was replaced by a single sentence with no data and no numbers, and the assistant kept guessing. The request budget for chat with SAP tools rises from 64 KB to 128 KB. A question whose answer failed now stays in the conversation, so a following "try again" has something to refer to. In Session Logs a failed request is shown in the error colour, and the technical filters move their counts into the hover so they fit on one line.

Each conversation now records where it ran - the local folder, or the SAP system and client. Session Logs still shows every conversation and adds a choice of those folders and systems above the table, each with its number of conversations, so one project or one system can be read on its own; "All folders and systems" returns to the full list, and the line above the table names the place being shown. Each conversation also names its place under its question, which matters most with no filter chosen, when the list mixes them. An opened question now reads across the whole panel: its answer, request and steps are no longer squeezed into the width of the Conversation column. Recognizing a screenshot now has a waiting scene of its own: a beam passes the picture once and what it has read stays framed. While the assistant searches the folder, the waiting band now spells out what it is looking for: the pattern stands lit in the middle of the running bits, so a long search says what it is about without reading the step line. The chat's own "Conversations - Continue a chat" does the opposite: it offers only the conversations held where the chat is working now, so continuing a chat never reaches into another project or system. Conversations logged before this release have no recorded place - Session Logs lists them under "Without context" and the chat does not offer them. Continuing one of them gives the whole conversation the place it is continued in, keeping its earlier questions.

## 2026-11-13 — Topic views, SAP links and deferred log sections

The main chat shows the current topic by default, with a display-only selector for other topics or the full conversation. SAP identifiers in answers can be opened by clicking; exact-name lookup resolves the object type when needed. Direct SAP navigation keeps the existing topic without an LLM call. Expanding a log question now shows only section titles; the full record is fetched after an inner section is opened.

## 2026-11-13 — Compact log actions and paged conversations

Session Logs now shows Continue and Tag topics once for the conversation being opened, above the table. Removing the per-row action column frees room for data. Long conversations show 30 questions per page; sorting covers every page. AI Review collapses settings when a request starts, leaving a compact follow-up field and more room to read the answer.

## 2026-11-13 — Give review answers more reading space

AI Review collapses requirements and prompt controls when a request starts, leaving room to read the answer. A compact follow-up field stays below the result; Review settings reopens the saved controls. New answers open at their beginning.

## 2026-11-13 — Stable log actions and lightweight resizing

Session Logs keeps full Continue and Tag topics buttons on one line and reserves the table’s initial column widths. Resizing now shows a guide while dragging and applies the new width on release, avoiding continuous layout of expanded logs. The active topic status shows its short title beside T1/T2 instead of the internal topic identifier.

## 2026-11-13 — Recover topics and keep log tables responsive

Jev can now continue an earlier exchange that has no topic after a routing failure, establishing its topic instead of repeatedly falling back. Session Logs column resizing preserves neighbouring widths, and action buttons stay inside their cells. Opening conversations and questions no longer renders all model steps; expand Steps when needed.

## 2026-11-13 — Route reviews by filenames without diff bodies

Jev topic routing receives the reader’s question and attached review filenames, without diff bodies. This also applies to earlier review questions in the topic catalog. The full diff remains available to the model performing the review.

## 2026-11-13 — Prepared context size in session logs

Session Logs adds Context ≈tok for each question: the prepared request size before sending, estimated from its character count. Hover shows the exact character count and scope. In is renamed New in to distinguish cumulative uncached usage. Older logs without the measurement show a dash; usage totals remain unchanged.

## 2026-11-13 — Combine question and screenshot in topic names

Topic names now combine the user’s question with screenshot context from the same turn. An explicit task stays first instead of being replaced by the screenshot’s visual description. Restored topics are rebuilt the same way when their screenshot observations are available.

## 2026-11-13 — Edit review prompts before sending

ASK AI attaches the selected changes to AI Review without running a request. The chosen review prompt is visible and editable in the chat input before Send; the reader can extend it or replace it with their own question. Follow-up questions remain in the same review conversation. Fixed clipping of the working-status logo at the bottom of the main chat.

## 2026-11-13 — Review controls and new-file backgrounds

AI Review now keeps requirements, review type and Send together below the scrolling conversation. Filled requirements are included automatically; the extra checkbox is removed. Scrollbars follow the active theme. Entirely new files in SAP and Folder review use a neutral code background; additions to existing files remain highlighted.

## 2026-11-13 — Write access remembered per system, topic named once

A server picked earlier now shows its start: when the panel opens and that server is still coming up, the same start scene plays as when Start is pressed, and a server already serving shows nothing. Each step also names what it works on — the file read or written, the pattern searched for, the command run, the SAP object opened.

The window asking what an MCP server may change in SAP now appears once per system and client, not on every pick: answer it for ARC-1 on one system and the next pick there starts the server straight away, showing only the start scene. The answer is kept separately for each system and client, so a permission given on a sandbox is not carried to another system. To change it, choose the server again while it is already selected and the window opens. The setting in Settings stays as the default for a system that has not answered yet.

Topics are named once. The badge on every chat message is gone and the topic now shows in the Conversations header as its number and the first words of its label; the coloured stripe still marks which messages belong together, and the line shown while the answer is being prepared carries the number alone. Waiting scenes also appear for providers that run SAP tools through the API, which previously showed the step as text only. Version remains 0.9.87.

## 2026-11-13 — Waiting scenes for the chat's steps

The VS Code chat panel now shows what the assistant is doing while it works, not only a line of text. Three scenes join the existing review and commit ones, all in the same strip: a lens running along a chain of bits while the folder is searched (Read, Glob, Grep); a short question pulsing from an LLM cloud to the SAP system, which lights up and strikes arcs while it thinks and then sends back a packet of zeros and ones, a different length each time (every SAP and MCP tool); and a double helix built from the bits themselves, whose pairs are cut out in red dust and spliced in green while files are changed (Edit, Write). The scene follows the tool the assistant actually calls, so it can change during one answer. Bash has no scene and names the command it runs instead. Version remains 0.9.87.

## 2026-11-12 — VS Code 0.9.87

VS Code 0.9.87 packages the screenshot-topic and continuation fixes. Session Logs topic continuation provides a one-request starting context without pinning later questions; the panel retains Full history and Auto (Jev). Removed the two erroneous history files from the extension package; the extension README remains its user documentation. Eclipse is not rebuilt in this release.

## 2026-11-12 — Resume topics without pinning

Restored the existing T continuation buttons on the last question of each topic in Session Logs. A topic continuation opens Auto (Jev) and supplies the selected topic as starting evidence for one request only. Jev still classifies that request and all subsequent requests afresh; all archived topics remain available. The panel retains exactly Full history and Auto (Jev), and its topic badges remain informational. Version remains 0.9.86.

## 2026-11-12 — Remove manual topic selection

Chat history has only Full history and Auto (Jev). Topic badges are informational; clicking a badge or continuing a saved conversation cannot pin a topic. Manual topic routing is removed from the chat and router. Version remains 0.9.86.

## 2026-11-12 — Repair saved topic badge labels

Restored chat messages and topic badges use the repaired topic catalog labels. Catalog updates refresh already rendered badges, and later progress messages cannot replace the repaired label with an old saved label. Screenshot topics without recoverable descriptions use a plain Screenshot label. Version remains 0.9.86.

## 2026-11-12 — Preserve screenshot topic evidence across follow-ups

Screenshot topics use the recognized scene as their label. Jev receives visual evidence separately from the typed question and the topic’s latest answer, preserving visible titles and results across follow-ups. Existing screenshot topics with truncated service text are repaired from their stored observations. Version remains 0.9.86.

## 2026-11-12 — Screenshot descriptions before Jev routing

VS Code chat recognizes each new screenshot independently before choosing a topic. Jev and the main model receive the description; current and historical screenshot context contains references and descriptions instead of image bytes. Screenshot-only requests ask the model to identify the visible problem or ask a targeted question. Descriptions survive Session Logs continuation. Explicit task corrections take priority in the routing prompt. Version remains 0.9.86.

## 2026-11-12 — History list replaces Route topics

The Route topics (Jev) checkbox and the New topic choice are gone. While TypeSafe Jev is on, the chat has one history toggle, without a caption: Full history (the default), Auto (Jev) for the user to switch on, and a third segment for a topic chosen by hand (T1, T2...). Without Jev there is no list and the whole history goes. Version remains 0.9.85.

## 2026-11-12 — Context… window removed; the count moves to the status line

The Context… button and its Context selection window are gone. The line under the question box now counts what went with a routed question: the topic, manual or Jev, kept exchanges of all, and how much shorter the history became. Version remains 0.9.85.

## 2026-11-12 — Session Logs fit a narrow pane

The Session Logs tables need less width: figure columns are narrower and the question column keeps the rest, so the questions stay in view beside other panels. Columns still widen by dragging. Version remains 0.9.85.

## 2026-11-12 — Context selection hint; topic labels on their own lines

An empty Context selection window now says to turn on Route topics (Jev) or choose a topic, instead of the removed Optimize context checkbox. In the VERTEX panel, Route topics (Jev) and Continue topic sit on one line with a gap between them. Version remains 0.9.85.

## 2026-11-12 — Code inside bold text in the VERTEX panel

In chat answers, code inside bold or italic text (a bold file name in backticks) shows as code instead of literal backticks. Version remains 0.9.85.

## 2026-11-12 — More credential names hidden in debugger data

Variables named like AUTH, AUTH_HEADER, AUTH_KEY, ACCESS_KEY, CLIENT_KEY and SUBSCRIPTION_KEY (LV_AUTH, GV_ACCESS_KEY...) are now hidden from AI context, logs and recordings, as TOKEN and JWT names already are. Version remains 0.9.85.

## 2026-11-12 — Context protection keeps code readable; lighter Session Logs

Context protection no longer masks code that builds a credential: a header written as an expression (Authorization:'Bearer '+key), the scheme word alone and empty values stay as written, so a review sees the code. Variables named like TOKEN, JWT, BEARER or CREDENTIALS and any JSON Web Token are now hidden, in debugger data too. The model is told that a [REDACTED secret-N] marker is a value VERTEX hid. Session Logs loads only the list and fetches a question's details when it is opened, so a large log folder no longer slows the machine. Version remains 0.9.85.

## 2026-11-12 — Jev answers as a table; quicker question opening in Session Logs

In Session Logs a Jev answer is a table: what each question was about, the answer, confidence and the odds of each option, with the chosen one in bold; the question asked of Jev is on hover. Opening a question no longer builds every tool call's arguments and results at once - each call fills when it is opened. Version remains 0.9.85.

## 2026-11-12 — Session Logs: show or hide technical conversations by kind

Hide technical became a checkbox per kind of technical conversation, with its count - Topic tagging, Context optimization and so on - so Jev logs can be hidden while other kinds stay. A long operation name no longer runs over the Model column. Version remains 0.9.85.

## 2026-11-12 — Session Logs table: question column, buttons, cost rounding

The conversation's question shows again in the Session Logs table, with Continue and Tag topics right after it. Costs are rounded to ten-thousandths of a dollar. Version remains 0.9.85.

## 2026-11-12 — Session Logs as a sortable, searchable table

Session Logs lists conversations as table rows: prompts, providers and models, tokens, cost when any was reported, duration and time, with Continue and Tag topics on the right. Headings sort, heading edges drag a column's width, a search box filters by the questions' text, providers and models, and **Hide technical** hides conversations made only of technical requests. A conversation opens its questions under its row. Version remains 0.9.85.

## 2026-11-12 — Technical requests marked in Session Logs

Requests that are not chat questions (commit messages, PR descriptions and the like) are muted in a conversation's table and show their operation in the Topic column. Version remains 0.9.85.

## 2026-11-12 — Session Logs: sortable, resizable question columns

In a conversation's question table, a heading click sorts by that column and a drag on its right edge changes its width. Cost USD is left out for a conversation with no reported cost. Version remains 0.9.85.

## 2026-11-12 — Topic label as the Continue button

On the last question of each topic in Session Logs, its T label is the button that continues the topic, in the topic's colour. Version remains 0.9.85.

## 2026-11-12 — Session Logs: prompt count first, sort, short topics

A conversation in Session Logs shows its prompt count first, and **Latest / Most prompts** sorts the list. The Topic column shows T1, T2…, with the topic's name on hover, so the question text keeps its room. Version remains 0.9.85.

## 2026-11-12 — Topics independent of the context mode

Topic routing no longer separates topics by SAP or Folder mode: a topic started or tagged in one mode continues in the other, and questions tagged in Folder are routed in SAP too. Version remains 0.9.85.

## 2026-11-12 — Continue a topic from Session Logs

The last question of each topic in Session Logs has a **Continue** button in the Topic column: it brings the whole conversation into the chat with that topic chosen, so the next question continues it. Version remains 0.9.85.

## 2026-11-12 — Topic column in Session Logs

The questions of a conversation in Session Logs have a **Topic** column, coloured as the chat colours topics, with the same colour on the question's left edge. Version remains 0.9.85.

## 2026-11-12 — Tag topics (Jev) for older conversations

Session Logs has **Tag topics (Jev)** beside **Continue** for a conversation with questions that have no topic. Jev assigns each to an existing topic, a new one, or the topic of the question before it, in bounded batches; unclear questions stay untagged and keep going whole. Tags are kept in `topic-tags/` beside the logs, and **Continue** brings them into the chat so Route topics can leave unrelated history out. VS Code only. Version remains 0.9.85.

## 2026-11-12 — Route topics only with Jev on

The VERTEX panel shows **Route topics (Jev)** only while TypeSafe Jev is switched on in LLM Providers, and a chat never routes topics with Jev off. Version remains 0.9.85.

## 2026-11-12 — No AI choice when the provider in use has no models

The VERTEX panel hides the provider, model and effort lists whenever the provider in use has no models, not only when it is the only one offered; LLM Providers switches provider. A block's ASK AI in the editor change review is now hidden with the others while no AI is available. Version remains 0.9.85.

## 2026-11-12 — Theme-coloured checkboxes in the VERTEX panel

The checkboxes of the VERTEX panel (Route topics, Optimize context) follow the VS Code theme instead of showing a white box in a dark theme. Version remains 0.9.85.

## 2026-11-12 — Open from the class view of a transport review

In a transport review opened on a class, Open on a block and a diff line number now open that class at the part and line; they failed with "Invalid object_name". Both hosts. Version remains 0.9.85.

## 2026-11-12 — VS Code 0.9.85: experimental topic histories

Added optional Jev topic routing with stable IDs, scoped histories and explicit dependencies. Manual topic selection and clickable theme-colored labels continue a subtopic without a routing call. Routing decisions and usage are logged separately; Continue restores topic metadata. Untagged legacy history and failed routing retain full context. Removed Optimize context from the chat panel; Context… shows inclusion. Existing version retained; Eclipse runtime is unchanged.

## 2026-11-12 — 0.9.85: no AI choice without models

When the only provider offered has no models (for example Codex is not installed), the VERTEX panel hides the provider, model and effort lists and keeps the error. While no provider with models is available, ASK AI buttons on transport, Git and assistant-change reviews are hidden; the prompt buttons stay. VS Code 0.9.85; the Eclipse update site is rebuilt at 0.9.85 with no Eclipse change of its own.

## 2026-11-12 — Transport review asks: SAP context, no routines taken for objects

ASK AI from an SAP transport review now always runs in SAP context, whichever context mode the chat has selected; a local Git review keeps Folder. Session logs no longer list a FORM or METHOD found in a review block as a referenced program or class. The status line above a review is left-aligned, so the turning logo and the text stay in place. Version remains 0.9.84.

## 2026-11-12 — Code review link in the transport summary

The saved transport summary has a **Code review** link beside **Technical documentation**: it opens the ticked objects (or all) with the code review prompt chosen, so its ASK AI and prompt copies send a review without going through a developer. Both hosts. Version remains 0.9.84.

## 2026-11-12 — Open the code at a line from reviews

Transport review: Open on a block now lands on the block's line for every object type - class methods, sections and local class includes (CCIMP, CCDEF, CCMAC, CCAU) included, where it used to open the class at the top - and the line numbers in a block's diff open the code at that line. Both hosts. Git review (VS Code): each block has Open, and the new-side line numbers are links; uncommitted changes open the working file, a commit opens its version of the file read-only. Version remains 0.9.84.

## 2026-11-12 — Object selection for transport review prompts

The saved transport review summary has a checkbox on each object and on each group heading. Ticked objects narrow Expand all, Technical documentation and the AI prompts copied there; All / None set or clear the ticks, and with none ticked every object is taken as before. ASK AI on an object page and in the combined or per-person view now sends the chosen Code review / Technical documentation prompt (user prompt files included) as the chat instruction; a typed question refines it. The chip shows the prompt name. A single block's ASK AI is unchanged. Both hosts. Version remains 0.9.84.

## 2026-11-12 — Question-first bounded Jev selection

Jev context selection now starts with user requests only. Full assistant answers are excluded from the initial selector input. Short or unclear requests may be clarified with a bounded first/concluding answer excerpt, without code blocks. Adaptive request packing enforces a conservative 24,000-byte UTF-8 JSON guard and can send long requests individually; oversized items are retained. Logs include pass/batch sizes and total Jev usage, and the strip monitor shows decision basis and clarification excerpts. Progress reads JEV is optimizing context… and returns to Working… before the main provider. Version remains 0.9.84.

## 2026-11-12 — Context optimization progress

Main chat shows "JEV is optimizing context…" while the history selector runs, then restores "Working…" before the main provider request. Version remains 0.9.84.

## 2026-11-12 — 0.9.84: optional Jev context selection

Version 0.9.84 on both hosts. VS Code Main chat has an opt-in Optimize context checkbox using configured TypeSafe Jev. It preserves the current question, system instructions and recent exchanges; high-confidence irrelevant older question/answer pairs can be omitted together. Active requirements and dependencies are part of Jev relevance assessment. Errors, missing configuration and oversized inputs fall back to full history. Session Logs records choices, probability/confidence, Jev overhead and measured history-character reduction. Jev accounting has a separate related conversation. Context… opens a live read-only strip monitor: green kept exchanges, gray omitted exchanges and blue protected/fallback exchanges, with lazy expansion for text, confidence and probabilities. Character reduction is not claimed as token or monetary savings; controlled A/B quality comparisons remain separate experiments.

## 2026-11-12 — Offscreen chat and log layout

Long VS Code conversations skip offscreen message layout during resizing and scrolling. Session Logs similarly skips offscreen sessions. Inactive review frames do not receive theme synchronization. Version remains 0.9.83.

## 2026-11-12 — Stable Session Logs table layout

Session Logs uses fixed table column sizing and horizontal scrolling in narrow panels, avoiding content-based column redistribution while dragging the editor splitter. Version remains 0.9.83.

## 2026-11-12 — Historical screenshot references

VS Code sends only current-message screenshots as image inputs. Historical screenshots become saved-file references, with turn/image references when logging is disabled. Continue preserves saved references. Reattach an older image to inspect it again. Version remains 0.9.83.

## 2026-11-12 — 0.9.83: debugger session references

Version 0.9.83 on both hosts. VS Code automatic debugger context contains only the session reference, without recorded steps, variables, source snapshots or static analysis. Full recordings remain in VERTEX.

## 2026-11-12 — Codex SAP staging and Session Logs columns

The built-in VS Code Codex integration permits offered SAP source tools to stage unsaved edits and object drafts without an unavailable CLI approval prompt. Saving and activation still use VERTEX UI actions. Session Logs gives prompt text more room and truncates model labels with full-value tooltips. Version remains 0.9.82.

## 2026-11-11 — Credential protection for AI context and recordings

VS Code masks credential-named fields, explicit authorization values and private-key blocks in VERTEX-supplied AI context, MCP responses, conversation logs and SAP recording writes. Markers preserve type, length, emptiness and opaque equality identity; known duplicate values are masked across the same context. Project-specific names and wildcard patterns are available through vertex.ai.context.secretFields. Live SAP data is unchanged; old files are not rewritten and image contents are outside the text filter. Version remains 0.9.82.

## 2026-11-11 — Automatic SAP debugger recording persistence

VS Code VERTEX Smart Debugger automatically checkpoints recorded SAP steps, late variable/watch reads and source snapshots to one stable session file. Closing its view no longer discards steps already received by the host. SAP & Transpiler Logs refreshes when recordings are saved. Manual Save session updates the same session file. Transpiler runs and offline SAP replay retain their own behavior. Version remains 0.9.82.

## 2026-11-11 — SAP object-name navigation after screenshots

In SAP mode an object name now opens the matching SAP object even when the conversation contains older screenshots. Only a screenshot attached to the current message routes the name to the model. Direct navigation questions and answers are retained in the configured conversation log. VS Code remains 0.9.82.

## 2026-11-11 — Discuss review results in Main

Each AI Review answer has Discuss in Main. It switches to Main and attaches the selected result, review requirements and reviewed change snapshot to the next question without sending it. The attachment can be inspected or removed; the existing Main draft is preserved. Review findings are supplied as claims to verify, not automatic edit instructions. Version remains 0.9.82.

## 2026-11-11 — Session Logs: render details on expansion

Closed conversations and prompts no longer build all their hidden answers, technical records and Markdown in advance. Details render on first expansion and are reused afterwards. Model names stay on one line in the horizontally scrollable table. VS Code remains 0.9.82; the shared Eclipse page source is updated without rebuilding its update site.

## 2026-11-11 — On-demand Main / AI Review navigation

The English-only Main / AI Review switch appears only after ASK AI requests a review, in the same header row as SAP / Folder and the project. Main preserves the review for later; Close review cancels active review work, closes it and returns to Main with the switch hidden. Version remains 0.9.82.

## 2026-11-11 — Work and AI Review modes in the sidebar

The left chat panel switches between Работа and AI Review. ASK AI attaches the selected changes to the review mode while the diff stays open on the right. Both modes keep separate histories and drafts with shared model settings. Review has an independent conversation identifier in logs, linked separately to the work conversation; older review-only log files are displayed separately too. Requirements are entered explicitly instead of using the first question of the work chat. Markdown replies render with formatting. Version remains 0.9.82.

## 2026-11-11 — Conversation history in the left chat panel

The VS Code chat has a collapsible Conversations list below the project selector, with search, dates, providers and question counts. Selecting a conversation continues it in the same panel, including saved screenshots and unanswered questions. Logs from different providers are grouped by conversation; utility operations are excluded. Version remains 0.9.82.

## 2026-11-11 — Continue keeps unanswered screenshot questions

Continue from VS Code Session Logs restores questions whose requests failed or reached a session limit, together with saved screenshots. Diagnostic errors are excluded from assistant answers. Missing screenshot files are reported. Version remains 0.9.82.

## 2026-11-11 — Separate AI Review for assistant changes

VS Code Assistant changes has ASK AI for all changes, a file or a block, opening an independent AI Review tab. Its conversation excludes the main chat history; the initial task is an explicit optional requirement. Git review prompts, follow-up questions, Stop, stale-snapshot feedback and Check again are available. The changes tree starts at the project root and Jev feedback appears above the diff. Version remains 0.9.82.

## 2026-11-11 — Session Logs: prompt duration

Session Logs has a Duration column for each prompt: the elapsed time from the question to its last recorded assistant response, in minutes and seconds. Pauses before later questions are excluded. VS Code remains 0.9.82.

## 2026-11-11 — 0.9.82 (VS Code): code first in Git snapshots, shorter documentation

Generate with AI and ASK AI on a whole Git review put program files before documentation (.md, .txt and similar) in the diff they send, so when a large change is cut to fit, the documentation is cut and a code change is not lost.

The Marketplace page, the GitHub README, the Eclipse README and the update-site page were cut down to what each feature is and how to set it up. The three longest parts of the Marketplace page - debugging with an assistant, commands and local ABAP execution - moved to vscode/docs/debugging.md, commands.md and local-execution.md; the page keeps a short summary and a link for each. VS Code only; the Eclipse update site stays at build 0.9.81.20261111155403 and was not rebuilt.

## 2026-11-11 — 0.9.81: prompts for Git review

Git review (a commit or Uncommitted changes) has a prompt bar like SAP transport review: Technical review, Business review with a Requirements field, Documentation, Test plan and Release notes, used by ASK AI and by the new Copy prompt; a question typed in the chat is added to the chosen prompt. The built-in Technical review is a bug hunt: it walks edge cases, traces patterns and offsets by hand on concrete inputs including one at the limit, and names each defect with the input that triggers it. Prompts… edits these texts and those of the commit message and pull request generators as user files in ~/.vertex/prompts. The built-in Git review text no longer calls every change ABAP. With Jev connected, Sort blocks with Jev orders the blocks by Jev's assessment and, for a business review, points at the blocks that likely implement each requirement; a Jev failure sends nothing. Both host versions are 0.9.81; Eclipse update site build 0.9.81.20261111155403 (no Eclipse change).

Fixed: ASK AI on review blocks failed with "Web mode currently requires Vercel AI Gateway" when the blocks contained words like "search the web"; web search is decided from the typed question only.

## 2026-11-11 — 0.9.80: the galaxy icon back on the Marketplace

The extension's Marketplace icon is the galaxy again: the 0.9.78 landing had replaced it with the transparent mark. The transparent mark stays as the turning logo in the chat, on the pages and in the Eclipse debugger, now in its own file. This release also carries the landings below that had stayed on another machine. Both host versions are 0.9.80; Eclipse update site build 0.9.80.20261111150707.

## 2026-11-11 — The turning logo for every wait, and a timer beside the scenes (0.9.80)

Every line that says what is being waited for now has the turning VERTEX logo before it, at the chat's size (32 px), in place of the round spinners: Metrics' analysis progress and diagram hints, the debugger's variable loading and its state line (running, starting, recompiling, reading from SAP), Object Navigator, the Tools object search, Versions and the transport review (building, reading, saving, the progress of a build), and the working status of the review, commit, push, pull request and branch pages. The wide waiting scenes - review generation, commit, pull request, push, MCP install and start - have a digital mm:ss timer on their right, which stops when the scene ends. Without motion (the animations setting off, or auto with reduced motion) the logo and the scenes are not shown; the working status keeps its clock sign.

## 2026-11-11 — Animations setting (0.9.80)

New setting `vertex.animations`: `auto` follows Windows and VS Code, `on` shows the animations even when Windows asks for reduced motion (as a remote desktop or VDI usually does, so they stood still there), `off` shows none. Without motion the turning logo and the waiting scenes are no longer shown frozen - they are not shown. Eclipse has no setting and follows the system, as `auto` does.

## 2026-11-11 — No provider choice without a provider (VS Code 0.9.80)

When no provider is switched on in LLM Providers, the chat panel no longer shows an empty provider choice with "no models" and an effort list; the provider, model and effort controls are hidden. Eclipse is not rebuilt.

## 2026-11-11 — The assistant's copy follows your own edits (VS Code 0.9.80)

What you change by hand in a git folder now reaches the assistant's working copy before its next turn. A file it has not changed takes your version; a file whose change still waits for review gets your change merged in; when the two overlap, the request stops and asks you to decide that review first. The assistant is told which files you changed, so it reads them again. Eclipse is not rebuilt.

## 2026-11-11 — Turning logo during flow analysis, plain links in the flow tree (0.9.80)

While Analyze flow path runs, the VERTEX logo turns at the start of the progress line, before its text, as it turns in the chat while a request runs - whichever way the analysis started: its button, a value chosen again, a range changed. In the flow tree, statements and routines are plain text links instead of framed buttons. The turning VERTEX logo - in the chat and here - now has a transparent background with deeper arms, so it reads on light themes as well as dark.

## 2026-11-11 — 0.9.79: generated files outside the Git review AI context

Files the repository marks generated in `.gitattributes` (`linguist-generated`) are listed by name in the Git review AI context, under a note that they are copies or bundles rebuilt from other sources, and their diff is left out. ASK AI and Generate with AI no longer present an Eclipse sync of existing VS Code code as new features, and the space goes to the real changes. The repository now marks `org.vertex.abap.ui/assistant/`, `resources/vertex-frontend.js` and `resources/abaplint-MIT.txt`, which `eclipse/prepare.js` rebuilds. Both host versions are 0.9.79; Eclipse update site build 0.9.79.20261111133601.

## 2026-11-11 — Slowly turning VERTEX Tools logo (VS Code 0.9.78)

The logo on the VERTEX Tools button in the VS Code sidebar uses the same transparent VERTEX mark as the chat and turns slowly, one revolution per 18 seconds, three times slower than in chat. It stays still when VS Code or the system requests reduced motion. Eclipse is not rebuilt.

## 2026-11-11 — Jev option and scale editors (VS Code 0.9.78)

Choose an option and Rate on a scale use a compact one-line row per category or level: a labeled field with up, down and remove icon buttons on the same line, plus Add below. At least two rows are required by the Jev API. Scale levels are numbered from 0 in ascending order. Entered values survive question-type changes and saved inputs restored with Continue. Empty rows and excess levels are rejected before sending. Existing shared secondary buttons, question field styling and theme colors are reused. Eclipse is not rebuilt for this VS Code-only change.

## 2026-11-11 — Jev input-token cost estimate (VS Code 0.9.78)

Direct TypeSafe Jev calls without a reported charge show estimated USD at $0.042 per million input tokens, with output free, following the official TypeSafe pricing checked on November 11. API-reported charges, including zero, take precedence. Estimates are recorded separately in usage metadata and readable logged answers, and are not counted as reported actual charges. Gateway calls do not inherit TypeSafe direct pricing. Eclipse is not rebuilt for this change.

## 2026-11-11 — 0.9.78: New conversation for Jev

The shared New conversation button is available in VS Code Jev mode. It clears context, question cards, results and restored input, and starts a fresh logged conversation while retaining the selected provider and model. It is disabled during Jev requests. A new Run clears the previous displayed result even when validation prevents sending. Model readiness uses the selected catalog entry rather than a stale disabled selector flag; missing models explicitly report that no request was sent. This release also includes GitHub HTTPS authentication guidance, model-name/ID copying and retained successful Check and add status for Claude Code. Both host versions are 0.9.78.

## 2026-11-11 — Checked status for added Claude models (VS Code 0.9.77)

A successful Claude Code Check and add marks the model Checked immediately and retains the successful availability result when LLM Providers is reopened. Previously the added row lacked the check flags and reported Not checked despite its successful probe. Existing added models can use their row check to record availability. Eclipse is not rebuilt.

## 2026-11-11 — Copy model names and IDs (VS Code 0.9.77)

Selected names and IDs in LLM Providers copy through the VS Code clipboard with Ctrl+C / Cmd+C. In chat, focus the model selector and use the same shortcut to copy the selected model ID. Eclipse is not rebuilt.

## 2026-11-11 — GitHub HTTPS authentication guidance (VS Code 0.9.77)

GitHub HTTPS failures reporting disabled username/password prompts include terminal commands for GitHub CLI browser sign-in and Git credential setup, followed by retry instructions. Remote extension hosts are identified explicitly. Other Git errors keep their original text. Eclipse is not rebuilt.

## 2026-11-10 — Large new files in the editor (VS Code 0.9.77)

Selecting a large new file in Git review opens the standard VS Code editor beside the review, without rendering its source as a diff table. The threshold is over 1,000 lines or 256K characters. Uncommitted additions open the disk file; historical additions open their recorded content. Counts and AI actions remain in the review; small new files and existing-file changes keep their preview. Eclipse is not rebuilt.

## 2026-11-10 — Paged large Git previews (VS Code 0.9.77)

Large Git files load when selected and show 1,000 rows per page in Compact and Full. Previous/Next retains access to all rows; hidden large previews are unloaded. New files no longer colour every row green. File status, counts and full AI block context remain unchanged. Eclipse is not rebuilt.

## 2026-11-10 — Bounded Git diff memory (VS Code 0.9.77)

Large added JSON files no longer build a quadratic edit-path history. Pure additions/deletions use direct blocks; complex comparisons have a 16 MiB trace budget and fall back to one exact block without dropping lines. Git preparation failures replace the loading page with an error. Eclipse is not rebuilt.

## 2026-11-10 — Persistent API model catalogs (VS Code 0.9.77)

Remote API catalogs survive VS Code restarts and provider switches. They are fetched on first use and rebuilt explicitly from LLM Providers, rather than fetched again when the panel opens. Enabled-model changes filter the saved catalog immediately; concurrent initial loads share one request. Catalogs are isolated by provider and credential fingerprint. Local loaded-model lists remain live. Eclipse remains at 0.9.75 and is not rebuilt.

## 2026-11-10 — Continue each Jev step (VS Code 0.9.76)

Each Jev step with saved input has Continue in Session Logs. It restores provider, model, context and question cards for editing, without inference. Run Jev creates another step and leaves the original unchanged. Explicit Jev input is retained only with question logging enabled; old answer-only logs cannot be restored. Eclipse is not rebuilt.

## 2026-11-10 — Readable Jev log answers (VS Code 0.9.76)

New Jev Model answer records show question text, readable answers, confidence and labeled probabilities instead of raw answer JSON and internal option IDs. Applies to standalone evaluation and ASK Jev review. Existing records are unchanged. Eclipse is not rebuilt.

## 2026-11-10 — Screenshots in chat follow-ups (VS Code 0.9.76)

Screenshots remain attached to their user turn and are sent again with follow-up questions in the same active chat. VERTEX no longer drops the first screenshot while retaining only the text of that turn. New conversation clears the images. Eclipse is not rebuilt.

## 2026-11-10 — ASK Jev visibility fix (VS Code 0.9.76)

ASK Jev appears with a saved active TypeSafe key and an enabled Jev model. A separate successful model check is no longer required. Eclipse is not rebuilt.

## 2026-11-10 — ASK Jev for diff blocks (VS Code 0.9.76)

Git/file, ABAP editor and SAP transport review offer ASK Jev next to ASK AI when the active TypeSafe key has a enabled model. Each block sends four typed questions in one native request: change category, review priority, context sufficiency and advisory acceptance recommendation. Only that block and nearby lines are sent. Results and errors stay with the block; duplicate requests and stale result delivery are guarded, and closing the view aborts requests. Approval, decline, apply and activation remain user actions. Successful standalone Jev runs also establish the connection. Eclipse remains at 0.9.75 and was not rebuilt, at the user’s explicit request.

## 2026-11-10 — Installation links before detailed documentation (0.9.75)

The repository README opens its Install section with the VS Code Marketplace and Eclipse update-site links. Git and external-tool requirements follow the overview, while TypeSafe/OpenCode instructions live under the VS Code provider documentation. The Marketplace README keeps those provider details in its Providers section.

## 2026-11-10 — Larger Jev context and responsive results (0.9.75)

The Jev context field starts at twelve rows with a larger minimum height and reuses the chat expand/shrink control. Wide results have stable column widths and unbroken headings; narrow results become labeled cards with the question and probabilities across the full width. All surfaces and borders inherit the active theme.

## 2026-11-10 — Jev question builder without JSON (0.9.75)

The Jev panel accepts plain-text context and editable question cards with Yes / No, Choose an option and Rate on a scale. Answer options or scale levels are entered one per line; cards can be added or removed. VERTEX generates internal request identifiers and typed criteria. Results use original question and option labels with percentage probabilities; raw JSON is not displayed. Submitted labels are preserved even if a draft is edited while a request runs.

## 2026-11-10 — Adaptive Jev decision interface (0.9.75)

Selecting a Jev model switches the VS Code panel from chat to explicit State and Questions JSON inputs. State supports Text or JSON. Run Jev uses the stored provider key and the native decision endpoint; Stop aborts it. Results show typed values, confidence, probability distributions, full JSON, elapsed time and reported usage/cost. Invalid questions are rejected before inference. No conversation, tools, review, SAP or folder context is added. Drafts remain intact across mode changes; ordinary chat and planner behavior remain separate.

## 2026-11-10 — Direct TypeSafe Jev API key section (0.9.75)

VS Code LLM Providers has a separate TypeSafe Jev API section with named SecretStorage keys, the native /v1/models alias catalog and a synthetic /v1/systemone decision check. Decision-only providers cannot be selected as ordinary chat providers. No gateway credentials are reused.

## 2026-11-10 — Read the actual OpenCode catalog (0.9.75)

OpenCode catalog type chat is normalized to a language model, so enabled chat models are not dropped by the panel. Canonical maker IDs, context, capabilities and USD-per-million prices are read from the live metadata. Free includes zero-price models without a -free suffix and rejects paid pricing tiers. Missing Jev entries are not invented.

## 2026-11-10 — OpenCode provider catalog and Jev checks (0.9.75)

OpenCode Console is a separate VS Code LLM provider beside Vercel and OpenRouter. Named keys use SecretStorage; live discovery retains original model IDs and groups their makers. The catalog supports All / Available / Free filters, group sorting and checks, and folding all groups. Enabled language models work in chat; Jev uses a synthetic System One decision probe and stays out of chat/planner model choices. Provider errors remain scoped to OpenCode, with no credential fallback or client impersonation. Reported usage and costs are retained; absent prices and costs remain unknown.

## 2026-11-10 — Fold all model-provider groups (0.9.75)

The By provider view in LLM Providers offers Collapse all and Expand all for Vercel and OpenRouter. Both actions include groups hidden by filters and preserve model selections and sorting.

## 2026-11-09 — Direct schemas for orchestrator results (0.9.73)

Planner and recovery results use a direct root object schema with goal, context, steps, recovery and completion_checks; answer review uses a separate accept/feedback schema. Each step is an object with id, action, tools, depends_on, success_criteria and on_failure. Available tool names constrain its schema dynamically; local validation rejects forward/cyclic dependencies, wrong numbering, unknown tools and missing per-step criteria. JSON strings nested in answer are rejected. Codex receives the root schema through --output-schema, compatible APIs use strict JSON Schema response_format, and Anthropic/Copilot use a schema-bearing result-only tool. Both contracts are validated locally, with at most one retry for a format error or explicit unsupported structured-output mode; ordinary network errors, explicit refusals and invalid schema definitions are not format retries. All reported model usage, including malformed attempts, is accounted for.

## 2026-11-09 — Recover from repeated executor errors (0.9.73)

The orchestrator returns repeated tool failures to its planning model with recent arguments and results. Identical failed calls without new successful evidence are blocked before execution. Two corrective interventions are allowed; an unresolved loop stops explicitly. After intervention, proposed final answers are checked against evidence and unavailable work is not claimed as complete. API and Copilot executors continue from review feedback without replaying successful tools; native CLI answers can be withheld without restarting their tool run. Successful steps trigger no periodic supervisor calls. Planner usage includes all consultations, and recovery/review logs have their own operation labels. Toolset instructions distinguish API/Copilot next-step availability from native CLI next-question availability. The SQL tool description spells out ABAP DESCENDING and schema discovery.

## 2026-11-09 — Independent orchestrator planner (0.9.73)

VERTEX Orchestrator prepares each normal model-backed request with a separate planning provider and model, defaulting to ChatGPT subscription / GPT-5.6-Sol / medium. The existing MCP settings gear opens native provider, model and effort pickers; the executor selection is preserved. The planner receives bounded context and tool schemas without action tools, returns validated steps, context, recovery advice and completion checks, and is logged separately with its own usage. Stop cancels planning. Invalid or failed plans do not silently fall back to unplanned execution. Other MCP modes and dedicated direct-search/Web paths keep their existing behavior.

## 2026-11-09 — Stop an AI response (0.9.73)

The VS Code chat offers a theme-aware Stop button beside the message field while a response runs. Stop cancels API requests, Copilot streams, CLI processes and retry waits, prevents further tool calls and retains received text and completed history.

## 2026-11-09 — Clear operation feedback (0.9.73)

Review, commit, push, pull request and branch workflows display operation feedback in prominent theme-aware panels with distinct icons for progress, success, warnings and errors. Empty feedback is hidden; long messages wrap and screen readers receive complete status updates.

## 2026-11-09 — MCP servers stay up together (0.9.73)

A started MCP server keeps running for the VS Code session: switching the chat to another server, to VERTEX or to the orchestrator, and back, no longer starts it again. The server chosen in the panel and the servers whose toolsets the orchestrator enabled run side by side, one process each. The orchestrator's catalog now starts with what VERTEX's own tools reach (code search and reading; any table through run_sap_select, transports and versions included) and tells the model to answer with them while a toolset it enabled waits for the next question.

## 2026-11-09 — Install and start scenes for MCP servers (0.9.73)

The window that starts an MCP server tells installing from starting. While npx downloads a package, gears fly from the registry into a container; a server already installed is an orbiter on the runway with the server's name on its hull, its plasma flame flaring now and then. When the server is up, the container closes or the orbiter takes off past trees and clouds that run back faster and faster, with a check, and then the result shows. The MCP Servers window checks npm for updates each time it opens.

## 2026-11-09 — VERTEX Orchestrator and the MCP Servers window (0.9.73)

**VERTEX Orchestrator** is the last choice of the MCP server list in the VERTEX panel. The chat keeps VERTEX's own SAP tools and gets a catalog of every configured MCP server: what it is for, its version and its toolsets. The model enables the one toolset a task needs instead of carrying a whole server's tools. mcp-abap-adt, with over 250 tools, is split into twelve toolsets (read objects, search and where-used, versions, data and SQL, change code, change DDIC and CDS, change RAP, packages, tests and checks, transports, run and runtime analysis, debugger); ARC-1 and vibing-steampunk are one toolset each. Each server in `vertex.chat.mcpServers` can have a `description`; the four default servers have one. In the other choices only toolsets marked `always` are offered, as SAP RAP was before.

**VERTEX: MCP Servers** (the ⓘ button beside the MCP server list) shows every server with its description, version, toolsets and a table of its tools: which toolset each is in and whether it may change SAP. Versions and tool lists are kept from each server's last start, so the window and the catalog need no server running; **Read tools** starts one to read them. After VS Code loads, and each time the MCP Servers window opens, VERTEX asks npm whether a newer ARC-1 or mcp-abap-adt is out; then **Update** appears in the VERTEX panel and in the window. Nothing is installed until you press it: the newer version goes into `vertex.chat.mcpVersions`, the server starts on it and its tool list is kept. A failed check is shown as such.

A wrong navigation in an answer (an action the object type has not) no longer loses the answer: it is shown, with a line saying which object could not be opened. The waiting scene of a review or commit message request is drawn under the status text instead of above it. While no answer has come yet, VERTEX: and the status share one line. The changed-file list of a review has a splitter: drag it to widen the list when file names are cut.

## 2026-11-09 — Only running local models in the panel

The VERTEX panel offers only the LM Studio or Ollama models that are running, with the context each was loaded with; LLM Providers still lists every downloaded model. VERTEX does not load models itself, and Check models does not start a model that is not running.

## 2026-11-09 — Panel and Tools window load again

The VERTEX panel and the Tools window failed to start after the navigation-error change; both load again. When LM Studio has too little memory for a model, the error says to unload the other loaded models or choose a smaller one.

## 2026-11-09 — No SAP navigation in Folder mode

In Folder mode the assistant can no longer answer with a SAP object to open. A technical review asked in Folder mode was lost after it was written: the model added a navigation to a function module with the Review action, which does not exist, and the whole answer failed.

## 2026-11-09 — New catalog models arrive switched off

A provider offers in chat only the models ticked in LLM Providers. A model added to a provider's catalog later used to be offered at once; it now shows in the table marked **new** and stays off until ticked, and the VERTEX panel says how many new models are waiting, with a link to LLM Providers. A ticked model the catalog no longer lists stays in the table marked **not in catalog** and is not offered; when it is the chosen model, the panel says so instead of the selection being cleared silently. The catalog is read again each time the VERTEX panel opens, so the panel no longer offers a model from a catalog read before a provider updated (a ChatGPT panel kept offering GPT-5.5 after Codex had dropped it). Existing tables are taken over once: what was offered stays offered.

## 2026-11-09 — Hide .md and .log files from Uncommitted changes

Changed `.md` and `.log` files are hidden on the Uncommitted changes page and left out of the AI commit message request until the **.md, .log (N)** toggle is switched on. The commit still includes them; its dialog counts them. The list of extensions is the `vertex.git.hiddenExtensions` setting, which can be set per workspace. Git History shows the **Uncommitted changes** row only while the folder has uncommitted changes; a **↻** button beside its title reloads the list with the current filter.

## 2026-11-09 — Local models through LM Studio and Ollama

The VS Code assistant offers **LM Studio (local server)** and **Ollama (local server)** in LLM Providers and the provider picker. They talk to the app's OpenAI-compatible server on this computer (`localhost:1234` and `localhost:11434`) over plain HTTP, start switched off in LLM Providers (switch one on to use it), need no API key and list the chat models the server has (embedding models are left out). Other addresses are set in `vertex.ai.lmstudioUrl` and `vertex.ai.ollamaUrl`. When one is picked, VERTEX says whether the app is installed, whether its server answers and how many models it has, with **Download** when it is missing; request errors say the same. A commit message from a local model is signed `Generated by: <model> (local)`. Local Qwen3, QwQ and DeepSeek-R1 models write commit messages without reasoning first (seconds instead of minutes). A model's reasoning, when the provider returns it, is written to the session log as a thinking note.

## 2026-11-09 — Review build waiting scene (0.9.72)

While a transport review is built in Versions, the review waiting strip of the commit window runs under the toolbar in VS Code and Eclipse alike; the progress line and **Stop** stay as they were. The scenes now live once in the Eclipse bundle (`vertex-task-visual.js`), inlined into the page by both hosts.

A program include that is older than its versions is no longer reviewed as created by the request. A function group include created years ago whose first versions came only from another request's transports of copies used to show whole, all lines inserted. When its TRDIR creation date is before its oldest version, it is left out of the review unless the request holds a version of it; then it is compared with its first version. The Build log names the dates.

Function modules have their own group, **Function Modules**, in the review's object list instead of sharing **Programs**.

## 2026-11-08 — No short retry for exhausted daily quota

OpenRouter free-model daily quota errors stop immediately instead of waiting a minute. A reported zero daily remainder also prevents retries for free routes. Temporary rate limits retain bounded retries; paid models are not blocked by exhausted free quota.

## 2026-11-08 — Keep transport failures out of model history

A successful Vercel answer repeated an earlier OpenRouter 429 because the technical error was saved as an assistant turn. Failed requests remain in diagnostic logs but are excluded from live model history and Session Logs continuation.

## 2026-11-08 — Model changes cancel rate-limit waits

Switching model or provider while chat waits to retry a rate-limited API request cancels that wait and releases the request slot. Conversation history is preserved; the next submitted question uses the new selection. The old retry cannot run or replace a newer answer. OpenRouter remaining daily free requests also refresh during rate-limit waits and on request errors; missing counters remain explicitly unknown.

## 2026-11-08 — Restore green model answers

Session Logs uses theme green for model answers. Model names retain the normal theme foreground; user messages remain blue.

## 2026-11-08 — Continue conversations only from the end

Removed per-answer Continue from here buttons. The existing conversation header button is the sole continuation action and always restores history through the end.

## 2026-11-08 — Neutral model text in Session Logs

Model answers and model names use the active theme foreground instead of green. User messages remain blue and provider names retain their distinct colour.

## 2026-11-08 — Grouped conversation logs and continuation branches

Session Logs groups files by conversation, totals usage and retains provider/model labels per prompt. Continue from here restores only the selected branch ancestry through that answer; later original answers remain available. Clear removes every file of a conversation. Session Logs loads shared VERTEX button styling in both hosts; prompt previews use the chat theme blue. Dates use DD-MM-YY HH:mm:ss, preceding provider and model labels with distinct theme colours.

## 2026-11-08 — OpenRouter limits under the answer (0.9.71)

The line under an OpenRouter answer now also shows free-model requests left today, money spent today and the key's limit left, as OpenRouter reports them for the key.

## 2026-11-08 — Links in chat answers open once; Copy Link (0.9.71)

A web link in a chat answer opened in the browser at once and then asked VS Code's "open the external website?" as well. It now opens once, through that question (which offers Copy and trusted domains), and its context menu has **Copy Link**.

## 2026-11-08 — The chat publishes service bindings (0.9.71)

New chat tool `publish_sap_service_binding`: publishes or unpublishes an OData V2 or V4 service binding as ADT's Publish button does, after you confirm in VS Code, and answers with SAP's message and whether it is published afterwards. A refusal SAP sends inside a successful reply, such as publishing in a customizing client, is reported as a failure. The tool stays available when the chat's SAP tools come from an MCP server.

## 2026-11-08 — Codex shows its steps (0.9.71)

With Codex the chat showed "VERTEX is working…" until the answer. Each tool call Codex makes now shows as "Working: step N — tool", as with Claude Code and the API providers, and the waiting line reads "Working…" under the VERTEX label instead of repeating it.

## 2026-11-08 — Settings of the picked MCP server from the panel (0.9.71)

A **⚙** beside the panel's MCP list opens the settings of the server picked there: the write access of ARC-1, mcp-abap-adt or vibing-steampunk (and vibing-steampunk's path), SAP's `adt.mcpServer` settings for SAP ADT - allowed systems and packages, the source edit tool - or the chat's settings for VERTEX.

## 2026-11-08 — Session Logs buttons in VERTEX's style (0.9.71)

The buttons of Session Logs in VS Code use VERTEX's shared button style, as in Eclipse and the other views; **Continue in chat** is now **Continue**.

## 2026-11-08 — Codex runs SAP ADT's tools; the model names the right system (0.9.71)

Codex refused every SAP ADT tool ("approval policy is never"): those tools carry no read-only marks, and Codex asks before such a tool, which it cannot do when VERTEX runs it. VERTEX now tells Codex to run the tools of the MCP server it passes on, as Claude Code does; their limits stay the server's own. The model is also told that SAP ADT names a system by its full destination id from `abap_destination_list`, after a run where it passed the bare system id and took the refusal for a missing permission.

## 2026-11-08 — API request limit leaves room for MCP tools (0.9.71)

API providers (OpenAI-compatible ones such as OpenRouter, and Anthropic API) refused every question with SAP ADT picked: "request exceeds 64 KB". The 64 KB limit now applies to the conversation and its context; the tool definitions come on top of it.

## 2026-11-08 — Continue a conversation from Session Logs (0.9.71)

**Continue in chat** on a session in Session Logs opens that conversation in the VERTEX chat; the next question carries its questions and answers as history and is logged with them. A conversation that switched provider is gathered from every provider's log file in the order asked. Log entries now carry a conversation id, and log file names a random tail so two conversations started in one second do not share a file.

## 2026-11-08 — Tables in chat answers and Session Logs (0.9.71)

Markdown tables in model answers are drawn as tables, with theme borders and header background, in the VERTEX chat and in Session Logs; they used to show as lines of pipes.

## 2026-11-08 — Toolsets: extra MCP tools on demand (0.9.71)

The chat can add a few tools of another MCP server only when a task needs them. It gets one small `enable_toolset` tool listing the sets from `vertex.chat.toolsets`; a set the model enables joins from the next step (in Claude Code and Codex from the next question) and stays for the session. The default set **SAP RAP** brings SAP ADT's RAP generators, service-binding, object-action, activation and transport-request tools.

## 2026-11-08 — SAP's ADT MCP Server in the MCP list (0.9.71)

The panel's MCP list gets **SAP ADT**, the MCP server of SAP's ABAP Development Tools for VS Code. SAP's extension runs it and logs on with its own systems; VERTEX connects over HTTP with the port and token from `adt.mcpServer.*`. It needs `adt.mcpServer.enabled`, a system logged on in SAP's extension and that system allowed in `adt.mcpServer.accessRestrictions`; when nothing answers, the start window says so.

## 2026-11-08 — Each provider keeps its model (0.9.71)

Switching the chat's provider back and forth no longer loses the model: each provider gets back the model last picked for it, kept across restarts. A provider never used starts on its default model.

## 2026-11-08 — Dialogs stand out in light themes (0.9.71)

The Git dialogs (commit, push, PR, branch), the MCP start window, model details and the LLM Providers dialogs get the theme's widget border and shadow, so they no longer blend into a light background.

## 2026-11-08 — vibing-steampunk in the MCP list (0.9.71)

The panel's MCP list gets vibing-steampunk (`vsp`), started in hyperfocused mode with one `SAP` tool. Its executable is downloaded by hand from its releases and found on PATH or through the new `vertex.chat.vspPath`; when it is missing, the start window says where to get it. Write access is asked in the start window like for the other servers and kept in the new `vertex.chat.vspAccess` (read-only by default). MCP servers now run in an empty folder of VERTEX's own, so a `.env` or `.vsp.json` kept for a server's command line is not read.

## 2026-11-08 — Tool results in the session log (0.9.71)

New setting `vertex.ai.log.toolResults` (off by default, works with `vertex.ai.log.tools`): the session log keeps what each VERTEX or MCP tool returned to the model - rows, search hits, messages - instead of only its size. Program source is still replaced by object references; a result over 20,000 characters is cut with the count of what was left out.

## 2026-11-08 — The chat reads tables: run_sap_select (0.9.71)

VERTEX's own chat tools get `run_sap_select`: one SELECT through ADT's data preview, the same read-only path as Run Select, returning columns and rows (100 by default, at most 1,000). The chat can now answer questions whose answer is in a table - customizing, texts, repository tables.

## 2026-11-08 — Picked MCP server starts with VS Code (0.9.71)

An MCP server left picked in the panel starts in the background when the extension starts, instead of at the first chat question; a failed start shows an error message with its cause.

## 2026-11-08 — ARC-1 full access includes table preview and SQL (0.9.71)

`write` access for ARC-1 now turns on everything it offers on SAP: besides writes in any package and transports, table preview, free SQL and Git writes. `read-only` and `write-tmp` keep them off.

## 2026-11-08 — Own scenes for PR and Push (0.9.71)

PR description generation and Push no longer reuse the commit window's strips. While a PR description is generated, the branch's commits light up and fly into one description card that points at the base branch. While pushing, packets rise from the local branch along an arc into the remote cloud, whose branch grows and gets a check.

## 2026-11-08 — Wide scenes in the chat and Git waiting pages (0.9.71)

Review and commit tasks in the chat, the Git waiting page and the review refresh show the wide generation and commit strips instead of the small lens and stack icons.

## 2026-11-08 — PR description with AI; push and PR waiting scenes (0.9.71)

The PR dialog gets Title and Description, filled into GitHub's comparison page, and **Generate with AI**, which drafts them from the branch's commits and its diff against the remote-tracking base branch while the review scene plays. A title and description too long for the page address are refused with their length instead of being cut. Push shows the commit scene while it sends.

## 2026-11-08 — Low commit scene (0.9.71)

The commit waiting scene is the same low strip as the generation scene: the change sheets gather, two packets ride a Git branch that draws itself while earlier commits blink, and the commit node pulses with rings and sparks, draws its check and shows a hash and a head marker.

## 2026-11-08 — Low review scene for commit message generation (0.9.71)

The waiting scene of **Generate with AI** in the commit window is a low strip, about a third of its former height: a scan beam passes over the changed rows, `+` rows are written in green and the `-` row is struck through in red, the fragments stream into a spinning merge node, and the draft message is typed out with a cursor, a shimmer and sparkles. Theme colours and reduced motion as before.

## 2026-11-08 — Write access chosen in the MCP start window (0.9.71)

Picking ARC-1 or mcp-abap-adt in the panel's MCP list first asks, in the start window, what the server may change in SAP; read-only is preselected, and **Start** then starts the server. The choices are kept in `vertex.chat.arc1Access` and the new `vertex.chat.abapAdtAccess`. mcp-abap-adt is now read-only by default: it runs `@mcp-abap-adt/core-ro`, and `@mcp-abap-adt/core` only when writes are chosen.

## 2026-11-08 — Chat SAP tools from ARC-1 or mcp-abap-adt (0.9.71)

Add an MCP list to the VERTEX panel beside the SAP system and client: the chat's SAP tools come from VERTEX (default), ARC-1 or mcp-abap-adt, and more servers can be added in `vertex.chat.mcpServers`. The picked server starts at once in a window with an install scene; `npx` downloads the pinned package on first start, so Node.js is required, and a missing Node.js or a failed start is reported with its cause. The server uses the active system's url, user, client and kept password; mcp-abap-adt gets them through a temporary `.env` in VERTEX's storage that is deleted when it stops. ARC-1 is read-only by default; `vertex.chat.arc1Access` allows writes in `$TMP` or everywhere. The debugger and ABAP transpiler tools stay VERTEX's.

## 2026-11-08 — Separate generation and commit scenes (0.9.70)

Use distinct full-width waiting scenes: a lens inspects added/removed code fragments, which merge into a common review and draft message during AI generation; a document stack travels along a Git branch during commit. Add explanatory operation text below each scene.

## 2026-11-08 — Wide commit waiting scene (0.9.70)

Expand the commit composer to nearly the full webview width. Show a full-width theme-aware SVG scene above status text: documents travel along a branching Git timeline toward a commit node, with a pulse and check. Preserve the existing waiting lifecycle and reduced-motion behavior.

## 2026-11-08 — Reliable Select all / Clear all (0.9.70)

Determine bulk selection state using selectable models, excluding disabled unavailable rows. Clear all clears the target set even when unavailable rows are present; preserve filtered-out selections. Disable the button when nothing can be selected or cleared.

## 2026-11-08 — OpenRouter All / Available / Free filter (0.9.70)

Replace Hide unavailable for OpenRouter with the shared All / Available / Free segmented control. Free includes explicit free routes and zero-priced catalog models, excluding known-unavailable models. Apply filters to rows, groups, counts, bulk selection and model checks without changing hidden selections.

## 2026-11-08 — Commit generation model attribution (0.9.70)

Append Generated by: followed by the generation model to AI-generated commit descriptions. Use response model metadata, fall back to recorded generation metadata, and replace generated attribution lines to prevent duplicates. Keep the draft editable.

## 2026-11-08 — Checks by model-provider group (0.9.70)

Add Check models to each model-provider group, restricting the scan to that prefix and merging results without replacing other groups. Omit the sticky sorting header and group sorting controls entirely for OpenRouter.

## 2026-11-08 — Session log entry surfaces (0.9.70)

Let User, Model answer and Steps entries share the surrounding session surface through a transparent background instead of painting the editor surface over the themed session card.

## 2026-11-08 — Model check response diagnostics (0.9.70)

Keep connectivity checks successful when a valid response has empty answer text, including reasoning-only responses under the small output budget. Record finish reason, text length and reasoning-token diagnostics alongside usage and cost. Accept text content arrays.

## 2026-11-08 — OpenRouter actual request costs (0.9.70)

Read OpenRouter usage.cost for chat rounds and model probes, preserving zero, unknown and partial costs. Feed actual charges into existing response footers, session logs and usage reports without extra billing calls or upstream-cost substitution.

## 2026-11-08 — Exclude batch-only models (0.9.70)

Exclude batch variants from compatible chat catalogs and availability scans, including OpenRouter :batch suffixes and batch display names.

## 2026-11-08 — Persistent model check results (0.9.70)

Persist each completed check immediately in SecretStorage per provider and API-key fingerprint. Restore results after reopening, show Checked on successful rows, and skip checked successes and failures in bulk scans. Retain the individual button for explicit rechecks. Preserve page and model-table scroll positions when checks start and finish.

## 2026-11-08 — Vercel-only group sorting (0.9.70)

Show independent group sorting controls only for Vercel groups with multiple models. OpenRouter retains grouping, folding and model selection without group sorting controls.

## 2026-11-08 — Fast model checks (0.9.70)

OpenAI-compatible availability checks use a single request with a 10-second deadline, without rate-limit waiting or retries. Preserve the normal chat retry policy. Hide group sorting controls when only one model is shown in that group.

## 2026-11-08 — OpenRouter model groups (0.9.70)

Place OpenRouter immediately after Vercel outside the remaining API providers group. Reuse the grouped model table and linked model-provider/model chat selectors, with independent model memory for each gateway. Show total, visible and selected model counts, updating with selection and availability filtering. Keep version 0.9.70.

## 2026-11-07 — Rounded modal form controls

Apply the shared 6 px dialog and 4 px text-field corner geometry to the commit composer and other VERTEX modal forms, using the canonical control stylesheet in both hosts. Version remains 0.9.70.

## 2026-11-07 — Git-node commit waiting scene

Replace the commit seal animation with documents collecting into a stack, connecting to a Git timeline node and receiving a check mark. Keep theme colors, reduced-motion support and the existing waiting lifecycle. Version remains 0.9.70.

## 0.9.70 — 2026-11-07

Add theme-aware waiting scenes for review and commit requests: a magnifying lens scans documents for review, while a commit message is assembled and sealed. Show review loading immediately before Git reads files; keep commit feedback visible through generation and commit, stopping on success or error. Respect reduced motion and avoid rotating logos for these tasks. Bump and build VS Code and Eclipse together.

## 2026-11-07 — File header change counts

Repeat the tree’s per-file added, modified, deleted and block counts in the selected-file header using the same formatter. Binary file headers show Binary without text counters.

## 2026-11-07 — Unified model info and independent group sorting

Move model info before the name. Use one complete source-labelled information formatter for the panel and settings. Add per-provider group sort keys and direction, preserving scroll position and local sort choices across view changes; the main table sort resets overrides.

## 2026-11-07 — Prompt Web requests, explicit context and model info

Remove the Web checkbox and route explicit natural-language search/current-information requests through the existing verified Vercel search path. Add SAP / Folder context selection, broader visible-SAP-source questions, accurate text-only context instructions, JSON answer unwrapping and errors for empty objects with billing retained. Preserve Vercel API descriptions, expose source-labelled model info in chat and settings, and keep model-table sorting headers visible during scrolling.

## 2026-11-07 — File links and compact review views

Link known project file references in AI answers to existing reviews, falling back to the workspace editor. Add tree totals, shared compact VERTEX buttons and info-left/action-right strips. Add per-file Compact/Full with Compact default and lazy full-file rendering, preserving AI context and binary exclusions.

## 2026-11-07 — Restore rounded button styling

Restore the established rounded buttons in code review and Git History, correcting the interpretation of the earlier styling request.

## 2026-11-07 — Compact single-block review

Keep only the file toolbar for a single changed block, removing duplicate ASK AI and fold bars. Omit redundant change-kind labels and Open status in the read-only tree. Show block counts beside text files; preserve full block structure in AI context and retain binary exclusions.

## 2026-11-07 — Local branches and GitHub PR

Add current-branch selection, creation of a task branch preserving local edits, and clean-tree switching without force. Add GitHub PR preparation after Push: validate current HEAD and pushed source, then open the browser comparison page for explicit publication. No automatic merge or PR publication.

## 2026-11-07 — Explicit Git Push

Add Push after ASK AI and Commit in the uncommitted review. Preview the actual local branch, commit, configured remote and destination before explicit Push; validate unchanged HEAD/branch and reject force or implicit branch switching.

## 2026-11-07 — File tree and selected diff

Replace folder summary tables with a nested folder/file tree and a selected-file diff pane, stacking on narrow views. Keep binary entries visible without text counters; exclude them from visible-review AI snapshots, ASK AI and commit-message generation. Put ASK AI before Commit.

## 2026-11-07 — Binary review summary

Remove the redundant Type column from file review tables. Binary rows and binary-only group totals show Binary and no block count instead of misleading zero line statistics. Keep the published docs/ update-site artifacts tracked; target/ remains ignored.

## 2026-11-07 — Compact review folder tables

Group root-level files into one folder table instead of one table per file, and omit redundant Total rows for single-file groups. Use square buttons in Git History and code review.

## 2026-11-07 — Unrounded cost display

Display reported numeric USD costs without decimal-place limits in answer footers, commit generation, Session Logs and Usage & Cost. Zero is shown as $0, while unknown costs remain unknown.

## 2026-11-07 — Refresh logs and uncommitted review

Add accessible refresh icons for Session Logs and the uncommitted review. Reload changes in the existing review panel, updating HEAD validation and AI context; an empty result clears the obsolete snapshot and commit action. Document real Git and host toolchain installation requirements.

## 2026-11-07 — Answer cost and Windows shell diagnostics

Show actual Vercel USD cost in answer footers with eight-decimal precision and explicit partial or unknown totals. Include actual extension-host OS, architecture, shell, cwd and bundled Node version in agent requests without exposing environment variables or claiming external dependencies are installed. Identify Windows PowerShell 5.1 in tool instructions, use UTF-8 command output, and explain unsupported command chaining without confusing shell failures with Git errors or changelogs with Git history.

## 2026-11-07 — Generation cost and model in headers

Show the latest generation model, input/output/cache tokens and reported USD cost in the commit composer header, retaining metadata on errors and reopening the dialog. Preserve small charges, distinguish zero from unknown and mark partial reporting. Reuse returned counters without extra API requests and keep different generation attempts separate. Session Logs headers list actual model IDs, compacting long multi-model lists with a tooltip. Version remains 0.9.69.

## 2026-11-07 — Commit reply diagnostics and output budget

Investigate a Nemotron commit request that returned 284 completion tokens, all reported as reasoning, and no final text. Use a plain-text-only commit instruction for API models, retain schema instructions only for native CLI clients, and set a 4096-token API output budget. Read text content arrays. Log finish reason and safe response diagnostics, account usage on empty replies and distinguish reasoning-only, length-limited, refused and empty responses. Never display private reasoning as a commit message or automatically repeat a reasoning-only paid request. Version remains 0.9.69.

## 0.9.69 — 2026-11-07

VS Code 0.9.69 and Eclipse 0.9.69.20261107155926.

In the VS Code chat, Vercel stays on a row above linked model-provider and model selectors. Groups use the existing model-ID prefix labels and include enabled models sorted by ascending input price, then output price, with unknown prices last; the configured model selects its group automatically. Remember model choices per group during the session, preserve off-model display and retain native-provider selector behavior. Version advanced on VS Code and Eclipse.

## 2026-11-07 — Vercel model-provider grouping

Add All models / By provider views using the canonical segment toggle. Vercel-only groups follow model-ID prefixes, fold independently and show visible model counts. Sort inside groups while preserving original row objects, checkbox choices and Hide unavailable behavior. Group fold state stays intact while switching layouts. Version stays 0.9.68.

## 2026-11-07 — Account for all model requests

Enable Codex CLI JSONL accounting, retain raw turn counters, normalize cached tokens and avoid logging run totals twice. Capture native CLI JSON errors and fix a dormant undefined-variable path in Claude model-version probe logging.

Log minimal model probes, standalone Claude version checks and legacy SAP-window assistants with tokens, provider metadata, actual reported cost and failures. Group model checks in one session; completed probes remain recorded after Stop. Classify Chat, Web search, Commit message, Model check and window assistants; add activity totals/filter to Usage & Cost. Read native per-model token counts without double counting aggregate CLI totals or billing subscription estimates as money. Usage metadata falls back to private extension storage when no custom log folder is set; optional content logging remains opt-in. Old unlogged model checks cannot be reconstructed locally. Version remains 0.9.68.

## 2026-11-07 — Web questions and usage dashboard

Add opt-in Vercel Web mode via Gateway server-side Perplexity search, required initial search and reported search-count verification. Isolate Web history from SAP/local/review context and expose safe HTTP(S) citations. Clarify direct-answer instructions for AI benchmark questions. Add $ title action with date/month/provider filters, per-provider and per-model usage, actual USD and missing-cost counts. Read usage metadata only, deduplicate provider and assistant records, preserve costs in legacy raw usage, exclude CLI subscription cost estimates. Fix provider names for hexadecimal generation-log suffixes. Version stays 0.9.68.

## 2026-11-07 — Commit-generation connection recovery

Handle aborted/error response streams and retry a transient network failure once only for isolated commit-message generation. Keep drafts and show a readable connection error on exhaustion; record the transport code and attempt in logs. No automatic Git commit retry, no retry added to normal agent actions. Version remains 0.9.68.

## 2026-11-07 — Commit composer for working changes

Uncommitted changes adds a themed Commit dialog with required Summary, Description, isolated AI drafting and explicit Commit. Generation receives only the snapshot and draft, with no action tools or chat history. Commits stage the reviewed paths in a temporary index, verify content and HEAD, create the commit, then refresh only the reviewed paths in the real index, preserving outside staging. Detect stale reviews; keep drafts editable and report errors without closing. Version remains 0.9.68.

## 2026-11-07 — Runtime tool capability negotiation

All OpenAI-compatible providers handle explicit unsupported-tool 400s with one text-only retry before any tools execute. Negative API evidence overrides catalog declarations for 24 hours, scoped to provider/model and a credential hash, persisted in extension storage. Never replay prior tool actions. Update selected model details immediately and retain rejection diagnostics in logs. Catalog-positive labels now describe declarations rather than guaranteed runtime support. Version stays 0.9.68.

## 0.9.68 — 2026-11-07

Visible Git-diff descriptions explicitly avoid redundant filesystem searches. Vercel billing reads actual usage.gateway_cost / usage.cost directly before falling back to generation lookup.

Git History adds an Author selector combined with date/month filters, keeping original commit numbers. With no date period, it loads the latest ten commits by the selected author. Restore the six-second task-logo rotation by limiting animation suppression to reduced-motion settings; completed-task logos stay hidden. Version advanced on VS Code and Eclipse.

## 2026-11-07 — Vercel-only model details

Show the $ model-details button only for Vercel AI Gateway. Switching to another provider closes the details dialog and hides the button.

## 2026-11-07 — Active-task logo only

Hide the chat task logo after completion or failure. Only an active task displays the rotating mark; its reserved space prevents the answer from shifting when the mark disappears.

## 2026-11-07 — Ten recent commits by default

Git History loads full details only for ten latest commits, or the selected date period. A compact hash/date index supplies original history numbers and the month picker. Date inputs debounce requests, and stale responses are discarded.

## 2026-11-07 — Lightweight Git preview and failed requests

Read-only Git reviews start folded, skip offscreen rendering and bound very long preview lines; complete source stays available to ASK AI. API request failures retain the failed model step, operation and error even when answer logging is disabled.

## 2026-11-07 — Actual Vercel request cost

Record Gateway generation IDs and actual USD debit from response metadata or generation lookup, with bounded retries for delayed ingestion. Session Logs show model-step, prompt, session and recorded-total cost; missing amounts stay unknown and partial totals are labelled. No inference is repeated for billing lookup.

## 2026-11-07 — Task progress and 24-hour timestamps

The chat task logo is 32px. Working progress shows the operation step and name. Logs, recording lists and transpiler windows use 00–23 hours without AM/PM, regardless of locale. Model details are behind the $ button alongside the selected model.

## 2026-11-07 — One model details button in chat

The chat hides the entire capability/context/price line behind a single $ button immediately beside the model selector. It opens a theme-aware dialog with explanations, context and rates, with Close and Escape support. The selector and button stay together, reducing sidebar height. Model settings retain their full comparison table. Version remains 0.9.67.

## 2026-11-07 — Compact chat price icon

The selected-model capability line replaces the inline price text with a $ icon. Hover or keyboard focus exposes the input/output rates and cache/tier notes. Settings retain sortable price columns. Version remains 0.9.67.

## 2026-11-07 — Slow VERTEX task indicator

The VS Code chat uses the existing VERTEX logo in a fixed 18-pixel slot beside each task response. Active tasks rotate it once every six seconds; completion and errors stop it, superseding or clearing a request removes it. Respects both VS Code reduced-motion and the OS media preference. No image generation or model calls are used for the animation. Version remains 0.9.67.

## 2026-11-07 — 0.9.67: standalone local Code Agent documentation

Agent transpiler calls prefer matching open local report sources (active or visible editors) before any SAP lookup, including with a selected SAP system. Scalar selection shorthand is normalized to parameter values. The reported repeated Fibonacci attempts were failed SAP lookups, not completed transpiler runs. Compatible API calls retain 429 status and Retry-After metadata and retry only the pending model request up to twice, with progress and conversation cancellation checks; completed tools are not executed again by the retry.

Release artifacts: VS Code 0.9.67; Eclipse 0.9.67.20261107120632. Eclipse update-site metadata, artifact hashes and JAR contents verified; the local site is in docs/.

The local transpiler also accepts ordinary `.abap` REPORT/PROGRAM files in automatic projects through temporary program-named inputs, preserving the original filename and trace mappings. Local debugger Run opens the separate program window instead of the legacy selection popup, including when no program window is open.

Release 0.9.67 makes the standalone AI Code Agent prominent in the opening documentation and Marketplace description: local Git projects in any programming language, with no SAP connection or ABAP project required. The introduction includes provider/model selection, working-copy review, Apply and project build/test commands. The Code Agent host is VS Code; Eclipse documentation links to that workflow and retains its own ADT scope.

## 2026-11-07 — Persist unavailable independently of selection

Availability flags and reasons are stored independently of selected models in modelConfig. A queued one-time migration seeds unavailable flags only for previously unchecked Vercel rows when its catalog is successfully loaded, preserving existing reasons and selection. Other providers are not migrated. An explicit marker prevents repeating the conversion when users uncheck models later. The imported Vercel flags represent prior checks, as confirmed by the user, and carry no no-probe disclaimer. Save preserves the availability flags and migration marker; individual rechecks can restore availability. Version remains 0.9.66.

## 2026-11-07 — Sortable model comparison table

LLM Providers separates model names, IDs, each declared capability, context size, input/output prices and check state into sortable columns. Headers support pointer and keyboard sorting with direction indicators. Prices and context sort numerically; unknowns remain last in both directions. Sorting uses a copy and retains original row identities for editing and removal. The unavailable filter and provider-specific sort state survive view rebuilds. Tables scroll horizontally in narrow panes. Version remains 0.9.66.

## 2026-11-07 — Catalog prices beside model capabilities

LLM Providers and the selected-model display show Vercel base input/output prices in USD per million text tokens. A shared formatter preserves zero-cost rates, marks provider/context-dependent pricing and exposes cache rates in the tooltip. Pricing comes from the catalog and does not claim a fixed request cost. Version remains 0.9.66.

## 2026-11-07 — Catalog capabilities and screenshot handling

Vercel catalog capabilities reach LLM Providers and the selected-model display as icons with tooltips. Shared normalization preserves true, false and unknown declarations for tool calling, structured output, reasoning, image input and provider web search, plus context size. Connectivity checks remain separate. Explicitly text-only models reject screenshots before inference and retain the draft in the UI; Vision images are encoded as API image content. Explicitly tool-less models receive no tool schemas and answer from supplied text. The sidebar and API both guard unsupported screenshots. Web search metadata does not activate provider search. Version remains 0.9.66.

## 2026-11-07 — Expandable commit descriptions

Git History reads the commit body alongside its subject. Commits with a nonempty description show a fold icon beside the message; clicking expands or collapses selectable plain text with original line breaks. Expansion survives date filtering. Uses the existing fold control and theme-aware button styling. Version remains 0.9.66.

## 2026-11-07 — Compact individual check icon

Individual model checks use a compact checkmark button with an explanatory tooltip and accessible model-specific label. Version remains 0.9.66.

## 2026-11-07 — Skip models already available

Bulk model checks reuse successful checks in the current settings window, including individual checks, and skip those models without a generation request. The individual Check button explicitly rechecks a model. Changing a key, installation or profile invalidates cached checks. Version remains 0.9.66.

## 2026-11-07 — Individual and minimal model checks

Hide unavailable is enabled by default. Only a credit-card error automatically stops provider checks. Each model has Check for an individual probe, updating only its row. OpenAI-compatible API probes use one Reply OK request, no agent history or tool schemas, and a 16-token output cap. Anthropic checks cap output at 16 tokens and all agent-based probes allow one round. Checks remain paid generation requests. Version remains 0.9.66.

## 2026-11-07 — Model plan restrictions and unavailable filter

A model-specific Pro/Enterprise requirement no longer triggers account billing auto-stop; checking continues with the remaining models. Hide unavailable beside the model selection controls hides failed rows without altering selections or hiding untested rows. The Unavailable error dialog remains available when the filter is off. Version remains 0.9.66.

## 2026-11-07 — Model error dialog

Unavailable is a link opening a theme-aware modal dialog with selectable error text, clickable HTTP/HTTPS URLs, Copy error and Close. Reuses the native dialog pattern from Metrics. Links open in the browser through VS Code; source text is inserted as text nodes. Version remains 0.9.66.

## 2026-11-07 — Compact provider groups

LLM Providers places Vercel AI Gateway immediately after EPAM CodeMie. Other API providers share a collapsible API providers group, automatically expanded when it contains the selected provider. Empty status rows are hidden and gaps between providers reduced; checking controls retain fixed columns. Version remains 0.9.66.

## 2026-11-07 — Copy model check errors

Model check failures and provider errors offer Copy error. It copies the complete stored error with provider/model identification and URLs through the VS Code clipboard, with success or failure feedback. Version remains 0.9.66.

## 2026-11-07 — Partial model checks and billing stop

Stopping Check models preserves completed checks and leaves untested model selections unchanged, labelled Not checked. Billing failures such as 403 requiring a credit card, 402 Payment required or insufficient credits stop further probes for that provider immediately. Status retains the checked count and error; Save applies the results. Model-specific access failures continue checking other models. Version remains 0.9.66.

## 2026-11-07 — Stable model check controls

LLM Providers keeps Check models and Stop in fixed grid columns. A reserved single-line status row shows progress without shifting the controls; long model names are shortened visually and available in the tooltip. Version remains 0.9.66.

## 2026-11-07 — Visible Git diff in chat

Chat automatically receives the displayed Git History commit or uncommitted-changes diff while its review page is visible. A commit description can be requested directly in the chat; ASK AI selections retain priority. Hidden or closed Git review pages are excluded. Version remains 0.9.66.

## 2026-11-07 — Uncommitted changes in Git History

The first row of Git History opens a read-only review of the folder against HEAD, including staged, unstaged and untracked files. The link stays above date-filtered commits; commit numbers are unchanged. Each click reads the current files again.

## 2026-11-07 — Vercel chat model filter

Vercel AI Gateway model selection excludes asynchronous Batch variants by model ID and display name. Ordinary language models remain available. VS Code version remains 0.9.66.

## 2026-11-07 — Git History dates and numbering

Git History in VS Code numbers commits from the beginning of the folder history, keeps their numbers while filtering, and offers inclusive From/To date filters and a month selector. Dates use dd-mm-yyyy, including commit review details. Version remains 0.9.66.

## 2026-11-06 — 0.9.66

VS Code extension 0.9.66 and Eclipse build 0.9.66.20261106232710, with Vercel AI Gateway as an API provider below.

## 2026-11-06 — Vercel AI Gateway as an API provider

LLM Providers in VS Code offers **Vercel AI Gateway** beside the other API-key providers. The key stays in VS Code SecretStorage; the Assistant lists the gateway's models and calls them through its OpenAI-compatible endpoint. Image and embedding models of the gateway are not listed. While models are checked, the status shows how far the check is: `Checking 12 / 240: <model>`. Eclipse unchanged. Released in 0.9.66.

## 2026-11-06 — Git History in the VERTEX panel

In VS Code the VERTEX panel shows **Git History** beside **Folder**: it opens the commits of the folder the assistant works in. A commit hash in Git History opens the commit on the review page, read only, with ASK AI on a block, a file or the whole commit.

## 2026-11-06 — 0.9.65

VS Code extension 0.9.65 and Eclipse build 0.9.65.20261106194949, with the changes of 2026-11-06 below.

## 2026-11-06 — Git History of a local folder

In VS Code's VERTEX Tools, **Git History** beside a chosen local folder opens **VERTEX: Git History**: a separate window listing the folder's commits as a table (commit, date, author, message). Eclipse does not have it. Version remains 0.9.64.

## 2026-11-06 — Glob lists folders

The VERTEX Glob tool lists folders for a pattern ending in `/`: `*/` the top-level folders, `**/` all of them. Before, such a pattern returned an empty list, which a model read as "no folders". Version remains 0.9.64.

## 2026-11-06 — The question comes last in the chat prompt

The request now closes the prompt, after the list of open editor tabs, so a model answers the question instead of the last context block it read. Version remains 0.9.64.

## 2026-11-06 — Explicit current project access in chat

Each request names the available project folder, working directory and local tools beside the question. Session Logs and other editor tabs no longer imply missing filesystem access; the assistant is instructed to check the folder with Glob before claiming it is unavailable. Version remains 0.9.64.

## 2026-11-06 — Prompt-first session headings

Session Logs now starts each collapsed session with the beginning of its prompt. Provider, time, duration, prompt count and token usage sit together on a smaller secondary line below it. The shared page gives VS Code and Eclipse the same layout. Version remains 0.9.64.

## 2026-11-06 — Codex local-tool approval routing

Codex's private local MCP tools are explicitly approved at the CLI boundary; VERTEX retains file review and command approval. Read, Glob and Grep advertise read-only annotations. This removes the noninteractive Codex approval barrier for project tools. Version remains 0.9.64.

## 2026-11-06 — Preserve Claude Code’s native local tools

Claude Code again uses its native Read, Glob, Grep, Edit, Write and Bash in local projects, with the existing approval endpoint and Git-copy review. VERTEX’s literal-search and file-size restrictions are no longer included in Claude’s instructions. The common VERTEX tools remain available to all other providers. Version remains 0.9.64.

## 2026-11-06 — VERTEX Code Agent (alpha), all VS Code providers

All VS Code providers receive VERTEX-owned Read, Glob, Grep, Edit, Write and Bash tools for local workspaces, with Git-copy review and non-Git write approval. CLI agents receive an isolated, per-request MCP endpoint, revoked at the end of the turn; Claude uses these common tools instead of its native file tools in this workflow. Path containment, symlink rejection, read-before-write checks and serialized changes guard file operations. Provider-independent tool logging preserves local-code settings; review and build logging use the originating provider. Direct providers have a 50-round local-agent budget and larger bounded API request payloads. Documentation identifies the feature as alpha and states its host and model requirements. Version remains 0.9.64.

Validation: 121 focused tests passed, two platform-specific tests skipped. Tests cover all 12 provider routes with simulated model responses and real local tools/Git review, path escapes and symlinks, stale writes, non-Git approval and cancellation, command execution, and request endpoint revocation. Live model/account checks are separate from this regression suite.

## 2026-11-06 — Chat screenshots and readable session logs

Session logs render questions, answers and reasoning with the chat’s safe DOM Markdown renderer. User text is blue, answers green, reasoning indigo with a lighter dark-theme shade. ChatGPT subscription requests now pass screenshots to Codex as temporary image files via `--image`; files are removed on success and failure. Version remains 0.9.64.

# Release history

## 2026-11-06 — 0.9.64: Claude's file work in the log, with the code and a link to each file

- VS Code: in the session log, every local file a step of Claude Code's names is a link that opens the file - any file type, not only `.abap` - and when Claude worked in its git working copy the log names the files in your folder, not in the copy that goes with the conversation.
- **Log local code changes** (`vertex.ai.log.localCode`, on by default, with **Log tools**) logs the text of Claude Code's changes to local project files - an Edit's old and new text, a Write's content. Program source from SAP is still never logged.
- The review of Claude Code's working copy is logged as a **Review** step after the answer: each file with its decision (approved, merged, declined and sent back with the reason, dropped, not decided, not applied) and a link to the file.
- The session report draws these steps as what they did instead of JSON: **Bash** with its command, **Read**, **Grep** and **Glob** with the file or pattern, **Edit** with the file and the change as removed and added lines in the theme's diff colours, **Write** with the file and its content, **Review** as a table of files, decisions and reasons; a step's title names its file or command. Paths are written in one slash style. The steps form one timeline, **Steps (N model calls, M tools)**, open under the answer: each call to the model as a line with its tokens, then the tools it called, in order - the separate Provider usage lines of each model call are gone, the run's total stays. Technical entries are in the theme's quiet colour instead of orange, and no entry has a coloured bar at its side any more - its kind reads from its title's colour, and an entry inside another is set off by a thin rule above. Under each model step its tool calls are indented, the step's name in bold, and a SAP tool reads as its object ("read_sap_object: CLAS ZCL_CALC_LOG") with its arguments and result as field lines rather than JSON; an object named twice in a call is linked once. (The page is shared with Eclipse's Session Logs and reaches it with its next build.)
- Screenshots pasted with a question are kept with it in the session log: with **Log questions** each is saved as a file in the conversation's folder beside the log, and the report shows "User · 1 screenshot" with **Open screenshot 1**, which opens it in VS Code; without the option they are only counted. Clearing a conversation removes its screenshots.
- A session of several prompts opens in the session report as one narrow line per prompt - its time and the start of the question - and a line opens that prompt's conversation; a session of one prompt opens on its conversation as before. A prompt's time is its time of day (the date is in the session's line, and is shown only for a prompt on another day), so the Time column is no wider than it needs; it is the table's last column, after the tokens, so each prompt's line starts with its question. (The page is shared with Eclipse's Session Logs.)
- Building after a review, for any stack: Claude Code names the command its project builds or tests with (from the project's rules and build files - `npm test`, `mvn -q package`, `./build.ps1`), and once **Apply** has copied files into the folder the review offers it - **Run**, or **Run & remember for this folder**, which keeps it as `vertex.ai.buildCommand` in the folder's settings and runs it by itself after every later Apply. VERTEX runs it in the folder (PowerShell on Windows), with its output in the **VERTEX Build** output channel; when it fails, the end of the output goes to Claude as the next message, to fix in its working copy. Claude itself never builds: its copy lacks the ignored files a build needs. Not offered while declined files go back for rework.
- The session log keeps what Claude says and thinks between its steps (the panel's **Claude reasoning**), with **Log answers**, as lines of the report's **Steps** timeline; the build VERTEX runs is a step there too.
- In a review of changes - a file, an assistant's files or a SAP object - **ASK AI** stays available after the review is decided, applied, saved or denied: you can still ask about a change already approved or declined.
- An **Effort** list beside the model in the VERTEX panel sets how much the model thinks before it answers: Claude Code and EPAM CodeMie take low, medium, high, xhigh and max (`--effort`), Codex takes minimal, low, medium and high (`model_reasoning_effort`); **Effort: default** leaves the assistant's own. The list is hidden for API providers and GitHub Copilot, which do not take it. Kept as `vertex.ai.effort`.
- In the report's Steps, the plain-text copy of the answer Claude Code streams before its structured answer is no longer shown a second time.
- VS Code 0.9.64 and the Eclipse update site 0.9.64.20261106125710 are built; Eclipse carries no change of its own.

## 2026-11-06 — 0.9.63: Claude's steps in the session log, the review asks before it is lost, log icons in the title bar

- VS Code: with **Log tools** on, the session log records Claude Code's own steps - Read, Grep, Glob, Edit, Write, Bash and the rest - each call with its result, between the question and the answer in the session report: a command in full with its output, a search with its matches, a refused step as refused. What a step read or wrote is not logged, only where and how much (a file's path, an edit's lines and characters), as program source is not logged anywhere.
- The review of Claude Code's working copy counts, until **Apply**, how many files are left to decide; closing it with marks but without Apply asks whether to apply them, and undecided files stay for the next review. After any decision a file is measured against the folder's version, so a later change to it no longer shows a stale conflict.
- The VERTEX panel's AI and SAP log buttons are icons in its title bar, just before the settings gear: **Session Logs** (a scroll) and **SAP & Transpiler Logs** (a bug). **Folder** stands beside **SAP system**, and the greeting reads "Ask anything — about SAP or any project in your folder. You can paste screenshots here too."
- EPAM CodeMie on Windows, in VS Code and Eclipse: CodeMie no longer opens Windows' "choose an app to open this .js file" dialog, nor hangs in Eclipse. VERTEX put the CodeMie package's own folder of `.js` scripts first in its PATH, and Windows, which runs `.js` as a document, found CodeMie's commands there; npm's folder with `codemie.cmd` comes first now. Its next stop, "The command line is too long" on any question, is gone too: VERTEX's instructions go to Claude Code in a file (`--system-prompt-file`) instead of on the command line, which Windows caps - at 8 191 characters through cmd, the way CodeMie starts Claude Code.
- VS Code 0.9.63 and the Eclipse update site 0.9.63.20261106122058 are built; Eclipse carries only the CodeMie fix - it is the SAP host, and the other features are VS Code's.

## 2026-11-06 — 0.9.62: Claude Code works in the workspace folder, its changes reviewed

- VS Code: with Claude Code as the provider and the active editor on a file of an open workspace folder - or no editor open and a workspace of one folder - the VERTEX chat runs Claude Code on that folder with its own tools.
- In a folder in git, Claude Code works in its own git working copy, made from the folder as it is (uncommitted changes and new files included, ignored files left out); the folder is not changed while it works. When the answer is done, one review page, **Review assistant changes**, shows every file it changed with all its edits together, laid out as a transport review: the totals, a group per folder with a row per file (type, rows +/~/-, blocks, decision), **Expand all · Collapse all**, then each file's blocks. Each file is approved or declined, and **Apply** copies the approved files into the folder. A declined file's reason goes back to Claude Code as the next message, and it reworks the file; without a reason the change is dropped. A file changed in the folder meanwhile is merged with the assistant's change by git when the two do not overlap, shown as merged for approval; when they overlap it can only be declined, and with a reason the assistant redoes its change on top of the folder's version. Closing the page leaves the changes for the next review; **New conversation** removes the copy. File changes made by shell commands in the copy come to the same review. **Run shell commands in the working copy without asking** (`vertex.ai.shellWithoutAsking`, off by default) lets Claude Code's commands run there without a dialog; a command can still reach outside the copy.
- In a folder outside git, every file edit or write - any file type, any language - waits in the same review page before it is written: **Allow** writes the approved files, **Deny** or closing the page refuses them all; a new file is reviewed against an empty one, and ABAP keywords are marked only in `.abap` files. Every shell command - a VSIX build, a test run - opens a modal VS Code dialog naming it; **Allow** runs it, closing the dialog refuses it. The folder's `CLAUDE.md` applies (the user-level one loads with it; auto-memory stays off). Such a request may run up to ten minutes.
- A SAP tab, another extension's document or a file outside the workspace is handled as before: through VERTEX's SAP tools, a change put into its editor tab for review and activation.
- VS Code: a screenshot pasted (Ctrl+V) into the VERTEX panel's message field shows as a thumbnail above it and goes with the next question to Claude Code or EPAM CodeMie, inside the message (PNG, JPEG, GIF, WebP, up to 5 MB each). Another provider refuses such a question instead of sending it without the image.
- The VERTEX panel shows the folder Claude Code works in as **Folder** under **SAP system**, and its greeting reads "Ask anything — about SAP or any project in your folder."
- The VERTEX panel keeps its chat on screen when another sidebar view (Explorer) is opened and the panel is opened again; before, the conversation shown was wiped.
- VS Code 0.9.62 and the Eclipse update site 0.9.62.20261106112130 are built; Eclipse carries no change of its own.

## 2026-11-05 — 0.9.61: EPAM CodeMie as an AI provider, a structure followed whole, outlined buttons

- VS Code: **EPAM CodeMie (CodeMie CLI)** is an AI provider after GitHub Copilot. It runs Claude Code through the CodeMie CLI's `codemie-claude` with the SAP tools the other providers get; the model list is the CodeMie profile's, and **CodeMie default** is the model chosen in `codemie setup`.
- **Profile** under EPAM CodeMie in LLM Providers chooses which CodeMie profile (project or personal account) VERTEX uses, independently of the one active in the CLI; it is shown when there are two or more profiles, and **Active in CodeMie** (or a profile CodeMie no longer has) follows `codemie profile switch`.
- While EPAM CodeMie is chosen, the provider list and the VERTEX Tools button in the VERTEX panel show CodeMie's indigo-to-magenta gradient (light and dark themes; high contrast keeps the theme's colours). EPAM CodeMie's row in LLM Providers has the same gradient.
- With **Show CodeMie Cost** (`vertex.ai.showCodemieCost`, off by default), each CodeMie answer in the VERTEX panel shows its cost after the token counts (`≈ $0.0022`). It is Claude Code's estimate from list prices, not CodeMie's bill.
- The VERTEX panel's 📜 AI and 📜 SAP log buttons are a pair of outlined buttons: a large icon, the words in the panel's own size, as **SAP system** beside them.
- Buttons read as buttons in every theme: a plain button, and the VERTEX panel's secondary buttons (**New conversation**, **VERTEX Tools**, **Copy**), have the outline the toggles have. Before, the theme's button border - transparent in many themes - left them as text, or as a fill hardly different from the page.
- VERTEX Smart Debugger: **Follow** on a structure follows the structure as one value. Its analysis covers every place any of its fields is written, also under another name in a called method (`ls_result` passed as `cs_context`, then `cs_context-amount = ...`). Its fields are offered beside it and analysed when one is chosen; an analysed value is kept, so switching back asks nothing again.
- VERTEX Smart Debugger: the program's name stands in the top row beside the section switches; **Breakpoints** is as tall as its list, at most 40% of the column, until its line is dragged; the **?** help describes the window as it is: analysis without running, the ABAP transpiler and debugging in SAP, then each section.
- Transport review: a block's verdict (**approved by** / **declined by**) is bold in its colour, and comments are in rounded boxes.
- Eclipse: the VERTEX chat offers **CodeMie CLI** and **Anthropic API**. The Anthropic API key is entered in Preferences → VERTEX Assistant and kept in Eclipse secure storage.
- Eclipse: a VERTEX window whose built-in browser (Edge WebView2) does not answer in time - while Eclipse is still starting - says so and asks to open it again a little later, instead of "Failed to create the part's controls".
- A transport request whose objects are in a namespace (`/NS/`) is covered by a test of its object list and ADT addresses.
- Eclipse: the assistant finds Node by itself when its preference is left as `node` - on PATH, in nvm (newest first), Volta, Homebrew or /usr/local - so an Eclipse started from the Dock no longer stops at "Cannot run program node".
- Eclipse: **CodeMie profile** in Preferences → VERTEX Assistant chooses the CodeMie profile the chat uses, as LLM Providers does in VS Code; **Active in CodeMie** follows the CLI.
- Eclipse and the VERTEX Tools chat: the assistant list shows CodeMie's gradient while CodeMie is chosen; **Show the cost of each CodeMie answer** in Preferences → VERTEX Assistant (off by default) adds the estimated cost after the token counts.
- VS Code 0.9.61 and the Eclipse update site 0.9.61.20261105165053 are built from these changes.

## 2026-11-04 — 0.9.58: model checks per provider, Logic diagram for events and forms, method history fallback

- Logic diagram, both hosts: a report's events (START-OF-SELECTION, AT SELECTION-SCREEN and the others, and a report's statements outside every event) are drawn; before, an event showed only its title. FORM and dialog MODULE routines are drawn as well.
- VERTEX Tools → Logic diagram opened from the editor picks the FORM or MODULE at the cursor, as it does a method.
- Transport review, both hosts: in a prompt a class's parts carry their class - `ZCL_X=>RUN`, `ZCL_X, public section` - instead of the bare method name, and the documentation prompt asks for every method of a created class, each with its purpose, parameters, processing and result.
- LLM Providers, VS Code: **Check models** beside each provider tests only that provider's listed models with short requests, shows Checking, progress and the working-model count, and **Stop** in the provider header ends the scan after its current request. **Save** keeps failed models out of chat choices. No SAP source is sent; normal provider usage applies.
- Tools, both hosts: the method diagram is labelled **Logic diagram**, in Tools and in its VS Code command.
- Method Diff, both hosts: when a system keeps no separate method versions, the method is shown from its class history, with a notice.

## 2026-11-04 — 0.9.57: new objects named in the documentation prompt

- Object Navigator, both hosts: a transport request's tree hides an object only a released task holds - taken out of the request - and **Show removed objects**, offered when there is one, shows such objects in red.
- Transport review, both hosts: the review takes its objects from the request's own list and from tasks not yet released. An object a released task held but that was then taken out of the request - tried, moved on as a ToC, not meant to travel further - is no longer reviewed or documented.
- Transport review, both hosts: an object whose only version below the request's own is one with no request - its first local save - is created by the request: it shows green, is reviewed against nothing, and goes to the prompt as NEW. A saved review keeps the old pair until **Rebuild from ADT**.
- Transport review, both hosts: an object the review marks as created - shown green in the summary - goes to the prompt as `NEW object`, its whole new source, even when the diff pairs it with an earlier version; the documentation prompt then describes it in full rather than as a change.

## 2026-11-04 — 0.9.56: Fields of a table or structure; VS Code: several clients of one system; prompt choice per object

- SelecTor, both hosts: a view or CDS entity opens as a table does, its fields the columns the data preview describes; **Run Select** opens a SELECT on one view or CDS entity in SelecTor instead of the plain window.
- **Fields**, both hosts: a table's or structure's fields as SE11 lists them, with each `.INCLUDE` / `.APPEND` as a link to the structure it brings in. A structure opens on Fields, from VERTEX Tools and from the chat.

- A system can list its clients, for one user: `clients` beside the default `client`. In the **SAP Systems** table, **+** in the Client column adds a client, and a list switches between them, there and on the VERTEX panel beside the SAP system; each client keeps its own password.
- A VERTEX window keeps the client it was opened on, as it keeps its system, and names it in the tab: `VERTEX ALC 200`.
- In the chat, a single word such as `SCARR` is looked up in the system and opened without a model; only a word the system does not know goes to the model. An exact name is also looked up in the object directory, so a table such as `ZTEST_MOVE` opens on its data instead of a program whose name only starts the same.
- Transport review, both hosts: **Code review / Technical documentation** sits beside **Copy prompt: diff / full** on an object's page and in a developer's or reviewer's view, so one object's or one person's changes copy as technical documentation too. A user `code-review.txt` no longer cuts the start of each object's diff in a multi-object prompt.
- Transport review, both hosts: a class has the **All / Approved / Declined / Not processed / Comments only** filter of a developer's view. A verdict or comment redraws only its block's head, so the page keeps its place instead of being rebuilt and scrolled to the top.
- Transport review, both hosts: with **Ignore SAP generated**, the includes the table maintenance generator (SE54) writes for an SM30 view - `TABLEFRAME_<group>`, `TABLEPROC_<group>` and the rest, recognised by their generator-version header - are left out of the review and its prompts. A saved review keeps them until **Rebuild from ADT**.
- Transport review, both hosts: the built-in Technical documentation prompt lists created and modified objects apart. An object new in the request goes to the prompt whole, marked NEW, and is described as it is; a modified one is marked MODIFIED and described by its change. A saved `technical-documentation.txt` still wins - **Use built-in** removes it.
- Transport review, both hosts: a line whose only change is its case outside literals - the Pretty Printer turning `describe table` into `DESCRIBE TABLE` - is no longer a change. Case inside a literal still counts. A saved review keeps its blocks until **Rebuild from ADT**.
- Buttons, both hosts: every plain button and on/off toggle has a border, and a plain button the theme's secondary button colours, so it no longer reads as muted text.
- **Import SAP Systems** adds a client found in SAP Logon or Eclipse to the system that is already configured, instead of leaving it out because the system name is taken. Two ADT projects of one system with different clients come in as one system with both.

## 2026-11-04 — 0.9.55: SNC through a message server, ABAP from any editor, namespaced objects

- An SNC system reached through a SAP Logon group connects: `rfc.mshost`, `rfc.sysid`, `rfc.group` and optionally `rfc.msserv` replace `rfc.ashost`/`rfc.sysnr`, and **VERTEX: Import SAP Systems** no longer skips such entries.
- A failed SNC connection names the address it used; **SAP Systems** opens the connection log and, with `vertex.rfcTrace` 1-3, the SAP NW RFC SDK trace folder.
- The chat reads the whole ABAP source of any editor, including one another extension opened (ABAP remote filesystem, SAP's ADT extension), instead of a visible line.
- An object with a namespace (`/1FB/CL_TR_CONT_ACCESS_10`) opens in its VERTEX tab again: the tab's address writes the namespace as `(1FB)`, so VS Code no longer fails with "Unable to resolve nonexistent file".
- With no SAP system in VERTEX, UML, Metrics, Logic and Calls analyse such a source from its editor text.

## 2026-11-02 — 0.9.53: debugger depth control

- The shared Code Flow Analysis depth field now keeps its normal number-input appearance instead of inheriting the zoom slider's range styling. The class tree also retains `ZCL_CALC_LOG` when a recorded frame identifies it.
- VS Code 0.9.53 was repackaged and verified.

## 2026-11-03 — 0.9.53: Eclipse Value origin analyses again

- **Forward usage** (Value origin) in Eclipse runs its analysis again instead of stopping with *Value origin in Eclipse has no module ./value-origin-linter*; function module signatures are read there too. Included in Eclipse build `0.9.53.20261103165610`.

## 2026-11-02 — 0.9.53: editable review prompts

- **Prompts…** shows the effective Code review and Technical documentation instructions and saves edits as user files under `~/.vertex/prompts/`. These files override the built-in text; copying a prompt rereads the file, and **Use built-in** removes the override.
- The file operation is available from the shared review page in VS Code and Eclipse.
- VS Code 0.9.53 and Eclipse update site 0.9.53.20261102103354 were rebuilt.

## 2026-11-02 — 0.9.53: transport documentation prompt

- A saved transport review offers **Technical documentation** for all changed objects. The full transport view chooses **Code review** or **Technical documentation** for copied diff/full prompts; individual object, developer and reviewer prompts remain Code review.
- The documentation prompt follows the supplied evidence and writing rules and ends with `TR Details: <request>`.
- VS Code 0.9.53 and Eclipse update site 0.9.53.20261102103354 were built.

## 2026-11-01 — VS Code: original provider token counters

- AI session logs retain original response usage metadata separately from normalized assistant totals, including Claude Code model responses and CLI-run aggregates.

## 2026-11-01 — 0.9.52: Diagram name

- Clicking a class or routine in the flow opens its code at once; its declared variables load afterwards.
- **Depth** in FLOW, Derivation and Formula is a number field, as in the Calls diagram, instead of a slider; it cannot go past the deepest level the flow has.
- The assistant is also given the formula of the chosen value as Expression shows it, whole and Optimized, with the values of the current stop, and the code line each recorded step ran.
- With a SAP debugger recording open, the assistant answers a question about that run from the recording (all its steps, the red values first) instead of running the transpiler.
- **Visual** can be switched during a run; it applies from the next step.
- The assistant is given the values the formula shows red - read before the run set them, empty from a SELECT, or held only initial - as potential bugs to check first.
- In VS Code a run with **Visual** off no longer moves the editor at every step: it shows the line where the run stops. The window is read again when such a run ends, so the stack and variables show that stop.
- All buttons share one look and one hover, toggles included: a chip of the input background that, under the pointer, takes a tint of the theme's focus colour and a soft shadow. Run in SAP, Exit program, Detach, Clear and the breakpoint actions no longer have looks of their own.
- Switching **Full** / **BSE** or moving **Depth** fits the diagram to the window again.
- A breakpoint's **Analyze flow path** and **Where used** are drawn as buttons, apart from the breakpoint's name and from each other.
- Statements and Logic no longer draw ENDMETHOD (or ENDFORM, ENDFUNCTION, ENDMODULE) and ENDSELECT: the routine frame and the SELECT show where they end.
- In Full flow a SELECT whose INTO target feeds the value is marked as part of it, as assignments are, including INTO @DATA(x) and a structure read field by field later.
- Classes no longer draws the program under debug twice: its events are the root box.
- The method view is named **Diagram** again in menus, Tools and help, matching the recorded videos. The VS Code debugger pane button beside **Variables** is named **Code Flow Analysis**.


## 2026-10-31 — 0.9.52: three Expression readings

- Expression now offers **Analyze**, **Recorded** and **Optimized** as separate choices. Analyze is the default and keeps the full analysis formula without recorded values for every result, including zero. Recorded shows the run's derivation as it is, one line with every value written out; Optimized folds it: the last step, its `where`, and the same as one rule of the first value and the rates.
- After a run, the analysis's whole Formula is kept and marked with what the run made of it: green what ran, grey what did not - a branch whose condition did not hold - and red a SELECT that found nothing. The record keeps SY-SUBRC after each SELECT for that.
- A click on a name of a recorded formula shows its statement and moves the player to the step it ran at.
- ◀ ▶ beside the Expression readings move the player to the previous or next step at which a value of the formula was made.
- Analyze, Recorded and Optimized stay in sight; a reading with nothing to show yet is off and says why.
- In the analysis's formula a name the record gives no value for, or only an initial one, is red.
- Following a value with no path analysed analyses it at once, from the breakpoint the record starts at, so Analyze is there to explain what the record did not compute.
- A value read before the run set it has its own line under *where*: what it was then, and the statement that set it later. A modifier that leaves the value as it was no longer cuts the recorded chain short.
- In a recorded Expression a name is red, with the reason on hover, when its value came empty from a SELECT (found nothing, or found a row whose field is empty) or was read empty before the run set it - the discount reading `tax_amount (0)` before the tax is computed.
- After a transpiler run without breakpoints, the record's sources are no longer shown one file off - each step with the text of the file before it - which left the formula at "line 38" and Analyze empty.
- Analyze works on transpiler runs of SAP objects and on kept runs: the analysis reads the classes of the run's own sources, where before it looked for them in the workspace, found none and answered "No symbolic formula was resolved".
- Optimized is a toggle of its own beside **Analyze | Recorded**, and works for both. Analyze optimized reads each value by its name, numbered where one name holds several, and gives it under *where* by its statement, the next level under an arrow - the base price is written once instead of in every branch, and a name with no assignment, such as the tax amount the discount reads, stands out unnumbered.
- VS Code 0.9.52 and Eclipse were rebuilt with the three choices.

## 2026-10-31 — 0.9.52: zero results and Optimized explanation

- Optimized now explains the computed names left in its one-line formula under **where**.
- A recorded assignment that computes the same value, including zero, keeps its formula. When a recording contains no assignment for the selected value, Expression retains the formula already calculated by the analysis.
- VS Code 0.9.52 and Eclipse 0.9.52.20261031210250 were rebuilt.

## 2026-10-31 — 0.9.52: Expression controls and colours

- In the recorded debugger view, **With values** and **Optimized** now appear beside the FLOW / Formula / Expression controls. Optimized starts off and switches to the one-line derivation when selected.
- Recorded Expression colours ABAP keywords, numbers and string literals in the active theme while keeping variable names as source links.
- VS Code 0.9.52 and Eclipse 0.9.52.20261031210250 were rebuilt.

## 2026-10-31 — 0.9.52: the review summary after a verdict

- Going back from an object of a review (**← Review**) after approving, declining or commenting a block reads the
  summary again: its counts show the new verdicts, and **Rebuild from ADT** is no longer refused as if somebody else
  had saved the review meanwhile. The summary keeps its scroll position.
- In Eclipse, VERTEX Smart Debugger's analyses from a breakpoint (*Analyze*, *flow path*, *Where used*) start again;
  they stopped at "parsedTokens is not a function".
- In Eclipse, a row of Breakpoints or Variables under the pointer is tinted lightly instead of painted in the system's
  selection colour.
- A recorded run's Expression is the statement that made the value, each name with the value it read. Right under
  it, after *where*, each value read that was itself computed from several terms is explained by its own statement,
  side by side in the formula's order; a line that reads computed values of its own unfolds them under an arrow, one
  level at a time. A value built up in one variable step after step is then written once more as one product -
  `amount₁ × ( 1 + x ) × ...`, with what a step adds besides it as a term of its own - captioned *the same as one
  rule: the first value and the rates, the sums in between folded in*, with its own where under it. **Optimized**, off by
  default, shows the whole derivation as one line instead, a value written out once named the next time. Each value is explained once, and a name links to its
  statement instead of naming the place beside it. It no longer writes the whole derivation out in one line, which
  doubled at every `amount = amount + amount * x`. A component read with several values is numbered in the order
  they were made - `amount₁`, `amount₂`, ...; two routines' own variables of one name are not. Values show four
  decimals at most, the whole value on hover; a value SAP writes with a decimal comma is shown with a point.
- The recorded stop's heading reads "Watched values · read at stop N"; a broken character stood in place of the dot.
- VS Code 0.9.52 and Eclipse 0.9.52.20261031210250.

## 2026-10-31 — Find transport requests in Eclipse, again

- In Eclipse, **Find** in the Tools window's *Find transport requests* stopped at "finding your requests ...": the
  plugin could not load ADT's logon data, so it never learnt who is logged on, and the system's logon language was
  unreadable the same way. The plugin now declares the ADT bundle that carries it. Eclipse 0.9.51.20261031143705
  rebuilt.
- In Eclipse, when the plugin itself fails while answering a VERTEX page, the page shows the error instead of waiting
  on "Reading ..." for ever.

## 2026-10-30 — Find transport requests in Eclipse

- In Eclipse, **Find** in the Tools window's *Find transport requests* lists the requests. It did nothing: it called
  a function only VS Code's host had, and then the list, read before the window had heard what the system has, was
  taken for that answer and lost. The finder now runs the Versions page's own search once the page is ready. Eclipse
  0.9.51.20261030235616 and VS Code 0.9.51 rebuilt.

## 2026-10-30 — An older VERTEX ABAP is named

- On a system whose VERTEX ABAP is older than 0.9.46, a method is cut from its class's versions, as without the ABAP,
  and Versions and the review's Build log say that the ABAP is old and ask for `src/` to be pulled with abapGit. It
  used to fail with a "malformed syntax" refusal. VS Code 0.9.51 and
  Eclipse 0.9.51 rebuilt.

## 2026-10-30 — Eclipse 0.9.51.20261030235616

- The Eclipse update site carries 0.9.51 (it carried 0.9.42). It brings to Eclipse the review's authorship and
  blame of VS Code 0.9.47-0.9.51: only the request's own versions, one developer's object wholly theirs, a
  transport of copies credited to a released task by the system's time, one author per block.

## 2026-10-30 — 0.9.51: one author per block

- Every line of a block names the block's author - whoever wrote most of its lines. A line repeated across the
  source (a closing comment, say) no longer names whoever wrote that text last somewhere else.

## 2026-10-30 — 0.9.50: a version's time is the system's

- Blame takes a version's date and time from VRSD, in the system's time like the transport requests' dates, as
  AVE does. ADT's history gives it in another zone, and a task released shortly before a transport of copies
  counted as released after it.

## 2026-10-30 — 0.9.49: an object one developer holds is that developer's

- Any object (not only a method) whose tasks in the request all belong to one developer is credited to that
  developer, every changed line, without reading versions for blame.
- When several developers changed an object in one request, a version of the request or a copy of it is credited
  to the released task released before it; an open task's work is credited from the active state.
- Selecting text over a link or a row no longer opens it.

## 2026-10-30 — 0.9.48: a method held by one task is that task's owner's

- A method that exactly one task of the request holds is credited, every changed line, to that task's owner.
- Blame walks OLD and the request's own versions only. Another request's transport of copies takes the whole object,
  this request's unreleased lines included, and was credited with them.
- A block names the developer of the task behind the new version also with Blame off, not whoever saved that
  version (a transport of copies is saved by its maker).

## 2026-10-30 — 0.9.47: blame names the right task, and stays in view

- A version saved under a request (or a transport of copies) is credited to the request's task that
  holds the object, nearest before the version (the newest when none is), as in AVE.
- In Inline mode the blame column stays pinned at the right edge, also when a line is wider than the window.
- The Build Log lists, per object with blame, which task each version was credited to.

## 2026-10-30 — 0.9.46: a method's own versions where VERTEX's ABAP is installed

With VERTEX's ABAP (`src/`) on the system, a method in a review and in Versions has its own versions, as SE80 and AVE list them, instead of being cut from the versions of its class; its pair follows AVE's rule on that history. Pull `src/` again: `ZCL_VX_DDIC_VERSION` now also gives the text of a method's version. Without it the class's versions are used as in 0.9.45. A line whose only change is spacing between words outside a literal is no longer a changed block. Blame credits a method's change to the developer whose task holds that method, not to another developer of the same request who changed other methods of the class. In one pane, the Blame name stands in its own column after the code and no longer covers a long line. VS Code 0.9.46; Eclipse not built (no JDK on this machine).

## 2026-10-30 — 0.9.45: a method is compared with the previous request's release

A method or class section changed by a request is compared with the release of the previous request; another request's transport of copies, which holds the whole class with the request's edits, is skipped. 0.9.43 still stopped at such a copy, so a changed method could again show no difference. The Build log lists a part's versions only down to the one it is compared with. VS Code 0.9.45; Eclipse not built (no JDK on this machine).

## 2026-10-30 — 0.9.44: spacing is not marked as a change

Inside a changed line the review marks only the words and signs that changed; a different indentation or spacing is no longer shown as removed and added. Also in this release: a method's change compared with the class before the request's first version or transport of copies (0.9.43), now carried by the review page as well. VS Code 0.9.44; Eclipse not built (no JDK on this machine).

## 2026-10-30 — 0.9.43: a method's change is found again

A method or class section changed by a request is compared with the class as it was before the request's first version or transport of copies. Before, a later transport of copies of other work - which already held the request's edits - was taken as the old side, so a changed method showed little or no difference. The Build log no longer reports a method taken with its class as "not among the methods". VS Code 0.9.43; Eclipse not built (no JDK on this machine).

## 2026-10-29 — New dictionary objects no longer reported as changed

Data elements, domains and tables a request created and that were never versioned are no longer reported as "Changed since this review was saved - no version of this part"; they are the request's new objects, as AVE reviewed them, and are built that way too.

## 2026-10-29 — 0.9.42: a whole class's changes; the summary keeps its place

A class's heading in the review opens the changes of the whole class - each of its parts under its own heading, with its blocks, verdicts and comments - as AVE's "Class:" link does. Going back from a part, a class or a person to the summary keeps where it was scrolled. The summary's object groups share their column widths, so their columns line up. Also in this release: Rebuild from ADT draws the review part by part, a system with VERTEX's ABAP is recognised as one (reviews saved to the table again), and dictionary objects of AVE's reviews are shown as a diff through it. VS Code 0.9.42 and Eclipse 0.9.42 (`0.9.42.20261029213732`).

## 2026-10-29 — Versions open on the newest change; working ⤢

Versions now opens a part on its latest version compared with the previous one instead of asking you to pick a version. ⤢ beside the VS Code chat question box now actually enlarges it to most of the panel. VS Code 0.9.42 rebuilt.

## 2026-10-29 — Quieter review context chip

The review context above the VS Code chat input is now a small tag in the editor's colours with a focus-coloured edge; a long name ends with an ellipsis and shows in full on hover, and × is a small icon button. The ⤢ button no longer covers the question's text. VS Code 0.9.42 rebuilt.

## 2026-10-29 — Short answers to review questions

ASK AI on review blocks now answers without headings and names at most three real problems, even when you type your own question; asking for a brief review gives a few sentences. Asking for detail still gets a full answer. VS Code 0.9.42 rebuilt.

## 2026-10-29 — One chat in VS Code, expandable question box

In VS Code the VERTEX Tools window no longer has its own chat or Ask AI header button; the chat is only in the VERTEX panel. ASK AI inside a review (block, object, developer or reviewer) opens the panel with the selection on the chip, and the question stays yours to write and send. The question box grows with typed or pasted text, and ⤢ expands it to most of the panel. The Eclipse chat box grows the same way. VS Code 0.9.42 rebuilt.

## 2026-10-29 — Expand all includes source code

Expand all in a saved request review opens all objects’ changed blocks and code on one page, rather than only unfolding object tables. It is available for a single class too. The expanded view retains status/comment filters, AI prompts and Collapse all. Both hosts rebuilt at 0.9.42.

## 2026-10-29 — Review person view and Ask AI scope

Opening a developer or reviewer shows their changed blocks together on one page, grouped by class and object. The toolbar offers All, Approved, Declined, Not processed and Comments only filters, Expand all / Collapse all, and AI prompt diff/full for the filtered view. Object and block actions keep their own source/verdict scope. Ask AI beside a block sends only that block; the object-level button sends its blocks. Selecting a block no longer adds the rest of the diff or merges with another request having the same method name. Both 0.9.42 packages were rebuilt.

## 2026-10-29 — Review ignores indentation-only changes

Review building and its staleness check ignore indentation and trailing whitespace. Reindenting CASE/WHEN/ENDCASE no longer creates changed lines. Text inside literals and actual code changes remain differences. Existing saved reviews retain their original blocks until explicitly rebuilt. Both 0.9.42 packages were rebuilt.

## 2026-10-29 — Saved review links in request numbers

A request number in the request list is a link when its review is saved in SAP or in the current system/project’s review files. Clicking that number opens the saved review; other row clicks retain their usual navigation. No extra column is added, and listing requests does not build or check reviews. Added selection copying through the VS Code clipboard to the sidebar chat as well as Tools pages. Both hosts rebuilt at 0.9.42.

## 2026-10-29 — Review context in chat and copying from Tools

In VS Code, a question about the open request review receives its object list and the saved changed lines from all reviewed objects, including from the summary screen. Reading this context does not rebuild the review; large diffs are capped with explicit truncation markers. Text selected in Tools pages is copied through the host clipboard with ⌘C/Ctrl+C or Copy; editing shortcuts remain in the selected frame. Removed the introductory Z_CALC hint from the Tools assistant. Rebuilt both hosts at 0.9.42.

## 2026-10-29 — Review build controls and diagnostics

Build review builds and saves in one operation. In VS Code, Stop cancels the build before saving, allowing an in-flight SAP read to finish. Initial discovery reports each object and reuses a class layout across its methods. New objects use green text with the normal table background. Copy log copies the complete diagnostics; unread-part reasons and the build log survive saving and reopening. Empty results explicitly point to skipped-part reasons.

## 2026-10-29 — New objects in the review

Newly created objects in the review are highlighted in green, including their names, as in AVE. The highlight follows the active editor theme and remains visible on hover and while the review is being built.

## 2026-10-29 — VERTEX 0.9.42

Packaged the current sources as VS Code 0.9.42 and Eclipse `0.9.42.20261029215630`. The Eclipse update site in `docs/` and its installable ZIP carry the same build. Both archives passed packaging validation. The combined test run passed 1029 tests, failed eight and skipped one; this release does not have a clean full-suite result.

## 2026-10-29 — Dictionary objects of AVE's reviews shown as a diff

A data element, domain or table in a review AVE prepared is shown as a line diff with its block, verdicts and comments, read again through VERTEX's ABAP, instead of "VERTEX does not render that page yet". Without VERTEX's ABAP on the system the page says that it is needed.

## 2026-10-29 — Rebuild from ADT draws the review as it goes

Rebuild from ADT on a saved review draws the review part by part and says which part it reads, as Build review does, instead of showing nothing until it is done.

## 2026-10-29 — Reviews saved to SAP where VERTEX's ABAP is installed

A system with VERTEX's ABAP was taken for one without it, and reviews went to files only ("VERTEX's ABAP is not on this system"). Reviews are saved to `ZAVE_REVIEW` again where `vertex.review.storage` asks for it, and data elements, domains and tables are read through the backend.

## 2026-10-29 — Data elements, domains and tables through VERTEX's ABAP

Where ADT keeps no versions of data elements, domains and tables, Versions and the review read their history from the version directory and their text from VERTEX's ABAP (`src/`, new `ZCL_VX_ADT_RES_DDIC`), and diff them like source: an attribute, a fixed value or a table field per line. On a system without it, such a part says that it needs VERTEX's ABAP backend. The ABAP is in the repository for abapGit; it was not deployed by this change.

## 2026-10-29 — A lighter selection in Versions

The selected part and version in Versions are marked with the theme's lighter (inactive) selection colour, so their dark text stays readable in a light theme.

## 2026-10-29 — Data elements and domains kept from AVE's review

Where ADT keeps no versions of data elements, domains or tables, Rebuild from ADT keeps their blocks from the saved review as AVE built them instead of listing them under Not reviewed, and checking a saved review compares them with the request by their versions instead of saying "not supported".

## 2026-10-29 — The Tools window keeps answering while a review is built

While a review is built or checked against its request, Versions, diffs and the rest of the Tools window keep answering instead of waiting for it.

## 2026-10-29 — A built review is saved at once

Build review and Rebuild from ADT save the review as soon as it is built, where `vertex.review.storage` says - the table, files or both - as Save did. Save stays for a save that failed.

## 2026-10-29 — Interfaces among Interfaces in a review

An interface a request changes is listed in its review as the interface - INTF ZIF_X under Interfaces - not as its section include ZIF_X=====IU among Programs. Versions' list of an interface's parts names it INTF too.

## 2026-10-29 — Build log; the review check no longer holds the window

A review built from ADT has a folded **Build log**, as AVE's Code Review diagnostics: the parts found, each part's versions and pair, and why a part gave no block (only blank lines changed, no difference, not among the class's methods, generated). While a saved review is being checked against the request, clicking in Versions or opening anything else no longer waits for the check to finish (VS Code).

## 2026-10-29 — 0.9.41: Versions | Review in the shared style

The Versions | Review switch is back in the shared segmented style, as Table | File has it, instead of a filled blue button. VS Code 0.9.41 and Eclipse 0.9.41 (`0.9.41.20261029210726`).

## 2026-10-29 — 0.9.40

VS Code 0.9.40 and Eclipse 0.9.40 (`0.9.40.20261029170908`), after the published 0.9.39. They carry: a request's parts by more of AVE's rules (short method entries, a class reviewed by its listed methods only, no local includes in a whole class); includes of a request (LIMU REPS) reviewed again; the request's overview in Review under Build review, its type descriptions from ADT; deleted objects in red; the review drawn part by part while it is built; Find keeping the chosen function; Rebuild from ADT's explanation set apart from the Ignore SAP generated checkbox.

## 2026-10-29 — Includes in a request's review

An include a request changes (a user exit's ZX..., a program's _F01) is reviewed again; it was listed as "Resource PROGRAM ... does not exist".

## 2026-10-29 — Deleted objects named as deleted in a review

An object of a request that has been deleted since - its TADIR entry kept, marked for deletion - is listed under Not reviewed as "deleted since" instead of the system's "does not exist", and shown in red as AVE marks it - under Not reviewed and in the request's overview.

## 2026-10-29 — A review shows its parts as they are built

Build review and Rebuild from ADT draw the review as it is read: each object joins the summary, with Developers counted so far, as soon as its part is done. An object opens, and the review can be saved, once the whole review is built.

## 2026-10-29 — A request's overview; Find keeps Review

A request's Review, while no review is saved, shows its overview under Build review, as AVE's report does before Prepare: each object with its class, the kind of object, its authors, TRs/Tasks, start, finish and days, tasks released into the request included. A request found with Find opens in the function chosen when Find was pressed - Object Navigator, Diff or Review.

## 2026-10-29 — 0.9.39: methods of a request reviewed; no RELE in Parts

A method a request changes on its own (LIMU METH) is in the request's review again: it was left out when the class wrote its name in another case than the request. In a request's Parts a method is named with its class (`ZCL_X->get_tfc`), and the request's own records - released tasks (RELE) and other CORR entries - are no longer listed as parts. Changed lines show what changed inside them, the block's row stands above the lines leading into it, Blame has the shared toggle look, and Find no longer flashes "Type an object name". A request's parts follow AVE's rules further: a method entry in the short form (`CLASS=>METHOD`, `CLASS\METHOD`, or the class alone - then the methods the request holds versions of) is read, a class whose methods the request names one by one is reviewed by those methods only, and a whole class is reviewed without its local includes. VS Code 0.9.39 and Eclipse 0.9.39 (`0.9.39.20261029170042`).

## 2026-10-29 — Find no longer flashes "Type an object name"

Finding transport requests in the Tools window no longer shows "Type an object name and press Load." for a moment before the list.

## 2026-10-29 — What changed inside a line

In Versions and in a review's blocks, a changed line shows what changed inside it, as AVE does. Inline draws it once, in the new version's place, marked `~`: the removed words struck through, the added ones marked. 2 pane sets it beside the old line, each side marking its own words. A line counts as changed when at least half of it is the same as the line it replaced; other lines stay a removed and an added line.

## 2026-10-29 — 0.9.38: Reviewers as in AVE

The review's **Reviewers** table lists, as AVE does, each reviewer with a verdict or a comment: Reviewer, Name, Approved, Declined and Total, with a Total row when there are several. A reviewer is a link to the objects they reviewed, and **← Review** goes back. The **Saves** table is gone from the page; the record of saves stays in the saved review. VS Code 0.9.38 and Eclipse 0.9.38 (`0.9.38.20261029135358`) carry this and the review changes of 29.10: Build review, Ignore SAP generated, the saved review opening at once, and developers opening their objects.

## 2026-10-29 — A saved review opens at once

A saved review is shown as soon as it is read; whether it is still the request's change is checked meanwhile, and the answer appears above the tables when the check is done - what changed, or "Up to date with the request".

## 2026-10-29 — A review is built on request

Opening a request's review only reads a saved one. When none is saved, the page says so and offers **Build review**; the review is no longer built from ADT on its own. **Build review** and **Rebuild from ADT** have an **Ignore SAP generated** checkbox, on by default: cleared, the code SAP generates is reviewed like any other.

## 2026-10-29 — Review leaves out generated code; developers open their objects

A review built from ADT now leaves out what SAP generates, as AVE does: the Gateway classes `*_MPC`, `*_MPC_EXT` and `*_DPC` (`*_DPC_EXT` stays), a function group's main program `SAPL*`, a new object of comment lines only and a class section with nothing but its header. A generator's stamp line rewritten in place - `generation date:` and the maintenance generator version of a table maintenance dialog, `regenerated at`, SEGW's `has been generated on` - is no longer a change, so a regenerated TABLEFRAME no longer shows a block. A developer in the review's **Developers** table is a link: it opens the objects that developer changed, and **← Review** goes back.

## 2026-10-29 — SAP* left out of the review's Developers

The Developers table of a request review no longer lists SAP*: lines and blocks credited to it are SAP's own code, not a developer's change, and are not counted for anyone.

## 2026-10-28 — Formula and Expression follow an SAP call into the routine

In an SAP recording, Formula and Expression of a value a method call returned (`ls_result = NEW zcl_calc_facade( )->run( ... )`) stopped at the call. They now follow the value into the routine's recorded statements, as they already did for a transpiler run, with each name's recorded value beside it; a stop recorded without values no longer takes the change. A source that starts with `CONV` is now read to its end (`CONV decfloat34( a ) * b / 1000` lost `* b / 1000` before), so the written-out formula gives the recorded value. Decimal values drop their trailing zeros (`1200.000` is shown as `1200`). Moving the replay slider now rebuilds them for the stop shown, once the slider settles: the formula stays the one the whole record gives, an assignment that has run by that stop has a green `=` and its value, one still to run a red `=` and no value.

## 2026-10-27 — Transpiler run of an SAP object after Reload Window

After Reload Window, Run in VERTEX Smart Debugger on an SAP object's transpiler build showed the old selection-screen dialog instead of the program window. It now opens the program window again on the last build, without reading SAP; the same happens when that window was closed.

## 2026-10-27 — Eclipse 0.9.36 with the review's Blame and copies

Eclipse 0.9.36 (`0.9.36.20261027212324`) and the rebuilt VS Code 0.9.36 carry the current shared pages: the review's **Blame** toggle, **Table | File** for a review kept in both places, **Rebuild from ADT** under every saved review, released requests no longer checked for changes, Run Select's query-used fields and diagram Fit after a direction change. The Eclipse guide and the project page now describe the review this way; the Version row of the README no longer says "No blame".

## 2026-10-27 — Final video narration and total

Added the closing English narration for финал.mov: reopening execution recordings, reviewing available state and output, and inspecting AI Session Logs. The 65.80-second final clip brings the complete scenario, including the initial two-minute opening, to 1127.14 seconds (18:47.14, 18.79 minutes). No extension code changed.

## 2026-10-27 — Experimental transpiler narration

Updated the part 8 voiceover to state that the transpiler is experimental, cannot reproduce workflows dependent on SAP screens or database writes, and can be an order of magnitude faster than SAP stepping for supported calculation logic. Timing remains 17:41.34 overall. No extension code changed.

## 2026-10-27 — Transpiler scenario comparison video narration

Added English narration for transpiler8.mov: requesting all five scenarios through local simulation, comparing CLEAN/PIPELINE/MULTI, the assistant-reported missing data for PRECISION/STATE, and opening a run citation in the debugger. The 100.05-second clip brings cumulative duration to 1061.34 seconds (17:41.34, 17.69 minutes). No extension code changed.

## 2026-10-27 — Shortened part 7 narration and timing

Replaced debug_ai7.mov with debugger_ai7_fix.mov in the active video scenario. The replacement is 260.30 seconds, 45.50 seconds shorter. Retimed and shortened the English narration, including the recording/replay passage. Cumulative duration is now 961.29 seconds (16:01.29, 16.02 minutes). Prior part 7 is superseded, not added. No extension code changed.

## 2026-10-27 — SAP recording and AI diagnosis video narration

Added English narration for debug_ai7.mov to docs/video/scenario.md: PIPELINE in SAP, Steps & values recording, replay, an AI request, the displayed tax/discount diagnosis and navigation through evidence citations. Assistant-calculated totals are distinguished from directly recorded values. The 305.80-second clip brings cumulative duration to 1006.79 seconds (16:46.79, 16.78 minutes). No extension code changed.

## 2026-10-27 — BSE video explanation

Added the first explicit narration of Backward Symbolic Execution, green highlighting for code relevant to the selected value, and Full versus BSE scope. The 21.71-second bse6.mov brings cumulative duration to 700.99 seconds (11:40.99, 11.68 minutes). No extension code changed.

## 2026-10-27 — Variables and formula video narration

Added the English narration for vars and formula5.mov to docs/video/scenario.md, covering declared variables, candidate change points, FLOW levels, tree/diagram navigation, the lens, Formula and Expression. Applied the author’s revised Calls-diagram opening. The 229.63-second clip brings cumulative duration, including the initial two-minute opening, to 679.28 seconds (11:19.28, 11.32 minutes). No extension code changed.

## 2026-10-27 — Video scenario and cumulative timing

Recorded the English narration for the test-program introduction and Calls diagram / Run Select episode in docs/video/scenario.md. Included the author’s preceding two-minute opening. Supplied clip durations are 159.04 and 170.61 seconds; cumulative duration is 449.65 seconds (7:29.65, 7.49 minutes). Static call relationships and standalone table inspection are distinguished from recorded runtime evidence. No extension code changed.

## 2026-10-27 — Host structure components in Run Select

Run Select takes only the left operand of WHERE comparisons when adding result columns: @cs_context-pricing_date remains a host value, not a database column. The table reader intersects requested columns with its dictionary catalog; unknown extras are omitted, while an entirely invalid list still fails. JOIN ON retains both table operands. The reported tariff query and dictionary-intersection regressions pass; all 38 query/table tests pass. Regenerated the shared frontend bundle. Rebuilt and verified universal VSIX 0.9.36 at the existing version, including archive and packaged Scheme navigation checks; the three changed runtime assets match source. No Eclipse package built.

## 2026-10-27 — Query-used fields in Run Select results

Run Select opens SelecTor results with all query-used fields: SELECT columns first, then unique WHERE, JOIN ON and ORDER BY fields. ABAP host variables remain selection inputs, not columns. ORDER BY projection aliases resolve to their source field. Stars still request all columns; grouped/pivot queries retain their grouping. The selection panel remains folded. The shared frontend bundle was regenerated. All 30 Select/SelecTor tests pass. Rebuilt universal VSIX 0.9.36 at the same version; archive verification and packaged Scheme navigation passed. Packaged query/parser, shared frontend and table page match source. No Eclipse package built.

## 2026-10-27 — Fit diagrams after direction changes

Metrics requests Fit on orientation redraw. The shared FLOW/BSE view requests Fit when the replacement Mermaid SVG finishes rendering, avoiding a premature fit of the old orientation. Top-down, Left-right and Auto use the new drawing’s dimensions; node expansion retains its viewport. All 47 focused diagram and analysis-progress tests passed. Browser checks confirmed auto-fit after TD/LR rendering in light and dark themes. Rebuilt and verified universal VSIX 0.9.36 at the existing version; archive and packaged Scheme navigation checks passed, and both packaged diagram assets match source. No Eclipse package built.

## 2026-10-27 — Interface invocation navigation

Interface method invocations navigate to the SAP-reported implementation for both explicitly typed references and factory-inferred references. The standard VS Code definition provider also resolves interface dispatch. Interface-qualified METHOD bodies are selected using SAP’s location when method names overlap. The earlier fix only guarded explicitly declared ZIF/YIF references; inferred calls could still follow ADT’s interface declaration. Regression coverage exercises command navigation and the definition provider for both reference types. All 89 code-workbench tests pass. Rebuilt the universal VSIX 0.9.36 at the existing version; archive validation and the packaged Scheme navigation test passed. The packaged navigation source matches the working source. The project rules now require a verified VSIX rebuild after VS Code changes, retaining the current version unless requested otherwise.

## 2026-10-27 — Program field after reload

The manually entered Program field is saved on input and restored after Reload Window, separately from the source object (for example, a class and its calling report). A program entered into an unbound panel also supplies its source binding. No automatic execution on restoration. All 48 focused debugger tests pass. Rebuilt the universal VSIX 0.9.36 at the same version; archive validation and packaged Scheme navigation passed, and all four changed runtime files match the packaged sources.

## 2026-10-27 — VS Code 0.9.36 debugger rebuild

Rebuilt the universal VSIX 0.9.36 without changing the version, including Main header controls and debugger source restoration after Reload Window. The checked packaging wrapper validated the archive and packaged Scheme navigation; 46 focused debugger tests passed. Packaged sources were checked against the requested changes. Interactive Reload Window verification remains outstanding.

## 2026-10-27 — VS Code debugger source after reload

VS Code Smart Debugger restores its source and system binding after Reload Window, rebuilding the local execution adapter without starting the program. In-memory execution state is not resumed.

## 2026-10-27 — Debugger Main controls

The Main toggle shows or hides the entire debugger header, including Clear, help and diagnostics. The duplicate SAP / Transpiler Logs button is removed; recordings remain accessible from the VERTEX panel.

## 2026-10-27 — Eclipse 0.9.36 local archive

Built an installable Eclipse p2 ZIP `0.9.36.20261027090001` with the current shared pages and regenerated Assistant runtime. Java 21 compilation, window-layout regression and archive validation passed. Eclipse-focused tests passed 18 of 20; two Value Origin tests still fail. The published update site remains unchanged.

## 2026-10-27 — VS Code 0.9.36 local build

Built the universal VSIX 0.9.36 with the checked release wrapper. Archive validation and the packaged Scheme navigation test passed. The full test run passed 952 tests, failed 39 and skipped one; this build is not a clean full-suite validation.

## 2026-10-27 — Run without a breakpoint

Run in SAP in VERTEX Smart Debugger starts the program even when no breakpoint is set or active; the program then runs through unless it reaches a breakpoint set later (VS Code 0.9.36).

## 2026-10-26 — Blame in the review

The request review has a Blame toggle, off by default: on, it names the developer who wrote each changed line, as AVE's "Who is Blame" does. A version is credited to the owner of the task it came from, so lines that reached the system through a transport of copies are credited to the developer of the copied request, not to whoever made the copy. Blocks and the Developers table follow the line authors. Reviews saved by AVE with Blame show their line authors too when the toggle is on. The toggle stands beside Versions | Review, so it can be set before the review is read. Opening a saved review shows in the status line which part is being checked against the request while it checks whether the review is still current. A released request is not checked at all: its versions no longer change, and later work of other requests does not concern its review. Rebuild from ADT is on every saved review, not only on one found changed. A review kept both in ZAVE_REVIEW and in a file names both copies, with who saved each and when, and a Table | File switch shows either; a change goes back to the copy shown, and to the file where the table cannot be written (VS Code 0.9.35).

## 2026-10-26 — SAP-generated code left out of the review

A request review built from ADT leaves out parts whose new version is authored by `SAP*` - function group framework includes and other code SAP generated - as AVE does (VS Code 0.9.34).

## 2026-10-26 — Review base after transports of copies

A request review built from ADT no longer takes the request's own transport of copies as the old side. The change is compared with the last version from before the request, as in AVE. A released request is reviewed only from its own versions: the current active state, which may hold later work of other requests, is no longer taken for it (VS Code 0.9.33).

## 2026-10-26 — Visual borders and package totals

At higher zoom, Visual keeps borders thin and shows the start of method names in small tiles. Excluding programs, classes or individual objects also updates the package statistics above the map. Table continues to show the full package statistics.

## 2026-10-26 — Visual detail scale

Metrics Visual zoom changes tile space and the detail visible inside tiles while keeping label text at a constant screen size. Small tiles show only their colour; names and values appear as the tiles gain room.

## 2026-10-26 — Class frame in package Visual

Class tiles have a clearer neutral frame around the whole class, while their names remain blue. The frame does not alter the area assigned to objects or methods.

## 2026-10-26 — Metrics controls

Metrics no longer shows the diagram's direction, zoom, Fit and help controls. Metrics help sits with its own Table / Visual controls, which use the shared theme styling; the Visual scale slider matches the diagram slider.

## 2026-10-26 — Package total and program links

Package Visual shows the sum of the selected indicator above its object treemap. When objects are filtered, the heading shows the visible sum. Chat search now makes both a program and a package with the same name openable.
Class tiles have a stronger neutral outline and blue class names, making their boundaries easier to distinguish from programs and interfaces.

## 2026-10-26 — Visual Fit and smooth scale

Added Fit to the Metrics Visual controls. It scales the whole map into the pane; Fit and the ± buttons animate the scale change. Ctrl+wheel follows the UML gesture with an immediate scale change. Indicator and filter redraws fade in briefly.

## 2026-10-26 — Metrics indicators

Removed Units and the derived Avg CC from Metrics totals and the package Visual indicator list. Package Visual now starts with CC; object colours use relative package ranking and method colours use the CC thresholds.

## 2026-10-26 — Package Visual filters

Package Visual can show or hide classes, programs and interfaces, and exclude individual objects through a searchable list. The layout and relative colour ranking update for the visible objects without a new analysis.

## 2026-10-26 — Visual source navigation

Single-click selects a Metrics Visual tile; double-click or Enter opens its source and focuses the editor. Program events open at their measured source line, including START-OF-SELECTION.
Source navigation now also works when Metrics is opened for a package without a bound source editor.

## 2026-10-25 — Package Metrics: Visual and programs

Package Metrics now includes programs as well as classes and interfaces. Program units in INCLUDEs count toward their parent program. The Table / Visual switch also works for a package: Visual sizes objects by the selected metric and subdivides each object into its methods, forms and events. Double-click a unit to open source, or click the object header to open its unit table.
For indicators without fixed risk thresholds, unit colours are ranked across the whole package, so equal values receive the same colour in different objects.

## 2026-10-25 — Metrics notice

Metrics no longer shows the generic experimental comparison notice on every result. Specific analysis warnings still appear when they apply.

## 2026-10-25 — Metrics indicator map

Metrics for a class or program now switches between Table and Visual. The Visual map sizes each unit by the selected indicator, shows its name and value, colours CC and MI by the same risk grades as the table, and opens source on click. Other indicators use a relative colour ranking within the object. The map uses the same analysis result as the table.
Visual can be scaled from 50% to 300% with the slider, buttons or Ctrl+wheel.

## 2026-10-25 — VS Code 0.9.32: Claude Code installation choice

VERTEX uses either the Claude Code VS Code extension or a standalone CLI. When both are available, it asks once which installation to use; the choice can be changed in Settings.

Codex can also use the CLI included in ChatGPT.app on macOS. When Codex's VS Code extension and a CLI are both found, VERTEX asks which installation to use and remembers the choice.
The LLM Providers panel shows the selected installation for Claude Code and Codex and lets users switch it when both are available.

## 2026-10-25 — VS Code 0.9.32: SAP system import workspace choice

The import picker no longer offers a separately remembered Eclipse workspace or labels a discovered workspace “used last time”. It still offers discovered workspaces with ADT projects or logon settings, manual folder selection, and SAP GUI-only import.

## 2026-10-24 — VS Code 0.9.32: macOS SAP GUI import without Eclipse

VS Code imports SAP GUI for Java landscape files from the macOS preferences folder when no Eclipse workspace is selected. Connections such as E19 that store their SAP system ID as the connection name are accepted without a separate systemid field. Entries with no identifiable system ID are reported as skipped.

## Unreleased — Eclipse windows in hidden layout areas

Opening a VERTEX window reveals its containing sashes in the current perspective, including when an existing window is reopened or opened through Show View. A visible VERTEX tab group inside a hidden parent previously remained invisible. Other tab groups and perspectives keep their visibility.

## 2026-10-24 — VS Code 0.9.31, Eclipse 0.9.31: VERTEX Smart Debugger, reviews like AVE

Visual Debug is now named **VERTEX Smart Debugger** in VS Code and Eclipse: its command, window and menu item, its messages and the documentation.

In Eclipse, VERTEX Smart Debugger opens the line the program stopped at in the editor, also with Eclipse's own Debug view closed: at a stop, and where a run ends - not at every step. Showing a line of an object already open, ADT's debugger editor included, uses that editor instead of opening another tab.

VERTEX Smart Debugger takes F5 (Single Step), F6 (Execute), F7 (Return) and F8 (Continue) while it has the focus, in VS Code and Eclipse. In Eclipse, closing it while the program stands stopped asks whether to end the program, leave it stopped or keep the window - its tab shows * while the program stands stopped; a reopened window shows the stop's line in the editor, and closing it during a run brings back Eclipse's debugger windows it had hidden.

VERTEX Smart Debugger's section switches stand at the very top of the window, in VS Code and Eclipse, with a new **Run** switch that hides or shows the run controls; Variables can take the whole window as the diagram does (Esc leaves); its toolbar wraps in a narrow window. In VS Code the editor's context menu no longer offers VERTEX: Run with ABAP Transpiler - the run starts from VERTEX Smart Debugger; the command stays in the Command Palette for local files. The VERTEX items of that menu now come in the order VERTEX Tools, VERTEX Smart Debugger, VERTEX: Run Select, VERTEX: Path to This Line.

ASK AI of a review no longer pastes its context into the chat's input: the blocks go on a chip above it, ASK AI on another block adds it, and ASK AI beside Approve All takes them all; the chat shows the question as written and hands the blocks to the model with it, unseen. With nothing typed, Enter asks what the change does and whether it has a real problem. The same in VS Code's VERTEX panel, in the Tools chat of VS Code and in Eclipse. The log icon of the chat shows only where Session Logs exists. A transport review in VERTEX Tools has ASK AI too, on each block and for all of an object's blocks, also while the review is only looked at; its buttons light up on hover as the rest of VERTEX's, Approve and Decline in the review's green and red. Asked about a transport review, the assistant reads the object's whole source when the answer needs code outside the shown blocks, rather than asking. The transport review opens on a summary as AVE's report draws it - developers with their rows and blocks, approved and declined and the share approved, the objects grouped by kind with totals, folding - and each block has Open, its code in the editor; Copy prompt: diff and Copy prompt: full put a ready prompt on the clipboard, as AVE's AI prompt diff and AI prompt full do, for a chat where no AI is set up. In VS Code, Copy under an answer of the Tools chat works again. Asked about a transport review's object, the assistant is given it as the reader sees it - in Full the whole source with the changes marked, in Compact the blocks with five lines around each - and answers from that.

In Eclipse, VERTEX Tools opened by Window > Show View keeps the object type and name fields, filled with the active editor's object, so another object can be chosen; opened from the editor's VERTEX submenu it still follows the editor.

The Calls diagram no longer shows a method IN for a WHERE ... IN ( ... ) of a SELECT.

In VS Code every VERTEX command's name starts with VERTEX, in the menus as in the Command Palette - Save & Activate, Review & Activate, Run ABAP Unit Tests, Run ATC Check, ABAP Documentation, the VERTEX Tools functions and the rest - so they stand apart from VS Code's and other extensions' commands.

In Eclipse, VERTEX: Activate is now **Review & Activate**, as in VS Code: it always reviews the inactive changes block by block, then activates. Activation without a review is ADT's own Ctrl+F3; the preference Review before VERTEX: Activate is gone.

In Eclipse, the VERTEX submenu no longer has Forward and Backward Usage Analysis: Forward is Analyze flow path in VERTEX Smart Debugger, as in VS Code, and Backward is Where used on a breakpoint there, now in Eclipse too. VERTEX Smart Debugger in Eclipse has Clear as well: the window starts again for its object, the breakpoints and the debug session staying.

In Eclipse, the VERTEX submenu no longer has Visual Flow Analysis: Calls and Logic are in VERTEX Tools, as in VS Code.

In Eclipse, Run in SAP starts the program as Run As > ABAP Application does, and Run with ABAP Transpiler is no longer offered there.

In Eclipse, VERTEX Tools, the assistant and the VERTEX functions open docked right of the editors, half the width, in one shared stack, instead of a window of their own over the workbench.

The Eclipse assistant chat has a log icon in its header: it opens Session Logs, or, with no log folder set, says where to set one.

With two programs stopped at once, each VERTEX Smart Debugger window in Eclipse steps its own program: a window never takes a thread another window shows.

## 2026-10-24 — VS Code 0.9.30, Eclipse 0.9.30: the record keeps changes

Steps & values keeps at each stop only the values that changed since the last stop of the same routine, in SAP as in local runs; the player shows a stop's values rebuilt from those changes and marks the ones that stop wrote. After a statement that writes no variable - WRITE without TO, SKIP, ULINE, NEW-LINE, NEW-PAGE, FORMAT - no values are read.

## 2026-10-24 — VS Code 0.9.30, Eclipse 0.9.30: declared structures, recorded Continue

A variable of a structure type declared as a chain (`TYPES: BEGIN OF ... END OF ...`), also in an interface, opens to its fields in Visual Analysis without a debug session. In Eclipse, Continue under Rec steps runs on to the next breakpoint instead of stopping after each step, and stops there. Visual Debug has a **Visual** switch beside Z only, in VS Code and Eclipse: on, a run draws where the program is at every step; off, the default, the window is drawn when the run stops. A structure opened in Variables shows all its fields, also those still initial; the Initials switch thins the top level of the list. In Eclipse, Steps & values records the values at every stop, and a run with Visual off hides Eclipse's own Debug, Variables and Expressions windows while it goes, bringing back those that were open when it stops. With an earlier debug session still alive beside a new one, Visual Debug takes the stopped one instead of waiting for a thread to be picked, also on a second run. A recorded run no longer stops where ADT stops by itself, such as on returning from SAP's code with Z only.

## 2026-10-23 — Eclipse 0.9.30: Run Select, Visual Analysis / Debug

**VERTEX: Run Select** is in Eclipse's VERTEX submenu, as in VS Code: the SELECT at the cursor opens in SelecTor when SelecTor can say it, otherwise its rows come from ADT's data preview. **Open Visual Debug** is now named **Visual Analysis / Debug**, as in VS Code. When it opens from an editor, Visual Debug starts at the editor's line, so its Variables show the routine at the cursor.

## 2026-10-23 — Eclipse 0.9.30: Forward on calls

Forward Usage Analysis in Eclipse no longer fails with "has no module @abaplint/core" when the flow meets a call, reads the interfaces it meets instead of reporting "Resource CLASS ... does not exist", and opens in a window of its own, as Backward does.

## 2026-10-23 — Eclipse 0.9.30: the chat in its own window

**VERTEX Assistant** in the VERTEX submenu opens the VERTEX chat in a window of its own, on the system of the selected object, as an alternative to Ask AI inside VERTEX Tools.

**Window → Preferences → VERTEX Assistant** has "Log what is sent to the model", as VS Code's `vertex.ai.log.request`: VERTEX's instructions, the prompt with its context and the tools go into the session log, and Session Logs shows them.

## 2026-10-23 — Eclipse 0.9.30: UML links open their source

A method in a UML diagram opens its class at that method in Eclipse also when VERTEX Tools was opened from Project Explorer, opening the class's editor when it is not open and bringing it to the front. A plain click reuses the editor the previous plain click opened; Ctrl+click opens the class in a tab of its own. In Ask AI inside VERTEX Tools, Copy and a found object's link work.

## 2026-10-23 — Eclipse 0.9.30: packages

UML and Metrics of a package in Eclipse list the package's classes and interfaces; they found none. The object type, name and function fields in VERTEX Tools follow the light or dark system theme instead of staying black.

## 2026-10-23 — Eclipse 0.9.30: Forward and Backward

Forward and Backward Usage Analysis in Eclipse have a **Cancel** button while they run, as VS Code's progress does. **Copy log** copies the analysis log to the clipboard, and a failure of the page is shown in its status line.

## 2026-10-23 — Eclipse 0.9.30: Code view colours, Calls cancelled

In Eclipse, Logic's Code view shows its line numbers as links, marks the editor's cursor line and the hidden-block lines, and Reachability lights up its path, in light and dark. The "ADT analysis help" note is gone from VERTEX Tools. A Calls diagram asked for while another is still being analysed stops the older analysis, as in VS Code.

## 2026-10-23 — Eclipse 0.9.30: Tools from Project Explorer

VERTEX Tools opened from Project Explorer shows the object type and name fields, where a name or a mask such as `ZV*LAB` finds any object, and its Parts list is open, so Logic view of a class starts from a method picked there. Opened from an editor, Tools still follows that editor's cursor.

## 2026-10-23 — VS Code 0.9.30, Eclipse 0.9.30.20261023195758: coloured paths, package UML in Eclipse

Path to This Line colours its code as the Logic view's Code does - keywords, strings, numbers, comments, methods and classes - in VS Code and in Eclipse; Value sources still marks the variables of the conditions over it.

The Eclipse plugin now carries the VS Code extension's version number.

In Eclipse, Logic's Code view shows its token colours, light or dark as the system is; it showed plain text. UML of a package no longer fails with "Accept header missing".

## 2026-10-23 — Eclipse 0.8.29.20261023191934: Path to This Line, Session Logs, stale reviews, VERTEX submenu

**VERTEX: Path to This Line** is in the ADT editor's context menu, as in VS Code: the conditions under which the line at the cursor runs inside its METHOD or FORM, built from the editor's text. A click on another line of that editor builds that line's path in the same window; **Value sources** colours the variables of the conditions and puts the statements that give them their values in the path. **Window → Preferences → VERTEX Path to This Line** numbers the lines from the METHOD or FORM statement.

**VERTEX: Session Logs** shows the assistant's conversation logs as VS Code does: sessions, prompts, answers, models and token usage, the objects a prompt named (opened in ADT), recorded diagram and metrics context, and clearing selected conversations. Recorded transpiler runs and SAP debug sessions open in VS Code only.

A saved review is checked against the request by each part's versions when it is opened, and **Rebuild from ADT** builds it again, as in VS Code 0.9.29.

Every VERTEX command of a context menu is in one **VERTEX** submenu beside GitHub and Team, instead of separate items filling the bottom of ADT's editor menu.

## 2026-10-23 — VS Code 0.9.29: SAP Systems buttons

The SAP Systems table's buttons are rounded as elsewhere in VERTEX and glow in the theme's focus colour under the pointer. A row whose password is kept offers **Save new password**.

A review built from ADT and not yet saved has **Rebuild from ADT** beside Save: it builds the review again from the request as it is now, without reopening the window.

A saved review is checked against the request when it is opened, by each part's versions. A part changed since, newly changed by the request or no longer changed by it is named above the table, with **Rebuild from ADT**: it replaces the saved review with one built now, and its verdicts and comments are dropped. A part that cannot be checked is named as not checked.

## 2026-10-23 — VS Code 0.9.28: Path to This Line follows clicks

While the Path to This Line panel is open, a click on another line of its source builds that line's path in the same panel, with the Value sources toggle kept as it was set. A line outside a METHOD or FORM leaves the last path shown and says why.

With Value sources on, the statement that gives a condition's variable its value - a CALL FUNCTION's IMPORTING, an assignment, a SELECT - stands in the path right above that condition, its line number in the variable's colour. Constants are no longer coloured.

The VERTEX panel's title holds three icons: SAP systems, LLM Providers and a gear for all VERTEX settings. The SAP system and LLM Providers links are gone from the panel's top line.

The server icon opens **SAP Systems**, a table of the configured systems: per row the active choice, SNC, an on/off switch (a system switched off stays in `vertex.systems` but is left out of every list, switch and test), Log in for the password, its own Test and Delete. The SNC checkbox has left the VERTEX panel for it. Import offers only systems not yet configured. A row whose password is kept offers **Change password** instead of Log in, and each row keeps its last test result until the window is reloaded.

## 2026-10-23 — VS Code 0.9.27: large sources over RFC, Path to line numbered by method

On an RFC (SNC) system, SAP's `SADT_REST_RFC_ENDPOINT` dumps with `XML_FORMAT_ERROR` when hover or navigation sends it the source of a large object. The new setting `vertex.rfc.maxAnalysedLines` sets the longest source sent (`0`, the default, sets no limit), and an object whose source made SAP dump once is not sent again until the window is reloaded. Double-click and F12 in such a source find the name with abaplint inside it instead; hover says the source was not sent.

`vertex.pathToLine.methodRelativeLines` numbers the lines in Path to This Line from the METHOD or FORM statement, as SAP GUI numbers a method.

Path to This Line has a **Value sources** toggle: each variable read in the conditions gets a colour of its own, and a list shows where it gets its value - the last statement before the condition that writes it (assignment, IMPORTING/CHANGING, SELECT INTO, inline DATA), or that the routine does not write it.

## 2026-10-23 — Eclipse 0.8.25.20261023012033: rebuilt from the current sources

The Eclipse plugin, now 0.8.25 and on the update site, is rebuilt with the shared pages and analysis of VS Code 0.9.26: Logic view with Code and Diagram, Depth and step-by-step opening, folding back on a double-click, token colours and Reachability; a program's includes read by Calls, Logic and Metrics; the call scanner's fixes; reviews that list an unreadable object instead of failing. What VS Code does on its own host - Object Navigator, Path to This Line, editor folding and jumps, the transpiler, assistant logs - is not part of it.

In Eclipse, VERTEX Tools and the VERTEX functions open in a window of their own beside the workbench: a view stack that was minimized no longer shows them as an overlay that the next click in the editor hides.

## 2026-10-23 — VS Code 0.9.26: no review code in assistant logs

A review block given to the assistant as context is logged as a reference to its part - the object and the part's type - instead of its diff text, as the rest of a session log already omits code.

## 2026-10-22 — VS Code 0.9.25: Logic Code view opens a step at a time

Opening a folded block in Logic's Code view no longer pours out everything inside it: a block with branches - a CASE's WHENs, an IF's ELSEIF and ELSE, a TRY's CATCH - first shows its branch lines, each with its own inside folded, and a click on a branch opens it one more level, with the blocks nested in it still folded.

A double-click on the line that opened a block or a branch folds it again. A block or branch holding nothing but comments is shown as it is instead of as "(0 operations hidden)".

*Logic diagram* is now called **Logic view** everywhere - the function list, the VERTEX Tools context menu, hints and help - as it shows a method's code as well as its flowchart.

The **?** help of Logic view and Calls describes the Code and Diagram views, Depth and step-by-step opening, folding back on a double-click, line numbers, Reachability and how the view follows the code.

**Find transport requests** in the Tools window lists the requests again; the found list was lost on its way to the page.

A review built from a request that names an object since deleted no longer fails on it ("Class/Interface … does not exist"): the rest is reviewed.

A review no longer fails on any one object it cannot read - one deleted since, or one whose versions ADT does not keep on that system ("Request version for DTEL is not supported"): the rest is reviewed, and such objects are listed under **Not reviewed** with the reason.

## 2026-10-22 — VS Code 0.9.24: Logic depth

The Logic diagram has a **Depth** field, 1 by default, as Calls has - the levels inside the method that are shown, 1 being the method's own statements: blocks whose inside is deeper keep their opening and closing statement, and what is inside them is one node saying how many operations it hides (for example *(24 operations hidden)*); a click on it opens the block in place. Large methods no longer draw every level at once.

Logic opens on a **Code | Diagram** toggle set to Code: the method's lines exactly as written and coloured by token in the theme's colours, folded to the same Depth, a line number opening the line in the editor and the editor's cursor marking its line. In the path panel, a one-line `IF … ENDIF.` is no longer listed twice.

A VERTEX Tools window opened from a source of SAP's ADT extension follows that editor's cursor and opens the lines its Code view, diagram and metrics link to in that editor; before, only VERTEX's own tabs were followed and opened.

## 2026-10-22 — VS Code 0.9.23: path to a line

**VERTEX: Path to This Line** in the ABAP editor's context menu shows the conditions under which the line at the cursor runs inside its METHOD or FORM: enclosing branches, earlier branches that must be false, CHECKs, and earlier branches that must not be taken because they leave the routine. Conditions appear as written in the code; a line after an unconditional exit is reported as not reachable. Works on local and SAP sources without a system call. The panel indents rows as the code is nested and shows the closing statements. In the Logic diagram, the **Reachability** toggle lights up the path to a clicked node and quiets the rest.

ABAP blocks and their branches fold in the editor by the code's structure rather than its indentation, so unformatted code folds too; a multi-line condition stays visible when folded.

Double-click, F12 and Ctrl+click between a block's opening and closing statements follow the code's structure: a call parameter named CLASS at the start of a line no longer breaks the matching of the blocks after it.

In the Logic diagram every statement opens its source line, CONTINUE and ENDIF included, and a lone left-out operation is drawn as itself instead of a "1 operation" block. The code moves the diagram, not the other way round: a click or a scroll in the editor positions it, scrolling into another method opens that method's diagram, scrolling the diagram stays in it, and the diagram reaches the code only by a click on a node.

The Calls and Logic diagrams no longer take offset/length access (`s370(4)`, `gt_name(10)`) or an inline `FIELD-SYMBOL(<fs>)` for a call; such nodes appeared as unresolved calls. A form of another program called as `PERFORM f(prog)` is followed into that program, as `PERFORM f IN PROGRAM prog` already was. ABAP's built-in functions (`lines( )`, `xsdbool( )`) are no longer drawn as unresolved calls.

Object Navigator opens a method of a program's local class that is implemented in an include, in that include. A breakpoint set in an include's editor is now set in SAP; it used to be dropped silently.

The Calls and Logic diagrams read a program's INCLUDEs as part of it, so local classes and forms kept in includes resolve. A method call whose name is also an ABAP keyword, such as `add( x )`, is recognised. **VERTEX Tools → Object Navigator** is in the editor's context menu; for a program in local files it shows the includes, events, local classes with their methods and subroutines, read from the program and its include files.

In the Calls and Logic diagrams and in Metrics, a routine a program keeps in an include opens in that include at its line. An include of declarations only, such as a local class's DEFINITION, no longer shows up in Metrics as a START-OF-SELECTION of its own.

Double-click, F12 and Ctrl+click on a call of a local class kept in an include (`lcl_app=>main( )`) go to its METHOD in that include, and on a local class's or form's name to its declaration there, instead of looking for a global class in SAP.

Object Navigator on an include shows the tree of the program that includes it, as SE80 does; an include used by several programs names them.

## Unreleased — flow diagrams after a run and in a local analysis

- Visual Debug's diagram of a record draws a block the run stopped on once. A CASE or IF it stood on was drawn twice, and the branch it went through hung from the copy.
- Value Origin on a local file (no ACE) follows the value into the routines that compute it. BSE FLOW stopped at the program's event, and the depth control reached only that far.
- A local transpiler run that fails on macOS or Linux names the ABAP object and line where it stopped, as on Windows.

## Unreleased — individual AI tool disclosures

Each AI tool call starts collapsed under its name. Its arguments, matching result and recording/object links open together. Repeated and concurrent calls remain separate and are matched to results by tool-call ID.

## 2026-10-22 — VS Code 0.9.22: assistant evidence and execution logs

The sidebar has matching **📜 AI** and **📜 SAP** log buttons. **SAP & Transpiler Logs** combines SAP recordings and available transpiler runs with type labels, replay and individual or selected deletion.

The session report adds **Clear selected conversations**, which removes selected JSONL logs after confirmation and leaves execution recordings in their own folders. Pending responses cannot recreate a cleared conversation.

Assistant tool calls link to transpiler recordings and saved SAP debug stops. With tool logging on, assistant-started SAP runs save their observed stops for offline replay. Assistant transpiler recordings use extension storage when no custom run folder is configured, so log links remain useful after a restart. Repeated runs keep separate IDs; the initial debug_run link becomes available after the first saved stop. Opening a link never starts another run.

Assistant JSONL logs omit program bodies in tool arguments, results and composed request context, even when an old source-logging setting remains enabled. The source-logging checkbox is removed from VS Code and Eclipse preferences. Current-object links replace source bodies. UML and metrics context is retained as JSON snapshots that can be rendered from the session report without reading current SAP data.

## 2026-10-22 — VS Code 0.9.21: assistant log controls

The assistant session-log report opens in a column beside the active editor and returns to that column when reopened. Its **Log Settings** button opens all assistant logging options, including question and answer text, tools and request context. Session content starts collapsed, with separate sections for user questions, plain model answers, tools, instructions and context. Three theme-aware accent colours distinguish user, model and technical content. SAP-system import prompts clearly ask for the SAP client and user when they are not available from SAP Logon or the ADT workspace.

## Unreleased — sidebar SNC/password switch

The VS Code sidebar can switch the selected SAP system between SNC and password authentication with a checkbox beside the system selector. Switching to password preserves saved SNC/RFC details for a later switch back; enabling SNC validates the required partner name and RFC host/instance.

## 2026-10-21 — VS Code documentation: chat-led program analysis

The repository and VS Code guides now explain starting chat with a package or program name, comparing several transpiler selections in one assistant request, inspecting class variables for reference parameters, and managing saved SAP debug sessions. They also describe using an open saved recording as cited evidence in chat.

## Unreleased — assistant session log panel placement

The VS Code assistant session log report opens beside the active editor and returns to that column when reopened, so it is easier to locate from the VERTEX sidebar.

## 2026-10-20 — VS Code 0.9.19: citations for Visual Debug transpiler runs

ABAP Transpiler runs started in Visual Debug are registered in transpiler history and included in chat context. The assistant can cite recorded steps with clickable run links.

## 2026-10-20 — VS Code 0.9.19: transparent diagram nodes

Visual Debug diagrams use transparent fills on ordinary nodes and clickable labels use the editor foreground without browser link underlines. Group frames and special node colors remain visible.

Tools Logic view lets a folded operations node expand on click; the source-line handler no longer intercepts it.

The Command Palette hides debugger stepping commands, local package analysis and the F12 method picker; their keyboard shortcuts, panels and context menus remain available.

Direct search keeps separate object and package links even when their displayed names match.

## 2026-10-20 — VS Code 0.9.19: open SAP sources in the current editor group

Opening a SAP source from VERTEX now reuses the active editor group, avoiding an extra empty split.

## 2026-10-20 — VS Code 0.9.18: live SAP session citations

SAP debugger recordings now receive an ID at the first recorded step. Chat can cite and open steps before saving; **Save session** keeps the same ID in the file.

## 2026-10-20 — VS Code 0.9.18: object and package links in chat

When a direct search opens one SAP object, the answer now links both the object name and its package to their SAP tabs.

## 2026-10-20 — VS Code 0.9.18: WebGUI run from the editor

The SAP source editor's context menu now has **VERTEX: Run SAP in web GUI** for programs, classes and function modules. It opens WebGUI without requiring a debugger breakpoint.

## 2026-10-20 — VS Code 0.9.18: visible model-loading errors

The sidebar displays the reason a model list failed below the selector, as well as in its tooltip.

## Unreleased — explicit empty state for provider models

The VS Code LLM Providers panel now explains when a provider returns no models instead of showing a blank table. The Claude message clarifies that its model list is built into VERTEX and is not an account sign-in check.

## Unreleased — session links for saved SAP debug recordings

Saved SAP debug recordings now receive stable GUID session IDs. The assistant can cite a recorded step as `[session <id> step <n>]`, and the VS Code chat opens the saved recording at that step. Older recording files receive an ID when first read. Transpiler sessions expose the same `session_id` alongside the compatible `run_id`.

VS Code's **Debug Session Logs** opens saved recordings by clicking a row; compact edit and delete icon buttons manage each session.

The first stop recorded in a SAP Visual run now includes the available Globals, including selection-screen values, even when full Steps &amp; values recording is off.

## Unreleased — Logic scroll and function module build

Logic diagrams retain their scroll position and zoom when a live recording updates the graph. Fit still applies on first display or when requested. Function module input labels appear to the right of their fields on one row. Unused function-group FORMs with unresolved calls no longer block transpilation; SAP dictionary discovery also includes bare LIKE references and all tables in a chained TABLES declaration. Cached snapshots are refreshed lazily under format 6.

The SAP run window opens without reading SAP. Execute uses the saved build when valid and reads SAP only when needed; Recompile explicitly reads a fresh build.

Object reference parameters now show a class-variables button instead of a text field. A required class reference is initialized for a standalone run; local copies relax class creation restrictions and supply initial values for required constructor arguments.

## 2026-10-19 — VS Code 0.9.18: package search and name fallback

Direct SAP object search now includes packages (`DEVC/K`). A single package match opens in Object Navigator. When a plain name has no exact result, VERTEX searches `name*` and then `*name*`; an explicit wildcard pattern is used as entered. Search results remain bounded.

## 2026-10-19 — VS Code 0.9.17: recorded function module output

Source-map decoding now advances through every mapping segment on a generated line. This restores the recorded steps for function modules whose transpiled map contains multiple segments per line; without a first step, the run window reported `Local ABAP completed without a recorded statement` and hid the output. The saved ALC snapshot of `FIMA_END_OF_MONTH_DETERMINE` completed in the live runner with `I_DATE=20160210`, returning `E_DAYS_OF_MONTH=29` and an empty `E_FLG_END_OF_MONTH`.

## 2026-10-19 — VS Code 0.9.16: advanced SAP function module runs

Function signatures now keep qualified `LIKE table-field` types, their `DEFAULT` values and ADT pragmas without inventing parameters named `DEFAULT`. A reached standard SAP function module in another function group is read for the run. Module `STATICS` are stored as private function-group data so their values persist across calls, and generated function calls accept ABAP parameter names in either case. `FIMA_DAYS_BETWEEN_TWO_DATES` receives its generic `E_TAGE` in an integer field for a standalone run. Saved snapshots from the older signature format are refreshed when opened.

An offline run from the ALC snapshot, with `I_DATUM_VON=20260115` and `I_DATUM_BIS=20271002`, completed with `E_TAGE=617` and `E_SEKUNDEN=0`. The separate `FIMA_INTEREST_METHOD_CONVERT` source was read from ALC for that check. This is a local result, not a comparison with execution in SAP.

## 2026-10-19 — VS Code 0.9.15: Logic diagram ENDIF

When one IF branch ends with `RETURN`, the Logic diagram now draws an explicit `ENDIF` reached from both displayed branches and starts the following block from it. This keeps the diagram centred. `RETURN` still ends execution; the connection to `ENDIF` shows the source structure.

## 2026-10-19 — VS Code 0.9.15: SAP function module transpilation

Function module builds now read referenced type groups and a fuller SAP Dictionary snapshot, including flattened include/append fields, table type keys and tables named by `LIKE table-field`. This fixes duplicate fields such as `VTBKOND_MNT-GPDAYS` and missing types seen while compiling `FIMA_DAYS_AND_MONTHS_AND_YEARS`. A failed build is marked for a fresh SAP read; **Recompile** also rereads the sources and dictionary. The snapshot format changed, so an older saved build is refreshed when that object is next opened; other objects are not compiled in advance.

The function module was transpiled and executed offline from an ALC snapshot with dates 2026-01-15 and 2027-10-02. Direct comparison with SAP was unavailable because the RFC WebSocket endpoint did not connect.

## 2026-10-18 — VS Code 0.9.15: watchpoints and local hypothesis runs

The assistant can add and remove SAP ADT variable watchpoints during a stopped debug session. Local transpiler runs can replace a scalar variable at a chosen source line and occurrence; the recorded history identifies the replacement and its before and after values. History responses continue to send changes by default, with full state available on request.
Visual Debug now has the same Watch control for SAP and transpiler runs. Without a condition, it stops on any change; the optional When comparison stops only when the new value reaches the requested condition. Watch Follow expands the existing value analysis into watchpoints for the variable names on that calculation path and applies the condition to each.

## 2026-10-18 — VS Code 0.9.15: SAP selection texts in transpiler runs

The selection screen of a SAP program run with the transpiler now reads its parameter labels and text symbols through ADT's text elements endpoint. The screen shows the labels configured in SAP instead of technical names such as `P_CLEAN`.

## Unreleased — ADT workspace import on macOS

Import SAP Systems can read system ID, server, instance, client and user from ABAP projects in an Eclipse ADT workspace without SAP Logon. On macOS it also looks for Eclipse app bundles and their recent workspaces. The usual ADT HTTP ports are still checked before a system is offered.

## 2026-10-18 — VS Code 0.9.14: missing scenarios are run

When a chat question covers several scenarios and no run of the request covers one of them, the agent runs it with the transpiler instead of asking. A kept run open in Visual Debug is passed to the agent as a kept run of one selection, not as the current session.

## 2026-10-18 — VS Code 0.9.13: transpiler selection and evidence

`run_abap_transpiler` matches selection keys and radio choices without regard to case, as ABAP does. A key the selection screen lacks, such as a radio button given as `{"P_PREC": "X"}` instead of its group `{"SC": "P_PREC"}`, now stops the call with an error naming the accepted groups and choices. Previously such keys were ignored and the run used the default scenario, so a run reported as one scenario was in fact another.

The agent is instructed not to reason from code about what a run did: every claim about values, control flow or a cause must cite a run_id and the step, line and value from the run history, and anything the history does not show is reported as not verified.

The agent must query the run history before it compares runs, explains a result or names a cause, and may not answer such a request with a status line alone.

The agent cites evidence as `[run <id> step <n>]`; in the chat the citation is a link that opens the run in Visual Debug at that step, without running it again. The new setting `vertex.transpiler.runPath` keeps each chat run as a self-contained folder (record, output, copies of the sources), so links work after a restart and a run folder can be shared and opened with **VERTEX: Open Transpiler Run...**.

The chat's final answer field is described to the model as the complete reply: an answer with Claude Code could otherwise stream the full analysis and then replace it with a one-line summary, losing the text and its run links.

Run links read as "run 2, step 13": runs are numbered within a chat conversation, and New conversation starts again at 1. The agent refers to runs by that number rather than by id.

## 2026-10-17 — VS Code 0.9.11: SAP ADT extension bridge retired

Removed the experimental connection through SAP's ABAP Development Tools for VS Code, including destination import, `abap:` editor integration, its customer-package index, commands and settings. Direct RFC/SNC via fr0ster's connection and auth-broker libraries remains supported. Existing extension-only entries in `vertex.systems` need to be removed or imported again as direct SNC systems; settings are not changed automatically.

## 2026-10-17 — SNC acknowledgements

The acknowledgements now credit fr0ster's connection/auth-broker libraries and PR #1 for VERTEX's direct SNC route, and Enrico Andreoli's independent `adt-rfc-bridge` for documenting the RFC bridge and the possibility of finding `sapnwrfc.dll` in an existing SAP GUI installation. No code provenance between those projects is asserted.

## 2026-10-17 — Direct SNC provenance and live result

The direct RFC/SNC path builds on fr0ster-forks' auth-broker PR #1. VERTEX 0.9.10 then combined Windows and macOS native bindings in one VSIX, added installed RFC library discovery on Windows, and imported SNC/RFC settings from SAP Logon. The user confirmed direct ER6 access without separately installing the full RFC SDK; a compatible RFC library was present on that machine, though its exact location was not established. The separate SAP ADT extension route was retired in 0.9.11.

## 2026-10-17 — VS Code 0.9.10 rebuild: SNC import and system removal

**VERTEX: Remove SAP Systems** removes selected entries from `vertex.systems` and selects a remaining system when needed. SAP Logon and ADT source connections are untouched; a later explicit import can add them again. The SAP Logon importer now fills direct SNC settings from entries with an application server rather than skipping them. Client and user still come from Eclipse settings or prompts.

The importer selects the newly added system (preferring SNC when several were added) and names it in the completion message, so the sidebar does not remain on the previously active destination.

## 2026-10-17 — VS Code 0.9.10: one package with optional SNC

The universal VSIX includes the Windows x64 and macOS Apple silicon RFC bindings. On Windows, VERTEX searches installed SAP NW RFC libraries in the SDK location, Windows System32, SAP GUI and PATH. The SAP library remains installed separately; SNC is used only when configured for a system.

## 2026-10-17 — VS Code 0.9.9: transpiler interface methods

An interface method reached during a transpiler run keeps its implementation. Previously, a call to `calculate_base` could leave `ZIF_PRICING_STRATEGY~CALCULATE_BASE` replaced with a failing assertion. Recompile an existing run to replace its previously saved build.

## 2026-10-17 — VS Code 0.9.8: SAP ADT extension detection

VERTEX checks the `abap:` repository when the VS Code extension list does not expose SAP ADT extension. A working SAP ADT connection is no longer reported as "not installed". A failed repository read names the destination and the underlying error.

## 2026-10-17 — VS Code 0.9.7: SNC and the auth broker

Systems support `authType` basic or snc. SNC carries ADT over RFC in the Windows x64 package with its prebuilt binding; the universal package has no SNC support. The macOS Apple silicon target was prepared but no 0.9.7 package was handed over. Basic passwords are migrated once from the old storage to the auth broker's VS Code SecretStorage. **VERTEX: Forget Credentials** (formerly **VERTEX: Forget Password**) clears the active system's stored credentials; refused basic passwords are discarded and asked for again. Refusals explain unsupported platforms, remote hosts, a package without SNC support, or a missing SAP NW RFC SDK. SNC on macOS (Apple silicon) is not yet verified.

The VS Code 0.9.5 features also support broker-based basic and SNC connections. SAP ADT extension destinations retain their separate repository connection and local breakpoints.

## 2026-10-17 — VS Code 0.9.6: Object Navigator

VERTEX Tools opens on **Object Navigator**, first in its list, for a package, a transport request, a program, a function module (its group's tree), a class or an interface: the tree SE80's Repository Browser shows. A package lists its subpackages and its objects by category and type; a program its includes, fields, events, subroutines, screens, GUI statuses, tables and local classes, which unfold to their methods and attributes - a subroutine or a method opens the program at its FORM, an include that does not exist at its INCLUDE; a transport request its objects and its tasks' objects by type, read at once, what is inside a class only when it is unfolded - a method opens in its class at the method; a class its superclass under Inherited from, its types, attributes, methods and events with their visibility and its friends under Friends of; an interface its types, attributes, methods and events. Subpackages, classes, interfaces and function groups (to their function modules) unfold in place; a click on an object or component opens its source in the editor beside the tree, a component at its line, and the tree keeps the focus. A program's Parts beside Calls, Logic and Metrics come from SAP's tree of the program, at once; for an include, a function module and a class they come from the source the diagram or Metrics parses anyway, instead of from a parse of their own first. With Logic only, the operations it leaves out show as one block with their count, opened and folded by a click. In the editor, a double-click on a class, an interface or a form the source declares itself goes to it without asking SAP, and so does a call of a method of such a class; hover and Go to Definition work in sources of any size, the whole source sent to SAP as Eclipse sends it, one request at a time. An object's Parts are read once: switching to another function of the same object keeps them. A variable made by a chain such as NEW factory( )->get_instance( ) has the type the last method returns, so the Calls diagram names the right class for the calls made on it. Keyboard shortcuts such as Ctrl+Shift+P work while a VERTEX Tools page has the focus. The Eclipse update site was not rebuilt.

## 2026-10-16 — VS Code 0.9.5: the transpiler reads what the run reaches

Run with ABAP Transpiler on an SAP object reads only what the run can reach from where it starts - for a class, the method at the cursor: the classes and interfaces the reached methods and routines name and the attributes they use. A class nothing reached names is not read, and a method nothing reaches goes to the transpiler without its body, every line kept: its first line fails if the run gets there after all, naming it as not transpiled. A build is taken again only for the same entry. On a system reached through SAP's ADT extension only namespaces with a root package of their own count as customer code; SAP's, such as /IWNGW/, are left to the transpiler like standard SAP. A data element whose domain is named as one of open-abap-core's data elements now brings that domain from SAP; the parameter screen had found no domain for it. A program that is not on the system is said to be not found; what the server answered for it read as an include - one system answered with a Central User Administration error - is added, no longer shown in its place. The Eclipse update site was not rebuilt.

## 2026-10-16 — VS Code 0.9.4: systems with SNC single sign-on, through SAP's ADT extension

A system that logs on with SNC single sign-on is reached only with SAP ADT extension: SAP's ABAP Development Tools for VS Code logs on to it, and VERTEX reads, writes and activates through that extension. **VERTEX: Get Connections from SAP ADT for VS Code** adds its destinations to `vertex.systems` (`"connection": "sap-adt-extension"`, `"destination"`), with no url, user or password; Test SAP Systems says whether a destination is logged on, and the system list marks such a system. Import SAP Systems no longer offers an SNC single sign-on entry of SAP Logon for HTTP and points to that command. On such a system sources are read and saved - a save is written, checked and activated only when the check finds no error -, VERTEX Tools, Value Origin, the variables of a routine and breakpoints for the analysis work, and Run with ABAP Transpiler runs with its debugging, its customer tables and structures read from the extension's DDIC sources; Run in SAP is not offered, and what needs VERTEX's own HTTP connection says so. In SAP's own editor and tree, VERTEX Tools, Visual Analysis / Debug and Run with ABAP Transpiler work on the source or package picked. Objects are found by name through an index of every customer package and the user's `$TMP`, built once in the background on request (**VERTEX: Index SAP System**) and kept; without it a name is looked for near the objects being worked on only.

For every system: a method's parameters written with `!` (`IMPORTING !is_x`), a function module's interface written in its FUNCTION statement, and a type named with its owner (`zif_x=>ty_y`) are read, so the variables panel and the transpiler's parameter screen show them; a routine ends at its ENDMETHOD, ENDFORM or ENDFUNCTION, so a breakpoint on it or after a statement over several lines finds its variables; a method's lines come from the analysed source. The variables panel says why it is empty, and an empty Visual Debug panel says it has no source. The panel shows the breakpoints of its object, All BP every one; a transpiler run that fails stays said in the panel. The parameter screen folds structures and shows a table of structures as a table, a row edited as a structure and duplicated to make the next. Words such as `FROM b` in `SUBTRACT 1 FROM b` are no longer taken for dictionary tables, and types a source declares with TYPES are not looked up in the dictionary. Metrics tables have no background of their own; a UML method opens its source in every Tools window, in the editor group where the source already stands. The Eclipse update site was not rebuilt.

## 2026-10-16 — VS Code 0.9.2: function modules, the selection screen, Recompile

A function module runs with the ABAP transpiler too, from its tab, its parameters asked with their DEFAULTs; a customer function module the code calls brings its whole function group, and a step goes into the module's tab. A run of an SAP object takes its last build, as SAP runs a program's load: nothing is read or transpiled again until Recompile, beside Run, reads it from SAP anew. A program runs in a window of its own, as SAP GUI shows a report: the selection screen, Execute (F8) to the list it wrote, Back (F3) to the screen, in the VS Code theme's colours; See flow history opens Visual Debug on the recorded run, and a run that reaches a breakpoint opens it by itself; Run in that Visual Debug returns to the window, and the transpiler's panel has no Detach. A local file is transpiled again only after a source of its folder changed. A method or a function module opens the same window on its parameters, and its results are drawn - structures as trees, tables as grids, both foldable. The header's buttons share one style, and its help says what the panel does now. The transpiler's selection screen is the program's screen 1000 as SAP lays it out: framed blocks with their titles, lines, comments, SKIP and ULINE, PARAMETERS of every kind with their DEFAULT and LENGTH, SELECT-OPTIONS as range rows, OBLIGATORY checked before the run, and the selection texts - from abapGit's text pool, or read from SAP; what it cannot draw is named. A program with SELECTION-SCREEN statements or a PARAMETERS with LENGTH or DECIMALS no longer fails in the transpiled code. SAP's own classes come with the run from the whole of open-abap-core, now bundled, and are not stepped into. A transpiler step shows SY and the SELECTs of the statement before it beside its variables, and a failed run names the ABAP object and line it failed on and the calls that led there. The Eclipse update site was not rebuilt.

## 2026-10-15 — VS Code 0.9.1: an SAP program with the ABAP transpiler

An SAP program runs with the ABAP transpiler: **VERTEX: Run with ABAP Transpiler** in the context menu of its tab, or **Run with ABAP Transpiler** beside Run in SAP in Visual Debug. It reads the program's active version, its includes, the customer classes and interfaces it names - with their local definitions and implementations, not their test classes - and the dictionary types they use (tables and structures, data elements, domains, table types and what they are built of) from SAP into a temporary folder and runs it as a local program: selection screen, breakpoints, steps and the record, with SELECTs still reading SAP and data elements such as CHAR12 made as for a local file. A step into an include stands in the include. A tab of the program with changes not activated, an object that cannot be read, and a dictionary type built of one the dictionary does not have stop it with the object named. A method of an SAP class runs the same way, from its class tab with the cursor in the method: the panel asks its parameters as for a local class. The run steps and stops in the SAP tabs themselves: a breakpoint set there stops it, and is set in SAP for Run in SAP too. A transpiler run whose panel was closed is shown as it stands when the panel opens again, instead of starting over; Clear starts a new one. The Eclipse update site was not rebuilt.

## 2026-10-14 — VS Code 0.9.0

Formula of a recorded run shows its tree again; it had started with the whole Expression line and looked the same as Expression. In Expression the result carries its recorded value too. Moving the slider of a recorded run with Expression open no longer keeps the page busy without end - it could hang the machine. The line naming the flow from a breakpoint is no longer printed. The architecture picture on the Marketplace page, the Eclipse README and the update site shows again. The Eclipse update site was not rebuilt.

## 2026-10-14 — VS Code 0.8.17: faster Visual run

At a stop of an SAP run the debugger reads the source of the program it stands in once per run instead of at every stop. With Predict off, a Visual run builds no statement map. With it on, the map is built in the background as soon as the program stops and is kept across runs until VERTEX writes a source. Every step of a Visual run gets the stack after it, and the followed value, in the same request to SAP. Predict and the Flow run are gone: a Visual run steps through every statement and the debugger uses no statement map; the call diagram is drawn from the run's record. With Z only, SAP's own code is left by F7, a level at a time. The Marketplace description now leads with serverless ABAP: running, debugging and analysing ABAP locally with the ABAP transpiler. The transpiler panel counts only the breakpoints of its object and the sources it uses, so a point in another file no longer turns a plain run into a debug run; All BP counts them all. Its record switch is hidden again: a transpiler run always records steps and values. In the SAP debugger, Steps & values reads a stop's values with the step itself, in the same request to SAP; only the fields of structures take one request more. A local file named without .prog is now told to be named <name>.prog.abap. The transpiler's selection screen asks plain PARAMETERS and checkboxes too, not only radio buttons, and is read from the source as it stands at each run. At a stop of a recorded run, a right-click on a recorded value follows it and starts the flow forward or the usage backward from that stop, without running the program again. A method of a local class or a function module of a local function group runs with the ABAP transpiler: the panel asks its parameters - fields, structures, tables as grids - keeps named variants of the values in VS Code, and calls it from a generated program, so breakpoints, steps and the record work as for a program. The run statistics end with the time per step split by stage, and a click copies them.

## 2026-10-14 — VS Code 0.8.16

The VS Code extension is built as 0.8.16 with the Visual Debug work of the day: Run with ABAP Transpiler runs at once, Variables at a transpiler stop show only the routine the program stands in, a structure there opens to its fields, and the run statistics are back. The Eclipse update site stays 0.8.15.202610141238.

## 2026-10-14 — Visual Debug: transpiler stepping, diagrams, Formula from the run

Run with ABAP Transpiler now stops at breakpoints and steps on from there with F5-F8; before, the whole program ran and the buttons only replayed it. A `WRITE` without a line break no longer stalls the next step, and a breakpoint on an inline `DATA(x) = ...` stops.
Methods, Logic and Statements draw every routine of a recorded SAP or transpiler run again; an event block was named two ways and left the rest of the diagram unreachable.
Right-click on a routine frame offers Show from here, Expand and Collapse again. A breakpoint offers Where used (Backward Usage Analysis) beside Analyze flow path. Opening Visual Debug again, or its Clear button, starts clean. The transpiler panel has an Output section with what the program wrote. VERTEX: Run with ABAP Transpiler opens it as a plain run - selection screen in a popup, then the output - and it becomes the debugger once a breakpoint is set. Analyze flow path works from a single breakpoint, to the end of the flow; in the transpiler panel the breakpoint list follows the editor. Open Visual Debug is now VERTEX: Visual Analysis / Debug, and Forward and Backward Usage Analysis left the editor menu and the palette: they are reached from a breakpoint there. Every name in the formulas links to its statement. Eclipse update site 0.8.15.202610141238 (feature and bundle raised to 0.8.15, the VS Code number) brings the Visual Debug page and its shared diagram and formula code up to date; Where used and Clear are VS Code only there. Several values can be followed at once - a structure as its components - and a list switches between them; variable trees start closed. The recorded-run slider follows the VS Code theme. The Session Logs page opens again. The BSE slice is marked by green statement links with no background, and the values chosen in Variables are green text instead of a selection background.
Steps & values reads the values at every stop. With a value chosen in Variables, the analysis's Formula and Expression keep only the path the run took and carry the recorded values in brackets, the total included, and Formula details the run below it - without values from Rec steps - the statement that changed the value and what it read, with their values - beside the analysis's, followed into the routines that returned it; Expression writes it out as one formula. A With values toggle shows the recorded values in the Formula diagram and beside the names of the analysis's Formula and Expression.

## 2026-10-12 — Experimental local ABAP execution in VS Code

Added Run Local ABAP and Debug Local ABAP commands and a local mode in Open Visual Debug. The local panel offers Run with ABAP Transpiler and a radio-button choice before starting VS Code debugging. The extension bundles the CLI and runtime, creates a temporary transpiler configuration when the project has none, and uses source maps for ABAP breakpoints. SAP-dependent code still needs a local substitute or SAP.
Documented ABAP Unit in GitHub Actions as a use case for transpiler-compatible tests, with the CI runner's own dependencies.

## 2026-10-12 — UML and Metrics progress

UML and Metrics now show an animated progress indicator with the current stage, processed object count and elapsed time. VS Code local folder analysis reuses parsed source when switching views and refreshes it after edits.

## 2026-10-12 — VS Code session log report

Added a 📜 button to the VERTEX sidebar. It opens a theme-aware report of the configured Anthropic-compatible JSONL logs, with session and token summaries, daily or all-date prompt tables, filters, details, refresh and a folder picker. The layout follows the local Claude-Tracker2 report; no price estimate is shown because VERTEX logs do not include tariff data.

## 2026-10-12 — VS Code Metrics source beside the table

Metrics method links now open code in the adjacent editor group and keep focus on Metrics. Package object tables resolve each method to its own object rather than the package name.

## 2026-10-12 — VS Code UML source beside the diagram

Clicking a UML method in VS Code now opens its source in the adjacent editor group and keeps focus on UML. This applies to local ABAP files and SAP objects; other source links retain their current navigation behavior.

## 2026-10-12 — Interface implementations in UML

UML class cards now list qualified methods implemented from interfaces. Previously classes with only `INTERFACES` declarations appeared to have no methods, even though their implementations were present.
Method source links now bind to both Mermaid class renderers used by the shared UML view.

## 2026-10-12 — UML method source links

Methods in shared UML diagrams open their source in VS Code and Eclipse. VS Code supports both SAP objects and local ABAP folders; interface methods open their declarations when no implementation is present.

## 2026-10-12 — Anthropic-compatible session log

Direct Anthropic API, compatible API and Copilot SAP tool calls now enter the optional Claude-compatible JSONL session log when tool logging is enabled. The existing question, answer and token settings still apply; raw provider HTTP payloads are not logged.
Each direct API or Copilot model round now writes its own Anthropic-compatible assistant record with per-call usage where available. Claude Code and Codex subscriptions write one aggregate record per VERTEX CLI invocation. LLM Providers now has a log folder picker and a gear that opens log settings; the log path setting also links to the picker.

## 2026-10-12 — Package Metrics object toggle

Added an Expand all / Collapse all button above the package Metrics object list in the shared Eclipse and VS Code view. The button follows individual object toggles and uses the host theme.

## 2026-10-12 — VS Code 0.8.10 API token usage

The chat now displays token usage reported by Mistral and other OpenAI-compatible APIs. Input, cached input and output tokens are normalized to the chat format and summed across model calls in one answer.

## 2026-10-12 — VS Code 0.8.10 local package analysis

An Explorer folder can be opened as a local ABAP package. UML covers its classes and interfaces; Metrics summarizes its recognized `.abap` files recursively. Diagram source links open the local files. No SAP connection is needed.
Local source lookup now prefers the active file's folder. A selected tree with duplicate object names in different folders reports the ambiguity instead of silently opening the wrong source.
The package analysis command can also be launched from the Command Palette, where it presents a folder picker for custom Explorer views.
The VS Code Tools type selector now offers Local Folder. It opens a folder picker and renders local package UML and Metrics in the current Tools window.

## 2026-10-12 — Large analysis diagrams

Raised Mermaid's edge limit for shared Value Origin and FLOW diagrams in Eclipse and VS Code. Graphs above the previous 500-edge default can render; the existing Metrics, Logic and Calls renderer already used a higher limit.
Eclipse Tools also takes the active ADT class or program when opened without an object selection.

## 2026-10-12 — VS Code 0.8.10 local rebuild: local ABAP navigation and analysis

Local `.abap` programs and classes now support VERTEX editor navigation, UML, metrics, Logic and Calls diagrams, and forward/backward usage analysis without an ADT connection. Diagram links return to local source. Backward usage scans workspace text for calls; SAP-dependent actions remain connected-system features. Eclipse unchanged.

## 2026-10-12 — VS Code 0.8.10 local rebuild: bulk model selection and local ABAP chat

Added a Clear all / Select all control to each provider's model list in LLM Providers. It updates only that provider's checkboxes; Save still requires at least one enabled model for an enabled provider. The chat now reads the active local ABAP editor text, including unsaved edits, and can explain it without a configured SAP system. Eclipse unchanged.

## 2026-10-12 — VS Code 0.8.12: named API keys

Each API provider can now keep multiple named keys in VS Code SecretStorage. The active key is selected manually in LLM Providers. Existing single keys appear as `DEFAULT` and continue to work without reentry. Eclipse unchanged.

## 2026-10-12 — VS Code 0.8.11: API providers and collapsible model lists

LLM Providers now collapses each provider's models independently. Added API-key providers for OpenAI, Mistral, Gemini, Groq, Cerebras, OpenRouter and NVIDIA alongside Anthropic. Keys stay in VS Code SecretStorage; the built-in Assistant lists models and calls its SAP tools through each provider's API. Eclipse unchanged.

## 2026-10-12 — VS Code 0.8.10: Copilot in the built-in Assistant

Added GitHub Copilot models exposed by VS Code to LLM Providers and the built-in VERTEX Assistant, with the Assistant's SAP tools and navigation plan. The Eclipse Assistant remains on Codex or Claude Code. Removed unrelated and redundant ABAP setup text from Getting started; the misplaced source-navigation paragraph is absent from the packaged README.

The local 0.8.10 VSIX was rebuilt after the first Copilot request exposed an invalid cancellation-token reference. Copilot requests now use a VS Code `CancellationTokenSource`.

## 2026-10-12 — Documentation cleanup

Removed rebuild reports, source-fix announcements and conversational version notes from user documentation. Retained current setup and capability descriptions. Archived the Eclipse README's older development and test-build notes in this history.

## 2026-10-12 — Recommended VS Code ABAP extension

Added larshp.vscode-abap to workspace recommendations and linked it as an optional companion in VS Code installation documentation. VERTEX still registers ABAP independently; no new extension dependency.

## 2026-10-12 — VS Code 0.8.9 local rebuild: Welcome command and palette cleanup

Added VERTEX: Get Started to reopen Welcome, removed the duplicated VERTEX prefix from MCP setup and hid the generated panel focus/show commands from the palette. Rebuild numbered 0.8.9 at the user's explicit request, retaining the latest changes. Marketplace and Eclipse publication unchanged.

## 2026-10-12 — VS Code 0.8.10 local rebuild

Rebuilt the current extension sources under 0.8.10 at the user's request after an unspecified error in 0.8.9. Retains the connection, language, assistant detection, combined MCP setup and Welcome information changes. Sixteen targeted tests passed. No new runtime fix is claimed without the error details; Marketplace and Eclipse publication unchanged.

## 2026-10-11 — VS Code 0.8.9: information for every Welcome step

All four Get Started steps now offer the same Info button, opening the corresponding packaged Markdown guide. Covers system import, connection testing, assistant choice and MCP capabilities. Eclipse unchanged.

## 2026-10-11 — VS Code 0.8.9: combined MCP setup and Welcome help

MCP setup now offers only Codex and Claude Code. Each choice copies both the review and debugger registrations. Welcome adds an MCP capabilities information button explaining the two servers, setup and the built-in chat's automatic tools. Eclipse unchanged.

## 2026-10-11 — VS Code 0.8.9: standalone Codex detection

Corrected detection for the installed npm CLI's `vendor/<target>/bin/codex.exe` layout. Windows also checks `%APPDATA%/npm` independently of PATH. Detection was verified against the installed CLI, and twelve targeted tests passed.

When the Codex VS Code extension is absent, VERTEX now looks for a native Codex CLI through PATH, including native executables in global npm package layouts. Extension-bundled executables retain priority. Restart VS Code after CLI installation. Eclipse version unchanged.

## 2026-10-11 — VS Code 0.8.9 preparation: register ABAP independently

Claude Code detection now falls back to the native CLI in `PATH` or `~/.local/bin` when its VS Code extension is absent. Extension-bundled executables retain priority. Ten assistant/detection tests passed.
LLM Providers also checks Claude's executable before loading its model list, reporting a missing installation in settings instead of waiting for a chat request.

VERTEX now declares the `abap` language and `.abap` extension in its own manifest. Opening source from the assistant, including a wildcard search with one match, and opening code drafts no longer depend on another extension registering the language. Includes the ADT Discovery HTTP 406 fix. Packaging and live VS Code/SAP verification pending; Eclipse version unchanged.

## 2026-10-11 — VS Code source: ADT Discovery HTTP 406 fix

Test SAP Systems and CSRF-token discovery request `application/atomsvc+xml` instead of JSON from ADT Discovery. This fixes content negotiation on SAP systems that reject JSON with HTTP 406. Three targeted tests passed; live SAP verification and packaging remain pending. No host version change.

## 2026-10-11 — MCP documentation correction

Updated standalone and Eclipse Copilot MCP setup to match the standard ADT reader: no VERTEX ABAP classes or custom review resource are required. Added the shared Node dependency installation step and explained saved-review reads and unsaved reviews built from version history. Aligned repository, VS Code and Eclipse documentation and the update-site page. Documentation only; no host build or version change.

## 2026-10-10 — Eclipse plugin source 0.8.8.qualifier: Visual Debug replaces Debug Monitor

Live debug stops now leave source-editor navigation to Eclipse. Visual Debug no longer opens an additional class tab on every step; explicit source links still navigate.

Local test build 0.8.8.20261010103956 only; not on the update site, not checked on a live ADT session.

- **Visual Debug in Eclipse.** **VERTEX: Open Visual Debug** (formerly *VERTEX: Debug Monitor*, same view ID) opens the VS Code Visual Debug page over ADT's own debug session: the stack and frame switching, variables and table rows, Step Into / Over / Return / Continue, run to line, Detach and Terminate, and breakpoints shared with ADT. The flow chart, recording and player work as in VS Code. With several ADT debug threads, a selector picks one.
- **Run** needs an active breakpoint, switches on ADT debugging and starts the object in Eclipse's embedded SAP GUI; a short dump opens there too.
- No step prediction in Eclipse: ADT reads the stack at every suspend.
- The plugin now requires `com.sap.adt.sapgui.ui` and imports `com.google.gson`.

## 2026-10-09 — Eclipse plugin source 0.8.8.qualifier: Versions and the review without the backend

Source only; the plugin has not been built at this number yet.

- **Versions and the review read ADT.** VERTEX Tools in Eclipse runs the same front-end modules as VS Code: the version history from ADT's revision feed, the review of a request built from it in the window, finding requests through the data preview. The status line says what a review being built is reading.
- **The diff is Eclipse's own Text Compare.** Two versions are compared by `RangeDifferencer` of `org.eclipse.compare.core`, the comparison ADT's Compare With shows; the plugin now requires that bundle.
- **Saving a review.** Save, Approve, Decline, comments and taking a verdict back are made in the window as AVE makes them and stored in `ZAVE_REVIEW` through `ZCL_VX_ADT_RES_STORE` or in files - **Window → Preferences → VERTEX Code Review**. A system without VERTEX's ABAP keeps reviews in files.
- **Includes and function modules in VERTEX Tools.** Tools opened on an include read it as a program and reported it missing, and opened on a function module showed its whole function group: ADT names them PROG/I and FUGR/FF, and the type was cut at the slash. They are an include and a function module now, as in VS Code.
- **Forward and Backward Usage Analysis.** *Analyze Variable Value Origin* is **VERTEX: Forward Usage Analysis**, as in VS Code: with no variable under the cursor - or on a routine's or a called method's name, or a keyword - it draws the flow from that line on, and the editor's breakpoints stop the flow and ask (Stop / Continue to next / Ignore) instead of bounding it as a pair. New **VERTEX: Backward Usage Analysis**: where the values of the routine at the cursor go in its callers, through SAP's where-used, by the same analysis VS Code runs.

## 2026-10-09 — VS Code 0.8.8: SelecTor, Run Select and Versions without the backend

- SelecTor adds a remembered Technical names / Text toggle for Selection field labels and result headers.

- Forward Usage Analysis without a selected variable disables Formula, Expression and BSE, retaining FLOW and Full.

- **Native editor breakpoints.** Points set through Visual Debug or MCP become native VS Code breakpoints in matching VERTEX sources. Clicking a gutter point removes it from SAP and Visual Debug too. Conditions, disabled state and logpoint mode are synchronized without resending mirrored points to SAP.
  Restored editor tabs are included after an extension reload; their live documents are attached to the filesystem provider metadata before synchronization.

- **Run Select.** New command **VERTEX: Run Select** (editor context menu of a VERTEX ABAP tab): the SELECT at the cursor runs through ADT's data preview, read only, as Eclipse's SQL console runs a query, and the rows open beside the code. What only the running program would supply is left out: INTO and FOR ALL ENTRIES go, UP TO n ROWS is the row limit (otherwise 100; SELECT SINGLE reads one), and a WHERE condition that reads a program value - a variable, a parameter, a select-option - is dropped, an OR holding one dropped whole. What was dropped is listed above the rows. A program value under NOT or outside WHERE, or a dynamic table, list or condition, refuses the SELECT and says why. The statement is parsed with abaplint, saved or not. A SELECT on one table whose WHERE select-options can say opens in SelecTor instead, its conditions filled in as selection lines and each program value as an empty line to fill in; any other SELECT runs in the plain window, which says why it did not open in SelecTor. A SELECT with INNER or LEFT OUTER joins opens in SelecTor's Join, its tables in order, their ON conditions and the SELECT list carried over, when SelecTor's join takes them - it joins only the tables the dictionary offers; the selection starts folded. In a table the selection panel is a list of fields, as SAP GUI's selection screen is, each with a Shown checkbox. From Run Select only the SELECT's fields are read at first; Show hidden reads every field of the table and leaves the ones the SELECT did not ask for unticked, still there to select on.
- **SelecTor without the backend for a table.** SelecTor reads a table - its fields with their texts, and the rows under the select-options - through ADT's data preview, as Run Select does, instead of the VERTEX resource on SAP. The answer and the window are the same; a selection SAP refuses is now an error rather than an empty table. Joins and the pivot still need the ABAP backend.
- **SelecTor's join without the backend.** The join is built and read through ADT's data preview too: the tables the dictionary offers (foreign keys out and in, text tables, from DD08L and DD05S), the proposed ON, the SELECT list and the selection, with the same window. A table the dictionary does not offer can now be joined as well, on the key fields it shares with the base or on an ON of your own - a self-join included. The pivot still needs the ABAP backend.
- **SelecTor's pivot without the backend.** The pivot is read through ADT's data preview as well: one statement grouped by its rows and columns with the measures' aggregates, the column values spread into columns in the window. Run Select opens a SELECT with GROUP BY and aggregates in the pivot, its grouped fields as rows and COUNT, SUM, MIN, MAX and AVG as measures; HAVING, DISTINCT, UNION and expressions run in the plain window. Its columns are named by the fields and its values by their domains' texts, as the ABAP pivot named them; a smallest or largest date stays a date; its selection is the same field list.
- **Versions without the backend.** The version history of a program or an include is read from ADT's revision feed, as Eclipse's Revision History reads it - number, author, time, transport - and the diff of two versions is computed in the window - VERTEX's own line differ, Myers' shortest edit script over whole lines as Eclipse's Text Compare computes it, written from the published algorithm because Eclipse's comparer is under the EPL and VERTEX under MIT; nothing is done on top of it, so a commented-out line no longer pairs with its original as in AVE; the switches for transports of copies, duplicates and case/indentation work as before. The task under a request is not shown: the feed does not carry it. A class is its sections, its methods and its local includes, as before: ADT keeps the versions of the whole class, and a section's or a method's history is the versions of the class where its text changed, cut out with abaplint - the first look at a long-lived class reads every version of it once. An interface, a function module and a CDS view read their own feeds; a function group is its main program, its function modules and its other includes, from TFDIR and TRDIR. Tables, structures, domains and data elements read their own feeds; a package is what TADIR keeps under it and a transport request what E071 holds for it and its tasks, each part opened from the feed of the object it belongs to. Finding a user's requests reads E070 through the data preview. A saved review is read through the data preview as well - the summary, the reviewers, the history and a part's blocks with their verdicts and threads, out of the ZAVE_REVIEW table AVE and VERTEX share; with none saved - or on a system without the table - the review of a request is built from ADT on the spot: each part it changed, paired by AVE's own rule - the request's newest version, or the active one when ADT records it under the request and no other request's version sits above, against the first older version that is not the request's - diffed and cut into blocks, to look at and not saved. Building a review into the table and approving, declining or commenting still go through the ABAP backend. Includes also get their parts list in VERTEX Tools.
- **A review built from ADT can be saved.** The review of a request with none saved is built in the window, and the status line now says what it is reading (the request, then each part in turn). **Save** keeps it; a saved review takes Approve, Decline, comments and taking a verdict back, made the way AVE makes them (its ZCL_VX_REVIEW_STATE carried over), so AVE and VERTEX read the same review. Two saves of the same review at once do not overwrite each other: the second is refused.
- **Where reviews are kept: `vertex.review.storage`.** `table` (default) writes SAP's `ZAVE_REVIEW` through a new resource of VERTEX's ABAP, `ZCL_VX_ADT_RES_STORE` - the one thing it is needed for in VS Code; `file` writes one JSON file per request under `vertex.review.folder` (default `.vertex/reviews` in the workspace, `<system>/<request>.json`); `both` writes both. On a system without VERTEX's ABAP reviews go to files, and the page says so. Approving, declining and commenting no longer go through `ZCL_VX_ADT_RES_REVIEW` in VS Code.
- **The Marketplace page describes the extension only.** The per-release sections are gone from it; release notes are here.
- **The ABAP side is only the review store now.** `src/` holds `ZCL_VX_ADT_RES_STORE`, the `ZAVE_REVIEW` table, `ZCL_VX_ADT_RES_ABOUT` and the route registration; the version, diff, review and request classes and `Z_VX_DEBUGGER_TEST` are gone from it - pulling with abapGit does not delete them from a system, they are removed there by hand. Building a review on the ABAP side (Prepare) and the review against another system are no longer in VERTEX; AVE keeps both.
- **The standalone MCP server reads the review over ADT.** `mcp/server.js` reads a saved review through ADT's data preview, or builds it from ADT, with the extension's own code; it no longer asks VERTEX's ABAP. It needs the extension's packages in the checkout (`npm ci` in `vscode/`).
- **Forward Usage Analysis on a report event.** On START-OF-SELECTION, AT SELECTION-SCREEN and the other events of a report it took the event's name for a value and drew a slice that went into no call; an event is the routine itself now, and the flow from it is drawn with its calls - in VS Code and in Eclipse.

## 2026-10-08 — VS Code 0.8.7: function modules in Tools

- **Function modules in VERTEX Tools.** A function module offers Metrics, Logic diagram and Calls diagram, as a program does, and opens on Metrics; before, only Diff.
- **Calls diagram navigation.** A click on a method of a class local to a program (or an include or function module) opens that program at the method, instead of looking for a global class of that name and failing.
- **Value origin FLOW.** With a variable chosen, the flow goes into a call only where the value is computed; for a variable local to its method the flow is that method alone, without its callers or the rest of the class. The run no longer reads unrelated classes.
- **Forward Usage Analysis.** Analyze Variable Value Origin is now **VERTEX: Forward Usage Analysis** (same keys and menus). With no variable under the cursor it draws the flow forward from that line, without a slice of a value. Breakpoints no longer bound the flow as a pair: the flow stops at each breakpoint it reaches, and VERTEX asks whether to stop the analysis there, continue to the next breakpoint or ignore the breakpoints.
- **Backward Usage Analysis.** New command **VERTEX: Backward Usage Analysis** (editor context menu of a VERTEX ABAP tab): from the routine at the cursor up into its callers through SAP's where-used, following the value - a variable, else every parameter and used attribute, else the plain calls - on in each caller and up through the caller's own parameters. Standard SAP code is not followed. Breakpoints stop it a level of callers at a time, with the same three answers.
- **Expression with conditions, working clicks.** Alternatives in Expression say when each holds: `{(iv_base * mv_rate) otherwise | ((iv_base * mv_rate) - 50) when lv_gross > 1000}` (ELSE reads as `NOT (…)`, a WHEN as `x = value`). A click on a node or on `</>` in a Value origin window opens the source again - a shared script had broken the page's own script, and with it every click. A script that fails in the window is now reported, and a node with no source to open says so.
- **Interface methods.** A double-click on a call through an interface reference (`lo_strategy->calculate_base(`), or on a method name in an interface's METHODS, goes to its implementation as SAP's navigate-to-implementation names it, instead of stopping at the interface.

## 2026-10-07 — VS Code 0.8.6: Get started, a shorter Command Palette

- **Get started.** A first install opens a VERTEX page in VS Code's Get Started (later: Help > Get Started > VERTEX) with the four steps - import the SAP systems, test them, choose the assistant, and optionally add the VERTEX MCP server to Claude Code or Codex - each with its button, ticked off as it is done.
- **Command Palette.** VERTEX shows six commands everywhere (Open Panel, VERTEX Tools, Import / Test SAP Systems, Forget Password, Add the VERTEX MCP server to Claude Code or Codex); the editor commands - activation, tests, ATC, F1, Go to, value origin, Visual Debug, debugger steps - appear only in an ABAP editor, and the VERTEX Tools submenu functions, Back and Switch System (the panel's system list) only where they are used. Keys, menus and links work as before.

## 2026-10-07 — VS Code 0.8.5: SAP system setup, exits in Logic, long sources

- **SAP system setup.** **VERTEX: Import SAP Systems** fills `vertex.systems` from what the machine already has: each system's host and instance from SAP Logon (a logon group through its message server's host), the client and user from an Eclipse ADT workspace - the recent workspaces of the Eclipse installations found on the machine are offered - and the ADT address found by trying the usual ports (443NN and 80NN for the instance, then 44300, 8000, 50001, 50000, 443, 80, 8443, 8080). Only addresses that answer are offered, and nothing is written before the reader picks. **VERTEX: Test SAP Systems** logs on to each system and says what is wrong; the password goes to the OS credential store, never to settings. The import also checks where the debugger can open WebGUI (`/sap/bc/gui/sap/its/webgui`): on the system's `url` it needs nothing; served on another address that answered - say `url` on HTTP 8000, WebGUI on HTTPS 44300 - or behind a redirect to a host this computer resolves, it writes that as `webgui`; found nowhere, it says so, and `webgui` is set by hand. Both are links under `vertex.systems` in Settings, and a start with no system configured offers the import.
- **Logic diagram.** RETURN, LEAVE PROGRAM and an EXIT outside a loop end their branch and are drawn in the theme's error colour, instead of a line across the whole diagram to ENDMETHOD.
- **Long sources.** SAP's analysis of a source - hover, Go to Definition, F1 - is refused only above 50,000 lines (was 20,000). Above that F1 still works: SAP is sent only the statement at the cursor (a whole chain, across its lines), cut out with abaplint.
- **F1 and Go to Type Definition** wait for a hover's SAP analysis that is still running, as Go to Definition does, instead of failing with "SAP is still analysing the previous request".
- **Chat and reviews.** A question asked while a Tools window shows an object of a review carries that object's changes - the changed lines with three around them, each review block marked with its number, author and verdict - as it already did for a version diff.

## 2026-10-07 — VS Code 0.8.4: FLOW tree in BSE

- The FLOW tree in Value origin: switching between Full and BSE keeps the branches open as Expand all / Collapse all and Depth set them (BSE used to show everything collapsed). The tree's root keeps Expand all and Depth even when nothing is left under it, so the depth slider no longer disappears. Depth for calls starts at 1.
- Chat: when a bare object name finds several objects, each name in the list is a link that opens the object, as a single match is opened.
- Tools: the Logic only switch no longer shows in UML or Metrics while the window is still loading; it belongs to the Logic diagram only.
- Tools UML: while a diagram loads, the diagram area says what is happening - checking the system, reading the class or the package's classes, loading the diagram library, drawing.
- Chat: every answer has a Copy button under it; it copies the answer's Markdown through VS Code's clipboard and says Copied or why it failed.
- Chat: "VERTEX:" stands on its own line, so an answer that starts with a heading or a list shows it as one.
- ABAP: the ACE core (`ZCL_VX_ACE_*`, `ZIF_VX_ACE_*`, `Z_VX_ACE_SCHEME_TEST`) and the hub routes that served it - `metrics`, `class`, `package`, `flow` (`ZCL_VX_ADT_RES_METRICS`, `_CLASS`, `_PACKAGE`, `_FLOW`) - are removed from the repository. VS Code and Eclipse compute UML, metrics, Calls, Logic, FLOW and the statement map themselves from ADT source with abaplint. The other routes stay: table, join, versions, review, prepare, requests, about. Installs older than the move to client-side analysis still ask for the removed routes.
- Review: the Inline | 2 pane switch of the version diff is in a request's review too; in 2 pane each block's bar with Approve, Decline and Comment spans both columns above its change. The choice is shared with the version diff.
- Tools: while the window asks the SAP system what it offers, the page says so in its main area (it used to say it only in the small status line).
- 2 pane (version diff and review): the new version is always on the left and the old one on the right, and the heading names the new one first.
- Eclipse chat, as in VS Code: names in a list of found objects are links that open the object, and every answer has a Copy button that copies its Markdown through Eclipse's clipboard.
- Eclipse: opening a function module from VERTEX (Tools, the chat) failed with "Function module ... was not found" for every function module; it opens now, a standard one too: when the search by type leaves it out, the exact name is searched without the type, as in VS Code.
- Logic diagram: a TRY is drawn as a branch - the TRY body and each CATCH start from the TRY and meet at ENDTRY. A RETURN inside a CATCH no longer ends the whole diagram; the method goes on after ENDTRY.

## 2026-10-07 — VS Code 0.8.3: Predict past chains and loop tails, refused breakpoints

- A breakpoint SAP does not accept (a declaration line, for example) is taken off the editor's gutter again; SAP's refusal is still shown. Before, the red dot stayed though the run would never stop there.
- Predict with BSE passes a chained statement (`WRITE: / a, b, c.` over several lines) outside the slice in one F8 again. Every element of the chain was placed on the keyword's line, while SAP stops on each element's own line, so the page did not recognise the stop and stepped through the chain line by line, on every pass of a loop.
- Predict with BSE skips the rest of a loop pass once the slice has nothing more in it: from the last place of the slice in the pass, one F8 to temporary points on the first statement of the loop body (the next pass) and after the loop (the last pass), instead of stepping to ENDLOOP every time. Not over a breakpoint, and a call that is in the slice is still entered. The run's summary counts the passes skipped this way.

## 2026-10-07 — VS Code 0.8.3: flow readings, diagram controls and types

- Value origin draws again. The shared flow script used its identifier normaliser before defining it, and the page stopped after the heading.
- FLOW readings: one switch, **Classes / Methods / Logic / Statements**, in Value origin and in Visual Debug. All four are readings of one source, drawn by the one shared builder. Value origin opens at Methods. A reading is built the first time it is shown. BSE has no Logic reading: Logic is hidden there, and a Logic view turns to Statements.
- Toolbar: Tree / Diagram comes first. One Expand all / Collapse all button, whose SAP GUI chevrons show what a click does. Depth stands beside it at the root of a tree and beside Fit in the diagram. Every control explains itself on hover. The Analysis log is behind the bug control, with the other technical sections.
- Node menu (right click on a node or a routine frame): **Show from here** draws only that branch, and a path bar above the diagram (or Esc) goes back. The branch is kept across readings. **Expand this branch** and **Collapse this branch** open or close one branch only.
- Diagram direction **Auto** (default) draws the diagram both ways and shows the one that fits the window at the larger scale. Top-down and Left-right fix the direction by hand.
- Diagram reading: WHEN is the label on the line from its CASE, not a second box. Edge labels stand on the editor background, so no line runs through them. Labels show the code as written — `<>`, `<fs>`, `=>`, `&` — in FLOW and in the Tools Logic diagram (no more `NE` or dots). In BSE a kept block keeps its ENDIF / ENDCASE / ENDLOOP.
- Theme: diagram colours come from the editor theme only, and a missing theme colour is reported by name. Routine frames follow the theme in every layout: light blue on light themes. The magnifier keeps the diagram colours. Dragging the diagram no longer selects text.
- Navigation: a click on a FLOW diagram label opens the code again. A click in a Tools diagram scrolls the editor that already shows that source instead of opening a second copy. Back (Alt+Left) returns from code opened from a diagram.
- Types: the hover of a name declared inline (`DATA(x) = …`) shows the declaring statement and the type SAP gives it. **Go to Type Definition** opens the `TYPES` declaration of a variable's type in its class or interface.
- Visual Debug: the separate Logic button (the Tools logic diagram of one method) is gone; Logic is a reading of the flow.
- Tools Logic follows the editor while it scrolls: when the source scrolled to is another method, its logic diagram replaces the shown one (before, only a cursor move did that). The Eclipse plugin's Tools window does the same from the ADT editor's scrolling; it is in the Eclipse plugin build 0.8.1.20261008145448.

## 2026-10-06 — VS Code 0.8.1: release preparation

- Standard ADT + bundled abaplint analysis for Metrics, UML, Calls, Logic and Value Origin. Demand loading, cached source and signatures, and traversal limits reduce unnecessary reads.
- Visual Debug retains Classes / Methods and embeds the standard Tools Logic diagram through a separate Logic toggle. It follows the active source editor and selected routine across objects.
- Logic only keeps branches, loops, calls and exits; full operations remain available without folding. Nested conditions, ELSEIF joins, procedure endings and RETURN transitions are retained.
- Linked labels and breakpoints navigate to source. Conditions link external calls; source ranges highlight multiple nodes, and LOOP / ENDLOOP highlights the loop frame.
- Compact theme-aware controls, 10–100% zoom, a lens capped at effective 70%, focus-driven scrolling and theme changes without autofit. Detach follows debugger connection state.
- Analysis progress updates every three seconds. Diagnostic logs are available from the bug control. Built-in help and release documentation describe the final controls.
- Includes abaplint's MIT licence. The build stays at 0.8.1; the earlier 0.8.2 development label and separate experimental command are superseded.

## 2026-10-05 — VS Code 0.8.0: one flow, one formula, an Expression, the variables before the run, one magnifier

0.7.15 was never released; its changes are part of this release.

- **The assistant sees the open Value origin window as it is on screen.** The window reports its mode and depth, and the
  question carries what that mode lists: the flow (statements by call depth, marked where the value's slice reaches
  them) or the formula derivation - within the depth set, labelled as analysis, not a run.
  A Tools window that is closed no longer stays in the assistant's context.
- **Calls start over from the object.** The "From: ..." chip over the Calls diagram is gone; a click on the object's name at the top of the parts list draws the whole program again.
- **A breakpoint removed in Visual Debug stays removed.** The editor's own breakpoint is the one VERTEX restores on every reload, so removing the point only from the debugger's list brought it back; removing it there now removes it from the editor too.
- **No metrics help in the diagrams.** The `?` that explains the metrics shows in the Metrics table only, not over Classes, UML, Calls and Logic diagrams.
- **Expression: the derivation as one formula.** A third mode beside FLOW and Formula writes the derivation of the value
  out as one formula, by substitution: each definition stands where its value is read, and a step that adds or takes off
  a share of the value before it is written as that value times one plus (minus) the share, so the formula grows by a
  factor per step, not by a copy of everything before. What is read more than once stays a named step; under the formula
  is where each value comes from. Type conversions (`CONV decfloat34( ... )`) are left out of both Formula and Expression.
  The debugger's flow path has Formula and Expression too, drawn by the same code, and the assistant is given whichever
  is on screen. A value that comes from a table is written by its own name (`WEIGHT_KG`) as a link to the statement that
  reads it; the class shows on the pointer and one click opens it, and only two values of one name carry the class. Under the formula each value shows the SELECT that reads it, cut to the field that
  concerns it, the table and the conditions (`WHERE field_name = 'VOLUME' AND action = 'DISCOUNT'` - what tells two values of
  one name apart), not the other fields it fetched with it.
- **The formula follows the loaded pipeline.** When a scenario's pipeline is loaded in Value origin, the definitions a loop
  over it makes (every modifier's APPLY) stand in the order the pipeline runs them, each under the one after it, so a
  value such as the amount reads as the chain it is. A modifier the pipeline lacks is named above the tree as not run.
  Without a loaded pipeline the definitions stay side by side: their order is data, not code.
- **A formula is not repeated.** A definition that several inputs of a formula lead to - the same SELECT under each field
  that reads it - is derived once, where it first appears, and not drawn again; the diagram's graph still has every edge to it.
- **One Formula too.** The derivation of a value as formulas is built by one file, `value-origin-formula.js`: Value origin
  draws its Formula view from it and the debugger's flow path gets the same graph from the analysis, so Formula is no
  longer empty there.
- **One flow builder.** The FLOW of Value origin and the debugger's Analyze flow path were drawn by two different
  algorithms, and Value origin's read as a list of scopes rather than as code. The graph is now built by one file,
  `vertex-flow-graph.js`, from rows of statements and the calls made in them: classes, routines and statements nest
  as the calls do, in execution order. Only where the rows come from differs - the analysis of the chosen value in
  Value origin, the analysis from a breakpoint in the debugger.
- **One magnifier for every diagram.** The lens was written three times (Tools, the flow of Value origin, the
  debugger's diagram) and the debugger's copy went out while the pointer moved: it hid itself whenever the
  diagram was shown above about 80%, a rule the Tools copy had already dropped for flickering. It is now one
  file, `vertex-lens.js`, that all of them load - the best of the copies: over any point of a flowchart, over a
  node of a class diagram, no size rule, Shift and the wheel for its strength - and the switch is the same
  magnifier icon everywhere, in Tools too (it was the words *Lens off* / *Lens on*). (Tools in the Eclipse
  plugin takes it when that is next built.)
- **Collapse all / Expand all are one switch beside the depth, not its ends.** They were the two ends of the depth
  slider, so pressing one moved the depth and the switch could not stay where it was put. They are now one
  button after the slider that offers the other each time - *collapse* (while everything shown is open), then
  *expand* - and says whether the levels that are shown are open; the depth says how many levels there are. A
  depth of 3 with the levels open shows three levels open, collapsed the top only, and moving the slider keeps
  the switch. In every view that draws a flow (the debugger's diagram, Value origin). The Eclipse plugin takes
  it when it is next built.
- **The depth thumb stays where the limit is.** Changing the reading of a flow (classes, routines, statements) changes
  how deep it can be, and the slider kept the thumb where it had been while the label said *all*. The thumb is now
  put at the end for *all* and at the limit otherwise.
- **Opening or closing a node no longer refits the diagram.** Every drawing of a flow ended in a fit to the pane, so a
  click on a block that opened it threw the reader's zoom and place away. A drawing is fitted when it first
  comes, when the view or the direction changes, and when the pane changes size; one that only opened or
  closed a node keeps what the reader had.
- **The chat is given what Visual Debug shows, in two labelled parts.** A question put to the chat now comes with
  `recorded` - what the program actually did (the stops of the run in order, the depth of each below the first,
  the statements of the chosen value's slice marked), only as deep as the Depth control shows, consecutive
  repeats once - and `analysis` - what static analysis says the flow is between the two breakpoints (in
  execution order, the slice marked), said in its own text not to be what ran. Neither is added when the window
  has neither, and each is capped at 150 entries. The debugger's tools for the assistant (MCP) are not
  changed yet.
- **The depth counts classes by their calls too.** In the Classes reading of a flow every class stood at depth 1, so
  the depth control stopped at 1 or 2 while the calls were four deep. A class now stands at the depth of the call
  that first reached it, as a routine and a statement do.
- **Tree / Diagram are icons.** The switch between the tree and the diagram of a flow is a list icon and a
  diagram icon, each named by its tooltip, like the other controls of the flow view.
- **No value, no BSE, no Formula.** With no value chosen the diagram reads Full and FLOW, and the Full/BSE and
  FLOW/Formula toggles are not offered (Formula is how the value was computed); they appear with a value, and
  clearing the value puts the diagram back on Full and FLOW.
- **Variables before the run, for the place the reader is in.** They are read when the panel opens, and again as
  the reader moves: the place is the cursor's line in the VERTEX source in front (the host tells the panel), else
  a breakpoint's, else the program under debug. In a method or a FORM the Params and Locals are shown and the
  Globals are not - they are read when the Globals switch is turned on; outside every routine (a program's
  events, a class's own text) the globals are what there is. Names and types, no values: those come with the
  stop. A right-click follows a value, so the slice can be asked for before anything runs. A variable declared
  by a call has the type the method returns, and a variable of a structure type opens to its components (the
  TYPES BEGIN OF block that declares it, read from the tokens): `ls_result` opens to `shipment_id`, `amount` ...,
  and a component is followed by its path, so `LS_RESULT-AMOUNT` can be chosen before anything runs. A structure
  declared in an interface or class the analysis did not load is read from it; one that cannot be read is marked
  `?` on the variable and named in the notice. A type declared in the dictionary, not in the sources, has no
  components to show. An object above 20,000 lines is not read on its own: Analyze flow path does it.
  The analysis now finds a call inside the arguments of another (`io_log->add( iv_step = me->name( ) )` is two),
  a method named like a statement after an arrow (`lo_log->add( )` is no ADD), a receiver typed by the routine's
  own signature (`io_log TYPE REF TO zcl_calc_log`), and the parameters of a FORM.
- **SYST, Initials, Stack and Log only when there is a run.** They are about a stopped program's values and
  stack and about what a run did; before the run Variables shows names and types, and these switches are not
  there. Stack, SYST and Initials go while the program is not stopped; Log stays once a run has left rows in it.
- **A section the reader closed stays closed.** Following the cursor or a click on a method brought the Variables
  section back each time an answer came. A section is opened for the first answer of a state (the program
  stopped, or not) and left alone after the reader has closed it, until the state changes.
- **A click on a method no longer fails while a hover is being analysed.** Hover, Ctrl+Click and F1 post the whole
  source to SAP, and one such request runs at a time (a 147,000-line program hovered word by word froze the
  machine). A click made while the hover on the same word was still running was answered "SAP is still analysing
  the previous request". A click now waits for the one running and is then made; a second hover is still
  refused, it is the cheap repeated kind.
- **The analysis waits its turn.** The variables are read as the cursor moves, and the session of SAP takes one
  request at a time: a second was refused as busy ("SAP session is busy. Use separate sessions for parallel
  operations."), shown to the reader though nothing was wrong. The analysis's requests (the points, the variables,
  a link's source) now go one after another through a gate; of the variables only the newest request waits; a
  session busy with something else is waited for for a few seconds before it is reported.
- **The panes follow the program.** Before it stops there is no stack and there are no variables, so
  those sections stay closed and the breakpoints show as soon as there are any; when the program stops the
  stack and the variables open. A pane the reader closed stays closed until the next change.
- **Analyze flow path on a breakpoint.** The Breakpoints panel groups the points by object, and each one has
  *Analyze flow path*: the same analysis as Value origin, from that point to the next checked point the flow
  meets - in the same object or below it on the stack, in a routine the flow calls (a point at
  `ZCL_CALC_FACADE:34` ends a path that starts at the program's line 10). The start may be in a program, an
  include or a class: in a class the method is found from the analysis's declarations and ADT's start for it.
  The flow - ACE's statement stream in execution order - is drawn in the diagram the run's record is drawn in
  (Classes, Methods, Statements; Full or BSE): the program, its classes and routines, the statements under them
  with each IF, CASE and LOOP the parent of its body, a called routine's statements under the statement that
  calls it. The end statement is the last one drawn; what it calls is not. With a value chosen the statements
  its slice reaches are marked. A value is not needed: the slice only marks. The drawing keeps the order of
  execution and the stack. A call whose receiver the analysis cannot type is not nested (a call inside the
  arguments of another is), and a routine no call of the flow reaches is not drawn (the notice names it). A call
  to a routine the flow lists no statement of is still drawn, as a block with nothing under it, and the notice
  names it. A node opens as Value origin opens its own (the sources of the analysis, so a class's statement lands
  where Ctrl+Click would), not by the debugger's lines; a class or a routine opens its METHOD, not its first
  statement. A class that was only instantiated with `NEW` and has no constructor has no statement in the flow,
  so it has no node. A recorded run replaces the drawing.
- **Predict is on by default.** On the test program, following the value with Predict: 146 steps in 97.7 s
  before these changes, 111 steps in 67.4 s after (19 of them predicted, 18 stepped over).
- **Predict passes what the slice does not touch.** With a value followed and its analysis loaded, a
  straight-line run of statements outside the slice - a log call included - is passed in one go: a
  temporary point on the first statement that is in the slice (or branches, or ends the routine) and F8.
  A single call whose classes hold no place of the slice is stepped over with F6. A call that does hold
  one is always looked into, and a breakpoint on the way cancels the shortcut. The stats line counts the
  runs as "runs past statements outside the slice".
- **Predict passes an IF or CASE block with no place of the slice in it.** The block is run past with F8
  to what follows its end, as a loop is; a breakpoint inside it, or a place of the slice, keeps it stepped
  through. While a value is followed and its analysis is loaded, a call that is not itself a place of the slice
  is stepped over (F6) and the record keeps the line it stood on; a call that is a place of the slice is
  entered, so the calculations inside it stay in the record and in BSE. The stack is not read after an F6
  (the depth is the one it was); a breakpoint SAP reports on the way still makes it read.

## 2026-10-03 — VS Code 0.7.14: the source is the editor

- **View source is gone; the source is the editor.** Opening a 147,000-line program (zabapgit) in
  the Tools window's View source froze the machine for minutes: the page drew a DOM row for every
  line - roughly 670,000 nodes - and the browser's layout and paint took about five. The standard
  editor is fast because it draws only the lines on screen, and VERTEX is not in the business of
  competing with it. The function was removed from the model of both hosts rather than patched:
  an object opens in its VERTEX tab, and its structure is VS Code's Outline (Ctrl+Shift+O, the
  breadcrumbs). An object in Tools now starts on UML (class) or Metrics (program). The Parts
  list stays for the Logic and Calls diagrams, which follow one part; Metrics and UML draw the whole
  object and no longer show it. The Eclipse plugin was changed the same
  way (the page, its bundle entry and `sdeSource`) and was not built.
- **Visual Debug is no longer a Tools function.** The docked panel beside the editor replaced it
  and works; the copy in the Tools window had its own source pane and was already broken by the
  change above. The docked panel no longer builds its hidden source pane either.
- **SAP is asked about a name only for a source that fits.** Hover, Ctrl+Click and F1 post the
  whole source to ADT for every name, and SAP analyses all of it each time. Above 20,000 lines
  the request is refused with a message instead of sent, one such request runs at a time, and one
  that outlives 20 s is given up (SAP may still finish it; ADT cannot abort a request).
- **A value is followed from a menu, not by a click.** In Visual Debug's Variables a click on a
  variable's name used to switch the analysis to it, which happened by accident on every
  structure. It is now a right-click: **Follow … in the analysis** / **Stop following …**, with
  **Copy name** and **Copy value** beside it.
- **Predict no longer loses a loop it knows nothing about.** A loop was passed in one go (F8 to the statement after
  it) although its body held the calls that lead to the value - no modifier was recorded. A debugger does not skip a
  loop: it is stepped through, unless a value is followed, its analysis is there, and it has no place between the
  loop and its end - then what the run would record in the loop cannot lead to the value, and it is passed. The
  analysis starts when the value is followed, before Continue; a run that is faster than it simply steps through the
  loop, and the picture is whole once the analysis arrives - the run never waits for it.- **A chain is one step: the next statement is on another line.** `WRITE: / a, b, c.` is several statements of the
  statement map on one line, and the prediction took the second half of the line as the next statement - "expected
  line 42 after line 42; SAP says 43". F5 runs the whole line, so the next is the first statement of another line.
- **The `</>` of a node in Visual Debug's diagram opens its source.** The diagram's link calls `bseMermaidOpen`, which
  only the Value origin panel defined, so in the debugger a click did nothing. The window now defines it: the node's
  place is opened in the editor beside the panel, like the link in the tree.
- **The analysis of a chosen value runs beside the debugger.** It was asked through the queue every step and every
  variable read goes through, so a run waited seconds for it. It has a channel of its own, answered by the number of
  the request, and Run in SAP is light green.
- **BSE stays green.** The flow views took the green away in the BSE scope (everything left is in the slice, so
  nothing needed marking), which hid the one thing that tells a reader the scope has changed. Everything the BSE scope
  shows - the statements, the routines, the branches that lead to them - is green, and what it hides was the blue.
- **The path to a result is part of the slice.** A call into `modifier_for`, its `CASE` and the `WHEN` the run went
  through to a statement of the slice stayed blue, so in BSE they would have been drawn only as anything that leads
  somewhere, and the picture broke between the green call and the green statement. What leads to a statement of the
  slice - the call, the routine, the `CASE`, the `WHEN`, the `IF`, the `LOOP` - is now coloured as part of it, before
  anything the slice does not reach is hidden; logging, which leads nowhere, stays out.
- **The analysis starts from where the value is last used, not from where the run stands.** The slice asks what led
  to a value up to a statement; asked from line 10 or from the call on line 15 - where the run was - the value had no
  history yet, and the answer was two nodes ("read 96 sources, 2 nodes in the slice"). It only came out right when
  the run happened to stand on the last line. The host now starts from the last place of the source that names the
  value (a name in a literal or a comment is no use), as the cursor would stand on it in the editor; the run's own line
  is a fallback for a name the source does not contain.
- **A slice that agrees with nothing is no longer silent.** The chosen value's chip now says how many places the
  analysis found and how many stops of the record stood on them (`LS_RESULT-AMOUNT · 29 places · 14 of 175 stops on
  them`), and when the two never meet the red line names samples of both sides. A slice that came back empty was also
  kept for as long as the value was chosen - only a failed request was forgotten - so one bad answer outlived every
  later run. The analysis of a value is read once, as the value is chosen, and kept for the runs after it: a run asks
  again only when the answer it holds is empty (a first one may have come at a bad moment), never for one the user
  already waited for.
- **The analysis starts from the object's own frame.** Following a value while the run stood inside a called method
  passed that method's line to the analysis of the program ("read 96 sources, 2 nodes in the slice"). It now uses the
  program's own frame on the stack - the statement after the call it is on, when the run is inside one - and says
  so when the program is not on the stack at all.
- **A class pulled again no longer leaves the debugger on its old method lines.** The method starts of a class were
  read once and kept for as long as the extension ran, so after a class was changed in SAP (its methods moved) the
  slice's lines were converted with the old starts and matched nothing: no statement was green. A record and an
  analysis now read the class structure afresh.
- **The slice and the record now count a class's lines the same way.** ACE counts the lines of a method inside its
  own include (`METHOD` is line 1), the debugger in the class's main source. So the slice's `rs_result = ls_context.`
  (line 14 for ACE, 28 for the debugger) was marked on line 14 of the debugger - `ENDMETHOD` of `modifier_for` - while
  the statements that really change `cs_context-amount` were not marked at all. The points are moved to the debugger's
  lines from ADT's class structure (and the same lines place Points' breakpoints). Full marks the slice green and BSE
  shows only it; the statements are named as the analysis names them, which the statement map cannot do for two
  statements on one line.
- **The record's diagram draws the branch the run went through.** The debugger stops on statements, never on a
  `WHEN` or an `ELSE`, so the branch a statement ran in was missing and the statement hung straight under the `CASE`.
  The blocks a statement stands in are now made from the statement map - `CASE`, the `WHEN` it went through, the
  statement - and a branch no statement ran in is not drawn.
- **A line of several statements shows the one that does something.** Legacy code often writes `METHOD create.
  ro_strategy = NEW zcl_price_road( ). ENDMETHOD.` on one line, and the debugger names only the line. When the record
  cannot say which statement the run is on, the diagram showed the whole line as one node; it now shows the first
  statement that is not a `METHOD`/`FORM` header or an `END…` closing, and the statement the run did name is shown as before.
- **Following a value asks for its slice at once.** The slice was fetched only when BSE or Points was first pressed, so
  Full - which marks the slice - showed nothing green after Follow. It is fetched when the value is chosen.
- **A statement that only closes a block is not a step of Visual Debug's diagram.** `ENDMETHOD`, `ENDSELECT`, `ENDIF`
  and the like were drawn as steps - the debugger does stop on them - though no diagram of a value or of calls
  ever drew one. They are left out, by the keyword the statement map names for the line.
- **The source links of Visual Debug's diagram move the editor.** The `</>` button of a node showed the line in the
  panel's own source pane, which the docked panel does not have, so it did nothing. Docked, it now moves the editor to
  the statement, as a replayed stop does.
- **A literal or a comment has no history, and the analysis says so.** **Analyze Variable Value Origin** on a word
  inside `'Returned result:'` used to analyse `RETURNED` as if it were a variable and draw an empty "unresolved"
  result. With the cursor in a text literal or a comment it now refuses with that sentence.
- **Visual Debug's Points and BSE use the slice the Value origin view draws.** Following
  `LS_RESULT-AMOUNT` answered "no place that changes it" while the editor's analysis drew the whole chain through
  `RUN`, `calculate_base` and the modifiers: the debugger took its places from a separate list of ACE flow rows that
  the slice had to "reach", the editor from the slice's own statements. Both now read the statements of the slice.
  The analysis was also started one statement too early: Visual Debug passed column 0 of the stopped line, which
  for an indented `WRITE` lies before the statement and anchors on the one above it, so the slice had two nodes
  ("read 96 sources, 2 nodes in the slice"). It now starts at the variable's place in the line, as the cursor does.
  An empty answer still says what was read (sources, nodes, flow rows).
- **Visual Debug shows the average speed of a run:** `36 steps (0 predicted) · depth 4 · 25.6 s ·
  1.4 steps/s on average`.
- **Copy in the step log works in the docked panel.** The button had a handler only in the Tools window,
  which no longer has Visual Debug; the panel answered it with "no command copy".

## 2026-10-03 — VS Code 0.7.12: one flow view, one record, one place for each control

- **BSE in the record is the analysis’s slice, and each place watches its own names.** Marking
  only the stops where the chosen value changed found almost nothing, and for a good reason: a
  value crosses into a called routine under another name - `lv_scenario` becomes
  `IV_SCENARIO`, then a field of a structure - and no reading of recorded values can see that.
  The analysis can, and that is what it is for. The slice it returns now marks the flow, and at
  each of its places the run reads the names that place is about: what the statement changes
  and what it is made of.

- **Breakpoints from the analysis: stop where the value can change.** Choose a value in
  Variables and press **Points**: the analysis that answers *where did this come from* is asked
  once, before the run, and every place it names - across the called classes, not only the
  program - gets a breakpoint. The run then stops where something can happen to that value
  instead of stepping through everything, and each stop reads it. Nothing is asked of the
  system while the run goes. Places SAP will not take a point at are named rather than dropped
  quietly, and a stop where the value did not change is kept and marked - a slice that names
  many such places is a slice worth looking at.

- **A value is chosen in Variables, and BSE is the record narrowed to it.** Clicking a
  variable - a component of a structure as readily as a name, since the row already knows
  which - marks it as the value being followed. **BSE** then shows the routines the record
  says it changed in and the calls that led there; **Full** shows the whole record. It is
  rebuilt in the window from what the run already read: no new run, and nothing asked of the
  system. What the record cannot answer it says instead of drawing: values are kept where a
  routine starts and ends, so the answer is a routine rather than a statement, and a record
  made without values, or one that keeps a structure without its fields, has nothing to narrow
  by and says so.

- **The hidden frames are named, and only mentioned when there are any.** The stack left out
  what is under the object - whatever started it - and said so in a row of the table reading
  *caller frames hidden (test frame, screen)*, which was a guess and often simply untrue: a
  report started from SE38 has no test frame. It is a button in the Stack heading now, naming
  the frames it leaves out, and it appears only when something was left out.

- **A run is recorded unless you say otherwise.** The record control starts at **Rec steps**:
  Continue is a run of F5 steps and every stop is kept, which is what the window is for. **No
  record** hands Continue back to SAP, and **Steps & values** adds the values at each routine.

- **The player moves the editor.** Docked in VS Code the debug panel has no source pane of
  its own - the editor is the source, by design - so walking the record with the slider drew
  the stop into a pane nobody can see and the code on the left stood still. A replayed stop
  now opens where a live one does: the same tab, the same group, the line revealed.

- **One request at a time, and the player moves the source again.** The host answers every
  request with the same kind of message, so the only thing telling one reply from another is
  its turn in the queue - which holds while a single request is in the air and breaks the
  moment two are. A source read and a script asked for as an asset came back the wrong way
  round: the source read was handed a file of JavaScript to parse as JSON, said so, and the
  slider stopped moving the source while the diagram lost its view. Requests now go one at a
  time and the rest wait their turn.

- **A reopened SAP tab reads the system again.** The text of a source tab was remembered with
  the tab, and after a window reload that remembered copy was shown - which could be older than
  what is active in SAP, and whose line numbers are then not the ones breakpoints and the
  debugger use. A tab restored from a previous window now reads its object from SAP the first
  time it is opened. If the system cannot be read, the copy is kept and a message says so.

- **A breakpoint SAP refuses says what is on that line.** `Cannot create a breakpoint at this
  position` is SAP’s answer when the line carries no statement - usually because the editor
  shows something the system has not activated, so the lines no longer agree. The message now
  quotes line N of the active version, which makes the mismatch plain.

- **The Marketplace page opens with the picture again.** Every release had added a paragraph
  about its newest change to the top of it, and a *Testing Value Origin (0.7.x)* section with
  install steps for a test build - release notes, which is what this file is for. They are gone:
  the page opens with what VERTEX is, the architecture picture, and the table of tools under it.
  What was durable in them - what FLOW and Formula are, Depth, Tree and Diagram, and what the
  analysis does not claim - is now a **Value Origin** section among the other tools.
  The repository page had the same pile on it and is cleaned the same way: it opens with
  Install and the picture, and what Value Origin is has a section of its own.

- **The Marketplace line says what the extension is for.** It used to read as a list of
  internal names - *chat and code reviewer with Save & Activate, Versions/Reviewer, Data/Code
  Explorers + MCP server* - leading with a secondary feature and spending its space on what
  every ADT client already does. It now names what is here and nowhere else, in that order:
  value origin without running the program (BSE), debug recording with replay, code review,
  explorers, UML and metrics, and the object and function context it gives an AI client over
  MCP.

- **The window says where it is in the reader’s words.** A stop was named by the include SAP
  reports - `ZCL_MOD_CUSTOMS===============CM001:13` - and now by what a reader calls it,
  `ZCL_MOD_CUSTOMS=>APPLY:13`; a form or a program is named as itself. The run statistics lost
  the window’s own share of a step, which was the remainder of a subtraction and told nobody
  anything. A click on a source link in the flow opens that line in the window. The diagram
  pane fills the section, so **Fit** has a height to fit into, and full screen covers the
  window instead of being drawn under it.

- **Three things the flow tree was missing.** An inline declaration is written as the name it
  declares - `lo_log = NEW zcl_calc_log( )` rather than `DATA(lo_log) = …` - because what the
  statement does is the assignment and the source keeps the rest. A routine reached a second
  time is named where it was reached and marked, not opened again: its body stands once, where
  it first ran. And **Fit**, the zoom, the full screen and dragging the diagram work in the
  debug window as they do in the analysis - they were the analysis page’s own script, and are
  now part of the view, like everything else that draws a flow.

- **A line holding several statements is several nodes.** `METHOD create. ro_strategy = NEW
  zcl_price_road( ). ENDMETHOD.` was one node carrying the whole line, because the record kept
  only the line. SAP gives a debugger the line and nothing finer, but the window knows more
  while it steps - the statement map lists what is on the line and the run tracks which one it
  stands on - and the record now keeps that too. Each statement is its own node with its own
  text, cut on the periods that end a statement and not on those inside a literal. Where there
  is no map, or the stop was reached by a breakpoint rather than by stepping, the line is one
  node as before.

- **Every reading of a record is drawn by the one flow view.** Classes, Methods and
  Statements all hand their graph to the script Value Origin draws with, so each of them now
  has a tree beside its diagram, Top-down / Left-right, Collapse all / Expand all, Depth, the
  magnifier and the zoom. The window has no drawing of its own left: what it owns is the
  record and the three ways of folding it - by class, by routine, by statement. Where the
  program stands is marked by the view itself, in its tree and on its diagram, so the player
  keeps its place through all three.

- **The debug window draws its record with the analysis's own flow.** Choosing *Statements*
  in the player now hands the recorded graph to the same script Value Origin draws with, and
  what appears is that view: the tree beside the diagram, Tree / Diagram, Top-down /
  Left-right, Collapse all / Expand all, Depth, the magnifier and the zoom. The window shows
  none of its own controls there, because they would be a second control for the same state.
  The difference between the two pictures is now the data alone: one is what ACE derived, the
  other what the program did.

- **The recorded flow has one top, and nests by block and by call.** It had hung every class
  off the root and every routine off its class, so the picture fanned out of one point and every
  call crossed it. The top is now the routine the run started in - one node, not a program node
  repeating its name. Under it, a statement stands in the nearest block it ran inside - IF,
  CASE, LOOP, DO, WHILE, TRY and their branches - and statements of one block are siblings in
  the order they first ran. A call is the one other way down: the statement that called leads to
  the routine it entered, which carries the deeper stack. A routine is one node and keeps its
  class with it, because a class is not a level of the stack and a method without its class
  names nothing.

- **The record is one control with three positions, and Visual means drawing again.** Reading
  the values at a stop is its expensive half - the step itself is a line and a stack - and a run
  is often recorded for its shape alone. So the record is a single choice: **No record**, **Rec
  steps**, or **Steps & values**, where the third also reads the parameters and locals where
  each routine starts and ends. **Visual** is gone: a run always shows where the program is -
  there was never a reason to watch a window that stays still - and that toggle had been
  arguing with the record over one action. Recording is now the whole of the choice: with it
  off, Continue is SAP's own; with it on, Continue is a run of F5 steps, drawn as it goes, and
  the record keeps the steps alone or the steps with their values.

- **One control per section, and the diagram draws again.** A section was both shown or
  hidden by its button and folded by its heading - two controls for one state, which can only
  disagree; the heading no longer folds. And the Value Origin diagram had stopped drawing at
  all: moving the script out of the page left two strings escaped for a template that is no
  longer there, so Mermaid was handed `flowchart LR
bseroot[...]` on one line and a zoom
  pattern that matched nothing.

- **The flow is drawn by one script.** The tree, the diagram and the controls over both -
  Full / BSE, Collapse all / Expand all, Depth - were written into the Value Origin page as it
  was generated, so a second view that draws a flow would have been a second copy of them.
  They are one file now, served to the page like the diagram library, and what the page used to
  write into the script - the title, the BSE caption, the depth maxima - travels in the graph
  instead. A host with no address to serve files from carries the same file inline, so there is
  one source either way. The view itself comes with it: the Tree / Diagram toggle, the panes,
  the diagram toolbar with Top-down / Left-right, the magnifier, zoom and Fit are built by that
  script, so a window that draws a flow gives it a container and a graph and gets the same view.
  The analysis still owns what goes inside its panes and hands them over as templates. Nothing
  about the page changes for the reader; what changes is that the debug window can draw its
  recording with the same code.
  Its styling travels with it as well - the panes, the diagram, and the tree down to the
  indent of a branch and the look of a source link - so a window that draws a flow needs
  nothing of the analysis page but the data.

- **The recorded run draws as statements, the way Value Origin draws a flow.** Beside
  *Classes* and *Methods* the player has **Statements**: the program at the root, a class under
  it, a routine under the class, and the statements the run stood on nested in their own blocks
  - an edge is containment and carries the line, a call is an edge from the statement that
  called to the routine it entered. The two pictures are built the same way, so they read the
  same. A statement is one node however many times the run reached it: a loop is one branch
  with its count, a routine called twice is one node with two edges into it. The record itself
  is untouched - the player walks every stop and the mark follows it - and a click on a node
  opens that statement in the source.

- **Collapse all / Expand all and Depth in the player.** The Statements drawing is governed
  the way Value Origin governs its flow: one number decides how deep it is drawn - the program
  is 0, a class 1, a routine 2, and a statement one below whatever block holds it - and
  **Collapse all** / **Expand all** are its two ends, so the three controls cannot disagree.
  The maximum is the deepest statement the record actually holds. The toggle is the shared
  segment control, taken from the one stylesheet every VERTEX view uses rather than drawn
  again in this window.

- **The diagram zooms by a slider.** The player had a minus, a percentage and a plus; the
  diagram elsewhere in VERTEX has a slider, which says where you are and gets you anywhere in
  one move. The player has that now, and Fit and Ctrl+wheel move the slider with it.

- **The record is navigated above the whole window.** The player - first, back, the stop
  slider, forward, last, Play and its speed - sat inside the diagram bar, although it moves the
  stack, the variables and the source as much as the drawing. It is a bar of its own now, above
  the sections, shown as soon as there is a record and whether or not a diagram is open. The
  diagram bar keeps what belongs to the drawing: the reading, Collapse all / Expand all, Depth
  and the zoom.

- **The toolbar reads as three groups.** What to do with the program - Run in SAP, the name,
  Exit program, Detach - then how to step - Single Step, Execute, Return, Continue - then how a
  run behaves: Z only, Flow, Visual, Rec, Predict. A thin rule separates them. What the run is
  doing and what it just did moved out of the buttons into a line of its own under the toolbar,
  where it does not have to be read to use anything.

- **Predict is off by default.** A run that works the next line out from the statement map is
  faster and can be wrong; a run that asks SAP is neither. The fast reading is now the one that
  has to be switched on.

- **Predict, and a run that can be asked to stop guessing.** Continue made of F5 steps takes
  the next line from the statement map where the text alone decides it and passes a loop in one
  go, without asking SAP where the program is - that is what makes it fast, and what makes such
  a stop something the window worked out rather than read. The new **Predict** toggle, off by
  default, is that choice: switched off, SAP is asked after every step and loops are stepped
  through. It is the only control over how a run steps - **Rec** says Continue steps and the
  stops are kept, **Visual** says whether the run draws as it goes.

- **A prediction is only made where the line can prove it.** Two statements on one line - a
  chained `WRITE`, two statements side by side - gave the run nothing to check itself against,
  and it walked blind: five of the last six moves of a run that ended without stopping at a
  breakpoint were predictions within one line. The map is no longer used there. Nor is it used
  across the end of a method or form, where the frame changes and an invented frame is exactly
  what cannot be checked - that costs one stack read per call returned, not per statement. The
  statistics name both: lines with more than one statement, and unit ends.

- **The breakpoints reach the program that is stopped.** SAP keeps two sets: the "external"
  one that catches a run, and the one belonging to the program being debugged. Only the first
  was ever filled at the start, so until a breakpoint was changed or a loop passed, a Continue
  given to SAP ran past the points on screen. They are now sent to the stopped program the
  moment the debugger attaches, as ADT does. A point SAP refuses to place is named - in the
  header above the source and to the assistant - instead of leaving a breakpoint on screen that
  nothing stops at.

- **A Visual, Rec or Flow run stops at a breakpoint it steps onto.** Those runs are F8 made
  of F5 steps, and whether to stop was decided by what SAP said about the stop: SAP names a
  breakpoint when it stops the program at one, and says nothing when a step simply lands on
  that line. So a run stepping through a called class walked straight over a breakpoint waiting
  in the program that called it, and ended when the program did. The window has the list of
  breakpoints in front of it - it already refuses to predict a line that carries one - and now
  ends the run there as well. A deactivated point and a log point do not stop it, as they do
  not stop SAP.

- **A Visual, Rec or Flow run says when the program dumped.** Those runs step on their
  own and take no events from the debugger while they step, so a short dump ended them with
  nothing said - and with Rec on, the error that reached the header was the window's own, not
  SAP's. The answer to the step that killed the run already carries the dump the debugger read
  from ST22; the run now reports it there, and the Dump section opens as it does after F5.
  **Whole dump** opens the dump itself over the window from there, as it does for any other
  ending - the same section, the same overlay, nothing of its own.

- **A click on a dump opens that dump.** The Dump section lists every dump of the ending, but
  only **Whole dump** opened one, and always the first: with more than one, the rest could not
  be read at all. A row now opens its own dump in the same overlay, and the link to the source
  where the program died keeps its own click. **Check ST22** also says what it found: when the
  dump below is the one already reported, it says so instead of "no new short dump", which read
  as if there were none.

- **The stop is followed where the debugging was started.** Every stop opened the stopped
  source as a VS Code tab, whoever had stepped - so driving the debugger from a VERTEX window,
  which shows the source in its own pane, pulled an editor open over it at every step. The
  debugger now knows which surface is driving it: from a VERTEX window the stop is followed
  there and no editor is opened; from the editor - F5-F8, the docked Debug panel, the
  assistant - the editor follows a step into a method exactly as before.

- **A run leaves one tab behind, not one per class.** Following the stop opened every
  stopped source as a tab of its own, so an F8 run through a dozen classes left a dozen tabs
  to close. The stop is where the program is, not something the reader opened: it goes in the
  preview tab and the next stop takes its place. A source opened by hand keeps its own tab.

- **A name typed with nothing said about it opens an editor tab.** Asking the assistant for
  `ZVERTEX_DEBUG_LAB` inside a VERTEX window answered by turning that window into View source,
  although the rule the model is given says the opposite: source opens in an ordinary editor
  tab, and the reader opens it in VERTEX when that is what they want. The direct answer - the
  one given without a model, for a bare object name - now follows the same rule.

- **Value Origin folds as a whole.** A **Collapse all** / **Expand all** toggle sits beside the
  Type selector and covers every Type — FLOW, Code, Data and Formula — in both the tree and the
  diagram. Collapsed is the starting state, and switching Type applies the current choice to the
  Type switched to.

- **The source link is a link again.** In Value Origin the `</>` button was drawn as a
  full-width framed box under its statement instead of standing at the end of it: the page's
  general button rule outranked the one meant for it. It is inline again, in every Type.

- **FLOW nests WHEN, ELSE and ELSEIF.** A branch of an open `CASE` or `IF` stood beside the
  statements it guards rather than above them, so `WHEN 'ZCL_MOD_FUEL'.` and the assignment it
  selects were siblings under the `CASE`. A branch now closes the previous one and owns what
  follows it, as Logic already drew it, and `ENDCASE` / `ENDIF` close both levels. Tree and
  diagram share the edges, so both change together.

- **Selecting a variable with the mouse stays where it was put.** Dragging across a name in a
  SAP source tab jumped away the moment the last character was covered: VS Code reports no click
  count, so any mouse selection that exactly matched one identifier was taken for a double-click
  and opened its definition. A double-click is now recognised by what precedes it — an empty
  selection standing inside the word — so a drag, which grows through partial selections and
  begins outside the word, selects and nothing else. Double-click navigation is unchanged.

- **The Depth control opens the tree.** It used to be only an upper bound on top of whatever
  was expanded, so with **Collapse all** active every value from 1 to *all* looked the same.
  Depth is now the gate: it decides how far the tree is opened, and Collapse all and Expand all
  are its two ends — depth 1 and the maximum. One number governs what is shown, in the tree and
  in the diagram, so the three controls can no longer disagree.

- **The toolbar reads in the order the questions are asked.** Type, then *Tree* / *Diagram*,
  then what is shown: *Full* / *BSE*, Collapse all / Expand all and Depth. The view toggle stood
  at the far end, after every control it does not govern.

- **Two Types: FLOW and Formula.** Data drew the same tree as Code, from the same nodes,
  through the same function. Code drew what FLOW's BSE scope already draws — the findings and
  the path to them — only laid out along the call stack instead of along the code. Both are
  gone. What is left answers two different questions: FLOW, what the program does and where the
  value is touched; Formula, how the value was computed. The Type is a two-position toggle now,
  and it starts on FLOW.

- **FLOW shows what a call passes.** An edge between two procedures said when a call happened
  and not what crossed it, and the bindings lived only in Code. The bindings ACE resolved at a
  call site are now a node on that call's edge — `lv_scenario → IV_SCENARIO` — so the value stays
  visible where it changes its name. Nothing Code showed is lost with it.

- **BSE scope is what BSE found and the path that led to it.** That was always the rule, and
  it is the whole rule again. Two extra rules tried on the way — keeping the alternatives beside
  a kept control statement, and keeping a branch that holds a finding whole — kept statements
  that are neither a finding nor on the path to one, and are gone. A `WHEN` appears when a
  finding sits under it, and an alternative that leads nowhere does not appear.

- **FLOW names the event, not GLOBAL.** A program's statements outside any form or method sat
  under a level called `GLOBAL`, which is the analyser's word, not ABAP's. They belong to the
  event that opened them, and to `START-OF-SELECTION` when none did, because that is where ABAP
  runs them. The level now carries that name, and the event statement itself is no longer drawn
  as a step inside the level it names.

- **FLOW carries what runs.** Full FLOW was built from every local statement, so the program
  header, `TYPE-POOL`, the `TYPES` block, `PARAMETERS` and the other declarations stood in the
  flow as if they were steps. A declaration states what exists before anything runs and is now
  left out — with one deliberate exception: an inline `DATA(x) = …` declares, but it is an
  assignment and it runs, so it stays.

- **The Depth control means what the Type shows.** FLOW, Code and Data nest by calls, so there
  it bounds the call stack. Formula nests by data — `a = b + c`, then the definitions of `b` and
  `c` — and between two of its levels there may be no call at all or three, so there it bounds
  the derivation: the number of steps from the value that was asked about. The label says which
  one it is, **Depth: calls** or **Depth: derivation**, and the slider is reset to its maximum,
  which is no limit, whenever the Type changes.

- **A stack-depth control for every Type.** The breakpoint pair bounds the entry program's own
  lines, which reaches almost nothing in a slice that runs through called classes. What bounds
  those is the call stack, and the flow already knows it: the resolved calls say which procedure
  reaches which, so a procedure's depth is how many calls away from the entry program it stands.
  Every node of every Type now carries that number, and a **Depth** slider beside Collapse all
  bounds the tree and the diagram together. It starts at the deepest, which is no limit at all,
  so nothing disappears unless it is asked to.

- **Every Type is bounded by the breakpoint pair.** Code, Data and FLOW were limited by the two
  enabled breakpoints that bracket the cursor; Formula knew nothing about them and drew the whole
  backward slice. It now honours the same bound, and the same way: the pair limits the entry
  program alone, while a called method keeps its whole frame, because its lines are not in the
  editor's coordinate system.

- **Formula has one top.** The derivation started at every definition of the selected value at
  once, so ten overwrites of `cs_context-amount` read as ten unrelated formulas side by side.
  The selected value itself is now the single top node, open, and its definitions are its
  branches — in the tree and in the diagram alike.

- **Formula is the derivation again.** Three things pulled it away from `a = b + c` with `b`
  and `c` as its two branches. The diagram lifted every modifier implementation out of its
  parent into a *Runtime pipeline* cluster ordered by the configured step, which is a grouping
  by configuration and not by what feeds what — that cluster is gone, and with it the one box
  that ignored the VS Code theme. A node was labelled with its whole statement, so a `SELECT`
  with a long projection was a single leaf half a screen wide; a `SELECT` now reads as its
  target, at most three fields and its table, while an assignment keeps its own text. And a
  value already expanded anywhere in the tree was never expanded again, so the second branch
  reading the same variable ended without its inputs; the guard is now the path walked to that
  node, so each branch carries its own derivation and cycles are still cut.

## 2026-09-30 — VS Code 0.7.9: a run that dumps says so

- **A short dump is no longer silence.** A step that ends the run threw the same way
  whether the program finished or died of a runtime error, and nothing said which — F5
  into a class whose load fails ended the session with no explanation, and a program that
  died before it ever reached a breakpoint left the debugger listening for a stop that
  would never come. The debugger now reads SAP's dump feed. Every dump already in ST22
  when the run starts is remembered, so only what appears afterwards, and only under this
  user, is reported.
  - On a step that kills the run, the answer to that very step carries `dumped` with the
    runtime error and its text: the question is asked once, immediately, and a program
    that merely finished does not wait for an answer that is not coming.
  - While `debug_wait` waits, the feed is read every ten seconds — that is what catches a
    run that dumped before reaching any breakpoint.
  - A feed that cannot be read is reported as a problem of its own, never as "no dumps".
- **A program let go is asked after, not watched.** Detach continues the program and stops
  listening, so no stop and no step is ever coming and nothing could report how it ended - a
  run that dumped after Detach was invisible. Detach now takes one look at ST22 a moment
  after it lets go, without making the reader wait for it, and **Check ST22** in the Dump
  section asks at any time afterwards. The chat has the same question as `debug_dumps`. No
  timer runs in the background: after Detach the program is not ours to watch, and the
  question is the reader's to ask.
- **Visual Debug has a Dump section.** Beside Stack, Breakpoints and Variables, and shown by
  itself the moment a run dies of one: the runtime error, what SAP said about it, and
  **Open ST22**, where that dump is the first entry. A short dump is not a notice that
  scrolls away. The header line still says the run did not finish and points at the section.
- **The dump says where, and the place opens.** The Dump section names the include and the
  line the program died on, and clicking it opens that source there - the same click a stack
  frame takes. The dump feed does not carry a place, so it is read from ST22's own table
  `SNAP`, whose `FLIST` gives the runtime error, the program, the include and the line as
  tagged records rather than as markup to be scraped. This is the one part of the debugger
  that wants the ABAP backend: without it the dump is still reported, and says in the section
  why it has no line to open.
- **The standard editor follows a step into a method.** Stepping into a method whose source
  was not already open left the VS Code editor where it was, while VERTEX's own source pane
  moved. The standard editor is the one that survives a window reload, so that is where the
  debugger navigates now: the class is opened whole, as a click on a method already opens it,
  and the line is found inside it - the generated CM include a method frame names is not an
  object any editor tab can hold. Only the frame the program actually stands in is opened, so
  a stop deep in a callee still does not open every class below it; it stays in the editor
  group the ABAP sources already live in; and **Alt+Left** comes back from it, because being
  taken into a callee is a navigation like any other.
- **A section folds by its heading again.** Clicking *Stack*, *Breakpoints*, *Variables*,
  *Dump* or *Log* shuts it to its title bar and gives its height to the others; clicking
  again opens it. A click on a control in that heading - *Clear all*, the variable filter,
  *Open ST22* - still belongs to the control.

## 2026-09-29 — VS Code 0.7.9: the diagrams read as one

The same 0.7.9 build as below, carried further. Eclipse was not rebuilt; the shared
diagram pages change for both hosts once it is.

- **A method opens inside the Calls diagram.** Clicking a method block in the Calls
  diagram draws that method's Logic diagram in the same canvas, joined to the block it
  came from, so a call and what it does are read as one picture instead of two views.
  The open block is marked in the theme's focus colour, and the layout follows the
  *Top-down* / *Left-right* choice like the rest of the diagram.
- **The magnifier is a choice, not a guess.** The diagram toolbar has a *Lens off* /
  *Lens on* toggle, and it serves UML, Logic and every block opened inside Calls.
  Shift and the wheel set its strength. The old rule that turned the lens on by
  measuring the text on screen is gone: it flickered as the diagram was zoomed, and
  whether the text is too small to read is the reader's call.
- **A statement with nothing left to show is left out of the Logic diagram.** A
  comment, or a line that is only the characters a label cannot hold, used to be
  emitted as an empty box — and one empty box is a mermaid syntax error that fails the
  whole diagram, not just its own node. Affected the operations drawn after `METHOD`
  on the same row, the body of an opened loop, and the statements between two branches.
- **Operations that ACE found after `METHOD` on the same row get their own nodes**,
  rather than being swallowed by the grammar line they share.
- **Value Origin takes a type.** *FLOW*, *Code*, *Data* and *Formula*: Formula shows
  the derivation of a value as expanding input formulas, with the tree and the diagram
  showing the same expanded branches, and groups modifier implementations as the
  runtime pipeline choices they are. FLOW can be narrowed from *Full* to *BSE*.
- **One toggle style everywhere.** Independent on/off controls are `vertex-toggle`,
  mutually exclusive choices are `vertex-segment-toggle`; both live in
  `vertex-controls.css` and are copied into the extension at packaging.

## 2026-09-28 — VS Code 0.7.9

- Value Origin diagrams put a method's operations as siblings beneath its call node;
  stack depth is shown without enclosing frames.
- Value Origin execution flow retains resolved method identities and statement
  identities when entering callees. Mermaid source navigation handles execution-flow
  nodes. A regression checks nested RUN/base-price steps and parity between text and
  diagram.
- Fixed declaration-only ACE includes suppressing full class loading. The regression
  covers factory dispatch and five modifier implementations.

## 2026-09-27 — VS Code 0.7.9 test build (not published)

- Value Origin now consumes the ACE index (`flow?mode=origin`) and automatically
  loads referenced objects in the originating SAP system. The ABAP backend class
  `ZCL_VX_ADT_RES_FLOW` must be updated together with the VSIX.
- Backward dependencies follow component copies, NEW/factory returns and CHANGING;
  the view exposes a collapsible call stack, clickable calculation trees and a copyable log.
- ACE now returns class-to-interface relations and reference types, so an interface call in a
  generated CM include resolves to its concrete implementation instead of an unresolved declaration.
- F12/double-click no longer routes an interface invocation to its `METHODS` declaration.
- ACE include ownership now loads a complete foreign class pool when its CU was encountered in the caller snapshot.
- Ordinary context navigation keeps the active editor group even from a dirty source tab.
- Value Origin source links reuse the standard VS Code ABAP editor (Ctrl+Click opens beside).
  The test VSIX contributes ABAP breakpoint support, so a click in that editor's
  leftmost gutter adds or removes a native point, synchronized to the shared SAP
  debugger session.
- A VERTEX source tab now offers **Open Visual Debug**, which reveals the right-hand
  debugger panel for that object without duplicating its source and highlights the
  actual stopped line. F5/F6/F7/F8 in that tab step the same SAP session.
- Branch alternatives, unresolved calls and database-dependent loop order are
  explicit. This is static dependency analysis, not a solved execution trace.
- Package View source is the default; report parts (`REPS`) route to `PROG`.
- The backend activation/live SAP test remains pending; the available local SAP
  connection was unreachable during development. Eclipse was not rebuilt.

## 2026-09-26 — VERTEX 0.7.7 (VS Code): the chat runs the tests and ATC

- **The chat runs ABAP Unit**: *run the tests for ZCL_FOO*, *do the tests of this class pass*.
  The tool takes the object by name and type, so no tab has to be open, and answers with the
  test classes, how many methods passed, how many failed and each failure's message. The tree
  appears in the Test Explorer as it does for Ctrl+Shift+F10, and the run is refused while that
  object's tab holds unsaved edits, because SAP runs the active source.
- **The chat runs ATC**: *run ATC on ZCL_FOO*, *check the code quality*. The answer carries the
  system's check variant and the findings with their priority, check and message, the first 50 of
  them when there are more; all of them go to the Problems view as Ctrl+Shift+F2 puts them. A
  function module is checked through its function group, as in the editor.
- Where-used and the keyword documentation did **not** become tools. SAP answers both for a
  position in the source, not for a name, and finding a name's position would mean reading the
  ABAP as text. Asked for either, the chat says which key does it in the open tab: Shift+F12 and
  F1.
- **The ABAP backend is optional**, and every page that describes VERTEX now says so in its own
  feature table, which gained an **ABAP backend** column and lists what each tool does in full -
  ABAP Unit, ATC, where-used, the F1 documentation and the rest, with their keys. The
  documentation used to say the backend was needed, full stop. It is needed by the three
  explorers - Versions, Code Explorer, SelecTor - while the editor, the debugger and the
  assistant work over ADT alone. Visual Debug is in between: it runs without the backend, and
  ACE's statement map from it makes stepping cheaper and puts a stepped-over call's method on the
  chart. The second, duplicate table the repository's README had grown is gone.
- The list of what is not done yet moved out of the README into [Next.md](Next.md), which the
  README now links to. It had grown to a third of the page and is read by nobody installing the
  thing.
- The repository's README described the MCP side as the two transport tools alone. The debugger
  is served over MCP too - `/debug`, registered as `vertex-debug` for Claude Code and Codex, the
  nine `debug_*` tools, the same session Visual Debug draws - and was documented only on the
  Marketplace page. The README now names both servers.
- The Marketplace page never said **where** the systems are configured, only what to write. It now
  opens with a **First run**: install, pull `src/` with abapGit, add the systems through
  Ctrl+Shift+P → Preferences: Open User Settings (JSON), open the panel, open an object. The
  repository's README names that command too.
- The documentation caught up with 0.7.6, which shipped these four editor features while two
  pages that describe VERTEX did not say so: the Marketplace page listed the editor as "Hover,
  navigation, outline", and the update site's page still named 0.7.5 as the VS Code build.
- The Eclipse plugin is unchanged and stays at 0.7.3; it was not rebuilt, and its chat has
  neither tool.

## 2026-09-25 — VERTEX 0.7.6 (VS Code): ABAP Unit, ATC, where-used, documentation

- **Run ABAP Unit Tests** (Ctrl+Shift+F10, or the beaker in the editor title) runs the test
  classes of the class or program in the tab, as Eclipse does. VS Code's Test Explorer shows the
  object, its test classes and their methods with pass or fail and the time; a failure carries
  SAP's alert text and opens the line where it was raised. Risk level harmless, every duration.
  A tab with unsaved changes is refused, because SAP runs the active source. Run again from the
  Test Explorer as well.
- **Run ATC Check** (Ctrl+Shift+F2, the checklist in the editor title, or the button in View
  source) checks the class, program, function module or interface with the system's default ATC
  variant, as Eclipse does without a variant of its own. The findings go to VS Code's Problems
  view and are underlined in the tab: priority 1 an error, 2 a warning, 3 information, the check's
  title beside the message. A new run of the object replaces the last one. A finding in a source
  VERTEX cannot open as a tab is named in a warning. A tab with unsaved changes is refused.
  A function module is checked through its function group, since ATC checks repository objects
  and a module is not one; the findings are the whole group's.
- **Where-used** in a SAP tab through VS Code's references: Shift+F12 peeks the places that use the
  name under the cursor, Shift+Alt+F12 lists them. SAP searches the saved source, so a tab with
  unsaved changes is refused; each object found opens as a VERTEX tab at its line, and a place in a
  source VERTEX cannot open as a tab (a program include, say) is named in a warning.
- **ABAP Documentation** (F1 in a SAP tab, or the context menu) shows SAP's keyword documentation
  for the statement under the cursor in a panel beside the source, in the theme's colours. F1
  there no longer opens the command palette; Ctrl+Shift+P still does. Links inside the page do not
  navigate.
- Fixed: hovering a keyword (`REPORT`, `TYPES`...) showed "SAP could not describe this name".
- In View source, a click on the object's name above Parts shows the whole source again after a
  part was picked; Back returns to the part.
- The READMEs credit [abap-adt-api](https://github.com/marcellourbani/abap-adt-api) by Marcello
  Urbani (MIT), through which the VS Code extension talks to ADT.
- View source of a class or program has **Run Unit Tests** beside Open in the Editor, with the
  same result. The Eclipse sources carry the button hidden, since the plugin has no host call for
  it and was not built.

## 2026-09-25 — VERTEX 0.7.5 (VS Code): the flow chart and its player

- The flow chart runs top-down, the caller above its callees, and sits in the right column. The
  number on an arrow is how many times that call was made. In Methods each routine is its own
  block, class above and method below, coloured by its class, with no class frames, so the levels
  follow the stack depth. SAP standard is dashed blue, and a standard call stepped over is named
  down to its method (needs `src/` pulled).
- With Visual on, the chart follows the run: the block running now is filled green, dark green
  once called again. It moves without a redraw, and the chart is drawn again only when a block or
  an arrow appears. Every drawing fits the pane until the zoom is set by hand. In Flow the source
  line moves at every stop.
- A player for the recorded run: ⏮ ◀ ▶ ⏭, a slider, and ⏵ at 1-10 stops a second or max. The
  source line, the green block, the stack and the values move together, from the record alone,
  and ms per frame shows what the window takes.
- Rec, beside Visual, records every stop while it is on, from any source: manual steps, the
  assistant, breakpoints. Continue then steps as Visual does and draws nothing until
  the run ends, then the player replays it statement by statement. Flow and Rec read a routine's
  parameters and locals where it starts and ends.
- A click on a block moves the player to the next time the run entered that routine. A standard
  block shows its own source.
- Stack is a table as in SAP's debugger: depth number, event type, event, program, include, line.
  The caller's frames below the object (the SE37 or SE24 test frame, the screen) are hidden
  behind one line that shows them, and they stay off the flow chart. A function module is a
  block of its own name there, not its group's program.
- The Tools object field is narrower. A name with `*` or `+` lists the matching objects of the
  chosen type, through ADT's quick search; a plain name that is not found lists the names
  starting with it.
- A report written without any event, form or method (its code is the implicit
  START-OF-SELECTION) now has that one unit for Metrics and the Logic diagram, instead of "No code
  units" (needs `src/` pulled).
- A class's local includes that hold only SAP's generated comment are no longer listed in Parts
  or Diff (needs `src/` pulled).
- In a class, a section, a method or a local include picked in Parts is read from the include SAP
  keeps it in (CU/CO/CI, CMnnn, CCDEF...) and shown as it is, numbered from 1 (needs `src/`
  pulled).
- Diff's parts list, a package's drilled-in class included, looks like the Parts list of every
  other function: no Type / Name head row, methods in lower case.
- A package has View source: Parts lists its objects, and a program, class or function module
  picked there is shown with its source.
- Diff's parts column has the theme's editor background, not a panel shade of its own.
- View source drops the Parts column when the object has no parts, and folds it with a button when
  it has.
- A function module shows Parts only when it has local FORMs after its ENDFUNCTION; the list is
  that include's units, from ACE (needs `src/` pulled). The Eclipse sources carry the same change, but the
  plugin was not built.
- Terminate and Stop became Exit program and Detach. Detach lets the program go and stops
  listening but keeps the breakpoints for the next Run in SAP. Removing every breakpoint is Clear
  all, in the Breakpoints bar. A breakpoint can be deactivated and activated again without
  losing its condition and mode (Ctrl+click, its box, its checkbox, Deactivate all).
- Fitting the chart never enlarges it past its own size.
- In Stack, with the caller's frames hidden, depth counts from the object: its own frame is 1.
- Hovering a table or a structure in the source shows a small grid with column names, not lines of
  values joined by bars.
- The right column's sections (Stack, Breakpoints, Variables, Diagram, Log) are shown or hidden by
  switches at its top and resized by dragging the lines between them. Diagram and Log are separate
  sections, and the header's Diagram · Log button is gone.
- The chart takes its dark or light colours from the pane's real background, so dark themes work.

## 2026-09-24 — VERTEX 0.7.4 (VS Code): Visual Debug

- The VERTEX chat keeps its SAP tools whatever is on screen. A Tools window showing a diff, UML
  or metrics, or selected code, used to make it answer from the screen alone - without reading,
  changing or debugging, and with no sign of it; which window counted was the last one to report,
  not the one in view. What is on screen still comes with the question, and the model is told to
  answer from it when it is enough.
- Visual Debug (VS Code, pilot): a Tools function for programs, classes and function modules
  that shows the debugger on screen - the active source with breakpoints set or removed by a
  click, a condition and mode on right-click, the current line, the stack, every variable at once
  grouped as SAP groups them, with changed values marked and initial ones hidden on request, and
  tables in grids of their own. Steps with F5-F8, Run and Stop. It is the assistant's debugger,
  not a second one: breakpoints, stops and steps are shared both ways.
- In Visual Debug the mouse on a name in the source shows its value at a stop; `SY` shows only
  with SYST; parameters and locals are headed by their routine; an anonymous `\TYPE=%_...` type
  is shown as the source declares it.
- Visual Debug reads only what it needs: Globals, Locals and Params switch groups off, and a step over
  a plain statement reads again only the variables it names. Visual makes Continue (F8) a run of
  F5 steps that shows the current line as it goes, reads no variables, and measures the time per
  step; it ends when the program leaves the stack instead of stepping on into SAP's code.
  Terminate ends the stopped program and keeps the breakpoints.
- Visual run asks SAP for the stack only where it has to: from one plain statement to the next it
  takes the line from ACE's statement map - a new `statements` mode of the flow resource, which
  needs `src/` pulled. A misprediction is reported, not hidden.
- The Visual run also predicts a plain `PERFORM` and its `ENDFORM`, and asks SAP once where it stops.
- It predicts standalone calls of local methods too, and passes a loop in one F8 to the statement
  after it instead of stepping through it.
- Visual Debug keeps the last sources it drew instead of redrawing them at every change of
  include - a long run through large classes had slowed the whole machine. A global class's
  method include is predicted too. Run opens SE37 or SE24 for a function module or a class.
- Z only (on by default): a Visual run that steps from Z/Y code into SAP's own returns at once
  with F7, and goes on in the customer code.
- Flow: Continue from call to call, recording the program's real flow, and a diagram of it by class or
  by method. A call whose code the map places outside Z/Y is stepped over.
- A log of every step of a run, filtered and copied as text, and a line saying what each step
  decided. The run-to points of Flow and of a passed loop now reach the program being debugged -
  before, they went to the breakpoints of the next run and were never hit.
- Requests to SAP keep their connection open: before, each one opened a new connection and TLS
  handshake.

## 2026-09-24 — VERTEX 0.7.3: an assistant at the debugger

- An assistant debugs ABAP by itself: told the problem, it sets breakpoints, starts the program,
  reads what the program held where it stopped, decides where to look next, and ends with a
  verdict naming the line and the values that prove it.
- Breakpoints on a program, include or class line, with a condition SAP evaluates - written like
  an ABAP `IF`, with `LINES( )`, `STRLEN( )` and the rest - so the program stops only when it
  holds.
- Mode *log* makes a breakpoint a watchpoint: it records what changed and lets the program run
  on, without a turn of the assistant.
- A stop returns the stack, five source lines, the variables changed since the last stop and the
  first rows of a changed table; `debug_read` reads a field, a structure or a range of rows.
- Runs start in WebGUI (`debug_run`). SAP never applies ADT breakpoints to a session opened
  through SAP Logon, so a run from the standalone SAP GUI is not caught - by VERTEX or Eclipse.
- Another debugger listening for the same user (Eclipse, ABAP FS) is reported, not taken over
  unless the user agrees.
- Nothing is changed: no variable, no jump, no source. `debug_stop`, or closing the window,
  removes every breakpoint and the listener.
- The VERTEX chat has the debugger with no setup, and waits up to ten minutes for an answer that
  uses SAP tools. Claude Code and Codex connect to it as `vertex-debug`: **VERTEX: Copy the MCP
  address** has a debugger entry for each.
- The debugger works on the active system and follows a switch; a switch while breakpoints or a
  stopped program are still on the old system is refused until `debug_stop`. Before, it kept the
  system of its first call, and WebGUI opened on QAS after the user had switched to E19.
- A change the chat makes goes into the object's tab, unsaved, as if typed there; it is saved
  like any edit - Save & Activate or Review & Activate - or undone. No separate draft and review
  open any more, and no Tools window or old source beside it. Refused while the tab holds edits
  SAP does not have. A new object still opens as a draft.
- The assistant keeps waiting while the user logs on to WebGUI, asks whether the program ran
  instead of giving up, and gives no verdict without a stop - a guess from reading the code is not
  passed off as a debugging result.
- A system in `vertex.systems` can name a `webgui` address. The debugger opens WebGUI there when a
  system redirects its HTTP port to an HTTPS host name the computer cannot resolve.
- `Z_VX_DEBUGGER_TEST` in `src/`: a one-screen invoice that prints the wrong total, with a bug no
  single line shows - something to try the debugger on. Pull `src/` to get it.
- Eclipse 0.7.3, the first Eclipse build since 0.7.0: it brings the Tools window changes of 0.7.1
  to Eclipse - Diff with its own Parts and Versions column, a method opened by name, nothing picked
  without a named part, one-sentence answers to "open", the folded Parts strip - and the
  Assistant's rule that a fix changes no view. The debugger, the code editor and the Outline stay
  VS Code features.

## 2026-09-24 — VERTEX 0.7.2: names SAP knows, wherever they are declared

- Hover and Go to on a variable, parameter, attribute or type ask SAP through ADT's own
  element info and navigation - what F3 and the hover use in Eclipse - with the text of the tab,
  saved or not. The guessing from the text is gone, and with it the misses: `ix_error`,
  `result`. A name SAP cannot describe is said in the hover.
- Fixed: double-click on the method in `zcl_class=>method(` or `lo_ref->method(` did nothing -
  the `>` of the arrow was taken as part of the name. Angle brackets now count only around a
  field symbol, `<ls_row>`.
- A name declared in another object - `abap_bool` from the type pool, an interface constant, an
  attribute of another class - shows its declaration in the hover, and double-click or Go to
  opens it there: a class or a program as its VERTEX tab, any other kind read-only.
- The hover on a data element names its domain, type and length - `domain: VERSNO  NUMC 5`.
- Hover, double-click and Go to work inside a read-only view too, so navigation goes on from an
  interface or a type pool.
- Interfaces open as VERTEX tabs - read, edited, saved and activated like a program or a class,
  and found by the chat's SAP tools. Creating one is not offered.
- Fixed: the hover on a name at its own declaration - `BEGIN OF ty_diff_op` - said "SAP could
  not describe this name - Definition location found". It shows the declaration now.
- Double-click or Go to on the class in `NEW zcl_foo( ... )` opens its constructor, as Eclipse
  does; a class without its own constructor opens at its start.
- Outline for VERTEX tabs: a class as its sections and methods, each method leading to its
  implementation; a program as its events, forms, modules and local classes. The same list feeds
  Ctrl+Shift+O, the breadcrumbs and sticky scroll. It is read from the tab's text, saved or not.
- Double-click on `IF` or `CASE` goes straight to `ENDIF` / `ENDCASE`, and back. Ctrl+click or
  F12 still steps through `ELSEIF`, `ELSE` and `WHEN`.

## 2026-09-23 — VERTEX 0.7.1: Diff keeps its own parts

- Diff keeps AVE's column - Parts with the versions of the chosen part under them - instead of the
  Tools window's shared Parts list, which it hides. It still opens on the part chosen in the other
  functions and hands its own choice back to them.
- The Tools window reads the parts of an object whatever function it is opened on, so a choice made
  in Diff is known when switching to View source, Logic or Metrics.
- The folded Parts list shrinks to its strip again; a width set with the splitter had kept it wide.
- A request naming a method - "the flowchart of ZCL_FOO->BAR" - opens on that method: navigation
  carries the part, and the Tools window selects it in Parts. Before, the first method opened.
- Nothing is picked for the reader: without a named part, View source shows the whole object,
  Logic diagram asks for a method and Diff waits for a part, instead of opening the first one.
- A request to open or show a function is answered in one sentence, without a summary of what
  opens.

## 2026-09-23 — VERTEX 0.7.0: the builder apart from its rows, and View source to the editor

- Join and Pivot table in two panes: a short window of rows on top, and the settings below with
  most of the height, each scrolling on its own. Full view puts the settings away and gives the
  rows the whole window.
- View source has an Open in the Editor button: the object opens in the ADT editor in Eclipse and
  in the VERTEX source editor in VS Code, on the window's own system.
- LLM Providers (VS Code) shows every provider at once as a tree: a checkbox and an In use switch
  per provider, its models below. A provider switched off keeps its model ticks and is left out of
  every provider choice; the one in use cannot be switched off until another is chosen.

## 2026-09-23 — VERTEX 0.6.9: providers, models and a window with its own system

- Providers are named by what is paid for: "Claude subscription (Claude Code)", "ChatGPT
  subscription (Codex)", "Anthropic API (key)"; the panel shows the short Claude / ChatGPT /
  Anthropic API. The documentation says a subscription works only through the vendor's own
  extension, installed and signed in.
- LLM Providers: a table of models per provider with a checkbox each; at least one stays on.
  A Claude subscription lists versions by full id (`CLAUDE_VERSIONS`), the newest of each family
  on by default; another id is added after one test request. The Anthropic API lists
  `GET /v1/models`. With no model chosen, the weakest one switched on is used.
- The VERTEX panel: SAP system and LLM Providers links at the top; provider, model, New
  conversation, the question box and a VERTEX Tools button with the logo docked at the bottom.
  Review & save left the panel (it is in the editor's context menu).
- A VERTEX Tools window keeps the system it was opened on and is named after it ("VERTEX E19");
  its Ask AI chat has a splitter and a close button and shares the panel's provider and model.
- The panel's chat reaches any system in `vertex.systems` named in the question: copying code is
  a read in one system and a draft in the other, through the Code Change reviewer.
- Splitters and folding for Parts in Versions, Code Explorer and View source.
- The VERTEX Tools window keeps one Parts list for the object, beside every function: View
  source, Logic, Calls, Metrics, UML and Diff read the part chosen there, and switching the
  function neither redraws the list nor loses the choice. A class lists its sections and methods
  from its version history; a program lists its events, forms and methods from ACE's parse.
- Versions is laid out as AVE's was: Parts on the left with the versions of the chosen part under
  them (a splitter between), the diff on the right. Any version can be pinned as the base (◇);
  the Prev | Any switch compares with the previous version or with the base (the active version
  until one is pinned). The diff shows in one column (Inline) or two (2 pane); in 2 pane, Parts
  and Versions move to a band above the diff and the base stands on the right. The versions list
  folds on its own, apart from Parts.
- AVE's switches in Versions: TOCs (transport-of-copies versions, hidden by default), Dups (hide a
  version identical to the one before it, on by default) and Case/ind (compare without case and
  indentation, on by default). The ABAP side applies them — `ZCL_VX_ADT_RES_VERSIONS` takes
  `toc`, `dups` and `ic`, so `src/` has to be pulled. Without `toc`, TOC versions are no longer
  listed; that applies to the Eclipse plugin 0.6.3 as well.
- The panel's chat opens a VERTEX Tools window when a function is asked for ("open table
  SFLIGHT", "diff of ZCL_FOO"); before, it only said it was opening one.
- The panel's chat sees what a Tools window shows: Versions reports the part and the versions
  compared, and the changed lines of the diff are attached to the question, read from the
  window's system. Fixed: a Tools window's context was lost in VS Code because it arrived as JSON
  text. Code Explorer reports the method of the scheme on screen; the chat answers from the
  screen alone only when code or UML is on it, and otherwise reads the method through the SAP
  tools. Metrics sends its table - every unit and the totals - so the chat answers about the
  numbers on screen. Explaining never changes the view.
- Metrics totals are rounded to two places instead of showing float noise.
- A ? button in Code Explorer opens a help on every metric: what ACE counts, the formula, and
  how to read the value.
- Every choice between modes uses one switch template, the mode in force lit: Compact | Full,
  Inline | 2 pane, Prev | Any, Versions | Review, Join | Pivot table, Settings | Full view and
  Top-down | Left-right.
- Code Explorer's modes renamed for what they show: Flow is now Calls diagram (which unit calls
  which), Scheme is now Logic diagram (the flowchart of one method), UML class is UML diagram.
- Scheme and Flow in the theme's colours: blocks a step off the background, decision diamonds
  tinted with the accent, arrow labels on a backing, larger text; ACE's node colours kept.
- Thin scrollbars in the theme's colours on every VERTEX page.
- The UML magnifier works on Logic and Calls too, over the whole picture, and only where the
  text is too small to read at the current scale; Shift and two fingers on the
  touchpad (or the wheel) set its strength smoothly from 1.5x to 6x; Ctrl and a pinch zoom the
  whole picture. Calls diagram draws methods by default.
- Calls starts where you choose: picking an event or a form in Parts walks the calls from there,
  as a double-click in ACE's tree does; From: … ✕ goes back to the whole program. The flow
  resource takes `start` and `stype`. ACE's calculated path is carried over as well
  (`ZCL_VX_ACE_FLOW=>PATH_EVENTS`, `calc=X`) but not offered in the window: a start point says
  more plainly what the picture is about. Needs `src/` pulled.
- A Classes | Methods switch in the calls flow, as ACE's All Blocks: one block per program or
  class by default, or every event, form and method.
- Fixed: the "Opened … in system" answer printed the connection key instead of the system name.
- Fixed: Logic drew nothing after the last branch or loop of a method - a method without branches
  showed only its name. The statements after it and the unit's END line are drawn now
  (`ZCL_VX_ACE_CODE_HTML=>BUILD_SCHEME`; the same fix went into ACE's `ZCL_ACE_CODE_HTML`).

## 2026-09-21 — VERTEX 0.6.0: source as navigation

- View source now uses the Diff Parts table: `CPUB` / `CPRO` / `CPRI`, `METH`, and SE80-style
  visibility markers. A class method moves between its declaration and body; a section positions
  its declaration.
- Programs remain fully visible: the events, FORM, and local-class list only scrolls the complete
  source to the selected block.
- View source gained Back; a selected fragment and method signature are passed to VERTEX chat.
  A redefinition signature is resolved through its inheritance chain.
- In both VS Code chats, Enter sends a request and Ctrl+Enter adds a line; the separate Send button
  is gone.

## 2026-09-14 — VERTEX 0.5.4: chat and reading SAP code through ADT

- Searching and reading programs, global classes and function modules moved into the VS Code
  extension.
- The interface keeps a free-prompt chat; its orchestrator calls the SAP tools. SelecTor, Metrics
  and Versions stay as the earlier quick launches.
- Creating and changing objects prepares a draft and a diff. Nothing is written to SAP until the
  draft has been checked and explicitly applied.
- Keys and passwords are not written into the project: the system password is kept in VS Code
  SecretStorage, and the systems are configured in `vertex.systems`.
- The cause of `certificate has expired`: the `abap-adt-api` client used its own Axios transport,
  and VS Code's TLS settings did not match a direct request to SAP. A working ADT confirmed the
  system was reachable.
- An explicit `sap-http.js` was added: it sends requests straight to the configured SAP host and
  passes `rejectUnauthorized: false` when the system has `allowInsecureCertificate: true`.
- Checked against `https://sap.example.com:44300`: with the certificate allowed, TLS passes and the
  server answers HTTP 401 without a password; with strict checking, `CERT_HAS_EXPIRED` is
  reproduced.
- Built [vertex-abap-0.5.4.vsix](vscode/vertex-abap-0.5.4.vsix). The ADT and workspace tests pass.


VS Code: Copy log now includes the complete FLOW hierarchy and points, Formula derivation tree and graph, and Expression text, substitution steps and source bindings as JSON for both ACE and ADT + abaplint. The export uses the current analysis and loaded configuration, independently of the visual depth slider.

VS Code 0.8.1 comparison build: the FLOW script is embedded in the page; the full JSON export remains in Copy log without duplicating the dump in the visible page. This change addresses the reported empty analysis pane; live VS Code rendering still needs confirmation.


## 2026-10-05 — VS Code 0.8.1: local analysis routes

VS Code routes Metrics, class/package UML, Scheme, Calls and the debugger statement map to standard ADT source reads and bundled abaplint. The existing Value Origin command and debugger dependency/variable analysis now use the client engine. Package enumeration uses ADT node contents. Tools obtains its analysis capability information locally. Versions, selector, tables, transport review/prepare and dumps retain their VERTEX backend routes.

This is an experimental migration: local Halstead token classification may differ from ACE; Scheme shows structured syntax rather than the ACE execution diagram; Calls marks unresolved receivers and bounds source expansion to eight levels/100 objects. Unknown dynamic targets, macros and unsupported statements are not claimed resolved. Source-coordinate handling uses assembled class rows. Live SAP operation with the backend physically removed remains to be confirmed.

Debugger migration follow-up (0.8.1): generated class-pool statement requests resolve to the class's standard ADT main source. Statement maps mark ADT source coordinates so the debugger does not apply ACE method-include offsets. Class BSE ranges use the requested assembled-source rows and respect the upper breakpoint. Unknown statements, macros, SQL and control transfers require a SAP stack read instead of a predicted plain step. Explicit CALL/PERFORM/SUBMIT statements are treated as calls.

VS Code 0.8.1 debugger path fix: analysis between breakpoints without a selected variable now discovers source dependencies through calls in the entry range and reached routine bodies. The previous value-demand loader stopped at the entry program because the backward slice had no variable. The call traversal is conservative for unresolved receivers and retains the source limit; live SAP results remain to be confirmed.

VS Code 0.8.1 debugger path closure now follows all resolved call sites in a statement, including NEW class( )->run( ) chains and nested calls. Previously its singular call field could stop source discovery at the constructor and leave deeper routine bodies unloaded.

VS Code 0.8.1 variable declarations now load referenced receiver sources and resolved method parameter types without requiring a selected value. This restores inference of inline result structures from RETURNING signatures, such as LS_RESULT from RUN, and their component expansion before execution.

VS Code 0.8.1: declared-variable reading before execution uses editor source and preserves a local declaration fallback if type loading fails. Dependency warnings are propagated to the pane; a failed read displays its error instead of leaving an empty variable area. Execution-path analysis still requires active source. The local demo returns seven declarations and infers LS_RESULT's RETURNING type; the reported live failure has not yet been reproduced.

VS Code 0.8.1: choosing a variable after drawing a breakpoint path now refreshes its FLOW rows, call sites, Formula and Expression from the resulting slice while retaining path bounds. The old path had no included rows and could therefore display an empty BSE despite reported slice points.

Visual Debug 0.8.1 now exposes Analysis log / Copy analysis log above Variables. It copies the latest breakpoint path and value slice separately, with request and UI bounds, source closure, timings/warnings, dependency nodes/edges, FLOW, Formula tree and Expression. This provides evidence for incomplete BSE after reload; the cause is not yet established.

Metrics presentation: fractional numbers are displayed to two decimal places in unit rows, totals and the summary bar; integer counts remain integers. Raw analysis values and numeric sorting retain full precision.

VS Code 0.8.1: local diagram Parts use ADT + abaplint; Diff checks actual backend availability. Visual Debug exposes a Log button and retains the complete analysis response for copying.


VS Code 0.8.1: Logic diagram now ports ACE analyze/build_scheme, operation folding, branch joins, loop/TRY frames and source links. Local Parts restore short method names, section groups and visibility icons. Nine diagram cases and seven Tools/theme checks pass; the full suite reports 328/346 passing, with 18 failures requiring separate investigation. Live ACE equivalence is not yet verified.


Verification follow-up: 52 focused diagram, Tools and Visual Debug checks pass. One test fixture lacked the DOM helper required by the new Log button and was corrected. The remaining 17 full-suite failures concern contracts already present in HEAD (Formula codeFlow and Versions casing/DOM mocks); they remain unresolved.


VS Code 0.8.1: fixed Program Parts routine kinds. FORM, FUNCTION and MODULE retain their types; report events retain their names, with implicit START-OF-SELECTION instead of synthetic GLOBAL. Class methods remain METHOD. GET PARAMETER is not classified as an event.


VS Code 0.8.1: local Tools analysis updates progress every two seconds during ADT reads and worker parsing, with the current object/stage, source count and elapsed time. Parser warnings are collapsed into a bounded details panel instead of filling the diagram area. Progress messages follow the active request and do not consume its final answer. Fourteen focused checks passed.


VS Code 0.8.1: Calls analysis defaults to depth 3, matching the UI and ACE. Explicit depths follow the UI range 1–99 instead of silently capping at 8. An orientation regression check confirms setDirection redraws existing Mermaid without requesting analysis. Depth edits still apply on change (including field blur); clicking orientation after editing Depth can therefore coincide with the depth request.


VS Code 0.8.1: frontend Tools reuse parsed ADT sources across analysis requests and depth changes. Only newly reached objects are read/parsed; all-cache-hit requests start no parser worker. Concurrent requests share the same in-flight read. Cache isolation follows repository URL/client/user/system; limits are 100 objects, 32 MiB source text and five minutes since loading. Save/activate attempts through VERTEX invalidate the repository cache, including partial failures. External SAP changes can remain cached until expiry or extension reload. Request indexes receive cloned data, preserving cache immutability. Seventeen focused checks passed, including depth 1→2, repeated depth, invalidation and repository isolation.


VS Code 0.8.1: default Calls depth is now 2 at the user's request. Depth input applies after a 250 ms debounce; newer Calls requests cancel the active traversal and replace queued older Calls requests. Cancellation interrupts parser work, stops waiting for the current ADT read and discards late results (the already sent HTTP read may still finish). Successfully loaded cache entries remain reusable. Displayed calls are limited by call-edge depth rather than source-loading depth. Classes/Methods honor aggregate/per-routine labels, structural root-to-entry links restore program connectivity, and unreachable foreign routines are omitted. Responses carry their depth so stale deeper diagrams cannot replace a shallower view.


VS Code 0.8.1 depth correction: Calls now walks reached routines breadth-first instead of recursively loading every declared source dependency. The boundary callee is a leaf (depth limit); its source is not loaded and its body is not walked. Program roots are actual report events, or the explicitly selected unit, rather than all FORMs as independent starts. Tests confirm Depth 1 reads only the report, Depth 2 adds only its first called class, a deeper class remains unread, and unused FORMs cannot pull in foreign objects. This avoids deeper work rather than merely filtering its diagram afterward.


VS Code 0.8.1 depth semantics correction: program root is 0; entry into an event or selected routine is 1; every subsequent call adds one. The traversal now starts at level 1 and stops before inspecting calls of a terminal block. Displayed entry edges have the same cost; Classes view accounts for the entry hidden by aggregation. Added explicit PERFORM, CALL FUNCTION and classic CALL METHOD handling in Calls. A static external function is read through standard ADT FUNC only when its body falls within the traversal depth. Tests cover event→FORM→FORM, FORM→function, and methods across objects; terminal targets are not read or walked.


### 2026-10-06 — 0.8.1 ACE parity audit
Corrected frontend metric keyword classification and routine boundaries; added regression coverage and docs/ace-port-audit.md. Full ACE parity remains under audit.

### 2026-10-06 — Calls labels and colours (0.8.1)
Restored ACE naming, shapes and colour classes. Removed synthetic program root and graph-level depth recalculation.

### 2026-10-06 — 0.8.1 full local verification
365 tests passed; separate light/dark palette check passed. Restored FLOW parameter transfers, retained empty routines and corrected UML dependency scope and method ordering.

### 2026-10-06 — 0.8.1 Class Calls entry
Default class entry is CONSTRUCTOR; Parts selection replaces it. No all-method fallback when constructor is absent.

### 2026-10-06 — 0.8.1 context tools
Added VERTEX Tools submenu with five object-specific functions in ABAP editor, Explorer and Tools webview context menus.

### 2026-10-06 — 0.8.1 Calls context fix
Corrected calls-to-flow navigation mapping; validate context actions before webview creation.

### 2026-10-06 — 0.8.1 Calls expressions
Restored functional calls in assignment expressions and NEW receivers; reuse Value Origin call enumeration.

### 2026-10-06 — 0.8.1 unified calls
Shared call enumeration/resolution/walk for Calls, Value Origin and Visual Debug. Full suite 374/374.

### 2026-10-06 — 0.8.1 expression classification
Fixed false CHAR12/type method calls and class-name methods after NEW; preserve real constructor and argument calls.


VS Code 0.8.1: Calls omits depth-limit labels and implicit constructor stubs. Calls and Visual Debug FLOW use the same routine palette; BSE green takes precedence over routine colours. Depth still limits source loading and traversal.


VS Code 0.8.1: Run in SAP uses a theme-aware pale blue fill, with a stronger fill and the shared focus-colour glow on hover.


VS Code 0.8.1: VERTEX Tools opened from an object context hides the object type and name fields, keeps the function picker, and names the tab after the object.


VS Code 0.8.1: Object-bound VERTEX Tools opens beside the source editor, keeping code and tools visible together.


VS Code 0.8.1: Clicking a Calls routine in object-bound Tools opens its source in the left editor instead of expanding embedded method logic.


VS Code 0.8.1: Progress and internal style changes no longer trigger diagram theme redraws; stale Mermaid renders cannot replace the newest diagram.


VS Code 0.8.1: Context Logic/Calls selects the method under the source cursor; object-bound Tools starts with Parts collapsed.


VS Code 0.8.1: Metrics method names open source on the left; headers sort locally in both directions. Numeric routine metrics use green/yellow/red thresholds shown in cell tooltips (MI is graded in reverse). Totals remain ungraded.


ACE metrics parity correction: colour grades use the original zcl_ace_metrics_window scales only: CC ≤10 LOW, ≤20 MEDIUM, ≤50 HIGH, >50 CRITICAL; MI ≥85 HIGH, ≥65 MEDIUM, below65 LOW, zero ungraded. Other numeric metrics have no original ACE thresholds and remain ungraded.


VS Code 0.8.1: Logic nodes open their source line in the left editor; scrolling Logic follows the visible statement without taking keyboard focus from the diagram.


VS Code 0.8.1: Logic draws the false path around IF without ELSE, and ELSEIF conditions as separate decisions connected by the false path.


VS Code 0.8.1: Selecting code in the bound source highlights and reveals matching Logic nodes without moving editor focus; reverse-follow scrolling is suppressed to prevent navigation loops.


VS Code 0.8.1: Logic only is enabled by default and keeps control structure and external calls. Turning it off restores ordinary operations without another SAP read.


VS Code 0.8.1: Tools diagrams replace zoom minus/plus with a continuous 1–400% slider; code-selected nodes use a contrasting theme-aware fill as well as an outline.


VS Code 0.8.1: Tools zoom is 10–100% with a compact theme-styled track and thumb. Object/line status appears above diagram controls.


VS Code 0.8.1: Scrolling the bound source editor scrolls Logic to the corresponding visible code area without changing selection highlighting or focus. Programmatic source navigation is suppressed to prevent scroll feedback.


VS Code 0.8.1: Embedded Tools pages load the canonical vertex-controls.css so Logic only uses the same toggle appearance as Visual Debug.


VS Code 0.8.1: Value Origin has one visible command, Analyze Variable Value Origin, using ADT + abaplint. Tools omits the permanent engine label and shows only actual warnings.


VS Code 0.8.1: The shared diagram lens compensates for displayed SVG scale, reaching natural text size at small zoom (10% gives about 10× by default); Shift-wheel remains adjustable.


VS Code 0.8.1: Lens stays hidden at diagram scales of 70% and above; below 70% it magnifies up to an effective 70% scale (10% → 7× maximum).


VS Code 0.8.1: Logic switches automatically when the source cursor enters another method; movements within the method only update highlighting and position.


VS Code 0.8.1: Fixed repeated Logic method recalculation caused by comparing the wrong current-method field; source navigation from diagrams no longer echoes cursor events back into analysis.


VS Code 0.8.1: Editor navigation commands (including Alt+Left/Right) update Logic even during the diagram-navigation guard; only unclassified programmatic cursor echoes are suppressed.


VS Code 0.8.1: Logic draws a procedure end node; RETURN points directly to it and does not continue to the next operation. RETURN remains visible in Logic only.


VS Code 0.8.1: RETURN terminates branch reachability before subsequent structural nodes are emitted. A join is omitted when all incoming branches have returned, preventing detached continuation nodes.


VS Code 0.8.1: Follow code is enabled by default and synchronizes only code → Logic. Turning it off synchronizes only Logic → code; opposing scroll directions are never active together. Explicit node clicks still navigate to source.


Synchronization uses the focused view as its driver automatically; the Follow code toggle was removed. Programmatic navigation never changes the driver.


VS Code 0.8.1: Selected diagram labels carry the theme selection text colour inline, retaining contrast when cloned into the lens.


VS Code 0.8.1: Logic only retains internal method calls too, including unqualified show_versions_diff(...); procedure calls are control transfers regardless of receiver syntax.


VS Code 0.8.1: Folded operation groups retain expansion on click; an explicit expand/collapse marker restores folding without conflicting with source navigation.


Logic diagrams show every operation individually without folding. Logic only remains the filter for control flow and procedure calls.


Logic diagrams retain inline declarations containing constructor or procedure calls, including DATA(result) = NEW class( )->method( ).


Selecting a loop header or its source range highlights the entire loop frame with a theme-aware pale blue tint.


Logic conditions remain a single diamond with all AND/OR terms and parentheses. External calls, including nested argument calls, are marked with ↗; arguments are abbreviated, and the diamond tooltip lists external targets.


External method names inside condition diamonds are links opening their class method in the source editor. Unresolved receiver calls navigate to the call site. Empty branches retained by Logic only still join ENDIF.


Removed the permanent Experimental ADT + abaplint banner from analysis and Visual Debug.


Flow diagrams and flow trees open source through linked node labels instead of separate </> icons; diagram frames retain expansion actions.


Visual Debug Classes, Methods and Statements retain shared call depth and expansion state. Statements at the selected call-depth boundary remain visible when their routine is expanded.


Full FLOW retains ENDMETHOD, ENDFORM and ENDFUNCTION as routine exits, with their original routine scope, so closing-line breakpoints can end an analysed path.


Logic diagrams and FLOW share the procedure-ending classification in abap-control.js instead of separate ENDMETHOD lists.


Logic and Full FLOW use the same statement classification for declarations, calls, procedure boundaries, branches, loops and control transfers in abap-control.js.


Visual Debug adds Logic before Statements. Logic filters routine bodies using shared ABAP rules; Logic and Statements group operators inside routine frames without adding call-depth levels.


Routine frames follow the global diagram direction: Left-right or Top-down, including their contained operators.


Fixed grouped Logic/Statements Mermaid direction syntax (TB inside subgraphs). Long flow analysis reports current stage, object, parsed statement/source counts and elapsed seconds.


Analysis progress is displayed every three seconds, coalescing intermediate updates to avoid flicker.


Routine/event names such as START-OF-SELECTION are clickable frame headings in grouped Logic and Statements. Frames have a theme-aware pale blue fill, with green BSE emphasis.


Breakpoint object:line labels are links that navigate to their source line in the left editor; row clicks use the same navigation.


Grouped routine diagrams draw visible arrows between successive body statements instead of invisible layout-only links.


Grouped FLOW diagrams use execution edges for sequential operators, IF/CASE branches and joins, loop back edges, and routine exits. Statement containment is retained for tree/depth controls. Frame backgrounds are lighter.


Routine frames and entry nodes use distinct Mermaid identifiers. Execution edges connect to entry nodes rather than clusters, avoiding compound-layout failures on cyclic flows.


Visual Debug status messages use the theme green colour, matching the VERTEX assistant appearance.

Visual Debug and Value Origin keep the analysis log control at the top right, without a separate toolbar row. Source links use VS Code navigation so Back can return to the previous location. Grouped Logic and Statements diagrams use the bundled ELK layout for cross-method edges.

Grouped Mermaid diagrams attach source navigation, frame toggles and tooltips after rendering, without click directives unsupported by the bundled ELK database.

Grouped Logic and Statements diagrams apply the selected direction inside each method frame as well as to the overall graph. The bundled Mermaid ELK adapter explicitly passes group direction to ELK; independent branches may still sit beside one another.

Changing diagram depth keeps the toolbar in place. Mermaid renders in an offscreen container, and the bundled ELK measurement container no longer participates in the page flex layout.

Detach is enabled only while the debugger is stopped or listening for a run. Its tooltip distinguishes continuing a stopped program from cancelling the wait; otherwise the button is disabled.

Changing the colour theme preserves diagram zoom and scroll position. Shared FLOW diagrams update SVG colours without rebuilding the layout; Logic and Calls redraw with the existing viewport.

Visual Debug keeps Classes/Methods and embeds the standard Tools Logic diagram when its separate Logic toggle is on. Turning Logic off restores the existing Calls view; source navigation and code following use the same Tools handlers.

Embedded Logic starts from the active source editor rather than the analysed path root. It selects the routine containing the cursor and follows selection changes across ABAP objects using the standard Tools component.

### Eclipse 0.8.1 export preparation

Prepared 0.8.1.qualifier bundle/feature metadata, the shared FLOW dependencies and an Eclipse Visual Flow Analysis command with Calls / Logic and ADT editor selection/source navigation. Eclipse retains its existing ACE backend contract; the VS Code frontend-analysis adapter and runtime Debug are not claimed ported. See [Eclipse export guide](eclipse/README.md).

Eclipse 0.8.1 test archive built (qualifier 20261006202315): Visual Flow Analysis, Tools editor bridge and shared FLOW dependencies. Compilation and archive checks passed; installation and live SAP behavior remain to be checked before publication.

### Eclipse Debug Monitor prototype

**VERTEX: Debug Monitor** observes an existing SAP ADT debug session using exported SAP `IAbapThread` / `IAbapStackFrame` and Eclipse debug events. It does not establish a second connection or change breakpoints. Open it from an ABAP editor context menu after starting the normal ADT debugger. It reads stopped frames and up to 100 top-frame variables in background jobs; Refresh retries the read. If multiple threads are present, choose one explicitly. Large displayed values are truncated at 2,000 characters, and variable children are not fetched recursively.

When an ABAP class frame supplies its class URI and absolute source line, the monitor passes that coordinate to the Tools Logic view. Include-local coordinates are not guessed. Editor selection remains available for source following. Step, Continue, terminate, recording, table expansion and frame-selection control remain in the normal ADT debugger for this prototype.

The installed SAP ADT 3.60 interfaces were inspected locally, and Java 21 compilation and archive packaging passed. No live debug session or light/dark runtime check has been performed. Install the test archive before using this as a release feature.


### Eclipse Tools: standard ADT analysis

Tools UML, metrics, Calls, Logic and Parts now use the shared VS Code frontend-analysis and abaplint parser in a browser worker. Source and package reads use the selected Eclipse project’s standard ADT session. These analysis views no longer require `/sap/bc/adt/vertex/class`, `/metrics`, `/flow` or `/versions` handlers. Versions/Diff, Review and other backend services retain their existing routes. The separate Value Origin view is not migrated by this change. Eclipse/SAP runtime and light/dark rendering remain unverified.


Eclipse follow-up: corrected Debug Monitor / Visual Flow Analysis registration under `org.eclipse.ui.views`. Value Origin now reads standard ADT source and uses the shared abaplint worker; it no longer requests the custom origin endpoint or requires ZCL_VX_ADT_RES_FLOW. Java compilation and archive creation passed; live Eclipse/SAP behavior is pending.

Eclipse Origin fix: ADT metadata reads now send `Accept: */*`; source reads send `Accept: text/plain`, including class includes. This fixes the server’s “Accept header missing” rejection. Live SAP verification is pending.

Eclipse Tools fix: standard ADT object metadata uses `Accept: */*`, matching the VS Code ADT client; `application/xml` was rejected by servers requiring ADT vendor media types. Source reads remain `text/plain`. This Java transport change does not affect VS Code.

Eclipse ADT bridge: added String content handlers for standard SAP vendor XML metadata, including programs v3, classes and interfaces. Shared by Tools, Visual Flow Analysis, Debug Monitor and Origin; negotiated vendor XML versions are registered on response. This change is confined to Java transport. Live SAP verification is pending.

Eclipse browser bundle fix: UMD dependencies now receive the local module loader as `require`, fixing “require is not defined” during abaplint initialization. The VS Code runtime is unchanged.

Eclipse module loader: failed initialization no longer leaves partial exports in the cache. This prevents a failed abaplint load from turning subsequent requests into misleading “MemoryFile is not a constructor” errors. Restart the PDE runtime or installed Eclipse after updating generated resources.

Eclipse browser runtime: added the Buffer.from hex/UTF-8 operations used by abaplint built-in constants, allowing dependent class parsing to continue. Origin reports its ADT + abaplint engine correctly. VS Code runtime unchanged; live SAP verification pending.

Eclipse browser bundler: generated module imports now use a distinct loader name, avoiding collision with frontend-analysis’s SAP source load function. This fixes Calls palette and Logic module loading; shared VS Code analysis sources are unchanged.

Visual Debug Copy log now includes DEBUG HISTORY SLICE (recorded stops, selected-variable snapshots, watch reads, changes since prior reads, missing/error states) and DEBUG CONTEXT (the current assistant context). Export does not infer or carry forward values; a changed value does not identify an intervening culprit statement by itself.

Visual Debug assistant context now includes actual recorded value history (up to the context limit), with missing/error states. Watch reads always include the chosen variable alongside relevant operands; previously only the route reached chat despite recorded values being available.

Visual Debug replay slider now displays watch values read at the selected recorded stop, including missing/read-error states, rather than ignoring watch history and searching only routine scope snapshots.

## VS Code 0.8.3 — recorded values and AI debug context

Visual Debug brings the ABAP source, execution diagram and recorded variable values into one workspace.

1. Choose **Steps & values** and select a variable for BSE analysis. Relevant stop reads include the selected variable and related operands; routine snapshots provide additional scope values.
2. Use the history slider or replay buttons to revisit recorded stops. **Stack** shows the recorded location; **Variables** shows watch values read at that stop, or the available routine snapshot when there is no watch read.
3. Ask the assistant to analyse the run. Its context includes the execution route and actual variable history, with missing reads and errors identified. The value history is limited to 150 stops in assistant context.
4. Use **Copy log** to export the analysis, **DEBUG HISTORY SLICE** and **DEBUG CONTEXT** for a reproducible discussion.

BSE identifies code relevant to the selected value. Predict can skip irrelevant statements and loop tails. A recording contains values at captured stops, not every intermediate execution state; inferred steps are not measured variable values. Differences between two reads alone do not prove which intervening statement caused an error.

**Initials** is off by default. Enable it to display variables with initial values.
### Value Origin: selected assignment and Copy log

Selecting a variable on the left side of an assignment includes that assignment in its backward slice. Selecting an operand keeps the incoming-value analysis. This retains the selected calculation and its condition and dependencies in BSE. Copy log uses the VS Code host clipboard and displays success or failure instead of relying on webview clipboard permissions.


## Archived Eclipse development notes (moved from user documentation on 2026-10-12)

The following notes describe earlier source and test builds, not the current installation instructions.

### Shared diagram help

The shared Tools pages include help for source links, Logic only, procedure exits, range and loop-frame highlighting, direction, zoom and the magnifier. The VS Code 0.8.1 release preparation also updates Visual Debug and embedded Tools navigation. The 0.8.1 test archive is built below; it has not been published or checked in a running Eclipse.

## Eclipse 0.8.1 — Visual Flow Analysis

A separate **VERTEX: Visual Flow Analysis** editor-context command opens static Calls with Classes / Methods and a **Logic** toggle. Logic uses the standard Tools page and follows the selected routine in the ADT editor. Source links open ADT source and reveal the requested line or method. Value Origin now bundles the shared ABAP control and call modules required by FLOW.

0.8.1 still used Eclipse's SAP ACE analysis endpoints; later builds replaced them with standard ADT reads and abaplint (see *Eclipse Tools: standard ADT analysis* below). Runtime debugging was outside 0.8.1; it now lives in *Visual Debug* below.

### Export 0.8.1

Run `node eclipse/prepare.js`, refresh the UI and feature projects in Eclipse, then export `org.vertex.abap.feature` as a deployable feature/update site. Bundle and feature versions are **0.8.1.qualifier**, with Java 21 as the export target. Export to a new directory; install into a test Eclipse before replacing the published update site.

Verify Visual Flow Analysis, Classes / Methods, Logic toggling, cursor and range highlighting, cross-object source navigation, Value Origin FLOW, and both light and dark themes. Eclipse uses its own navigation Back command; it is not the VS Code Alt+Left host implementation.

### Prepared test archive

Java sources compiled successfully with `--release 21` against the installed Eclipse/ADT bundle pool. The packaging script completed and verified the install archive: [vertex-eclipse-0.8.1.20261006202315.zip](../target/eclipse-0.8.1.20261006202315/vertex-eclipse-0.8.1.20261006202315.zip). Install via **Help > Install New Software > Add > Archive**, restart, and run the export checks above. No live Eclipse/SAP validation or publication has been performed.

### Visual Debug (replaces Debug Monitor)

**VERTEX: Open Visual Debug** in an ADT editor's context menu opens the VS Code Visual Debug page
in Eclipse. It does not open a debugger of its own: it drives the ADT debug session Eclipse
already has, through SAP's `IAbapThread` / `IAbapStackFrame` / `IAbapVariable` and Eclipse debug
events, so there is still one listener per user. The view keeps Debug Monitor's ID, so existing
shortcuts open it.

- Stack, frame switching, scopes, variables and table rows come from the stopped ADT thread.
- Step Into / Over / Return / Continue and run-to-line call ADT's own stepping; Detach and
  Terminate go to the same thread.
- Breakpoints set or cleared in the page are ADT breakpoints, and ADT's own appear in the page.
- The flow chart, recording and player run on the page as in VS Code; the stopped line opens in
  the ADT editor and the Logic diagram follows it.
- Eclipse handles source-editor navigation on each live stop; Visual Debug does not open another
  class tab on every step. Explicit source links still open their requested object.
- With several ADT debug threads, a thread selector appears in the page header.

Differences from VS Code: no step prediction (Eclipse reads the stack at every suspend, so a step
is not shortened). **Run** needs an active breakpoint: it switches on ADT debugging, sends the
breakpoints to SAP and starts the object in Eclipse's embedded SAP GUI instead of WebGUI. A short
dump opens the same way.

Status: Java 21 compilation and archive packaging passed
(`target/eclipse-0.8.8.20261010103956`), as did the Node adapter and analysis checks. **Not checked
yet:** a live ADT session - how the stack and values update on each step - and light/dark rendering
in Eclipse.


### Eclipse Tools: standard ADT analysis

Tools UML, metrics, Calls, Logic and Parts now use the shared VS Code frontend-analysis and abaplint parser in a browser worker. Source and package reads use the selected Eclipse project’s standard ADT session. These analysis views no longer require `/sap/bc/adt/vertex/class`, `/metrics`, `/flow` or `/versions` handlers. Versions/Diff, Review and other backend services retain their existing routes. Value Origin also uses standard ADT source and the shared abaplint worker. Eclipse/SAP runtime and light/dark rendering remain unverified.


Eclipse follow-up: corrected Debug Monitor / Visual Flow Analysis registration under `org.eclipse.ui.views`. Value Origin now reads standard ADT source and uses the shared abaplint worker; it no longer requests the custom origin endpoint or requires ZCL_VX_ADT_RES_FLOW. Java compilation and archive creation passed; live Eclipse/SAP behavior is pending.

Eclipse Origin fix: ADT metadata reads now send `Accept: */*`; source reads send `Accept: text/plain`, including class includes. This fixes the server’s “Accept header missing” rejection. Live SAP verification is pending.

Eclipse Tools fix: standard ADT object metadata uses `Accept: */*`, matching the VS Code ADT client; `application/xml` was rejected by servers requiring ADT vendor media types. Source reads remain `text/plain`. This Java transport change does not affect VS Code.

Eclipse ADT bridge: added String content handlers for standard SAP vendor XML metadata, including programs v3, classes and interfaces. Shared by Tools, Visual Flow Analysis, Debug Monitor and Origin; negotiated vendor XML versions are registered on response. This change is confined to Java transport. Live SAP verification is pending.

Eclipse browser bundle fix: UMD dependencies now receive the local module loader as `require`, fixing “require is not defined” during abaplint initialization. The VS Code runtime is unchanged.

Eclipse module loader: failed initialization no longer leaves partial exports in the cache. This prevents a failed abaplint load from turning subsequent requests into misleading “MemoryFile is not a constructor” errors. Restart the PDE runtime or installed Eclipse after updating generated resources.

Eclipse browser runtime: added the Buffer.from hex/UTF-8 operations used by abaplint built-in constants, allowing dependent class parsing to continue. Origin reports its ADT + abaplint engine correctly. VS Code runtime unchanged; live SAP verification pending.

Eclipse browser bundler: generated module imports now use a distinct loader name, avoiding collision with frontend-analysis’s SAP source load function. This fixes Calls palette and Logic module loading; shared VS Code analysis sources are unchanged.

### Shared with VS Code 0.8.7

The VERTEX Tools window offers Metrics, Logic diagram and Calls diagram for a function module too, and opens it on Metrics; before, only Diff.

Value origin's FLOW, with a variable chosen, goes into a call only where the value is computed, and for a method's local variable shows that method alone; between breakpoints it shows the routine they stand in and everything it calls.

In the Calls diagram, a click on a method of a class local to a program opens that program at the method; before, Eclipse looked for a global class of that name ("ZCL_AVE_POPUP (Class) does not exist").

### Eclipse editor menu

Eclipse: the VERTEX items - VERTEX Tools, VERTEX: Activate, Forward Usage Analysis (then called Analyze Variable Value Origin), Visual Flow Analysis, Debug Monitor - are in the context menu of the ADT class and program editors again (with ADT 3.60 in Eclipse 2025-03 none of them showed there). In a class's Global Class tab the analyses are offered too: ADT 3.60 labels that tab otherwise than CLAS/OC, so the object's kind is also read from its ADT address. In build 0.8.1.20261008145448.

Value origin, Visual Flow Analysis and Debug Monitor are offered in every ADT editor, and Value origin runs in a class's method code: ADT 3.60 opens a class's Global Class tab as its main include (CLAS/I), which is now taken for the class itself. The local types, local implementations and test classes of a class are analysed too; a command that cannot run on an object says so and names its type and address.

Value origin reads only what the chosen value's slice reaches, as in VS Code - not every customer object the source names, which for a local variable meant half the system and a window that seemed to hang.

### Shared with VS Code 0.8.5

The Logic diagram is the shared page: RETURN, LEAVE PROGRAM and an EXIT outside a loop end their branch and are drawn in the theme's error colour, instead of a line across the whole diagram to ENDMETHOD. In build 0.8.1.20261008145448. SAP system setup is VS Code only: Eclipse takes its systems from the ABAP project.

### Shared with VS Code 0.8.4 (Value origin page)

FLOW tree: switching between Full and BSE keeps the branches open as Expand all / Collapse all and Depth set them (BSE used to show everything collapsed). The tree's root keeps Expand all and Depth even when nothing is left under it, so the depth slider no longer disappears. Depth for calls starts at 1. In build 0.8.1.20261008145448.

Logic diagram: a TRY is drawn as a branch - the TRY body and each CATCH start from the TRY and meet at ENDTRY. A RETURN inside a CATCH no longer ends the whole diagram; the method goes on after ENDTRY.

Eclipse: opening a function module from VERTEX (Tools, the chat) failed with "Function module ... was not found" for every function module; it opens now, a standard one too: when the search by type leaves it out, the exact name is searched without the type, as in VS Code.

Eclipse chat, as in VS Code: names in a list of found objects are links that open the object, and every answer has a Copy button that copies its Markdown through Eclipse's clipboard.

2 pane (version diff and review): the new version is always on the left and the old one on the right, and the heading names the new one first.

Review: the Inline | 2 pane switch of the version diff is in a request's review too; in 2 pane each block's bar with Approve, Decline and Comment spans both columns above its change. The choice is shared with the version diff.

Tools: while the window asks the SAP system what it offers, the page says so in its main area (it used to say it only in the small status line).

ABAP: the ACE core (`ZCL_VX_ACE_*`, `ZIF_VX_ACE_*`, `Z_VX_ACE_SCHEME_TEST`) and the hub routes that served it - `metrics`, `class`, `package`, `flow` (`ZCL_VX_ADT_RES_METRICS`, `_CLASS`, `_PACKAGE`, `_FLOW`) - are removed from the repository. VS Code and Eclipse compute UML, metrics, Calls, Logic, FLOW and the statement map themselves from ADT source with abaplint. The other routes stay: table, join, versions, review, prepare, requests, about. Installs older than the move to client-side analysis still ask for the removed routes.

### Shared with VS Code 0.8.3 (Value origin page)

The Eclipse plugin's Value origin runs the VS Code page and flow builder, so plugin build 0.8.1.20261008145448 carries the FLOW changes of VS Code 0.8.3 and the Value origin fixes below: the Classes / Methods / Logic / Statements switch, the node menu (Show from here, Expand / Collapse this branch), Auto direction, labels written as in the code, and theme-following frames.

Tools Logic now follows the ADT editor while it scrolls, as in VS Code 0.8.3: the line a third down the visible range is sent to the page, and when it lies in another method that method's logic diagram replaces the shown one. Also in build 0.8.1.20261008145448.


## Archived repository development notes (moved on 2026-10-12)

## VS Code 0.8.8: SelecTor, Run Select and Versions without the backend

Breakpoints set through Visual Debug or MCP appear as native VS Code points in VERTEX editor tabs. Clicking a gutter point removes it from SAP and Visual Debug too; conditions, disabled state and logpoint mode stay synchronized.

- **Run Select.** New command **VERTEX: Run Select** (editor context menu of a VERTEX ABAP tab): the SELECT at the cursor runs through ADT's data preview, read only, as Eclipse's SQL console runs a query, and the rows open beside the code. What only the running program would supply is left out: INTO and FOR ALL ENTRIES go, UP TO n ROWS is the row limit (otherwise 100; SELECT SINGLE reads one), and a WHERE condition that reads a program value - a variable, a parameter, a select-option - is dropped, an OR holding one dropped whole. What was dropped is listed above the rows. A program value under NOT or outside WHERE, or a dynamic table, list or condition, refuses the SELECT and says why. The statement is parsed with abaplint, saved or not. A SELECT on one table whose WHERE select-options can say opens in SelecTor instead, its conditions filled in as selection lines and each program value as an empty line to fill in; any other SELECT runs in the plain window, which says why it did not open in SelecTor. A SELECT with INNER or LEFT OUTER joins opens in SelecTor's Join, its tables in order, their ON conditions and the SELECT list carried over, when SelecTor's join takes them - it joins only the tables the dictionary offers; the selection starts folded. In a table the selection panel is a list of fields, as SAP GUI's selection screen is, each with a Shown checkbox. From Run Select only the SELECT's fields are read at first; Show hidden reads every field of the table and leaves the ones the SELECT did not ask for unticked, still there to select on.
- **SelecTor without the backend for a table.** SelecTor reads a table - its fields with their texts, and the rows under the select-options - through ADT's data preview, as Run Select does, instead of the VERTEX resource on SAP. The answer and the window are the same; a selection SAP refuses is now an error rather than an empty table. Joins and the pivot still need the ABAP backend.
- **SelecTor's join without the backend.** The join is built and read through ADT's data preview too: the tables the dictionary offers (foreign keys out and in, text tables, from DD08L and DD05S), the proposed ON, the SELECT list and the selection, with the same window. A table the dictionary does not offer can now be joined as well, on the key fields it shares with the base or on an ON of your own - a self-join included. The pivot still needs the ABAP backend.
- **SelecTor's pivot without the backend.** The pivot is read through ADT's data preview as well: one statement grouped by its rows and columns with the measures' aggregates, the column values spread into columns in the window. Run Select opens a SELECT with GROUP BY and aggregates in the pivot, its grouped fields as rows and COUNT, SUM, MIN, MAX and AVG as measures; HAVING, DISTINCT, UNION and expressions run in the plain window. Its columns are named by the fields and its values by their domains' texts, as the ABAP pivot named them; a smallest or largest date stays a date; its selection is the same field list.
- **Versions without the backend.** The version history of a program or an include is read from ADT's revision feed, as Eclipse's Revision History reads it - number, author, time, transport - and the diff of two versions is computed in the window - VERTEX's own line differ, Myers' shortest edit script over whole lines as Eclipse's Text Compare computes it, written from the published algorithm because Eclipse's comparer is under the EPL and VERTEX under MIT; nothing is done on top of it, so a commented-out line no longer pairs with its original as in AVE; the switches for transports of copies, duplicates and case/indentation work as before. The task under a request is not shown: the feed does not carry it. A class is its sections, its methods and its local includes, as before: ADT keeps the versions of the whole class, and a section's or a method's history is the versions of the class where its text changed, cut out with abaplint - the first look at a long-lived class reads every version of it once. An interface, a function module and a CDS view read their own feeds; a function group is its main program, its function modules and its other includes, from TFDIR and TRDIR. Tables, structures, domains and data elements read their own feeds; a package is what TADIR keeps under it and a transport request what E071 holds for it and its tasks, each part opened from the feed of the object it belongs to. Finding a user's requests reads E070 through the data preview. A saved review is read through the data preview as well - the summary, the reviewers, the history and a part's blocks with their verdicts and threads, out of the ZAVE_REVIEW table AVE and VERTEX share; with none saved - or on a system without the table - the review of a request is built from ADT on the spot: each part it changed, paired by AVE's own rule - the request's newest version, or the active one when ADT records it under the request and no other request's version sits above, against the first older version that is not the request's - diffed and cut into blocks, to look at and not saved. Building a review into the table and approving, declining or commenting still go through the ABAP backend. Includes also get their parts list in VERTEX Tools.
- **A review built from ADT can be saved.** The review of a request with none saved is built in the window, and the status line now says what it is reading (the request, then each part in turn). **Save** keeps it; a saved review takes Approve, Decline, comments and taking a verdict back, made the way AVE makes them (its ZCL_VX_REVIEW_STATE carried over), so AVE and VERTEX read the same review. Two saves of the same review at once do not overwrite each other: the second is refused.
- **Where reviews are kept: `vertex.review.storage`.** `table` (default) writes SAP's `ZAVE_REVIEW` through a new resource of VERTEX's ABAP, `ZCL_VX_ADT_RES_STORE` - the one thing it is needed for in VS Code; `file` writes one JSON file per request under `vertex.review.folder` (default `.vertex/reviews` in the workspace, `<system>/<request>.json`); `both` writes both. On a system without VERTEX's ABAP reviews go to files, and the page says so. Approving, declining and commenting no longer go through `ZCL_VX_ADT_RES_REVIEW` in VS Code.
- **The ABAP side is only the review store now.** `src/` holds `ZCL_VX_ADT_RES_STORE`, the `ZAVE_REVIEW` table, `ZCL_VX_ADT_RES_ABOUT` and the route registration; the version, diff, review and request classes and `Z_VX_DEBUGGER_TEST` are gone from it - pulling with abapGit does not delete them from a system, they are removed there by hand. Building a review on the ABAP side (Prepare) and the review against another system are no longer in VERTEX; AVE keeps both.
- **The standalone MCP server reads the review over ADT.** `mcp/server.js` reads a saved review through ADT's data preview, or builds it from ADT, with the extension's own code; it no longer asks VERTEX's ABAP. It needs the extension's packages in the checkout (`npm ci` in `vscode/`).

## VS Code 0.8.7: function modules in Tools

- **Function modules in VERTEX Tools.** A function module offers Metrics, Logic diagram and Calls diagram, as a program does, and opens on Metrics; before, only Diff.
- **Calls diagram navigation.** A click on a method of a class local to a program (or an include or function module) opens that program at the method, instead of looking for a global class of that name and failing.
- **Value origin FLOW.** With a variable chosen, the flow goes into a call only where the value is computed; for a variable local to its method the flow is that method alone, without its callers or the rest of the class. The run no longer reads unrelated classes.
- **Forward Usage Analysis.** Analyze Variable Value Origin is now **VERTEX: Forward Usage Analysis** (same keys and menus). With no variable under the cursor it draws the flow forward from that line, without a slice of a value. Breakpoints no longer bound the flow as a pair: the flow stops at each breakpoint it reaches, and VERTEX asks whether to stop the analysis there, continue to the next breakpoint or ignore the breakpoints.
- **Backward Usage Analysis.** New command **VERTEX: Backward Usage Analysis** (editor context menu of a VERTEX ABAP tab): from the routine at the cursor up into its callers through SAP's where-used, following the value - a variable, else every parameter and used attribute, else the plain calls - on in each caller and up through the caller's own parameters. Standard SAP code is not followed. Breakpoints stop it a level of callers at a time, with the same three answers.
- **Expression with conditions, working clicks.** Alternatives in Expression say when each holds: `{(iv_base * mv_rate) otherwise | ((iv_base * mv_rate) - 50) when lv_gross > 1000}` (ELSE reads as `NOT (…)`, a WHEN as `x = value`). A click on a node or on `</>` in a Value origin window opens the source again - a shared script had broken the page's own script, and with it every click. A script that fails in the window is now reported, and a node with no source to open says so.
- **Interface methods.** A double-click on a call through an interface reference (`lo_strategy->calculate_base(`), or on a method name in an interface's METHODS, goes to its implementation as SAP's navigate-to-implementation names it, instead of stopping at the interface.

## VS Code 0.8.5: SAP system setup, exits in Logic, long sources

- **SAP system setup.** **VERTEX: Import SAP Systems** fills `vertex.systems` from what the machine already has: each system's host and instance from SAP Logon (a logon group through its message server's host), the client and user from an Eclipse ADT workspace - the recent workspaces of the Eclipse installations found on the machine are offered - and the ADT address found by trying the usual ports (443NN and 80NN for the instance, then 44300, 8000, 50001, 50000, 443, 80, 8443, 8080). Only addresses that answer are offered, and nothing is written before the reader picks. **VERTEX: Test SAP Systems** logs on to each system and says what is wrong; the password goes to the OS credential store, never to settings. The import also checks where the debugger can open WebGUI (`/sap/bc/gui/sap/its/webgui`): on the system's `url` it needs nothing; served on another address that answered - say `url` on HTTP 8000, WebGUI on HTTPS 44300 - or behind a redirect to a host this computer resolves, it writes that as `webgui`; found nowhere, it says so, and `webgui` is set by hand. Both are links under `vertex.systems` in Settings, and a start with no system configured offers the import.
- **Logic diagram.** RETURN, LEAVE PROGRAM and an EXIT outside a loop end their branch and are drawn in the theme's error colour, instead of a line across the whole diagram to ENDMETHOD.
- **Long sources.** SAP's analysis of a source - hover, Go to Definition, F1 - is refused only above 50,000 lines (was 20,000). Above that F1 still works: SAP is sent only the statement at the cursor (a whole chain, across its lines), cut out with abaplint.
- **F1 and Go to Type Definition** wait for a hover's SAP analysis that is still running, as Go to Definition does, instead of failing with "SAP is still analysing the previous request".
- **Chat and reviews.** A question asked while a Tools window shows an object of a review carries that object's changes - the changed lines with three around them, each review block marked with its number, author and verdict - as it already did for a version diff.

## VS Code 0.8.4: FLOW tree in BSE

- The FLOW tree in Value origin: switching between Full and BSE keeps the branches open as Expand all / Collapse all and Depth set them (BSE used to show everything collapsed). The tree's root keeps Expand all and Depth even when nothing is left under it, so the depth slider no longer disappears. Depth for calls starts at 1.
- Chat: when a bare object name finds several objects, each name in the list is a link that opens the object, as a single match is opened.
- Tools: the Logic only switch no longer shows in UML or Metrics while the window is still loading; it belongs to the Logic diagram only.
- Tools UML: while a diagram loads, the diagram area says what is happening - checking the system, reading the class or the package's classes, loading the diagram library, drawing.
- Chat: every answer has a Copy button under it; it copies the answer's Markdown through VS Code's clipboard and says Copied or why it failed.
- Chat: "VERTEX:" stands on its own line, so an answer that starts with a heading or a list shows it as one.
- ABAP: the ACE core (`ZCL_VX_ACE_*`, `ZIF_VX_ACE_*`, `Z_VX_ACE_SCHEME_TEST`) and the hub routes that served it - `metrics`, `class`, `package`, `flow` (`ZCL_VX_ADT_RES_METRICS`, `_CLASS`, `_PACKAGE`, `_FLOW`) - are removed from the repository. VS Code and Eclipse compute UML, metrics, Calls, Logic, FLOW and the statement map themselves from ADT source with abaplint. The other routes stay: table, join, versions, review, prepare, requests, about. Installs older than the move to client-side analysis still ask for the removed routes.
- Review: the Inline | 2 pane switch of the version diff is in a request's review too; in 2 pane each block's bar with Approve, Decline and Comment spans both columns above its change. The choice is shared with the version diff.
- Tools: while the window asks the SAP system what it offers, the page says so in its main area (it used to say it only in the small status line).
- 2 pane (version diff and review): the new version is always on the left and the old one on the right, and the heading names the new one first.
- Eclipse chat, as in VS Code: names in a list of found objects are links that open the object, and every answer has a Copy button that copies its Markdown through Eclipse's clipboard.
- Eclipse: opening a function module from VERTEX (Tools, the chat) failed with "Function module ... was not found" for every function module; it opens now, a standard one too: when the search by type leaves it out, the exact name is searched without the type, as in VS Code.
- Logic diagram: a TRY is drawn as a branch - the TRY body and each CATCH start from the TRY and meet at ENDTRY. A RETURN inside a CATCH no longer ends the whole diagram; the method goes on after ENDTRY.

## VS Code 0.8.3: Predict past chains and loop tails, refused breakpoints

- A breakpoint SAP does not accept (a declaration line, for example) is taken off the editor's gutter again; SAP's refusal is still shown. Before, the red dot stayed though the run would never stop there.
- Predict with BSE passes a chained statement (`WRITE: / a, b, c.` over several lines) outside the slice in one F8 again. Every element of the chain was placed on the keyword's line, while SAP stops on each element's own line, so the page did not recognise the stop and stepped through the chain line by line, on every pass of a loop.
- Predict with BSE skips the rest of a loop pass once the slice has nothing more in it: from the last place of the slice in the pass, one F8 to temporary points on the first statement of the loop body (the next pass) and after the loop (the last pass), instead of stepping to ENDLOOP every time. Not over a breakpoint, and a call that is in the slice is still entered. The run's summary counts the passes skipped this way.

## VS Code 0.8.3: flow readings, diagram controls and types

- Value origin draws again. The shared flow script used its identifier normaliser before defining it, and the page stopped after the heading.
- FLOW readings: one switch, **Classes / Methods / Logic / Statements**, in Value origin and in Visual Debug. All four are readings of one source, drawn by the one shared builder. Value origin opens at Methods. A reading is built the first time it is shown. BSE has no Logic reading: Logic is hidden there, and a Logic view turns to Statements.
- Toolbar: Tree / Diagram comes first. One Expand all / Collapse all button, whose SAP GUI chevrons show what a click does. Depth stands beside it at the root of a tree and beside Fit in the diagram. Every control explains itself on hover. The Analysis log is behind the bug control, with the other technical sections.
- Node menu (right click on a node or a routine frame): **Show from here** draws only that branch, and a path bar above the diagram (or Esc) goes back. The branch is kept across readings. **Expand this branch** and **Collapse this branch** open or close one branch only.
- Diagram direction **Auto** (default) draws the diagram both ways and shows the one that fits the window at the larger scale. Top-down and Left-right fix the direction by hand.
- Diagram reading: WHEN is the label on the line from its CASE, not a second box. Edge labels stand on the editor background, so no line runs through them. Labels show the code as written — `<>`, `<fs>`, `=>`, `&` — in FLOW and in the Tools Logic diagram (no more `NE` or dots). In BSE a kept block keeps its ENDIF / ENDCASE / ENDLOOP.
- Theme: diagram colours come from the editor theme only, and a missing theme colour is reported by name. Routine frames follow the theme in every layout: light blue on light themes. The magnifier keeps the diagram colours. Dragging the diagram no longer selects text.
- Navigation: a click on a FLOW diagram label opens the code again. A click in a Tools diagram scrolls the editor that already shows that source instead of opening a second copy. Back (Alt+Left) returns from code opened from a diagram.
- Types: the hover of a name declared inline (`DATA(x) = …`) shows the declaring statement and the type SAP gives it. **Go to Type Definition** opens the `TYPES` declaration of a variable's type in its class or interface.
- Visual Debug: the separate Logic button (the Tools logic diagram of one method) is gone; Logic is a reading of the flow.
- Tools Logic follows the editor while it scrolls: when the source scrolled to is another method, its logic diagram replaces the shown one (before, only a cursor move did that). The Eclipse plugin's Tools window does the same from the ADT editor's scrolling; it is in the Eclipse plugin build 0.8.1.20261008145448.

## VS Code 0.8.1 — code diagrams and Visual Debug

### Analysis and source navigation

Metrics, UML, Calls, Logic and Value Origin read source through standard ADT and use bundled abaplint. Calls follows reached routines and enforces the selected depth during traversal; the default depth is 2. The entry routine is level 1 and each call adds one. A target at the boundary remains a leaf. Dynamic targets and unsupported constructs can remain unresolved; expand analysis warnings and copy the log for diagnostics.

Right-click an ABAP editor or object and choose a VERTEX Tools action. Tools opens beside the source and selects the method under the cursor. Click a linked label to open its source; Alt+Left returns through VS Code navigation history. Breakpoint object:line labels also open source.

### Visual Debug

- **Classes / Methods** selects how the call graph is shown. Depth and expansion are retained when switching.
- The separate **Logic** toggle embeds the standard **Tools Logic diagram** in the same panel. It starts from the active editor and follows the selected method, including changes to another ABAP object. Switch Logic off to return to the existing call graph.
- **Detach** continues a stopped program and disconnects, or cancels listening for a run. It is disabled when there is no debugger connection. Breakpoints are kept. **Exit program** is available when the program is stopped.
- The analysis status reports stage, source and parsed statement counts, and elapsed time every three seconds. Parsed counts describe analysis work, not executed steps. The bug button at the top right copies the diagnostic log.

### Tools Logic diagram

**Logic only** is on by default. It keeps branches, loops, procedure calls and control transfers; switch it off to show ordinary operations as well. Operations are shown individually. Nested IF / ELSEIF / ELSE branches retain their joins. RETURN points to the procedure end, and closing-line breakpoints remain part of FLOW.

A condition stays in one diamond, including its AND / OR terms. External calls are marked with ↗ and linked method names; nested call arguments are abbreviated. If the target cannot be resolved, navigation opens the call site.

Cursor and range selections highlight matching nodes. Selecting LOOP or ENDLOOP highlights the loop frame. The focused view drives scrolling; programmatic navigation is suppressed to avoid feedback.

Choose **Top-down** or **Left-right**, use the **10–100% zoom slider**, or press **Fit**. The lens is disabled at 70% and above; below that it magnifies up to an effective 70% scale. Changing the colour theme preserves zoom and scroll position. Controls and highlights use theme colours.

### Eclipse 0.8.1 export preparation

Prepared 0.8.1.qualifier bundle/feature metadata, the shared FLOW dependencies and an Eclipse Visual Flow Analysis command with Calls / Logic and ADT editor selection/source navigation. Eclipse retains its existing ACE backend contract; the VS Code frontend-analysis adapter and runtime Debug are not claimed ported. See [Eclipse export guide](eclipse/README.md).

### Eclipse Debug Monitor prototype

**VERTEX: Debug Monitor** observes an existing SAP ADT debug session using exported SAP `IAbapThread` / `IAbapStackFrame` and Eclipse debug events. It does not establish a second connection or change breakpoints. Open it from an ABAP editor context menu after starting the normal ADT debugger. It reads stopped frames and up to 100 top-frame variables in background jobs; Refresh retries the read. If multiple threads are present, choose one explicitly. Large displayed values are truncated at 2,000 characters, and variable children are not fetched recursively.

When an ABAP class frame supplies its class URI and absolute source line, the monitor passes that coordinate to the Tools Logic view. Include-local coordinates are not guessed. Editor selection remains available for source following. Step, Continue, terminate, recording, table expansion and frame-selection control remain in the normal ADT debugger for this prototype.

The installed SAP ADT 3.60 interfaces were inspected locally, and Java 21 compilation and archive packaging passed. No live debug session or light/dark runtime check has been performed. Install the test archive before using this as a release feature.


### Eclipse Tools: standard ADT analysis

Tools UML, metrics, Calls, Logic and Parts now use the shared VS Code frontend-analysis and abaplint parser in a browser worker. Source and package reads use the selected Eclipse project’s standard ADT session. These analysis views no longer require `/sap/bc/adt/vertex/class`, `/metrics`, `/flow` or `/versions` handlers. Versions/Diff, Review and other backend services retain their existing routes. Value Origin also uses standard ADT source and the shared abaplint worker. Eclipse/SAP runtime and light/dark rendering remain unverified.


Eclipse follow-up: corrected Debug Monitor / Visual Flow Analysis registration under `org.eclipse.ui.views`. Value Origin now reads standard ADT source and uses the shared abaplint worker; it no longer requests the custom origin endpoint or requires ZCL_VX_ADT_RES_FLOW. Java compilation and archive creation passed; live Eclipse/SAP behavior is pending.

Eclipse Origin fix: ADT metadata reads now send `Accept: */*`; source reads send `Accept: text/plain`, including class includes. This fixes the server’s “Accept header missing” rejection. Live SAP verification is pending.

Eclipse Tools fix: standard ADT object metadata uses `Accept: */*`, matching the VS Code ADT client; `application/xml` was rejected by servers requiring ADT vendor media types. Source reads remain `text/plain`. This Java transport change does not affect VS Code.

Eclipse ADT bridge: added String content handlers for standard SAP vendor XML metadata, including programs v3, classes and interfaces. Shared by Tools, Visual Flow Analysis, Debug Monitor and Origin; negotiated vendor XML versions are registered on response. This change is confined to Java transport. Live SAP verification is pending.

Eclipse browser bundle fix: UMD dependencies now receive the local module loader as `require`, fixing “require is not defined” during abaplint initialization. The VS Code runtime is unchanged.

Eclipse module loader: failed initialization no longer leaves partial exports in the cache. This prevents a failed abaplint load from turning subsequent requests into misleading “MemoryFile is not a constructor” errors. Restart the PDE runtime or installed Eclipse after updating generated resources.

Eclipse browser runtime: added the Buffer.from hex/UTF-8 operations used by abaplint built-in constants, allowing dependent class parsing to continue. Origin reports its ADT + abaplint engine correctly. VS Code runtime unchanged; live SAP verification pending.

Eclipse browser bundler: generated module imports now use a distinct loader name, avoiding collision with frontend-analysis’s SAP source load function. This fixes Calls palette and Logic module loading; shared VS Code analysis sources are unchanged.

Visual Debug Copy log now includes DEBUG HISTORY SLICE (recorded stops, selected-variable snapshots, watch reads, changes since prior reads, missing/error states) and DEBUG CONTEXT (the current assistant context). Export does not infer or carry forward values; a changed value does not identify an intervening culprit statement by itself.

Visual Debug assistant context now includes actual recorded value history (up to the context limit), with missing/error states. Watch reads always include the chosen variable alongside relevant operands; previously only the route reached chat despite recorded values being available.

Visual Debug replay slider now displays watch values read at the selected recorded stop, including missing/read-error states, rather than ignoring watch history and searching only routine scope snapshots.

## VS Code 0.8.3 — recorded values and AI debug context

Visual Debug brings the ABAP source, execution diagram and recorded variable values into one workspace.

1. Choose **Steps & values** and select a variable for BSE analysis. Relevant stop reads include the selected variable and related operands; routine snapshots provide additional scope values.
2. Use the history slider or replay buttons to revisit recorded stops. **Stack** shows the recorded location; **Variables** shows watch values read at that stop, or the available routine snapshot when there is no watch read.
3. Ask the assistant to analyse the run. Its context includes the execution route and actual variable history, with missing reads and errors identified. The value history is limited to 150 stops in assistant context.
4. Use **Copy log** to export the analysis, **DEBUG HISTORY SLICE** and **DEBUG CONTEXT** for a reproducible discussion.

BSE identifies code relevant to the selected value. Predict can skip irrelevant statements and loop tails. A recording contains values at captured stops, not every intermediate execution state; inferred steps are not measured variable values. Differences between two reads alone do not prove which intervening statement caused an error.

**Initials** is off by default. Enable it to display variables with initial values.
### Value Origin: selected assignment and Copy log

Selecting a variable on the left side of an assignment includes that assignment in its backward slice. Selecting an operand keeps the incoming-value analysis. This retains the selected calculation and its condition and dependencies in BSE. Copy log uses the VS Code host clipboard and displays success or failure instead of relying on webview clipboard permissions.

## VS Code 0.9.19 — Command Palette cleanup

Reduced the Command Palette to five global VERTEX entries: Open Transpiler Run..., Open Panel, VERTEX Tools, Add the VERTEX MCP server to Claude Code or Codex, and Get Started. ABAP editor actions remain available from their context menus; debugger stepping and system management remain in their dedicated UI.
# 2026-11-16 — Flow Context

Flow now has a Context view beside Steps. It shows which earlier conversation messages Jev included or excluded for each request, with a per-request estimate of tokens saved.
## VSIX 0.9.111

The VS Code extension version is 0.9.111. The VSIX is built after the version changes are approved.
## Open recorded tool results

Logs and Flow offer a link to open a saved tool result in the editor, including MCP results.

# 2026-11-30

Jev's topic comparison now considers whether a short request asks to translate or rephrase the previous answer, or changes the language of the ongoing conversation.

UI5/BSP Object Navigator searches text in checked files and folders, with results that open at the matching line.

UI5 Object Navigator can search application files for entity-set names from an OData service, show matching SADL CDS names and open the source at the matching line.

UI5 Object Navigator can expand a local OData V2 service to its registered Gateway classes and CDS named in its SADL model.

Object Navigator can browse a UI5 application's BSP files, show its UI5 ID and open text resources beside the tree.

The standalone VERTEX MCP server can connect to SAP again for BSP resources and transport reviews after the authentication changes.


# 2026-12-01

Orchestrator requests now show the MCP server start animation and status while ARC-1 starts, instead of showing the Jev tool-selection status for the whole wait.

A tool result or Bash output opened from the log is read only and no longer asks to be saved when it is closed.

A tool card in Flow opens the recorded result of a call made in that prompt, and no longer offers to open an object when the card is named after its tool.

A read whose source body the log does not keep offers the object itself beside its recorded result, so the current source can be opened from the log.

An object search answered without a model now appears in the log and in Flow as the search it ran, not as an answer out of nowhere.

A request that is only an object name no longer spends a decision call on whether it needs a web search.

One reply from Claude Code is recorded once, so the log and Flow no longer repeat a round for each part of the same message.

Token counts and cost now follow what a CLI reports for the whole run, including a run that ended in an error, instead of the much smaller numbers its streamed parts carry. A subscription run appears as an estimate (≈ $), not as a service bill.

Codex usage is costed at OpenAI's published list prices, with the long-context rates above 272K input tokens. A calculated price carries a * and the note under the totals says it is list price, not a bill; a model with no published rate stays without a cost instead of being guessed.

After the action guard stops a run, Claude Code is asked for a plain Markdown answer instead of the JSON envelope. It no longer repeats the same answer while the CLI asks again for a structured result, so the panel shows it once and Flow draws one round instead of four or five.

With a folder selected, its tools (Read, Glob, Grep, Edit, Write, Bash) are always offered to the executor in VERTEX Orchestrator mode; tool selection can no longer leave a folder request without them. Editing and commands still need the authorization the task gives. The SAP working package - reading, searching, writing and activating, from both VERTEX and the MCP server - is fixed the same way, so a request to change something is never left without the tools for it. Tool selection now decides only the specialities: transports, Git, diagnostics, lint, BSP and the runners.

VERTEX Orchestrator no longer decides from the wording of a request whether it may write or run anything. Those limits belong to the MCP server's own settings, to the folder approvals and to the panel switches, so a follow-up such as "try again" keeps the tools the task needs instead of silently losing them.

With answers logging on, Antigravity's thinking is now saved in the session log and shown in Logs and Flow as Thinking notes between its steps, as Claude Code's and Codex's already are. Before, it appeared only in the chat. Logs written earlier have no Antigravity thinking to show. When a request is stopped while the model is thinking, the thought it was writing is kept in the log too, for Antigravity and for Codex's reasoning summary; before, only the panel showed it.

Replays of Smart Debugger recordings made over MCP now take their code from Smart Debugger itself, read in the debugged session while recording, and no longer from ADT. Before, when the SAP system was configured in VERTEX, the code Smart Debugger sent was discarded in favour of ADT, and if ADT could not read it the replay showed an empty Source panel, as with the ZSDE2 recording of 12/20/2026. Smart Debugger now sends every include once per recording in every mode, F8 included, so SAP GUI DIAG works where ADT is absent. Opening a recording that holds no code for some includes now names them instead of showing an empty panel. Recordings made before keep no code and cannot be completed later; this needs the updated ZCL_SMD_AGENT_ENGINE in SAP.

VERTEX Smart Debugger can now record through SAP GUI DIAG without the chat, for a system with ADT but without SAP GUI Scripting, and where AI is not allowed. In **Calls**, **DIAG recording** opens a panel: **Find debugger** finds the ABAP Debugger with `Z_SMART_DEBUGGER_DIAG` loaded, **Trial run** records the program without values (calls only, or every line), and the list then shows each class, function group and program that ran with its methods or includes under it, customer code checked. Unchecking a method of a global class or a function module leaves out just that routine. Depth, Step over RFC and the values of a BSE slice complete the profile, which can be edited by hand and saved to a file. **Record** sets the profile and records with values until a breakpoint, the last statement of an event block, the end of the program or Stop; the recording opens in the same window. The SAP GUI DIAG server now also records F8_STEPS and flow blocks and sets a profile; `Z_SMART_DEBUGGER_DIAG` needs the matching Smart Debugger update for F8_STEPS.
