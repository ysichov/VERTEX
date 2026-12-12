# I retired my ABAP debugger. Then I needed it back.

In August 2025, Alice Vinogradova [wrote about the first version of my Smart Debugger](https://www.linkedin.com/pulse/how-retro-gamers-solved-time-travel-debugging-1995-why-vinogradova-acf8c/). She put a teenager playing a game on an emulator next to an SAP developer chasing a bug.

The teenager could rewind. The developer was adding another log statement.

I shared her article and made a small public commitment.

> And we will definitely add AI to v.2 and some visualizations with Graphs. To be continued...

At the time, I had a perfectly reasonable plan.

After seven years of building tools for SAP GUI, I was bringing them together in VERTEX, a project for VS Code and Eclipse. I'd move Smart Debugger there, add the graphs and AI I'd promised, and retire the original SAP GUI version.

For a few months, the retirement part went beautifully.

## What I took with me

The first thing I wanted in VERTEX was the rewind button from Alice's story.

Say you've just stepped past the line that applied a discount. Now you're staring at the new amount, wishing you'd written down the old one. With Smart Debugger, you could go back a step in the recording and look it up.

That answered one question. *What was the amount before the discount?*

But how did we get **that** amount in the first place?

## How much debugging could I do without starting the debugger?

Stepping through ABAP in the VS Code web debugger was painfully slow for me. I had the same frustration in Eclipse. The longer I waited between steps, the more interested I became in static analysis.

I already knew which number looked wrong. What if, instead of stepping forward through thousands of lines of ABAP, I could start with that number and work backwards?

That's the idea behind **Backward Symbolic Execution (BSE)** in VERTEX. Pick a field and VERTEX traces the assignments, method calls and conditions that could affect its value. It can do this from the source code alone, before you even press F8.

In **Flow**, I can see the relevant branches and calls. **Formula** shows me the calculation. If the price per unit looks suspicious, I can expand it in **Derivation** and follow it back to the database query that supplied it.

[Watch me trace the amount backwards in VERTEX](https://youtu.be/1bpdtiYL3i0).

## Which branch did SAP actually take?

Suppose the code has three different ways to calculate a discount. Static analysis can show me all three. What I wanted to know was which one SAP had used **this time**.

In VERTEX, I could switch from **Static** to **History** and see the path the program took, along with the values the debugger captured.

Which brought me right back to the slow part. I still had to *get* the recording.

## What if I ran the ABAP on my laptop?

That's how VERTEX ended up with a second Run button.

Next to **Run in SAP**, I added **Run with ABAP Transpiler**. Using the abaplint transpiler, VERTEX translates ABAP into JavaScript and runs it locally. I could set a breakpoint in the ABAP source, step through the pricing logic and record the whole calculation. Supported SELECTs could still read data from SAP.

For a calculation like the discount, that was a much faster way to experiment.

The abaplint transpiler is a separate open-source project that I integrated into VERTEX. It supports a subset of ABAP and the SAP runtime. That was enough for the pricing calculation, but reports that rely on SAP GUI controls like ALV can hit features the transpiler doesn't implement.

I wanted the speed of local debugging and the exact sequence of events the user saw in SAP.

## Smart Debugger comes out of retirement

So I went back to SAP GUI. I reopened the Smart Debugger project I'd closed a few months earlier and refactored it from end to end.

I had my fast debugger back. Now I missed the AI assistant I'd been using in VERTEX.

So I did a little prompt engineering. I had Smart Debugger turn the recording into a prompt, with instructions on how to read it. Each step was followed by the values recorded there. I could save the whole thing to a file or copy it to the clipboard and paste it into a chat.

It worked. I could ask my coding agent why the amount had changed.

What I really wanted was to type this and go make coffee.

> Run the freight pricing report with the discount scenario. Find the amount just before the discount. Show me the line that changed it and the values on either side.

The first word was the problem. *Run.*

I was still opening SAP, selecting the scenario, starting the debugger and delivering the evidence to the agent by hand.

Apparently, I was still a required component of the architecture.

## Wait. I'd already automated that part.

Then I remembered a project I'd worked on at my day job. I'd used SAP GUI Scripting to drive SAP from the outside.

And here I was, using ABAP Debugger Scripting to step through a program from the inside.

What if the first script could start the second one?

**SAP GUI Scripting** handles the part you'd recognize if you were looking over my shoulder. It opens SE38, fills in the selection screen and starts the report.

**ABAP Debugger Scripting** takes over inside SAP. My script steps through the code and records changes to variables. It keeps separate calls to the same method apart, so the third trip through a pricing routine doesn't get mixed up with the first.

Through **MCP**, the coding agent can look up a particular step, follow a variable through the recording and read the ABAP source. Even without an ADT connection, Smart Debugger can supply the source for the code it went through.

In VERTEX, I can click a step the agent cites and check its explanation against the recording.

## One run, two questions

On A4H I ran five scenarios of ZVERTEX_DEBUG_LAB. Each took 16 to 20 seconds and produced between 38 and 177 recorded steps. I also tried two standard reports with ALV output. In a separate test without ADT, Smart Debugger supplied the source.

Those timings are for the SAP GUI setup alone. A fair comparison would take the same tests in both IDEs.

As for that coffee break, twenty seconds barely gets me to the kitchen.

The part I like best happens ten minutes later.

I've got my answer about the discount. I'm looking at the calculation. Something else bothers me.

> Hang on. Was the fuel surcharge already included when we applied the discount?

The agent can go back through the same run. If the recording is incomplete or the value wasn't captured, we may need another run. Otherwise, SAP can stay exactly where it is.

## You can leave VERTEX closed

I spent months moving Smart Debugger into VERTEX. Now you can use it without ever installing VERTEX.

The MCP server talks directly to the debugger script. If you're logged in to SAP GUI for Windows, have permission to debug the report and have scripting enabled on both the client and server, you're three steps away.

1. **Save the [standalone debugger script](https://github.com/ysichov/Smart-Debugger#set-up)** in your SAP system as `Z_SMART_DEBUGGER_MCP`.
2. **Connect your coding agent.** Download [SAP GUI MCP](https://github.com/ysichov/SAP-GUI-MCP) and register `sap-gui-mcp.exe` as a local MCP server in Claude Code, Codex or any other agent that supports MCP over stdio.
3. **Ask it to debug your ABAP report.** Try the discount question from earlier. Ask the agent to run the report, record the execution and show you the exact step where the amount changed.

If I switch coding agents next year, the ABAP script stays right where it is.

## Surely somebody had already built this?

I went looking for an agent that could take care of that first word. *Run.*

[ADAM](https://github.com/ClementRingot/ADAM) can already run ABAP Unit tests through ADT and record what happens at each stop. [aibap.mcp](https://github.com/Hochfrequenz/aibap.mcp/blob/main/tools/guides/debugging.md) can run tests on its own too. But when I got to the SAP GUI section of its guide, a familiar character appeared.

The person who starts the program.

In [sapgui.mcp issue #796](https://github.com/Hochfrequenz/sapgui.mcp/issues/796), someone tried automating that part. They started an ADT listener, then sent F8 to SE38 through SAP GUI Scripting. The report ran. The listener timed out.

I'd come at it from the other direction. What if we left ADT out of this run entirely? SAP GUI Scripting could start the report and load a script inside the ABAP debugger. That script could record the variable changes for the agent to inspect later.

I went back to issue #796 and posted links to the server and the script.

I looked pretty hard for another public project that puts all three pieces together like this without ADT. I couldn't find one.

If you know of one, please drop a link in the comments. I'd love to see how someone else solved it.

I built a time machine for ABAP developers.

Then I let AI travel in it.

**Smart Debugger 2.0.**

To be continued...
