# How I connected an AI coding agent to the ABAP Debugger through SAP GUI

An AI coding agent sets a breakpoint in SE38 and starts a report. The ABAP Debugger opens. The agent asks SAP GUI for the value of a variable and gets told the session is busy. What should it do next?

That is the problem behind [Hochfrequenz’s sapgui.mcp issue #796](https://github.com/Hochfrequenz/sapgui.mcp/issues/796), opened in July 2026. One proposal was to wrap the whole operation in a single tool call. Run to a breakpoint, capture the requested variables and let the program continue without leaving a debugger window for a person to dismiss.

A snapshot would tell me that a total was wrong at a particular line. I wanted to go one step further.

> During this particular run, where did the total first diverge from the expected value? Show me the statement and the values on either side of it.

I also wanted to ask that question **after the report had finished**, on a system where I had an SAP GUI session and no ADT connection configured.

## Why the session matters

Three projects document different parts of the problem.

- In an October follow-up to [issue #796](https://github.com/Hochfrequenz/sapgui.mcp/issues/796), the author armed an ADT listener before triggering a report from SE38 through SAP GUI Scripting. The report printed the incremented counter and the listener timed out. The author also reported that the HTTP control test was inconclusive, so the experiment leaves open why the listener missed the run.
- [sapgui-java-mcp](https://github.com/christianguenter2/sapgui-java-mcp) documents a limitation of SAP GUI for Java. The scripting API blocks while the debugger holds the session. That matters if the next command is supposed to travel through the same blocked call.
- In [ADAM pull request #1](https://github.com/ClementRingot/ADAM/pull/1), the team found that sessions opened from SAP Logon missed ADT external breakpoints in their tests. A new session opened through **SM51 → Goto → Remote Logon → Normal** after arming the capture did stop. In that workflow, the agent relays the instructions and a person runs the code in the new window.

I wanted to keep the existing SAP GUI for Windows logon. My approach was to split the job at the point where the report stops. GUI automation starts the run. An ABAP script inside the debugger takes over the stepping and records what changes. The agent can then query the recording through the Model Context Protocol (MCP).

## Two scripts with different jobs

[SAP GUI Scripting](https://help.sap.com/docs/SUPPORT_CONTENT/atopics/3354081614.html) lets an external program operate SAP GUI. My C# server uses the Windows COM interface to open SE38, inspect the selection screen, enter values and run a report. It can read the resulting list or ALV grid. That gives the agent the same visible result I would see.

[ABAP Debugger Scripting](https://help.sap.com/saphelp_snc700_ehp01/helpdata/en/68/c9bbb62be34d2eaac1c5d3ccd2ba48/content.htm?no_cache=true) runs inside the debugger. From there a script can step through the program, inspect the call stack and read variables. I had already used that interface in [Smart Debugger](https://github.com/ysichov/Smart-Debugger) to keep a history of execution.

There was still a practical problem. The COM call that sends F8 can block until SAP returns control. I send F8 from a separate COM apartment so the server can keep watching for the debugger window. Once it appears, the server loads the saved script on the debugger’s Script tab. From then on, it communicates with the script through two text controls in that window.

## Turning two text controls into a protocol

The debugger script, `Z_SMART_DEBUGGER_MCP`, opens a compact panel. The C# server recognizes it by a toolbar marker, `SMD_MCP_V1`. One text control accepts a target. The other exposes a JSON snapshot. Toolbar actions tell the script what to do.

For example, the server reads the current revision, requests a step and then reads the resulting state. If the snapshot is too large for one transfer, the server retrieves successive pages of the same buffer. Reading another page leaves the program at the same statement.

That distinction matters. Suppose a table has just changed and I need three reads to retrieve the result. If the program advanced between reads, I could end up analyzing a table that never existed.

The agent needs an MCP client that supports local stdio servers. It can ask for the history of a variable without knowing which SAP GUI window or control holds the data.

## A report run you can inspect twice

Here is a small exercise using my test report, `ZVERTEX_DEBUG_LAB`. Substitute a report with a selection screen from your own development system if you don't have the lab installed.

First, I ask the agent to inspect the selection screen. These are the arguments to `sap_run_report`.

```json
{"program":"ZVERTEX_DEBUG_LAB","screen_only":true}
```

Once I know the technical field names, I can select a scenario. For a standalone client without ADT, I also ask the server to include the source.

```json
{"program":"ZVERTEX_DEBUG_LAB","selection":{"P_MULTI":"X"},"sources":true}
```

The server opens its own SAP GUI session and starts the report. By default recording begins at the first statement. If I supply line breakpoints, recording starts at the first one reached. That is useful when the interesting calculation comes after a long initialization.

The result includes a `run_id`. Now I can ask the agent a follow-up question without executing the report again.

> Use the recorded run only. Find the assignment that produced the final total. Follow the variable backwards through its recorded changes. Show the previous value, the new value and the source statement for each change. Tell me if the recording is incomplete.

The agent can query `smd_history` by variable, object or line and use `smd_source` to read a captured include. If the same statement ran fifty times in a loop, the source line identifies the statement and the **recorded step identifies the iteration**. In VERTEX I can click a step citation to inspect the evidence myself.

## What happens during F8

Sending one MCP request for every ABAP statement would make the agent responsible for the stepping loop. Instead, the debugger script does that work inside SAP. In recording mode, F8 collects a block of up to 1,000 positions. A breakpoint or a data volume limit can end a block earlier. The server joins the blocks into one numbered history.

An early version had a subtle flaw. After 80 seconds the server would let the report continue without tracing it. The final list could look perfectly normal while the recording missed the very calculation I wanted to inspect.

I changed the server to renew its waiting period whenever a block arrives. A report can now keep recording past the old deadline. If progress stalls for 130 seconds, the server returns an incomplete result. Client timeouts still apply. I check both `status` and `complete`, and I check for truncated values before drawing conclusions from anything missing.

## What I tested

On an A4H system I ran five scenarios of the lab report. The recordings ranged from 38 to 177 steps and the runs took 16 to 20 seconds each. I also tested recording from a breakpoint in SE38 and ran two standard reports with ALV output. Smart Debugger supplied the source in the test without ADT.

Those short runs established that the pieces worked together. A run past the old deadline is still needed to verify the timing change on a live system.

## Trying it on your system

You need SAP GUI for Windows, scripting enabled on the server and client, an authenticated session and authorization to debug the program. Save the [debugger script](https://github.com/ysichov/Smart-Debugger#set-up) in the SAP system and register [SAP-GUI-MCP](https://github.com/ysichov/SAP-GUI-MCP) with your MCP client. A typical local configuration looks like this.

```json
{
  "mcpServers": {
    "sap-gui": {
      "command": "C:\\Tools\\sap-gui-mcp.exe"
    }
  }
}
```

In [VERTEX](https://github.com/ysichov/VERTEX), choose **GUI<->ABAP Script** in the chat panel. If a matching system is configured, VERTEX can read source through ADT. Otherwise it asks Smart Debugger to capture the source with the run.

Start with a read-only report that has a selection screen. Reports that start immediately from SE38 cannot be recorded through this workflow. The report executes for real, including any database updates. Recordings under `%LOCALAPPDATA%\SAP-GUI-MCP\runs` may contain source code and business data. Consider what your agent will send to its model before choosing a test case.

The most useful change in my own debugging workflow is what happens when I think of a better question ten minutes later. I can go back to the same execution, follow a different variable and check the agent's explanation against the exact step it cited.

Have you used SAP GUI Scripting to communicate with a running ABAP Debugger script? I'd be interested in how you handled the handoff between the two sessions.
