// VERTEX bridge for SAP GUI for Java: a global script that answers SAP GUI Scripting calls from VERTEX.
// The launcher puts bridgeToken, bridgeFile and bridgeVersion in front of this text. Written for the
// script engine of SAP GUI for Java (ECMAScript 5.1 with Java access).
(function () {
  var Files = Java.type("java.nio.file.Files"), Paths = Java.type("java.nio.file.Paths");
  var StandardCopyOption = Java.type("java.nio.file.StandardCopyOption");
  var PosixFilePermissions = Java.type("java.nio.file.attribute.PosixFilePermissions");
  var InetAddress = Java.type("java.net.InetAddress"), ServerSocket = Java.type("java.net.ServerSocket");
  var Thread = Java.type("java.lang.Thread"), JString = Java.type("java.lang.String");
  var Integer = Java.type("java.lang.Integer"), Long = Java.type("java.lang.Long"), JDouble = Java.type("java.lang.Double");
  var JBoolean = Java.type("java.lang.Boolean"), ObjectArray = Java.type("java.lang.Object[]");
  var UTF8 = Java.type("java.nio.charset.StandardCharsets").UTF_8;
  var app = application, server = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
  var LIMIT = 4000;

  function fail(message) { throw new Error(message); }

  // A COM-style member name (Text, SubType, FindById) matched against the Java wrapper's methods.
  function method(target, names, count) {
    var methods = target.getClass().getMethods();
    for (var n = 0; n < names.length; n++)
      for (var i = 0; i < methods.length; i++) {
        var m = methods[i];
        if (String(m.getName()).toLowerCase() === names[n] && m.getParameterCount() === count) {
          try { m.setAccessible(true); } catch (e) { }
          return m;
        }
      }
    return null;
  }

  function argument(type, value) {
    var name = String(type.getName());
    if (value === null || value === undefined) return null;
    if (name === "int" || name === "java.lang.Integer") return Integer.valueOf(Math.round(Number(value)) | 0);
    if (name === "long" || name === "java.lang.Long") return Long.valueOf(String(Math.round(Number(value))));
    if (name === "double" || name === "java.lang.Double") return JDouble.valueOf(Number(value));
    if (name === "boolean" || name === "java.lang.Boolean") return JBoolean.valueOf(value === true || value === "X" || value === "true");
    if (name === "java.lang.String") return new JString(String(value));
    return value;
  }

  // A member path such as Info.SystemName or ActiveWindow.SendVKey: the parts before the last are read as properties.
  function invoke(target, member, args, setter) {
    var parts = String(member).split(".");
    for (var p = 0; p < parts.length - 1; p++) {
      target = one(target, parts[p], [], false);
      if (target === null || target === undefined) fail(parts.slice(0, p + 1).join(".") + " is empty");
    }
    return one(target, parts[parts.length - 1], args, setter);
  }

  function one(target, member, args, setter) {
    var lower = String(member).toLowerCase();
    var names = setter ? ["set" + lower] : args.length ? [lower, "get" + lower] : ["get" + lower, "is" + lower, lower];
    var m = method(target, names, args.length);
    if (!m) fail("No " + (setter ? "settable " : "") + member + " with " + args.length + " arguments on " + String(target.getClass().getSimpleName()));
    var types = m.getParameterTypes(), values = new ObjectArray(args.length);
    for (var i = 0; i < args.length; i++) values[i] = argument(types[i], args[i]);
    try { return m.invoke(target, values); }
    catch (e) {
      var cause = e.getCause ? e.getCause() : null;
      fail(String(member) + ": " + String(cause ? cause : e));
    }
  }

  function isWrapper(value) { return value !== null && typeof value === "object" && method(value, ["getid"], 0) !== null && method(value, ["gettype"], 0) !== null; }

  // What goes back to VERTEX: plain values, controls as their id and type, collections as arrays.
  function plain(value, depth) {
    if (value === null || value === undefined) return null;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
    if (value instanceof JString) return String(value);
    if (value instanceof Java.type("java.lang.Number")) return Number(value);
    if (value instanceof JBoolean) return value.booleanValue();
    if (depth > 2) return String(value);
    var list = [], i;
    if (value.getClass && value.getClass().isArray()) {
      for (i = 0; i < value.length && i < LIMIT; i++) list.push(plain(value[i], depth + 1));
      return list;
    }
    if (isWrapper(value)) return { $id: String(value.getId()), $type: String(value.getType()) };
    var items = elements(value);
    if (items === null) return String(value);
    for (i = 0; i < items.length; i++) list.push(plain(items[i], depth + 1));
    return list;
  }

  // The members of a SAP GUI collection, a Java list or an array; null for anything else.
  function elements(value) {
    var list = [], i;
    if (value === null || value === undefined || typeof value !== "object") return null;
    if (value.getClass && value.getClass().isArray()) {
      for (i = 0; i < value.length && i < LIMIT; i++) list.push(value[i]);
      return list;
    }
    var length = method(value, ["getlength", "getcount", "size"], 0), at = method(value, ["elementat", "item", "get"], 1);
    if (length && at) {
      var count = Number(length.invoke(value, new ObjectArray(0)));
      for (i = 0; i < count && i < LIMIT; i++) {
        var index = new ObjectArray(1);
        index[0] = argument(at.getParameterTypes()[0], i);
        list.push(at.invoke(value, index));
      }
      return list;
    }
    if (value instanceof Java.type("java.lang.Iterable")) {
      var iterator = value.iterator();
      while (iterator.hasNext() && list.length < LIMIT) list.push(iterator.next());
      return list;
    }
    return null;
  }

  // A full id (/app/con[0]/ses[1]/wnd[0]/usr), optionally with an id relative to it. Null when there is no such control.
  function resolve(path, relative) {
    var target;
    try {
      target = path === "/app" ? app : app.findById(path);
      if (target && relative) target = target.findById(relative);
    } catch (e) { return null; }
    return target || null;
  }
  function required(request) {
    var target = resolve(request.path, request.id);
    if (!target) fail("No SAP GUI object " + request.path + (request.id ? "/" + request.id : ""));
    return target;
  }

  function read(target, name) {
    try { return plain(invoke(target, name, [], false), 0); } catch (e) { return ""; }
  }

  // The wrapper's own session: busy while a round trip runs, when any other call on it waits.
  function busy(target) {
    for (var type = target.getClass(); type !== null; type = type.getSuperclass()) {
      var fields = type.getDeclaredFields();
      for (var i = 0; i < fields.length; i++) {
        if (String(fields[i].getName()) !== "mSession") continue;
        fields[i].setAccessible(true);
        var session = fields[i].get(target);
        if (session === null) return false;
        var locked = session.getClass().getMethod("isEventQueueLocked");
        locked.setAccessible(true);
        return locked.invoke(session, new ObjectArray(0)) === true || String(locked.invoke(session, new ObjectArray(0))) === "true";
      }
    }
    fail("No session found for " + String(target.getId()));
  }

  function children(target) {
    var list = target.getChildren ? target.getChildren() : null;
    if (list === null || list === undefined) return [];
    var count = list.getLength ? Number(list.getLength()) : Number(list.size()), found = [];
    for (var i = 0; i < count; i++) found.push(list.getLength ? list.elementAt(i) : list.get(i));
    return found;
  }

  // Every descendant in tree order with the asked properties, one request for a whole screen.
  function walk(target, names, depth, limit) {
    var found = [], truncated = false;
    function visit(item, level) {
      if (found.length >= limit) { truncated = true; return; }
      var row = { depth: level };
      for (var n = 0; n < names.length; n++) row[names[n]] = read(item, names[n]);
      found.push(row);
      var container = false;
      try { container = item.isContainerType(); } catch (e) { }
      if (!container || level >= depth) return;
      var list;
      try { list = children(item); } catch (e) { return; }
      for (var i = 0; i < list.length; i++) visit(list[i], level + 1);
    }
    var list = children(target);
    for (var i = 0; i < list.length && !truncated; i++) visit(list[i], 1);
    return { items: found, truncated: truncated };
  }

  function answer(request) {
    if (request.op === "ping") return { version: bridgeVersion };
    if (request.op === "stop") { server.close(); return { stopped: true }; }
    // Every window with its id and whether it is busy. Nothing here waits for a busy window: SAP GUI for Java holds
    // every call on a window while its round trip runs, findById included.
    if (request.op === "sessions") {
      var windows = [], connections = children(app);
      for (var c = 0; c < connections.length; c++) {
        var list = children(connections[c]);
        for (var w = 0; w < list.length; w++) windows.push({ id: String(list[w].mScriptObject.getId()), busy: busy(list[w]) });
      }
      return windows;
    }
    if (request.op === "find") {
      var found = resolve(request.path, request.id);
      return found ? { $id: String(found.getId()), $type: String(found.getType()) } : null;
    }
    var target = required(request);
    if (request.op === "get") {
      var values = {};
      for (var i = 0; i < request.names.length; i++) values[request.names[i]] = read(target, request.names[i]);
      return values;
    }
    if (request.op === "call") return plain(invoke(target, request.member, request.args || [], false), 0);
    if (request.op === "set") { invoke(target, request.member, [request.value], true); return null; }
    if (request.op === "busy") return busy(target);
    // A collection member such as Entries, each element with the asked properties.
    if (request.op === "list") {
      var members = elements(invoke(target, request.member, request.args || [], false)) || [], rows = [];
      for (var e = 0; e < members.length; e++) {
        var row = {};
        for (var k = 0; k < request.names.length; k++) row[request.names[k]] = read(members[e], request.names[k]);
        rows.push(row);
      }
      return rows;
    }
    if (request.op === "walk") return walk(target, request.names || ["Id", "Type"], request.depth || 64, request.limit || LIMIT);
    fail("Unknown operation " + request.op);
  }

  function serve(socket) {
    var reply;
    try {
      socket.setSoTimeout(10000);
      var input = new java.io.BufferedReader(new java.io.InputStreamReader(socket.getInputStream(), UTF8));
      var request = JSON.parse(String(input.readLine()));
      socket.setSoTimeout(0);
      if (request.token !== bridgeToken) reply = { error: "Wrong token" };
      else reply = { result: answer(request) };
    } catch (e) { reply = { error: String(e && e.message ? e.message : e) }; }
    try {
      var output = socket.getOutputStream();
      output.write(new JString(JSON.stringify(reply) + "\n").getBytes(UTF8));
      output.flush();
    } catch (e) { }
    try { socket.close(); } catch (e) { }
  }

  // Only the user who started VERTEX can read where the bridge listens and its token.
  var file = Paths.get(bridgeFile), temporary = Paths.get(bridgeFile + ".partial");
  Files.deleteIfExists(temporary);
  Files.createFile(temporary, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
  Files.writeString(temporary, new JString(JSON.stringify({ port: server.getLocalPort(), version: bridgeVersion })));
  Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);

  var listener = new Thread(function () {
    while (!server.isClosed()) {
      var socket;
      try { socket = server.accept(); } catch (e) { break; }
      // A call on a busy session waits for it, so every request has a thread of its own.
      (function (accepted) {
        var worker = new Thread(function () { serve(accepted); }, "VERTEX bridge request");
        worker.setDaemon(true);
        worker.start();
      })(socket);
    }
  }, "VERTEX bridge");
  listener.setDaemon(true);
  listener.start();
})();
