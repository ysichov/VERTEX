# SAP GUI for Java screen probe

Run from the repository root with Node.js and an open SAP GUI for Java session with scripting enabled. Use a new script name for each capture.

1. Run `node probe/gui-java/probe.js prepare ~/scripts/vertex-screen-1.js 0 1`. Save the printed JSON path. The two numbers are zero-based connection and session positions at playback time. Use `0 0` for the first session. Positions may change when windows close and can differ from SAP IDs.
2. In SAP GUI choose Scripts → Scripting, open the generated file as a global script and play once. It traverses wnd[0] and writes IDs, types and depths to a new file in a private temporary directory. It never reads field values. IDs can reveal technical names. Keep the file local.
3. Run `node probe/gui-java/probe.js verify "/path/printed/in/step/1/screen.json"`. The VS Code extension's MCP client starts a local stdio server, discovers sap_screen, calls it and compares the entire response with the file. Check skipped and truncated before interpreting the counts.

This developer probe reads one snapshot. It does not register a chat server, poll the session, inspect shell contents or issue SAP commands.

## Smart Debugger experiment on macOS

The steps below describe a separate live test with SAP GUI for Java 8.10 rev 10 and the saved Z_SMART_DEBUGGER_MCP script. The screen probe above remains read-only.

1. In the ABAP editor for ZVERTEX_DEBUG_LAB, selecting the Debugging menu item with `GuiMenu.select()` opened a selection screen. Execute (F8) stopped at START-OF-SELECTION on line 1. The editor, program and debugger occupied three separate sessions. Identify the debugger window before calling its scripting API. Reading every session synchronously previously stalled in `getActiveWindow()` at `checkToken()`.
2. In the debugger, `MAIN_TAB_SCRIPT.select()` and pressing BUT_SCRIPT_LOAD worked. Choose Database. In this test we entered Z_SMART_DEBUGGER_MCP in the Script Name field through the UI. Matching only the suffix TPDA_SCRIPT_KEY-SCRIPTNAME returned an object without setText. Check for a writable GuiCTextField. Verify the loaded name and unmodified editor before selecting RADIO_DIRECT and pressing BUT_START once.
3. The panel was under `wnd[0]/dialogshell/shell`. Traversing only the Windows path `wnd[0]/shellcont` missed it. Identify the SapToolBarWrapper by the SMD_MCP_V1 button ID. The two SapTextEditWrapper controls in splitter order are request and snapshot. Read the second with `getText()`. Check PROTOCOL, REVISION, STATUS and STACK before acting.
4. Save the initial snapshot. Call `pressButton("F8")` on the MCP toolbar once per requested block. Reacquire controls after each round trip. The first trace stopped at a breakpoint on line 11. The next trace waited while the report displayed a classic list. Back (F3) in the **report** window released the waiting read in the debugger. Check the visible screen before returning from a list. Never resend F8 on a timeout.
5. Keep each revision once. Pass each nonempty MCP_TRACE to `vscode/sap-debug-history.js` via importMcpBlock with a common recording_id, the preceding initial_state and initial_stack. Verify the resulting timeline with load and list. Keep raw snapshots and recordings outside the repository. They can contain application data and source.

The observed revisions were 1 (initial), 2 (breakpoint, 1 position) and 3 (ended, 172 positions). The replay contained 173 positions across 20 includes. TRACE_SOURCES was empty, so only partial source from the report snapshots was available. Paging, automatic list handling and live VS Code chat integration remain unverified.
