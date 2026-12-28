const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const inputs = [];
const links = [];
const pending = [];
const document = {
  createElement(tag) {
    const element = {
      tag, dataset: {}, checked: false, listeners: {},
      addEventListener(type, listener) { this.listeners[type] = listener; },
      setAttribute() {},
      appendChild(child) { this.child = child; }
    };
    if (tag === 'input') inputs.push(element);
    return element;
  },
  querySelectorAll() { return inputs; }
};
const selectors = {
  getChatRow: () => ({ querySelector: () => null }),
  getChatTitle: (link) => link.id,
  getChatLinks: () => links,
  getChatId: (link) => link.id
};
const window = { ChatBatchSelectors: selectors };
let source = fs.readFileSync('content.js', 'utf8');
source = source.replace(
  "  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });\n  else init();",
  "  panel = { querySelector: () => ({ textContent: '' }) }; window.addTestCheckbox = addCheckbox;"
);
assert.ok(source.includes('window.addTestCheckbox = addCheckbox;'));
vm.runInNewContext(source, { window, document, setTimeout: (fn) => pending.push(fn) });
for (const id of ['first', 'second', 'third']) {
  const link = { id, firstChild: null, insertBefore() {} };
  links.push(link);
  window.addTestCheckbox(link, id);
}

function click(index, shiftKey = false) {
  const input = inputs[index];
  const before = input.checked;
  input.checked = !before; // Browser toggles before dispatching click.
  let cancelled = false;
  input.listeners.click({ shiftKey, preventDefault() { cancelled = true; }, stopPropagation() {} });
  if (cancelled) input.checked = before; // Cancelled activation restores the old value.
  while (pending.length) pending.shift()();
}

click(0);
assert.equal(inputs[0].checked, true, 'first selection remains visible after cancelled activation');
click(2, true);
assert.deepEqual(inputs.map((input) => input.checked), [true, true, true], 'shift selection remains visible');
click(0);
assert.equal(inputs[0].checked, false, 'deselection remains visible');
console.log('Checkbox selection checks passed.');
