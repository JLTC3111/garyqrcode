import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import { setImmediate } from "node:timers/promises";
import React from "react";
import ts from "typescript";

// Run the source with local fixtures. No live services, database setup or browser.
export function load(file, dependencies = {}, globals = {}) {
  const url = new URL("../../" + file, import.meta.url);
  const require = createRequire(url);
  const { outputText } = ts.transpileModule(readFileSync(url, "utf8"), {
    fileName: file, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const loaded = { exports: {} };
  const resolve = id => Object.hasOwn(dependencies, id) ? dependencies[id] : require(id);
  compileFunction(outputText, ["module", "exports", "require", ...Object.keys(globals)], { filename: file })(
    loaded, loaded.exports, resolve, ...Object.values(globals),
  );
  return loaded.exports;
}

export const qr = load("lib/qr.ts");
const i18n = load("lib/i18n.ts");
const intake = load("lib/intake.ts", { "./i18n": i18n });
const failures = load("lib/log-failure.ts");
export const common = { "@/lib/i18n": i18n, "@/lib/qr": qr, "@/lib/intake": intake, "@/lib/log-failure": failures, "./log-failure": failures };
export const png = readFileSync(new URL("../../public/qr/customer-connect.png", import.meta.url));

// As in gary-apps.test.mjs, substitute scheduling and DOM boundaries only.
export function component(name, fetch, auth, props = { locale: "en" }) {
  let cursor = 0, tree;
  const hooks = [], effects = [];
  const hook = value => hooks[cursor++] ??= { value };
  const react = {
    ...React,
    useState(initial) {
      const slot = hook(initial);
      return [slot.value, value => { slot.value = typeof value === "function" ? value(slot.value) : value; }];
    },
    useRef(initial) { return hook({ current: initial }).value; },
    useCallback(callback) { return hook(callback).value; },
    useEffect(callback, deps) {
      const slot = hook();
      if (!slot.deps || deps.some((value, i) => value !== slot.deps[i])) {
        slot.deps = deps;
        effects.push(() => { slot.cleanup?.(); slot.cleanup = callback(); });
      }
    },
  };
  const View = load("components/" + name + ".tsx", {
    ...common, react, "next/link": () => null, "@supabase/supabase-js": { createClient: () => ({ auth }) },
    "@/hooks/use-preferences": { usePreferences: () => ({ locale: "en", theme: "system" }) },
    "./service-apps": {}, "@/components/qr-share-card": {}, "./theme-toggle": {},
  }, { fetch, document: {}, location: { search: "?rep=Example&service=home" }, window: { setTimeout() {}, clearTimeout() {} } }).default;
  function visit(node) {
    if (!React.isValidElement(node)) return;
    tree.push(node);
    React.Children.forEach(node.props.children, visit);
  }
  function render() {
    cursor = 0; tree = [];
    visit(View(props));
    effects.splice(0).forEach(run => run());
  }
  const get = match => tree.find(node => match(node.props, node.type))?.props;
  return {
    render, get,
    async settle() { render(); await setImmediate(); render(); await setImmediate(); render(); },
    id: id => get((props, type) => typeof type === "string" && props.id === id),
    button: name => get((props, type) => type === "button" && React.Children.toArray(props.children).includes(name)),
    action: name => get(props => props.onClick?.name === name),
  };
}
