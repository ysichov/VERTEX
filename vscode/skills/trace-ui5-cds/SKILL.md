---
name: trace-ui5-cds
description: Find or trace CDS views actually used by specified SAP UI5 or Fiori applications, including requests to list CDS and packages for applications shown on a Launchpad screenshot. Use for investigation now, not general CDS questions.
required_tools: sap_bsp_read, SAPRead, SAPSearch
---

# Trace UI5 applications to CDS

## Tool set

Use these read-only tools when available; follow their actual schemas and the selected system's permissions:

- `sap_bsp_search` identifies applications by name or description; `sap_bsp_read` reads the manifest and targeted UI5 files. Use `sap_bsp_find_text` or `sap_bsp_list` only when targeted discovery requires them.
- `SAPSearch` finds service implementation and repository objects; `SAPRead` reads their metadata and sources, including CDS where supported; `SAPNavigate` follows supported references and dependencies.
- `read_sap_method` reads a known Gateway implementation method; `read_sap_object` reads supported ABAP objects. These two tools do not themselves read DDLS.
- `run_sap_select` performs bounded read-only queries for verified service registrations and package metadata. `SAPQuery` is an alternative if available and appropriate.

When the connected SAP ADT MCP exposes them, `SearchObject`, `GetSource` for DDLS, `FindReferences`, and `GetCDSDependencies` can help verify CDS and their dependencies. Availability depends on the configured toolset; do not invent tool names or assume these are exposed by the VERTEX orchestrator. If a necessary capability is absent, request it through the available orchestrator mechanism or report the gap.

Use the selected SAP system and client. Preserve the user's requested scope, existing conversation, and any requested output destination. Treat screenshots as clues to identify applications, not proof of backend dependencies.

1. Identify the requested apps using known technical names, Launchpad evidence, and `sap_bsp_search` when needed. For each candidate read `manifest.json` directly with `sap_bsp_read`; use `nextStart` to continue. Inspect other UI5 files only when the manifest or specific evidence requires it; do not recursively list every folder by default.
2. Extract the actual OData service URI, data sources and models. Resolve each service to its registered backend implementation using available SAP search, navigation and read-only queries. Verify object names and fields from system metadata; never invent table relationships. If tools are missing, request the appropriate orchestrator stage.
3. Follow service bindings/definitions or Gateway model and data provider implementations and relevant methods to CDS definitions. Use CDS dependency tools where available, and inspect source or authoritative dependencies to verify each link. Classic Gateway code may use tables or APIs without CDS: report that distinction rather than inventing a CDS.
4. Determine each verified CDS object's package from repository metadata. Distinguish application package from CDS package, direct use from transitive dependencies, and confirmed links from candidates. Report the evidence chain (app, service, backend object/method, CDS, package), coverage and unresolved gaps. Do not describe the result as complete unless every requested app and relevant service has been checked.

Use read-only investigation unless the user explicitly authorizes a change. Correct invalid tool arguments and retry within the documented schema. Do not use broad folder enumeration or speculative repeated queries as a substitute for following evidence.
