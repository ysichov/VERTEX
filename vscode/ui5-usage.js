"use strict";

// A bounded, literal search: a name in a file is evidence to inspect, not a runtime call.
function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1], m[2]]));
}
function mappings(metadata, sources) {
  const entities = new Set([...metadata.matchAll(/<(?:\w+:)?EntitySet\b[^>]*>/g)].map(m => attributes(m[0]).Name).filter(Boolean));
  const cds = new Map(), structures = new Map();
  for (const source of sources) {
    for (const m of source.matchAll(/<sadl:dataSource\b[^>]*>/gi)) {
      const a = attributes(m[0]);
      if (a.type === "CDS" && a.name && a.binding) cds.set(a.name, a.binding);
    }
    for (const m of source.matchAll(/<sadl:structure\b[^>]*>/gi)) {
      const a = attributes(m[0]);
      if (a.name && a.dataSource && cds.has(a.dataSource)) structures.set(a.name, cds.get(a.dataSource));
    }
  }
  return [...entities].map(entity => ({ entity, cds: structures.get(entity) || null }));
}
async function scan(api, app, metadata, sources, maxFiles = 200) {
  const bsp = require("./bsp-files"), mapped = mappings(metadata, sources);
  if (!mapped.length) throw new Error("The OData metadata contains no entity sets.");
  const names = new Map(mapped.map(item => [item.entity, item]));
  const expression = new RegExp("\\b(?:" + [...names.keys()].sort((a,b) => b.length-a.length)
    .map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\b", "g");
  const queue = [""], hits = [], issues = []; let scanned = 0, truncated = false;
  while (queue.length && !truncated) {
    const folder = queue.shift(); let entries;
    try { entries = (await bsp.list(api, { app, path: folder })).entries; }
    catch (error) { issues.push(folder + ": " + error.message); continue; }
    const debugFiles = new Set(entries.filter(entry => entry.type === "file" && /-dbg(?=\.|$)/i.test(entry.path))
      .map(entry => entry.path.replace(/-dbg(?=\.|$)/i, "")));
    for (const entry of entries) {
      if (entry.type === "folder") {
        if (!/(?:^|\/)(?:localService|node_modules|test|changes|i18n)(?:\/|$)/i.test(entry.path)) queue.push(entry.path);
        continue;
      }
      if (!/\.(?:js|ts|xml|json)$/i.test(entry.path) || debugFiles.has(entry.path)
          || /(?:^|\/)(?:Component.*preload|.*\.min)\.(?:js|ts)$/i.test(entry.path)) continue;
      if (scanned >= maxFiles || hits.length >= 500) { truncated = true; break; }
      scanned++;
      try {
        const text = await api.ui5Resource(app, entry.path);
        if (text.length > 500000) { issues.push(entry.path + ": file exceeds 500,000 characters"); continue; }
        for (const [index, line] of text.split(/\r?\n/).entries()) {
          for (const match of line.matchAll(expression)) {
            const item = names.get(match[0]);
            hits.push({ ...item, path: entry.path, line: index + 1, text: line.trim().slice(0, 180) });
            if (hits.length >= 500) { truncated = true; break; }
          }
          if (truncated) break;
        }
      } catch (error) { issues.push(entry.path + ": " + error.message); }
    }
  }
  return { hits, scanned, truncated, issues };
}
module.exports = { attributes, mappings, scan };
