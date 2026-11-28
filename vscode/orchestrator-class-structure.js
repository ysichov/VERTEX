"use strict";

// Bound only whole global-class reads. Local includes and explicitly narrowed reads
// have their own semantics and must not be silently replaced.
function summarize(name, args, result) {
  const kind = String(name === "SAPRead" ? args?.type : args?.object_type || "").toUpperCase();
  if (kind !== "CLAS" || !["SAPRead", "read_sap_object"].includes(name)) return result;
  if (args?.method || args?.grep || args?.lineStart != null || args?.lineEnd != null || args?.action || args?.format || args?.version || args?.include && String(args.include).toLowerCase() !== "main") return result;
  const source = typeof result === "string" ? result : result && typeof result.source === "string" ? result.source : null;
  if (source == null || Buffer.byteLength(source, "utf8") <= 1024) return result;
  const lines = source.split(/\r?\n/);
  const objectName = String(args.name || args.object_name || "").toUpperCase();
  const start = lines.findIndex(line => {
    const match = /^\s*CLASS\s+(\S+)\s+DEFINITION\b(?!.*\b(?:DEFERRED|LOAD)\b)/i.exec(line);
    return match && match[1].replace(/\.$/, "").toUpperCase() === objectName;
  });
  const end = start < 0 ? -1 : lines.findIndex((line,index)=>index>start && /^\s*ENDCLASS\s*\./i.test(line));
  const definition = end >= 0 ? lines.slice(start,end+1).join("\n") : "";
  const limit = 12000;
  const methods = [...new Set([...source.matchAll(/^\s*METHOD\s+([\w/~]+)\s*\./gim)].map(match=>match[1]))].slice(0,200);
  return {object_type:"CLAS",object_name:objectName,view:"class_structure",source_bytes:Buffer.byteLength(source,"utf8"),
    definition:definition.slice(0,limit),definition_truncated:definition.length>limit,definition_found:end>=0,
    implementation_methods:methods,methods_may_be_incomplete:methods.length>=200,
    note:"Full class source was withheld by VERTEX Orchestrator because it exceeds 1 KiB. Refine the search: use a selected tool to read a named method, search the source, or request a line range. The definition alone does not prove which data sources are used."};
}

module.exports = {summarize};
