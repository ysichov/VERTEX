"use strict";

/* The editor column a source is already open in, whether its tab is in sight or behind another one; undefined: it is not open.
   Of several, the one in sight, then the one in the active column. */
function columnOf(vscode, uri) {
  const is = tab => tab?.input?.uri?.toString() === String(uri);
  const groups = (vscode.window.tabGroups?.all || []).filter(group => group.tabs.some(is));
  return (groups.find(group => is(group.activeTab)) || groups.find(group => group.isActive) || groups[0])?.viewColumn;
}

module.exports = { columnOf };
