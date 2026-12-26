import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const rules = css => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.replace(/\/\*[\s\S]*?\*\//g, '').split(';').pop().split(',').map(item => item.trim()), body }));
const main = rules(read('app/globals.css'));
const all = [...main, ...rules(read('app/quick-feedback.css'))];
/** Every value the light theme gives a property of one selector, in order. Dark rules name the theme in their selector. */
const values = (selector, property, list = all) => list.filter(rule => rule.selectors.includes(selector)).flatMap(rule => [...rule.body.matchAll(new RegExp(`(?:^|[;\\s])${property}:\\s*([^;]+)`, 'g'))].map(match => match[1].trim()));
const resolve = value => value.replace(/var\((--[\w-]+)\)/, (_, name) => values(':root', name, main).at(-1));
const light = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };

test('small text on the staff QR page is readable in the light theme', () => {
  const paper = values(':root', '--paper', main)[0], card = '#ffffff', preview = values('.candidate-preview', 'background')[0];
  const cases = [
    ...['.staff-back', '.staff-heading > .eyebrow', '.staff-heading > p:last-child', '.site-footer', '.site-footer a', '.language-switch button', '.staff-loading'].map(selector => [selector, paper]),
    ...['.section-description', '.field-hint', '.staff-portal-link', '.qr-destination', '.staff-updated', '.staff-identity', '.staff-mode-options button', '.staff-preview-button', '.staff-editor .form-actions > p'].map(selector => [selector, card]),
    ...['.candidate-preview p', '.candidate-preview span'].map(selector => [selector, preview]),
    ...['.staff-mode-options button[aria-pressed=true]', '.staff-notice', '.submission-error', '.staff-upload input::file-selector-button'].map(selector => [selector, values(selector, 'background')[0]]),
    ['.field input::placeholder', values('.field input', 'background')[0]],
  ];
  for (const [selector, background] of cases) {
    const ratio = contrast(resolve(values(selector, 'color').at(-1)), background);
    assert.ok(ratio >= 4.5, `${selector}: ${ratio.toFixed(2)} to 1`);
  }
  const outline = values('.field input', 'border')[0].match(/(?:#|var).*$/)[0];
  assert.ok(contrast(resolve(outline), card) >= 3, 'field outline');
  assert.ok(contrast(values('.icon-button', 'color').at(-1), card) >= 3, 'reload icon');
});

test('small lines keep a readable size and small links are easy to tap', () => {
  for (const selector of ['.qr-share-eyebrow', '.quick-footer > div', '.staff-heading > .eyebrow', '.staff-editor .form-actions > p', '.site-footer a']) {
    const sizes = values(selector, 'font-size').map(parseFloat);
    assert.ok(sizes.length && sizes.every(size => size >= 11), `${selector}: ${sizes}`);
  }
  // The padding makes the link taller, and the same margin back keeps everything in place.
  for (const selector of ['.brand', '.site-footer a', '.staff-back', '.staff-portal-link', '.qr-download', '.quick-footer > div > button', '.quick-footer > div > a', '.quick-finish > p > button']) {
    assert.ok(parseFloat(values(selector, 'padding').at(-1)) >= 10, selector);
  }
});
