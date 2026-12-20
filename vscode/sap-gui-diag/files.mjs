/* Where VERTEX's DIAG router keeps its files: one folder of the user's own, per port its token file (token,
   pipe, pid) and its log. Shared by the router (router-host.mjs) and the MCP server that asks it. */
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** A hash of the router's code: its own files and the vendored DIAG reader. A running router of other code is an
    older (or newer) VERTEX's, and is replaced. */
export function codeVersion() {
  const here = dirname(fileURLToPath(import.meta.url));
  const vendor = join(here, "..", "vendor", "sap-ui-automation-diag");
  const files = [join(here, "router-host.mjs"), join(here, "files.mjs"),
    ...["core", "diag", "sapgui-diag"].flatMap((d) => readdirSync(join(vendor, d)).filter((f) => f.endsWith(".js")).sort().map((f) => join(vendor, d, f)))];
  const hash = createHash("sha256");
  for (const file of files) hash.update(readFileSync(file));
  return hash.digest("hex").slice(0, 16);
}

export const DEFAULT_PORT = 3296;

/** VERTEX_DIAG_PORT as a port number; DEFAULT_PORT when unset. Throws for anything else. */
export function diagPort(value) {
  if (value === undefined || String(value).trim() === "") return DEFAULT_PORT;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`VERTEX_DIAG_PORT "${value}" is not a port number.`);
  return n;
}

/** VERTEX_DIAG_RESTART, set by VERTEX from vertex.chat.sapGuiDiagRestart: "true"/"1" replaces a router of other code
    without asking, even with SAP GUI logons on it; "false"/"0" or unset asks. Anything else is refused. */
export function diagRestart(value) {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "" || v === "0" || v === "false") return false;
  if (v === "1" || v === "true") return true;
  throw new Error(`VERTEX_DIAG_RESTART "${value}" is not true or false.`);
}

export function routerFiles(port) {
  const base = process.env.LOCALAPPDATA ?? join(homedir(), ".local", "state");
  const dir = join(base, "VERTEX", "diag");
  return { dir, token: join(dir, `router-${port}.json`), log: join(dir, `router-${port}.log`) };
}
