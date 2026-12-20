"use strict";
// The class includes a run needs; test classes are not run.
const CLASS_PARTS = { definitions: "locals_def", implementations: "locals_imp", macros: "macros" };
/* abapGit's file name of an object: lower case, a namespace's slashes as #. A function group's part is
   <group>.fugr.<part>.abap. abaplint reads an object's kind and part from this name. */
function fileName(name, type, include = "main") {
  const base = name.toLowerCase().replace(/\//g, "#");
  if (type === "TYPE") return base + ".type.abap";
  if (type === "FUGR") return base + ".fugr." + include.toLowerCase().replace(/\//g, "#") + ".abap";
  if (type === "CLAS") return base + ".clas." + (include === "main" ? "" : CLASS_PARTS[include] + ".") + "abap";
  if (type === "INTF") return base + ".intf.abap";
  return base + ".prog.abap";
}
module.exports = { CLASS_PARTS, fileName };
