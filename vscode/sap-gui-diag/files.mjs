/* Where VERTEX's DIAG router keeps its files: one folder of the user's own, per port its token file (token,
   pipe, pid) and its log. Shared by the router (router-host.mjs) and the MCP server that asks it. */
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_PORT = 3296;

/** VERTEX_DIAG_PORT as a port number; DEFAULT_PORT when unset. Throws for anything else. */
export function diagPort(value) {
  if (value === undefined || String(value).trim() === "") return DEFAULT_PORT;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`VERTEX_DIAG_PORT "${value}" is not a port number.`);
  return n;
}

export function routerFiles(port) {
  const base = process.env.LOCALAPPDATA ?? join(homedir(), ".local", "state");
  const dir = join(base, "VERTEX", "diag");
  return { dir, token: join(dir, `router-${port}.json`), log: join(dir, `router-${port}.log`) };
}
