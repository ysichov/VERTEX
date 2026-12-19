// Global script for SAP GUI for Java. The launcher supplies the destination and session indexes.
(function () {
  var snapshot = { controls: [], skipped: 0, truncated: false };
  function visit(control, depth) {
    if (depth > 32 || snapshot.controls.length >= 2000) {
      snapshot.truncated = true;
      return;
    }
    var id = String(control.getId()), type = String(control.getType());
    snapshot.controls.push({ id: id, type: type, depth: depth });
    if (typeof control.getChildren !== "function") return;
    var children = control.getChildren();
    for (var i = 0; i < children.length && !snapshot.truncated; i++) {
      try { visit(children.elementAt(i), depth + 1); }
      catch (e) { snapshot.skipped++; }
    }
  }
  try {
    var connection = application.getChildren().elementAt(connectionIndex);
    var current = connection.getChildren().elementAt(sessionIndex);
    snapshot.session = String(current.getId());
    visit(current.findById("wnd[0]"), 0);
  } catch (e) { snapshot.error = String(e); }
  Java.type("java.nio.file.Files").writeString(Java.type("java.nio.file.Paths").get(destination),
    JSON.stringify(snapshot), Java.type("java.nio.file.StandardOpenOption").CREATE_NEW);
})();
