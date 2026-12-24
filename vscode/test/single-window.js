"use strict";
// LLM Providers and SAP Systems open one window and bring it forward the next time. A test wants a window of its own:
// what this returns opens it as the module's OPEN does, after closing the one the test before left open.
module.exports = open => {
  let close = () => {};
  return (vscode, ...rest) => {
    close();
    const closing = [];
    close = () => closing.splice(0).forEach(fn => fn());
    const window = { ...vscode.window, createWebviewPanel: (...args) => {
      const panel = vscode.window.createWebviewPanel(...args), own = panel.onDidDispose;
      panel.onDidDispose = fn => { closing.push(fn); return own?.call(panel, fn); };
      return panel;
    } };
    return open({ ...vscode, window }, ...rest);
  };
};
