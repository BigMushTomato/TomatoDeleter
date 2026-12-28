const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the real selectors with a hover-hidden row control.
const selectorsSource = fs.readFileSync('selectors.js', 'utf8');
const document = { body: {} };
const window = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '0' }) };
class Element {
  constructor() { this.parentElement = null; this.hidden = false; }
  getClientRects() { return [1]; }
  getAttribute() { return null; }
}
vm.runInNewContext(selectorsSource, { window, document, Element });
const button = { disabled: false, getAttribute: () => null };
let candidates = [button];
const row = {
  parentElement: document.body,
  matches: () => false,
  querySelectorAll: (selector) => selector === 'a[href*="/c/"]' ? [{}] : candidates
};
const link = { parentElement: row };
assert.equal(window.ChatBatchSelectors.getOptionsButton(link), button);
candidates = [button, { ...button }];
assert.equal(window.ChatBatchSelectors.getOptionsButton(link), null, 'ambiguous controls must fail closed');
button.disabled = true;
candidates = [button];
assert.equal(window.ChatBatchSelectors.getOptionsButton(link), null, 'disabled controls must be ignored');

// The newest visible dialog is the one currently in front; buttons may use aria-label.
const olderDialog = new Element();
const currentDialog = new Element();
document.querySelectorAll = () => [olderDialog, currentDialog];
window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
assert.equal(window.ChatBatchSelectors.getDialog(), currentDialog);
const hiddenParent = new Element();
hiddenParent.hidden = true;
currentDialog.parentElement = hiddenParent;
assert.equal(window.ChatBatchSelectors.getDialog(), olderDialog, 'a dialog in a hidden parent is ignored');
currentDialog.parentElement = null;
currentDialog.getClientRects = () => [];
assert.equal(window.ChatBatchSelectors.getDialog(), olderDialog, 'a dialog with no layout box is ignored');
const hiddenMenu = new Element();
hiddenMenu.parentElement = hiddenParent;
const visibleMenu = new Element();
document.querySelectorAll = () => [hiddenMenu, visibleMenu];
assert.deepEqual(Array.from(window.ChatBatchSelectors.getVisibleMenus()), [visibleMenu], 'menus in hidden containers are ignored');
visibleMenu.getClientRects = () => [];
assert.equal(window.ChatBatchSelectors.getVisibleMenus().length, 0, 'menus without layout boxes are ignored');
assert.equal(window.ChatBatchSelectors.dialogButtonMatches({ textContent: '', getAttribute: () => 'Delete' }, 'confirmDelete'), true);
assert.equal(window.ChatBatchSelectors.dialogButtonMatches({ textContent: 'Cancel' }, 'confirmDelete'), false);

// Check the event sequence used for Radix-style pointer-driven menus.
let contentSource = fs.readFileSync('content.js', 'utf8');
contentSource = contentSource.replace(
  "  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });\n  else init();",
  '  window.testRealClick = realClick;'
);
assert.ok(contentSource.includes('window.testRealClick = realClick;'));
class MouseEvent { constructor(type, options) { this.type = type; Object.assign(this, options); } }
class PointerEvent extends MouseEvent {}
const contentWindow = { ChatBatchSelectors: {} };
vm.runInNewContext(contentSource, { window: contentWindow, MouseEvent, PointerEvent });
const events = [];
contentWindow.testRealClick({ scrollIntoView() {}, dispatchEvent(event) { events.push(event); } });
const down = events.find((event) => event.type === 'pointerdown');
assert.equal(down.pointerType, 'mouse');
assert.equal(down.pointerId, 1);
assert.equal(down.isPrimary, true);
assert.equal(down.button, 0);
assert.equal(events.filter((event) => event.type === 'click').length, 1);
console.log('Menu selector and pointer-event checks passed.');
