const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

// Run against real browser DOM/events, without accessing a user's account.
// Usage: node tests/selection.test.js [extension directory]
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const chat = (id, title) => `<div><a href="https://chatgpt.com/c/${id}">${title}</a></div>`;
const nested = (html) => '<div>'.repeat(12) + html + '</div>'.repeat(12);

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('https://chatgpt.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
    await page.goto('https://chatgpt.com/');
    await page.route('https://chatgpt.com/panel.css', route => route.fulfill({ path: path.join(root, 'panel.css') }));
    await page.setContent(`<nav>
      <div><h2>Pinned</h2>${chat('p1', 'Pinned chat')}</div>
      <div><h2>Projects</h2>${chat('j1', 'Project chat')}</div>
      <section><div><div><span>Recents</span><button>More</button></div></div>
        ${nested(`<div id="recent-list">${chat('r1', '数学学习辅导')}${chat('r2', 'English')}${chat('r3', 'Pinned')}</div>`)}
      </section>
    </nav><main><h2>Projects</h2></main>`);
    await page.addStyleTag({ path: path.join(root, 'panel.css') });
    await page.evaluate(() => {
      window.chrome = { storage: { local: {
        get(defaults, callback) { callback(defaults); },
        set(value, callback) { callback(); }
      } }, runtime: { id: 'test', getURL: file => location.origin + '/' + file } };
    });
    await page.addScriptTag({ path: path.join(root, 'selectors.js') });
    await page.addScriptTag({ path: path.join(root, 'content.js') });
    const panel = page.locator('#cbm-panel-host');
    const button = (id) => panel.locator(`#cbm-${id}`);
    await page.waitForLoadState('networkidle');
    assert.equal(await panel.locator('.cbm-title').innerText().then(text => text.trim()), 'TomatoChatDeleter');
    assert.equal(await panel.locator('svg').count(), 2);
    if (process.env.PANEL_PREVIEW) await page.locator('#cbm-panel').screenshot({ path: process.env.PANEL_PREVIEW });
    async function dragTo(handle, x, y) {
      await handle.hover();
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 6 });
      await page.mouse.up();
      return panel.boundingBox();
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const toggle = button('collapse');
    const upperLeft = await dragTo(panel.locator('.cbm-title'), 1, 1);
    assert.equal(upperLeft.x, 0);
    assert.equal(upperLeft.y, 0);
    await toggle.click();
    assert.equal(await toggle.locator('svg path').count(), 3);
    assert.deepEqual(await dragTo(toggle, 1279, 799), { x: 1232, y: 752, width: 48, height: 48 });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await page.setViewportSize({ width: 640, height: 600 });
    assert.deepEqual(await panel.boundingBox(), { x: 592, y: 552, width: 48, height: 48 });
    await toggle.click();
    const expanded = await panel.boundingBox();
    assert.equal(expanded.width, 330);
    assert.equal(expanded.x + expanded.width, 640);
    assert.equal(expanded.y + expanded.height, 600);
    await page.setViewportSize({ width: 320, height: 480 });
    assert.ok(await page.locator('#cbm-panel').evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.setViewportSize({ width: 1280, height: 800 });
    await button('select-all').click();
    let confirmation;
    page.once('dialog', async dialog => {
      confirmation = dialog.message();
      await dialog.dismiss();
    });
    await button('delete').hover();
    await page.mouse.down();
    await page.waitForTimeout(100);
    assert.ok(await button('delete').locator('svg').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).d < 1));
    await page.mouse.up();
    assert.match(confirmation, /Delete 5 chats/);
    await button('clear').click();
    const selected = () => page.locator('input.cbm-chat-checkbox:checked').evaluateAll(
      (inputs) => inputs.map((input) => input.dataset.chatId).sort()
    );
    const expectSelected = async (ids, message) => assert.deepEqual(await selected(), ids.sort(), message);

    assert.deepEqual(await page.evaluate(() => window.ChatBatchSelectors.getChatLinks().map(
      (link) => window.ChatBatchSelectors.getChatGroup(link)
    )), ['pinned', 'projects', 'recents', 'recents', 'recents'],
    'nested ordinary-text headings and single-chat groups must be recognized');

    for (const [scope, ids] of [
      ['recents', ['r1', 'r2', 'r3']], ['pinned', ['p1']], ['projects', ['j1']],
      ['all', ['p1', 'j1', 'r1', 'r2', 'r3']]
    ]) {
      await button('scope').selectOption(scope);
      await button('select-all').click();
      await expectSelected(ids, `${scope}: Select All`);
      await button('invert').click();
      await expectSelected([], `${scope}: Invert clears all`);
      await button('invert').click();
      await expectSelected(ids, `${scope}: Invert selects all`);
      await button('clear').click();
      await expectSelected([], `${scope}: Clear`);
      await button('select-filtered').click();
      await expectSelected(ids, `${scope}: Select Filtered`);
      await button('clear').click();
    }
    await button('scope').selectOption('recents');
    await button('filter').fill('数学');
    await button('select-filtered').click();
    await expectSelected(['r1'], 'Chinese title filtering');
    await button('invert').click();
    await expectSelected([], 'invert respects search');
    await button('filter').fill('ＥＮＧＬＩＳＨ');
    await button('select-filtered').click();
    await expectSelected(['r2'], 'normalized English title filtering');
    await button('clear').click();
    await button('filter').fill('no matching chats');
    await button('select-all').click();
    await expectSelected([], 'empty results do not broaden the scope');
    assert.match(await button('log').innerText(), /No chats match/);
    await button('filter').fill('');

    // Click immediately after a DOM update, before the debounced observer runs.
    await page.evaluate((html) => {
      document.querySelector('#recent-list').insertAdjacentHTML('beforeend', html);
      document.querySelector('#cbm-panel-host').shadowRoot.querySelector('#cbm-select-all').click();
    }, chat('r4', 'Newly loaded chat'));
    await expectSelected(['r1', 'r2', 'r3', 'r4'], 'selection refreshes newly loaded chats');
    await button('clear').click();
    assert.match(await button('status').innerText(), /Selected: 0/);
    assert.match(await button('log').innerText(), /Selection cleared/);

    await page.evaluate(() => {
      const nav = document.createElement('nav');
      nav.innerHTML = '<a href="https://chatgpt.com/c/unknown">Unclassified</a>';
      document.body.appendChild(nav);
    });
    assert.equal(await page.evaluate(() => window.ChatBatchSelectors.getChatGroup(
      document.querySelector('a[href$="/unknown"]')
    )), 'unknown', 'headings outside a sidebar must not leak into it');
    assert.deepEqual(errors, [], 'no runtime errors');
    console.log('Selection browser regression checks passed (four buttons, groups, filters, dynamic rows).');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
