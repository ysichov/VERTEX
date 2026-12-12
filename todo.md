# TODO

## BSE, Derivation and Formula for external MCP agents

- Explore reusing the VERTEX analysis engine without an open debugger view. Start with History using recorded steps, values and sources from `smd_source`. Identify gaps when the recording or source is incomplete.
- For Static, investigate how to retrieve dependencies outside the executed path without ADT or RFC. Evaluate authorization-checked ABAP source reads through the debugger script, including whether the script must remain active. Report unresolved dependencies explicitly.

## Search ABAP source from VERTEX

- Verify **Search ABAP Source** in SAP Tools after installing the ADT resource. Search for `EmployeeBasicInfoSet` in one package and verify navigation to the matching line in a class implementation include.
- Extend native editor navigation to function group and interface includes. The Tools view currently shows the physical include around the match for those results.

## Replay and debug OData requests from VERTEX

Capture a request once, then reproduce the same case from VERTEX without reopening the UI and filling in the form. The workflow should cover read requests and business operations such as document posting, with an optional stop in the ABAP handler.

- **Save parameterized scenarios.** Import a request from browser network tools or SAP Gateway Client. Keep the method, service path, query options, relevant headers and body. Let the developer parameterize inputs such as employee, date range and posting fields. Keep credentials, session cookies and CSRF tokens out of saved scenarios.
- **Replay in the intended execution context.** Select the SAP system, client and authorized test identity. Reuse a supported authenticated session where possible. Show which identity runs the request or report when it cannot be confirmed. Fetch a fresh CSRF token for writes when required and use it in the same HTTP session. Preserve the original batch and changeset structure for UI requests sent via `$batch`.
- **Run with or without the debugger.** Save the breakpoint with the scenario. Resolve the service and EntitySet to a handler where possible, with manual selection of the ABAP object and line. Reuse the VERTEX debugger to set the external breakpoint and start listening before sending the request. Verify early whether the debugger can target another authorized user, including when Gateway and the backend are separate systems.
- **Show what happened.** Display HTTP status, response and duration, plus individual operation results for batch requests. Link to the handler and show whether the breakpoint was hit. Allow assertions on status, returned fields or business messages. For posting, capture the created document key when available. Require an explicit run for requests that change data and avoid automatic retries when the posting outcome is unknown.
- **Explore an ADT-run ABAP runner.** Use the internal GET in `ZMON_ODATA_COMPARE` as the starting point for a parameterized report. Verify on the target Gateway whether `CL_HTTP_CLIENT=>CREATE_INTERNAL` supports the required POST path, which user executes it, how CSRF is handled and whether the external breakpoint fires. Where supported, a local OData Client Proxy can exercise business logic in the same ABAP session. Use HTTP replay to check the UI request path and its session behavior.

Start with a saved GET for `EmployeeBasicInfoSet` that takes an employee and date interval and stops in the expected handler under a known test identity. Then replay a captured POST in a test client and verify the resulting business response and, for a posting case, the document it created. Use the same scenarios as repeatable checks for request analysis and debugger integration.

## Declarative skill workflows

- Generalize the VSIX workflow into a reusable skill pattern. A skill declares an ordered graph of steps: questions to Jev for routing or bounded decisions, local scripts for deterministic work, and questions to an LLM when synthesis or coding is needed. LLM steps may run in agent mode with tools and a required JSON result schema.
- Define typed inputs and outputs for each step, JSON schema validation, conditions and transitions, timeouts, cancellation, approvals, review gates, and logged decisions/results. Scripts receive only declared inputs; model output cannot become a shell command or file path without validation and the normal approval gate.
- Add a graphical flow editor and execution view: nodes for Jev questions, scripts, LLM/agent calls, review and approval gates; edges for conditional transitions. Show the active node, inputs, outputs, errors and replayable run history, and validate the graph before execution.
- Make post-Apply builds cancellable from chat and reflect their status in the review page. Extend tests for cancellation, malformed JSON, and invalid step transitions in the future generic executor.
