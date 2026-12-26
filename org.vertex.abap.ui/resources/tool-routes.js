(function(root){
"use strict";
function upper(value) { return encodeURIComponent(String(value || "").toUpperCase()); }
const SERVICES = {

  table: {
    page: "table.html",
    title: "SelecTor",
    // name, rows, query
    load: function (args) {
      let p = "/sap/bc/adt/vertex/table/" + upper(args[0])
            + "?rows=" + encodeURIComponent(args[1] || 100);
      if (args[2]) {
        p += "&" + args[2];
      }
      return p;
    },
    // name - the Fields view of a table or structure, .INCLUDE rows kept
    fields: function (args) {
      return "/sap/bc/adt/vertex/fields/" + upper(args[0]);
    },
    // table, taken, rows, query, cross, build
    join: function (args) {
      let p = "/sap/bc/adt/vertex/join/" + upper(args[0]);
      let n = 0;
      // The resource stops at the first missing t-parameter, so the numbering
      // has to be contiguous however gappy the list arrives.
      String(args[1] || "").split(",").forEach(function (raw) {
        const name = raw.trim();
        if (!name) {
          return;
        }
        n++;
        p += (n === 1 ? "?" : "&") + "t" + n + "=" + upper(name);
      });
      [args[2] > 0 ? "rows=" + args[2] : "", args[3] || "", args[4] || "", args[5] || ""]
        .forEach(function (part) {
          if (!part) {
            return;
          }
          p += (n === 0 && p.indexOf("?") === -1 ? "?" : "&") + part;
        });
      return p;
    }
  },

  // Object Navigator: the SE80 tree of a package, a class or an interface.
  navigator: {
    page: "navigator.html",
    title: "Object Navigator",
    // name, type, node - a node of a program's tree, a local class unfolded
    load: function (args) {
      return "/sap/bc/adt/vertex/navigator/" + upper(args[0]) + "?type=" + encodeURIComponent(String(args[1] || "").toUpperCase())
        + (args[2] ? "&node=" + encodeURIComponent(args[2]) : "");
    }
  },

  metrics: {
    page: "metrics.html",
    title: "Metrics",
    // name, type - the ADT type travels with its subtype, CLAS/OC
    load: function (args) {
      let p = "/sap/bc/adt/vertex/metrics/" + upper(args[0]);
      if (args[1]) {
        p += "?type=" + encodeURIComponent(args[1]);
      }
      return p;
    },
    class: function (args) {
      return "/sap/bc/adt/vertex/" + (String(args[1]).toUpperCase() === "DEVC" ? "package/" : "class/") + upper(args[0]);
    },
    // name, type, mode, include, unit, expand, depth. The include comes for
    // the scheme, because it is what identifies the code: for a class it is
    // the method's own include, for a program it is not. The flow is about
    // the whole object and names neither.
    flow: function (args) {
      let p = "/sap/bc/adt/vertex/flow/" + upper(args[0])
            + "?mode=" + encodeURIComponent(args[2] || "scheme");
      if (args[3]) {
        p += "&include=" + encodeURIComponent(args[3]);
      }
      if (args[1]) {
        p += "&type=" + encodeURIComponent(args[1]);
      }
      if (args[4]) {
        // A method is named CLASS=>METHOD, which an untouched query string
        // would split at the equals sign.
        p += "&unit=" + encodeURIComponent(args[4]);
      }
      if (args[5]) {
        p += "&expand=" + encodeURIComponent(args[5]);
      }
      if (args[6]) {
        p += "&depth=" + encodeURIComponent(args[6]);
      }
      // The calculated path only, as ACE draws it in SAP GUI by default.
      if (args[7]) {
        p += "&calc=X";
      }
      // Every event, form and method as its own block - ACE's All Blocks.
      if (args[8]) {
        p += "&all=X";
      }
      // Where the walk starts: an event or a form, as a double-click in
      // ACE's tree chose it. Without one, the whole program.
      if (args[9]) {
        p += "&start=" + encodeURIComponent(args[9]) + "&stype=" + encodeURIComponent(args[10] || "");
      }
      return p;
    }
  },

  // The potential problems of a local folder; only VS Code opens one.
  problems: {
    page: "problems.html",
    title: "Problems",
    // name
    load: function (args) {
      return "/sap/bc/adt/vertex/problems/" + upper(args[0]) + "?type=DEVC";
    }
  },

  versions: {
    page: "versions.html",
    title: "Versions",
    // name, type, part, ptype, from, to, flags - the flags are AVE's switches
    // over the version list, one letter each: T keeps transport-of-copies
    // versions, D drops a version identical to the one before it, I compares
    // without case and indentation.
    load: function (args) {
      let p = "/sap/bc/adt/vertex/versions/" + upper(args[0])
            + "?type=" + encodeURIComponent(args[1] || "");
      if (args[2]) {
        // A part name is a VRSD key: thirty characters of object padded with
        // blanks, then the method. encodeURIComponent writes a space as %20,
        // which is what the other side reads; a '+' would be a space only
        // under form encoding.
        p += "&part=" + encodeURIComponent(args[2]);
        p += "&ptype=" + encodeURIComponent(args[3] || "");
      }
      if (args[5]) {
        // An empty from is the oldest version, compared against nothing.
        p += "&from=" + encodeURIComponent(args[4] || "");
        p += "&to=" + encodeURIComponent(args[5]);
      }
      const flags = String(args[6] || "");
      if (args[2] && flags.indexOf("T") >= 0) { p += "&toc=X"; }
      if (args[2] && flags.indexOf("D") >= 0) { p += "&dups=X"; }
      if (args[2] && flags.indexOf("I") >= 0) { p += "&ic=X"; }
      return p;
    },
    // request, remote, part, ptype - a review compared against another system is
    // a different review, so the other system belongs in the request. An empty
    // part asks for the summary; a named one asks for that object's blocks.
    review: function (args) {
      let p = "/sap/bc/adt/vertex/review/" + upper(args[0]);
      let lead = "?";
      if (args[1]) {
        p += lead + "remote=" + encodeURIComponent(args[1]);
        lead = "&";
      }
      if (args[2]) {
        p += lead + "part=" + encodeURIComponent(args[2]);
        p += "&ptype=" + encodeURIComponent(args[3] || "");
        lead = "&";
      }
      // A fifth argument builds a review that is not saved again, rather than the one built a moment ago.
      if (args[4]) { p += lead + "fresh=1"; lead = "&"; }
      // A sixth argument asks for Blame - who wrote each changed line - the way AVE's "Who is Blame" does.
      if (args[5]) { p += lead + "blame=1"; lead = "&"; }
      // A seventh names the copy of the review to read and write back: table or file.
      if (args[6]) { p += lead + "from=" + encodeURIComponent(args[6]); lead = "&"; }
      // An eighth carries the build options: B builds the review from ADT when none is saved (opening only reads one),
      // G keeps the code SAP generated in it.
      if (args[7] && String(args[7]).indexOf("B") >= 0) { p += lead + "build=1"; lead = "&"; }
      if (args[7] && String(args[7]).indexOf("G") >= 0) { p += lead + "generated=1"; lead = "&"; }
      // C asks only whether the saved review is still the request's change.
      if (args[7] && String(args[7]).indexOf("C") >= 0) { p += lead + "check=only"; lead = "&"; }
      // O asks for the request's objects, to choose from before a saved review is built again.
      if (args[7] && String(args[7]).indexOf("O") >= 0) { p += lead + "scope=1"; lead = "&"; }
      if (args[8]) { p += lead + "person=" + encodeURIComponent(args[8]); lead = "&"; }
      // A tenth names another system: what moving the request would overwrite there.
      if (args[9]) { p += lead + "compare=" + encodeURIComponent(args[9]); }
      return p;
    },
    // request, remote, part, ptype, body - a write goes to the review's own
    // path; what it does is in the body, and the answer is the part as it now
    // stands.
    act: function (args) {
      return SERVICES.versions.review(args);
    },
    // user, released - the transport requests of one user, found by whose they
    // are rather than by number. An empty user is whoever is logged on: the
    // server knows who that is, and the page does not. "true" adds the released
    // requests to the open ones.
    requests: function (args) {
      let p = "/sap/bc/adt/vertex/requests";
      let lead = "?";
      if (args[0]) {
        p += lead + "user=" + upper(args[0]);
        lead = "&";
      }
      if (args[1]) {
        p += lead + "released=" + encodeURIComponent(args[1]);
      }
      return p;
    }
  }
};
const routesApi = { SERVICES, WRITES: { act: 4 } };
if (typeof module !== "undefined") module.exports = routesApi; else root.VertexRoutes = routesApi;
})(typeof window === "undefined" ? globalThis : window);
