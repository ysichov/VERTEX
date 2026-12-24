"use strict";
/* A small document for tests that run a page's own script in node:vm: the page's real markup as elements, simple selectors
   and events. It is no browser - nothing is laid out, every size and position is 0 - but a control added to the page is
   there for its script without a stub in every test.
     const page = load(html, { acquireVsCodeApi: () => api }); page.send({ action: "data" }); page.document.querySelector(...) */
const vm = require("node:vm");
const VOID = new Set(["area", "br", "col", "hr", "img", "input", "link", "meta", "source", "wbr"]);
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: "\u00a0", middot: "·", hellip: "…", times: "×", ndash: "–", mdash: "—" };
const decode = text => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, code, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : code ? String.fromCodePoint(Number(code)) : ENTITIES[name] ?? all);
const dashed = name => name.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());

class Text {
  constructor(text) { this.nodeType = 3; this.data = String(text); this.parentNode = null; }
  get textContent() { return this.data; }
  set textContent(value) { this.data = String(value); }
  get nodeValue() { return this.data; }
  get parentElement() { return this.parentNode; }
  remove() { this.parentNode?.removeChild(this); }
}

// One selector without commas as its compounds, the last one first: [{ test, parent }] - PARENT when a > stands before it.
function compile(selector) {
  const steps = []; let direct = false;
  for (const part of selector.trim().replace(/\s*>\s*/g, " > ").split(/\s+(?![^[]*\])/)) {
    if (part === ">") { direct = true; continue; }
    const tests = [];
    const rest = part.replace(/:not\(([^)]*)\)/g, (_, inner) => { const not = compile(inner)[0].test; tests.push(node => !not(node)); return ""; })
      .replace(/\[([\w-]+)(?:([\^$*]?)=["']?([^"'\]]*)["']?)?\]/g, (_, name, how, value) => {
        tests.push(node => { const has = node.getAttribute(name); if (has === null) return false; if (value === undefined) return true;
          return how === "^" ? has.startsWith(value) : how === "$" ? has.endsWith(value) : how === "*" ? has.includes(value) : has === value; });
        return ""; })
      .replace(/:checked/g, () => { tests.push(node => node.checked); return ""; }).replace(/:scope/g, "")
      .replace(/([.#])([\w-]+)/g, (_, kind, name) => { tests.push(kind === "#" ? node => node.id === name : node => node.classList.contains(name)); return ""; });
    if (rest && rest !== "*") { if (!/^[\w-]+$/.test(rest)) throw new Error("fake-dom knows no selector " + selector); tests.push(node => node.tag === rest.toLowerCase()); }
    steps.unshift({ test: node => tests.every(test => test(node)), direct }); direct = false;
  }
  return steps;
}
const compiled = new Map();
function matches(node, selector) {
  if (!compiled.has(selector)) compiled.set(selector, selector.split(/,(?![^(]*\))/).map(compile));
  return compiled.get(selector).some(steps => {
    if (!steps[0].test(node)) return false;
    let at = node;
    for (let i = 1; i < steps.length; i++) {
      at = at.parentElement;
      if (!steps[i - 1].direct) while (at && !steps[i].test(at)) at = at.parentElement;
      if (!at || !steps[i].test(at)) return false;
    }
    return true;
  });
}

class Element {
  constructor(tag, document) {
    this.nodeType = 1; this.tag = String(tag).toLowerCase(); this.ownerDocument = document; this.parentNode = null; this.childNodes = [];
    this.attributes = {}; this.listeners = {}; this.scrollTop = this.scrollLeft = 0;
    for (const size of ["offsetWidth", "offsetHeight", "offsetTop", "offsetLeft", "clientWidth", "clientHeight", "scrollWidth", "scrollHeight"]) this[size] = 0;
    this.style = { setProperty(name, value) { this[name] = value; }, getPropertyValue(name) { return this[name] || ""; }, removeProperty(name) { delete this[name]; } };
    this.dataset = new Proxy({}, { get: (_, key) => typeof key === "string" ? this.getAttribute("data-" + dashed(key)) ?? undefined : undefined,
      set: (_, key, value) => { this.setAttribute("data-" + dashed(key), value); return true; }, has: (_, key) => this.hasAttribute("data-" + dashed(String(key))),
      deleteProperty: (_, key) => { this.removeAttribute("data-" + dashed(key)); return true; } });
    const list = () => this.className.split(/\s+/).filter(Boolean), put = names => { this.className = [...new Set(names)].join(" "); };
    this.classList = { contains: name => list().includes(name), add: (...names) => put([...list(), ...names]), remove: (...names) => put(list().filter(name => !names.includes(name))),
      toggle: (name, on = !list().includes(name)) => { put(on ? [...list(), name] : list().filter(one => one !== name)); return !!on; }, [Symbol.iterator]: () => list()[Symbol.iterator]() };
  }
  get tagName() { return this.tag.toUpperCase(); }
  get nodeName() { return this.tagName; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get isConnected() { let node = this; while (node.parentNode) node = node.parentNode; return node === this.ownerDocument; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes.at(-1) || null; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get childElementCount() { return this.children.length; }
  sibling(step, elements) { const all = elements ? this.parentNode?.children : this.parentNode?.childNodes; return all?.[all.indexOf(this) + step] || null; }
  get nextSibling() { return this.sibling(1); }
  get previousSibling() { return this.sibling(-1); }
  get nextElementSibling() { return this.sibling(1, true); }
  get previousElementSibling() { return this.sibling(-1, true); }
  getAttribute(name) { return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  toggleAttribute(name, on = !this.hasAttribute(name)) { if (on) this.setAttribute(name, ""); else this.removeAttribute(name); return on; }
  insertBefore(node, before) {
    if (node.nodeType === 11) { [...node.childNodes].forEach(child => this.insertBefore(child, before)); return node; }
    node.parentNode?.removeChild(node);
    const at = before ? this.childNodes.indexOf(before) : -1;
    this.childNodes.splice(at < 0 ? this.childNodes.length : at, 0, node); node.parentNode = this;
    return node;
  }
  appendChild(node) { return this.insertBefore(node, null); }
  removeChild(node) { const at = this.childNodes.indexOf(node); if (at < 0) throw new Error("not a child"); this.childNodes.splice(at, 1); node.parentNode = null; return node; }
  append(...nodes) { nodes.forEach(node => this.appendChild(typeof node === "object" ? node : new Text(node))); }
  prepend(...nodes) { const first = this.firstChild; nodes.forEach(node => this.insertBefore(typeof node === "object" ? node : new Text(node), first)); }
  replaceChildren(...nodes) { [...this.childNodes].forEach(node => this.removeChild(node)); this.append(...nodes); }
  replaceChild(node, old) { this.insertBefore(node, old); return this.removeChild(old); }
  before(...nodes) { nodes.forEach(node => this.parentNode.insertBefore(node, this)); }
  after(...nodes) { const next = this.nextSibling; nodes.forEach(node => this.parentNode.insertBefore(node, next)); }
  replaceWith(...nodes) { this.before(...nodes); this.remove(); }
  remove() { this.parentNode?.removeChild(this); }
  insertAdjacentElement(where, node) { ({ beforebegin: () => this.before(node), afterbegin: () => this.prepend(node), beforeend: () => this.append(node), afterend: () => this.after(node) })[where](); return node; }
  cloneNode(deep) { const copy = new Element(this.tag, this.ownerDocument); Object.assign(copy.attributes, this.attributes); if (deep) copy.append(...this.childNodes.map(node => node.nodeType === 1 ? node.cloneNode(true) : new Text(node.data))); return copy; }
  contains(node) { for (let at = node; at; at = at.parentNode) if (at === this) return true; return false; }
  get textContent() { return this.childNodes.map(node => node.textContent).join(""); }
  set textContent(value) { this.replaceChildren(...(value == null || value === "" ? [] : [new Text(value)])); }
  get innerText() { return this.textContent; }
  set innerText(value) { this.textContent = value; }
  set innerHTML(value) { this.replaceChildren(); parse(String(value), this, this.ownerDocument); }
  matches(selector) { return matches(this, selector); }
  closest(selector) { let node = this; while (node && !matches(node, selector)) node = node.parentElement; return node; }
  getElementsByTagName(name) { return this.querySelectorAll(name); }
  querySelectorAll(selector) { const found = []; const walk = node => { for (const child of node.children) { if (matches(child, selector)) found.push(child); walk(child); } }; walk(this); return found; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  get options() { return this.querySelectorAll("option"); }
  get selectedOptions() { return this.options.filter(option => option.value === this.value).slice(0, 1); }
  get selectedIndex() { return this.options.findIndex(option => option.value === this.value); }
  set selectedIndex(index) { this.value = this.options[index]?.value ?? ""; }
  get value() {
    if (this.tag === "option") return this.getAttribute("value") ?? this.textContent;
    if (this.tag !== "select") return this.given ?? this.getAttribute("value") ?? "";
    const options = this.options, has = options.find(option => option.value === this.given);
    return (has || options.find(option => option.selected || option.hasAttribute("selected")) || options[0])?.value ?? "";
  }
  set value(value) { if (this.tag === "option") this.setAttribute("value", value); else this.given = String(value); }
  add(option) { this.appendChild(option); }
  get checked() { return this.ticked ?? this.hasAttribute("checked"); }
  set checked(value) { this.ticked = !!value; }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  removeEventListener(name, fn) { this.listeners[name] = (this.listeners[name] || []).filter(one => one !== fn); }
  /** Runs the listeners of an event up to the document: fire("click"), fire("keydown", { key: "Enter" }). */
  fire(type, given = {}) {
    let stopped = false;
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; }, ...given };
    for (let node = this; node && !stopped; node = node.parentNode) {
      event.currentTarget = node;
      if (typeof node["on" + type] === "function") node["on" + type](event);
      for (const fn of [...node.listeners[type] || []]) fn.call(node, event);
    }
    return event;
  }
  dispatchEvent(event) { this.fire(event.type, event); return true; }
  click() { if (!this.disabled) this.fire("click"); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() {}
  scrollIntoView() {}
  scrollTo() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.fire("close"); }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }; }
}
for (const [name, attribute] of Object.entries({ id: "id", className: "class", title: "title", type: "type", name: "name", href: "href", src: "src", placeholder: "placeholder" }))
  Object.defineProperty(Element.prototype, name, { get() { return this.getAttribute(attribute) ?? ""; }, set(value) { this.setAttribute(attribute, value); } });
for (const name of ["hidden", "disabled", "open"])
  Object.defineProperty(Element.prototype, name, { get() { return this.hasAttribute(name); }, set(value) { this.toggleAttribute(name, !!value); } });

function parse(html, into, document) {
  let at = into;
  const tokens = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?|\s*\/(?=>))*)\s*>|[^<]+|</gi;
  for (let token; (token = tokens.exec(html));) {
    const [whole, end, start, given] = token;
    if (end) { let open = at; while (open !== into && open.tag !== end.toLowerCase()) open = open.parentNode; if (open !== into) at = open.parentNode; continue; }
    if (start) {
      const node = document.createElement(start);
      for (const [, name, double, single, bare] of given.matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) node.setAttribute(name, decode(double ?? single ?? bare ?? ""));
      at.appendChild(node);
      if (/^(script|style|textarea)$/.test(node.tag)) { const close = html.toLowerCase().indexOf("</" + node.tag, tokens.lastIndex); node.textContent = html.slice(tokens.lastIndex, close); tokens.lastIndex = html.indexOf(">", close) + 1; }
      else if (!VOID.has(node.tag)) at = node;
      continue;
    }
    if (whole[0] !== "<" || whole === "<") at.appendChild(new Text(decode(whole)));
  }
}

/** A document holding HTML. */
function create(html = "") {
  const document = new Element("#document", null);
  Object.assign(document, { nodeType: 9, ownerDocument: document, visibilityState: "visible", readyState: "complete",
    createElement: tag => new Element(tag, document), createElementNS: (_, tag) => new Element(tag, document), createTextNode: text => new Text(text),
    createDocumentFragment: () => Object.assign(new Element("#fragment", document), { nodeType: 11 }),
    getElementById: id => document.querySelector("#" + id) });
  parse(html, document, document);
  for (const part of ["head", "body"]) if (!document.querySelector(part)) document.appendChild(new Element(part, document));
  Object.assign(document, { body: document.querySelector("body"), head: document.querySelector("head"), documentElement: document.querySelector("html") || document.querySelector("body") });
  document.activeElement = document.scrollingElement = document.body;
  return document;
}

/** The page run as a browser runs it: its markup, then its scripts in order, with GLOBALS there first. SCRIPTS names the
    scripts to run (all of the page's by default). Answers the window; send(data) posts a message to it. */
function load(html, globals = {}, scripts = null) {
  const listeners = {}, document = create(html), stored = new Map();
  // A clock the page keeps running does not keep the test running.
  const timer = start => (fn, ms, ...rest) => { const id = start(fn, ms, ...rest); id.unref(); return id; };
  const window = { document, console, setTimeout: timer(setTimeout), clearTimeout, setInterval: timer(setInterval), clearInterval, queueMicrotask, scrollX: 0, scrollY: 0, innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1,
    addEventListener: (name, fn) => { (listeners[name] ||= []).push(fn); }, removeEventListener: (name, fn) => { listeners[name] = (listeners[name] || []).filter(one => one !== fn); },
    dispatchEvent: event => { for (const fn of [...listeners[event.type] || []]) fn(event); return true; },
    scrollTo() {}, scrollBy() {}, requestAnimationFrame: fn => timer(setTimeout)(fn, 0), cancelAnimationFrame: clearTimeout, getSelection: () => ({ toString: () => "", removeAllRanges() {} }),
    getComputedStyle: () => ({ color: "rgb(0, 0, 0)", backgroundColor: "rgb(255, 255, 255)", getPropertyValue: () => "" }), matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, String(value)), removeItem: key => stored.delete(key) },
    Option: function (text, value) { const option = new Element("option", document); option.textContent = text; option.value = value ?? text; return option; },
    CSS: { escape: text => String(text).replace(/[^\w-]/g, "\\$&") }, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    MessageEvent: class { constructor(type, given) { this.type = type; Object.assign(this, given); } }, Event: class { constructor(type, given) { this.type = type; Object.assign(this, given); } } };
  for (const observer of ["ResizeObserver", "MutationObserver", "IntersectionObserver"]) window[observer] = class { observe() {} unobserve() {} disconnect() {} };
  Object.assign(window, globals); window.window = window.self = window.globalThis = document.defaultView = window;
  vm.createContext(window);
  for (const code of scripts || document.querySelectorAll("script").filter(node => !node.src && !/json|text\/plain/.test(node.type)).map(node => node.textContent)) vm.runInContext(code, window);
  window.send = data => window.dispatchEvent({ type: "message", data });
  return window;
}

module.exports = { create, load };
