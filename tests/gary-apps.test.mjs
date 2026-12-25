import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import React from 'react';
import { common, load } from './helpers/qr-fixtures.mjs';

// The menu itself is tested in Gary Home, which owns it. These tests cover how this site shows it.
const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');

/** Runs the real header component. Only React's scheduling and the loader are substituted. */
function header() {
  const hooks = [], effects = [], calls = [], props = { language: 'en', className: 'from-form' };
  let cursor = 0, tree = [];
  const document = { activeElement: null };
  const slot = initial => hooks[cursor++] ??= { value: initial };
  const react = {
    ...React,
    useState(initial) { const state = slot(initial); return [state.value, next => { state.value = next; }]; },
    useRef(initial) { return slot({ current: initial }).value; },
    useEffect(run, deps) {
      const effect = slot();
      if (effect.deps && deps.every((value, index) => value === effect.deps[index])) return;
      effect.deps = deps; effects.push(() => { effect.cleanup = run(); });
    },
  };
  const { CustomerServiceAppsMenu } = load('components/service-apps.tsx', { ...common, react, '@/shared/gary-apps/client.js': {
    connectGaryApps(target, initial, options) {
      calls.push({ target, initial, options });
      return { update: next => calls.push({ update: next }), unmount: () => calls.push({ unmounted: true }) };
    },
  } }, { document });
  function render(next = {}) {
    Object.assign(props, next); cursor = 0; tree = [];
    (function visit(node) { if (!React.isValidElement(node)) return; tree.push(node); React.Children.forEach(node.props.children, visit); })(CustomerServiceAppsMenu(props));
    for (const { type, props: { ref } } of tree) if (ref) ref.current ??= { type };
    effects.splice(0).forEach(run => run());
  }
  render();
  return {
    calls, render, link: () => tree.find(node => node.type === 'a')?.props, holder: () => tree.some(node => node.props['data-gary-apps-remote']),
    select() { document.activeElement = tree.find(node => node.type === 'a').props.ref.current; }, leave: () => hooks.forEach(hook => hook.cleanup?.()),
  };
}

test('one link stands in until the menu from Gary Home is ready, in the language of the form', () => {
  const page = header(), [{ target, initial, options }] = page.calls;
  assert.equal(options.manifestUrl, 'https://www.garyhome.vn/shared/gary-apps/v1/manifest.json', 'a browser blocks the redirect from garyhome.vn');
  assert.equal(target.type, 'div');
  assert.deepEqual(initial, { kind: 'menu', language: 'en', className: 'from-form' });
  const { href, target: tab, rel } = page.link();
  assert.deepEqual([href, tab, rel], ['https://garyhome.vn/services#gary-services', '_blank', 'noopener noreferrer']);
  assert.equal(page.link()['aria-label'], 'Other Services (opens in a new tab)');

  page.render({ language: 'vi' });
  assert.equal(page.link()['aria-label'], 'Dịch vụ khác (mở trong thẻ mới)');
  assert.deepEqual(page.calls.at(-1), { update: { language: 'vi', className: 'from-form' } });

  options.onReady(); page.render();
  assert.equal(page.link(), undefined);
  assert.equal(page.holder(), true);
  assert.equal(page.calls.filter(call => call.initial).length, 1, 'the menu is loaded once');
  page.leave();
  assert.deepEqual(page.calls.at(-1), { unmounted: true });
});

test('the menu does not replace the link while someone has selected it with the keyboard', () => {
  const page = header(), { isBusy } = page.calls[0].options;
  assert.equal(isBusy(), false);
  page.select();
  assert.equal(isBusy(), true);
});

test('this site keeps only the loader, so its menu cannot go out of date', () => {
  assert.deepEqual(fs.readdirSync(new URL('../shared/gary-apps', import.meta.url)).sort(), ['README.md', 'client.d.ts', 'client.js']);
  for (const file of ['app/layout.tsx', 'scripts/preview-offline.mjs', 'components/service-apps.tsx']) assert.doesNotMatch(read(file), /gary-apps\/(?!client\.js)[\w-]+\.?\w*["']/, file);
});

test('the menu is readable in light and dark with the colours this page gives it', () => {
  const css = read('app/quick-feedback.css');
  const rule = selector => Object.fromEntries([...css.slice(css.indexOf(`\n${selector} {`)).split('}')[0].matchAll(/(--[\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));
  const menu = rule('.quick-page .gary-apps-menu'), light = rule(':root:has(.quick-page)'), dark = rule(':root[data-theme="dark"]:has(.quick-page)');
  const brightness = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16) / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const contrast = (one, other) => { const [low, high] = [brightness(one), brightness(other)].sort((a, b) => a - b); return (high + .05) / (low + .05); };
  for (const [theme, colours] of Object.entries({ light, dark })) {
    const colour = value => { const token = value.match(/^var\((.+)\)$/)?.[1]; assert.ok(!token || colours[token], `${theme}: ${token} is missing`); return token ? colours[token] : value; };
    const check = (text, background, least) => { const result = contrast(colour(text), colour(menu[`--gary-app-${background}`])); assert.ok(result >= least, `${theme}: ${text} on ${background} is ${result.toFixed(2)}`); };
    for (const background of ['surface', 'hover', 'raised']) for (const text of ['ink', 'muted', 'action']) check(menu[`--gary-app-${text}`], background, 4.5);
    for (const background of ['surface', 'hover']) {
      for (const app of ['home', 'jobs', 'visa']) {
        const own = theme === 'dark' ? rule(`:root[data-theme="dark"] .quick-page .gary-app-${app}`) : {};
        check(own['--gary-app-accent'] ?? rule(`.quick-page .gary-app-${app}`)['--gary-app-accent'], background, 3);
      }
      check(menu['--gary-app-focus'], background, 3);
    }
    check('var(--ink)', 'control', 4.5);
    check('var(--quick-hover-ink)', 'hover', 4.5);
    check(menu['--gary-app-control-border'], 'surface', 3);
  }
});

const manifest = release => ({ schemaVersion: 1, release, module: `./runtime.${release}.js`, stylesheet: `./styles.${release}.css` });
const [older, newer] = ['0123456789abcdef', 'fedcba9876543210'];
class Element extends EventTarget {
  children = []; style = {}; dataset = {};
  constructor(document, tagName) { super(); this.ownerDocument = document; this.tagName = tagName; }
  append(child) { child.parentElement = this; this.children.push(child); if (child.tagName === 'link') queueMicrotask(() => child.onload()); }
  remove() { this.parentElement.children = this.parentElement.children.filter(child => child !== this); }
  querySelector(selector) { return selector === 'details[open]' && this.menuOpen ? {} : null; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
}
/** Runs the real loader with controlled time. Only the network and the page are substituted. */
async function loader(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const document = Object.assign(new EventTarget(), { baseURI: 'https://connect.garyhome.vn/', visibilityState: 'visible', activeElement: null, createElement: tag => new Element(document, tag) });
  document.head = document.createElement('head');
  const state = { release: older, offline: false, asked: [], shown: [], errors: 0, ready: 0 }, target = document.createElement('div');
  t.mock.method(globalThis, 'fetch', async (url, options) => { state.asked.push({ url, ...options }); if (state.offline) throw new TypeError('Failed to fetch'); return Response.json(manifest(state.release)); });
  globalThis.__loadMenu = async url => ({ mount: () => { state.shown.push(url); return { update() {}, unmount() { state.shown.splice(state.shown.indexOf(url), 1); } }; } });
  const source = read('shared/gary-apps/client.js').replace('import(/* webpackIgnore: true */ /* @vite-ignore */ manifest.module)', '__loadMenu(manifest.module)');
  const { connectGaryApps } = await import(`data:text/javascript;base64,${Buffer.from(source + '\n// ' + t.name).toString('base64')}`);
  const menu = connectGaryApps(target, { kind: 'menu', language: 'en' }, { manifestUrl: 'https://www.garyhome.vn/shared/gary-apps/v1/manifest.json', onReady: () => state.ready++, onError: () => state.errors++ });
  t.after(() => { menu.unmount(); delete globalThis.__loadMenu; });
  const wait = async milliseconds => { t.mock.timers.tick(milliseconds); for (let i = 0; i < 6; i++) await setImmediate(); };
  await wait(0);
  return { state, target, wait };
}
const file = release => `https://www.garyhome.vn/shared/gary-apps/v1/runtime.${release}.js`;

test('an open page picks up a new menu from Gary Home by itself, but not while the menu is open', async t => {
  const { state, target, wait } = await loader(t);
  assert.deepEqual(state.shown, [file(older)]);
  assert.deepEqual([state.asked[0].credentials, state.asked[0].cache], ['omit', 'no-store']);
  state.release = newer; target.menuOpen = true;
  await wait(299_000);
  assert.equal(state.asked.length, 1, 'it asks every 5 minutes, not more often');
  await wait(1_000);
  assert.equal(state.asked.length, 2);
  assert.deepEqual(state.shown, [file(older)]);
  target.menuOpen = false;
  await wait(500);
  assert.deepEqual(state.shown, [file(newer)]);
});

test('a failure keeps what already works, and the loader tries again', async t => {
  const { state, wait } = await loader(t);
  state.offline = true; state.release = newer;
  await wait(300_000);
  assert.equal(state.errors, 1);
  assert.deepEqual(state.shown, [file(older)]);
  state.offline = false;
  await wait(300_000);
  assert.deepEqual(state.shown, [file(newer)]);
});
