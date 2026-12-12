"use strict";

const own = (object, name) => Object.keys(object || {}).find(key => key.toUpperCase() === name);
const component = (value, names) => names.reduce((current, name) => {
  if (!current || typeof current !== "object") return undefined;
  const key = own(current, name);
  return key === undefined ? undefined : current[key];
}, value);

function conditionOf(name, condition) {
  if (!condition) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp("^\\s*" + escaped + "\\s*(>=|<=|<>|=|>|<)\\s*(-?\\d+(?:\\.\\d+)?|'(?:[^']|'')*')\\s*$", "i").exec(condition);
  if (!match) throw new Error("Local watch condition must compare " + name + " with a number or quoted text, for example " + name + " >= 10.");
  return { operator: match[1], target: match[2].startsWith("'") ? match[2].slice(1, -1).replaceAll("''", "'") : Number(match[2]) };
}

function reaches(value, condition) {
  if (!condition) return true;
  // The runtime writes a floating number with a decimal comma.
  const left = typeof condition.target === "number" ? Number(String(value ?? "").replace(",", ".")) : String(value ?? "");
  const right = condition.target;
  if (typeof condition.target === "number" && !Number.isFinite(left)) return false;
  switch (condition.operator) {
    case "=": return left === right;
    case "<>": return left !== right;
    case ">": return left > right;
    case ">=": return left >= right;
    case "<": return left < right;
    case "<=": return left <= right;
  }
  return false;
}

const text = value => value !== null && typeof value === "object" ? JSON.stringify(value) : String(value ?? "").trim();
const initial = value => /^(?:0+(?:[.,]0+)?)?$/.test(value);

/* The names Watch Follow watches as one value (point.group is the name followed): the value a name takes over from another one is
   no new value. These of them hold a new value at the last of the records. */
function fresh(earlier, count, current, members) {
  const last = new Map(); let reached, found = [];
  for (let at = 0; at <= count; at++) {
    const record = at < count ? earlier[at] : current;
    found = [];
    for (const point of members) {
      const name = point.name.toUpperCase(), [root, ...parts] = name.split("-");
      const direct = own(record.changed, name), key = own(record.changed, root);
      const value = direct !== undefined ? record.changed[direct] : key !== undefined ? component(record.changed[key], parts) : undefined;
      if (value === undefined) continue;
      const now = text(value), before = last.get(point);
      if (now === before) continue;
      const others = last.size > 0; last.set(point, now);
      // A name comes into view with the initial value of its declaration.
      if (before === undefined && others && initial(now)) continue;
      // The value is gone from a name that held it: the same one later is new again.
      if (before !== undefined && before === reached) reached = undefined;
      if (!reaches(value, conditionOf(point.name, point.condition)) || now === reached) continue;
      reached = now; found.push(point);
    }
  }
  return found;
}

/* earlier: the records before this one - or the first count of them, so a caller holding the whole run need not copy it. */
function hits(record, earlier, watchpoints, count = (earlier || []).length) {
  const reached = reachedPoints(record, earlier, watchpoints, count), all = watchpoints || [];
  const groupOf = point => point.group || (all.some(other => other.group === point.name) ? point.name : "");
  const known = new Map();
  return reached.filter(point => {
    const group = groupOf(point); if (!group) return true;
    if (!known.has(group)) known.set(group, fresh(earlier || [], count, record, all.filter(other => groupOf(other) === group)));
    return known.get(group).includes(point);
  });
}

function reachedPoints(record, earlier, watchpoints, count) {
  return (watchpoints || []).filter(point => {
    const direct = own(record?.changed, point.name.toUpperCase());
    const condition = conditionOf(point.name, point.condition);
    if (direct !== undefined) return reaches(record.changed[direct], condition);
    const [root, ...parts] = point.name.toUpperCase().split("-");
    const key = own(record?.changed, root);
    if (key === undefined) return false;
    if (!parts.length) return reaches(record.changed[key], condition);
    let previous;
    for (let at = count - 1; at >= 0 && !previous; at--) if (own(earlier[at].changed, root) !== undefined) previous = earlier[at];
    const before = previous ? component(previous.changed[own(previous.changed, root)], parts) : undefined;
    const after = component(record.changed[key], parts);
    return JSON.stringify(before) !== JSON.stringify(after) && reaches(after, condition);
  });
}

module.exports = { hits, conditionOf };
