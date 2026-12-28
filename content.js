(function () {
  'use strict';

  const selectors = window.ChatBatchSelectors;
  if (!selectors || window.__chatBatchManagerLoaded) return;
  window.__chatBatchManagerLoaded = true;

  const DEFAULT_SETTINGS = { collapsed: false, position: null };
  const BASE_DELAY_MS = 1000;
  const MAX_DELETE_CHATS = 100;
  const FALLBACK_PANEL_STYLES = `
    #cbm-panel { box-sizing: border-box; width: 330px; max-width: calc(100vw - 32px); max-height: calc(100dvh - 32px); overflow: auto; color: #202123; background: #FFFAFA; border: 1px solid rgba(0,0,0,.16); border-radius: 10px; box-shadow: 0 8px 30px rgba(0,0,0,.2); font: 13px/1.35 system-ui, sans-serif; }
    #cbm-panel * { box-sizing: border-box; }
    .cbm-header { display: flex; align-items: center; justify-content: space-between; min-height: 38px; padding: 7px 9px 7px 12px; border-bottom: 1px solid rgba(0,0,0,.1); }
    .cbm-title { font-weight: 700; }
    .cbm-body { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px 12px; }
    .cbm-status, .cbm-label, .cbm-log { color: #5b5f66; font-size: 12px; }
    .cbm-label { font-size: 11px; font-weight: 600; }
    .cbm-input, #cbm-panel button { min-height: 28px; border: 1px solid rgba(0,0,0,.18); border-radius: 6px; background: #fff; color: inherit; font: inherit; }
    .cbm-input { width: 100%; padding: 5px 7px; }
    #cbm-panel button { padding: 4px 7px; cursor: pointer; }
    .cbm-button-row, .cbm-button-grid { display: grid; gap: 5px; }
    .cbm-button-row { grid-template-columns: repeat(4, 1fr); }
    #cbm-panel .cbm-button-row button { background: #FFFFE0; color: #202123; border-color: rgba(0,0,0,.18); }
    .cbm-button-grid { grid-template-columns: 1fr 1fr; }
    #cbm-delete { grid-area: 1 / 2 / 3 / 3; }
    .cbm-title { display: flex; align-items: center; gap: 8px; }
    #cbm-delete svg { display: block; width: 100%; }
    .cbm-log { max-height: 92px; overflow: auto; font-size: 11px; }
    .cbm-log-entry { padding: 2px 0; overflow-wrap: anywhere; }
  `;

  const selectedIds = new Set();
  const chatInfoById = new Map();
  let panel = null;
  let panelHost = null;
  let observer = null;
  let chatObserver = null;
  let refreshTimer = null;
  let panelRestoreTimer = null;
  let settings = { ...DEFAULT_SETTINGS };
  let lastCheckedId = '';
  let isRunning = false;
  let stopRequested = false;

  function init() {
    try {
      if (!document.documentElement) return;
      buildPanel();
      bindPanelEvents();
      applySettingsToPanel();
      loadSettings().then(() => {
        applySettingsToPanel();
        refreshChats();
      }).catch((error) => console.error('[TomatoChatDeleter]', error));

      observer = new MutationObserver(scheduleDocumentRefresh);
      observer.observe(document.documentElement, { childList: true });
      if (document.body) {
        chatObserver = new MutationObserver(scheduleRefresh);
        chatObserver.observe(document.body, { childList: true, subtree: true });
      }
      refreshChats();
      logMessage('Panel ready.');
    } catch (error) {
      console.error('[TomatoChatDeleter]', error);
    }
  }

  function tomatoIcon() {
    return `<svg width="40" height="40" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#ee4934" stroke="#aa2d21" stroke-width="2" d="M24 12C-2 2-4 46 21 44Q24 43 27 44C52 46 50 2 24 12Z"/>
      <path fill="#388443" d="M22 11Q20 5 27 1L30 4Q25 6 26 11L38 9L30 15L34 21L24 17L14 21L18 15L10 9Z"/>
      <path d="M10 27Q10 23 13 21" stroke="#ffd7b7" stroke-width="3.5" stroke-linecap="round" fill="none"/>
    </svg>`;
  }

  function deleteIcon() {
    return `<svg width="144" height="81" viewBox="0 0 144 81" aria-hidden="true">
      <rect x="2" y="4" width="140" height="73" rx="18" fill="#ad3024"/>
      <path d="M28 34H48M35 30H41M30 38L32 51H44L46 38M36 39V47M40 39V47"
        fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
      <text x="58" y="46" fill="white" font-size="16" font-weight="650">Delete</text>
    </svg>`;
  }

  function buildPanel() {
    panelHost = document.createElement('aside');
    panelHost.id = 'cbm-panel-host';
    panelHost.style.cssText = 'all: initial; display: block; position: fixed; right: 16px; bottom: 16px; width: max-content; z-index: 2147483647;';
    const shadowRoot = panelHost.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    const styles = getPanelStyles();
    style.textContent = styles || FALLBACK_PANEL_STYLES;
    shadowRoot.appendChild(style);

    // Keep the drag handles usable while panel.css loads or if it fails.
    const handles = document.createElement('style');
    handles.textContent = `
      .cbm-header { cursor: grab; touch-action: none; user-select: none; position: sticky; top: 0; z-index: 1; background: #ffede3; }
      .cbm-header svg { pointer-events: none; overflow: hidden; }
      .cbm-header:active { cursor: grabbing; }
      .cbm-collapsed .cbm-body, .cbm-collapsed .cbm-title { display: none; }
      #cbm-panel.cbm-collapsed, .cbm-collapsed .cbm-header,
      #cbm-panel.cbm-collapsed #cbm-collapse {
        width: 48px; height: 48px; padding: 0; border: none;
        background: transparent; box-shadow: none; overflow: visible;
      }
      #cbm-panel.cbm-collapsed #cbm-collapse {
        display: grid; place-items: center; cursor: inherit; border-radius: 50%;
        filter: drop-shadow(0 2px 3px #48221440);
      }
      #cbm-collapse svg { width: 44px; height: 44px; }
    `;
    shadowRoot.appendChild(handles);

    panel = document.createElement('div');
    panel.id = 'cbm-panel';
    panel.innerHTML = `
      <div class="cbm-header" title="Drag to move">
        <span class="cbm-title">TomatoChatDeleter
          ${tomatoIcon()}
        </span>
        <button type="button" class="cbm-icon-button" id="cbm-collapse" title="Collapse panel" aria-label="Collapse panel">−</button>
      </div>
      <div class="cbm-body">
        <div class="cbm-status" id="cbm-status">Selected: 0 · Chats: 0</div>
        <label class="cbm-label" for="cbm-filter">Search chat titles</label>
        <input id="cbm-filter" class="cbm-input" type="search" placeholder="Search titles (English / 中文)" autocomplete="off">
        <label class="cbm-label" for="cbm-scope">Chat group</label>
        <select id="cbm-scope" class="cbm-input">
          <option value="all">All chats</option>
          <option value="pinned">Pinned</option>
          <option value="projects">Projects</option>
          <option value="recents">Recents</option>
        </select>
        <div class="cbm-button-row">
          <button type="button" id="cbm-select-filtered">Select Filtered</button>
          <button type="button" id="cbm-select-all">Select All</button>
          <button type="button" id="cbm-invert">Invert</button>
          <button type="button" id="cbm-clear">Clear</button>
        </div>
        <div class="cbm-button-grid">
          <button type="button" id="cbm-archive">Archive</button>
          <button type="button" id="cbm-delete" aria-label="Delete" title="Delete selected chats">
            ${deleteIcon()}
          </button>
          <button type="button" id="cbm-stop" class="cbm-stop" disabled>Stop</button>
        </div>
        <div class="cbm-log" id="cbm-log" role="log" aria-live="polite"></div>
      </div>`;
    shadowRoot.appendChild(panel);
    document.documentElement.appendChild(panelHost);
    if (!styles) loadPanelStyles(style);
  }

  function getPanelStyles() {
    for (const sheet of Array.from(document.styleSheets)) {
      if (!sheet.href || !sheet.href.endsWith('/panel.css')) continue;
      try {
        return Array.from(sheet.cssRules).map((rule) => rule.cssText).join('\n');
      } catch (error) {
        return '';
      }
    }
    return '';
  }

  async function loadPanelStyles(style) {
    try {
      if (!chrome.runtime?.id) return;
      const response = await fetch(chrome.runtime.getURL('panel.css'));
      if (!response.ok) throw new Error(`panel.css returned ${response.status}`);
      style.textContent = await response.text();
    } catch (error) {
      console.warn('[TomatoChatDeleter] Panel styles unavailable; using fallback styles.', error);
    }
  }

  function scheduleDocumentRefresh() {
    if (panelRestoreTimer) clearTimeout(panelRestoreTimer);
    panelRestoreTimer = setTimeout(() => {
      panelRestoreTimer = null;
      if (panelHost && document.documentElement && !document.documentElement.contains(panelHost)) {
        document.documentElement.appendChild(panelHost);
      }
      scheduleRefresh();
    }, 200);
  }

  // Matching percentages anchor the same point on the panel and viewport,
  // keeping both sizes in bounds even when the viewport changes.
  function positionPanel({ x, y }) {
    const left = x * 100 + '%';
    const top = y * 100 + '%';
    Object.assign(panelHost.style, {
      left, top, right: 'auto', bottom: 'auto', transform: `translate(-${left}, -${top})`
    });
  }

  function bindPanelMovement() {
    const header = panel.querySelector('.cbm-header');
    const toggle = panel.querySelector('#cbm-collapse');
    let drag = null;
    let moved = false;
    header.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      moved = false;
      if (!settings.collapsed && toggle.contains(event.target)) return;
      const handle = settings.collapsed ? toggle : header;
      handle.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: panelHost.getBoundingClientRect() };
    });
    header.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      const { left, top, width, height } = drag.rect;
      const fraction = (offset, space) => Math.max(0, Math.min(1, offset / Math.max(1, space)));
      settings.position = {
        x: fraction(left + dx, document.documentElement.clientWidth - width),
        y: fraction(top + dy, document.documentElement.clientHeight - height)
      };
      positionPanel(settings.position);
    });
    header.addEventListener('lostpointercapture', (event) => {
      if (event.pointerId !== drag?.id) return;
      drag = null;
      if (moved) saveSetting('position', settings.position);
    });
    toggle.addEventListener('click', (event) => {
      if (moved && event.detail) return;
      settings.collapsed = !settings.collapsed;
      applySettingsToPanel();
      saveSetting('collapsed', settings.collapsed);
    });
  }

  function bindPanelEvents() {
    bindPanelMovement();
    panel.querySelector('#cbm-filter').addEventListener('input', () => {
      applyFilter();
      updateStatus();
    });
    panel.querySelector('#cbm-scope').addEventListener('change', () => {
      selectedIds.clear();
      lastCheckedId = '';
      refreshChats();
      logMessage('Selection cleared for the new chat group scope.');
    });
    panel.querySelector('#cbm-select-filtered').addEventListener('click', () => selectVisibleChats(true));
    panel.querySelector('#cbm-select-all').addEventListener('click', () => selectVisibleChats(false));
    panel.querySelector('#cbm-invert').addEventListener('click', invertVisibleChats);
    panel.querySelector('#cbm-clear').addEventListener('click', clearSelection);
    panel.querySelector('#cbm-archive').addEventListener('click', archiveSelected);
    panel.querySelector('#cbm-delete').addEventListener('click', deleteSelected);
    panel.querySelector('#cbm-stop').addEventListener('click', requestStop);
  }

  async function loadSettings() {
    if (!chrome.storage || !chrome.storage.local) return;
    return new Promise((resolve) => {
      chrome.storage.local.get(DEFAULT_SETTINGS, (saved) => {
        if (chrome.runtime.lastError) {
          logMessage('Could not load saved settings.');
          resolve();
          return;
        }
        settings.collapsed = Boolean(saved.collapsed);
        settings.position = saved.position;
        resolve();
      });
    });
  }

  function saveSetting(key, value) {
    if (!chrome.storage || !chrome.storage.local) return;
    chrome.storage.local.set({ [key]: value }, () => {
      if (chrome.runtime.lastError) logMessage('Could not save settings.');
    });
  }

  function applySettingsToPanel() {
    if (!panel) return;
    panel.classList.toggle('cbm-collapsed', settings.collapsed);
    const toggle = panel.querySelector('#cbm-collapse');
    const art = panel.querySelector('.cbm-header svg');
    if (settings.collapsed) {
      toggle.replaceChildren(art);
    } else {
      panel.querySelector('.cbm-title').appendChild(art);
      toggle.textContent = '−';
    }
    if (settings.position) positionPanel(settings.position);
    toggle.title = settings.collapsed ? 'Click to expand · Drag to move' : 'Collapse panel';
    toggle.setAttribute('aria-label', settings.collapsed ? 'Expand panel' : 'Collapse panel');
    toggle.setAttribute('aria-expanded', String(!settings.collapsed));
  }

  function scheduleRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      refreshChats();
    }, 200);
  }

  function refreshChats() {
    const links = selectors.getChatLinks();
    links.forEach((link) => {
      const id = selectors.getChatId(link);
      if (!id) return;
      const existing = chatInfoById.get(id);
      const group = selectors.getChatGroup(link);
      chatInfoById.set(id, {
        id,
        title: selectors.getChatTitle(link),
        group: group === 'unknown' && existing ? existing.group : group
      });
      addCheckbox(link, id);
    });
    applyFilter();
    syncCheckboxes();
    updateStatus(chatInfoById.size || links.length);
  }

  function findSidebarScrollContainer() {
    const firstLink = selectors.getChatLinks()[0];
    let element = firstLink ? firstLink.parentElement : null;
    while (element && element !== document.body) {
      if (element.scrollHeight > element.clientHeight + 20) return element;
      element = element.parentElement;
    }
    return null;
  }

  function addCheckbox(link, id) {
    const row = selectors.getChatRow(link);
    if (!row || row.querySelector('input.cbm-chat-checkbox')) return;

    const wrapper = document.createElement('span');
    wrapper.className = 'cbm-checkbox-wrap';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'cbm-chat-checkbox';
    checkbox.dataset.chatId = id;
    checkbox.checked = selectedIds.has(id);
    checkbox.setAttribute('aria-label', `Select ${selectors.getChatTitle(link)}`);

    ['mousedown', 'pointerdown'].forEach((eventName) => {
      checkbox.addEventListener(eventName, (event) => event.stopPropagation());
    });
    checkbox.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      handleCheckboxClick(id, event.shiftKey);
      // A cancelled checkbox click can restore its previous checked state after
      // this handler returns. Reapply the selection after that browser step.
      setTimeout(syncCheckboxes, 0);
    });
    wrapper.addEventListener('click', (event) => event.stopPropagation());
    wrapper.appendChild(checkbox);

    link.insertBefore(wrapper, link.firstChild);
  }

  function handleCheckboxClick(id, shiftKey) {
    const links = selectors.getChatLinks();
    if (shiftKey && lastCheckedId) {
      const start = links.findIndex((link) => selectors.getChatId(link) === lastCheckedId);
      const end = links.findIndex((link) => selectors.getChatId(link) === id);
      if (start >= 0 && end >= 0) {
        const low = Math.min(start, end);
        const high = Math.max(start, end);
        links.slice(low, high + 1).forEach((link) => selectedIds.add(selectors.getChatId(link)));
      }
    } else if (selectedIds.has(id)) {
      selectedIds.delete(id);
    } else {
      selectedIds.add(id);
    }
    lastCheckedId = id;
    syncCheckboxes();
    updateStatus();
  }

  function syncCheckboxes() {
    if (!panel) return;
    document.querySelectorAll('input.cbm-chat-checkbox').forEach((checkbox) => {
      checkbox.checked = selectedIds.has(checkbox.dataset.chatId);
    });
  }

  function applyFilter() {
    const filter = getFilterText();
    selectors.getChatLinks().forEach((link) => {
      const row = selectors.getChatRow(link);
      if (!row) return;
      const matchesTitle = !filter || normalizeSearchText(selectors.getChatTitle(link)).includes(filter);
      row.classList.toggle('cbm-filter-hidden', !matchesTitle);
    });
  }

  function getFilterText() {
    return panel ? normalizeSearchText(panel.querySelector('#cbm-filter').value.trim()) : '';
  }

  function getScope() {
    return panel ? panel.querySelector('#cbm-scope').value : 'all';
  }

  function normalizeSearchText(value) {
    return String(value || '').normalize('NFKC').toLocaleLowerCase();
  }

  function getVisibleChatLinks() {
    return selectors.getChatLinks().filter((link) => {
      const row = selectors.getChatRow(link);
      return row && !row.classList.contains('cbm-filter-hidden') && matchesSelectionView(link);
    });
  }

  function selectVisibleChats(filteredOnly) {
    refreshChats();
    const links = getVisibleChatLinks();
    const before = selectedIds.size;
    if (!filteredOnly && !getFilterText()) {
      chatInfoById.forEach((record, id) => {
        if (matchesSelectionRecord(record)) selectedIds.add(id);
      });
    } else {
      links.forEach((link) => selectedIds.add(selectors.getChatId(link)));
    }
    syncCheckboxes();
    updateStatus();
    logMessage(links.length || selectedIds.size > before
      ? `Selected ${selectedIds.size - before} additional chat(s). Total selected: ${selectedIds.size}.`
      : 'No chats match the current group and search. Try All chats or clear the search.');
  }

  function invertVisibleChats() {
    refreshChats();
    const ids = getFilterText()
      ? getVisibleChatLinks().map((link) => selectors.getChatId(link))
      : Array.from(chatInfoById.entries())
        .filter(([, record]) => matchesSelectionRecord(record))
        .map(([id]) => id);
    ids.forEach((id) => {
      if (selectedIds.has(id)) selectedIds.delete(id);
      else selectedIds.add(id);
    });
    syncCheckboxes();
    updateStatus();
    logMessage(ids.length
      ? `Inverted ${ids.length} chat(s). Total selected: ${selectedIds.size}.`
      : 'No chats match the current group and search. Try All chats or clear the search.');
  }

  function clearSelection() {
    selectedIds.clear();
    lastCheckedId = '';
    syncCheckboxes();
    updateStatus();
    logMessage('Selection cleared.');
  }

  function updateStatus(chatCount) {
    if (!panel) return;
    const count = typeof chatCount === 'number' ? chatCount : (chatInfoById.size || selectors.getChatLinks().length);
    panel.querySelector('#cbm-status').textContent = `Selected: ${selectedIds.size} · Chats: ${count}`;
  }

  function getSelectedRecords() {
    refreshChats();
    const records = Array.from(selectedIds).map((id) => chatInfoById.get(id) || {
      id,
      title: 'Untitled chat'
    });
    const scopedRecords = records.filter(matchesSelectionRecord);
    if (scopedRecords.length !== records.length && (getFilterText() || getScope() !== 'all')) {
      logMessage(`Skipped ${records.length - scopedRecords.length} selected chat${records.length - scopedRecords.length === 1 ? '' : 's'} outside the current scope.`);
    }
    return scopedRecords;
  }

  function getLinkGroup(link) {
    const id = selectors.getChatId(link);
    const detectedGroup = selectors.getChatGroup(link);
    return detectedGroup !== 'unknown' ? detectedGroup : (chatInfoById.get(id)?.group || 'unknown');
  }

  function matchesSelectionView(link) {
    const id = selectors.getChatId(link);
    const record = chatInfoById.get(id);
    const title = record ? record.title : selectors.getChatTitle(link);
    const filter = getFilterText();
    const scope = getScope();
    return (!filter || normalizeSearchText(title).includes(filter))
      && (scope === 'all' || getLinkGroup(link) === scope);
  }

  function matchesSelectionRecord(record) {
    const filter = getFilterText();
    const scope = getScope();
    return (!filter || normalizeSearchText(record.title).includes(filter))
      && (scope === 'all' || record.group === scope);
  }

  async function archiveSelected() {
    const records = getSelectedRecords();
    if (!records.length) {
      logMessage('Select at least one chat first.');
      return;
    }
    if (!window.confirm(`Archive ${records.length} chat${records.length === 1 ? '' : 's'}?`)) return;
    await runBatchAction('Archive', records, async (record) => {
      const link = await findChatLinkAsync(record.id);
      if (!link) throw new Error('chat link is not loaded in the sidebar');
      const menu = await openOptionsMenu(link);
      await clickMenuAction('archive', menu);
      await waitFor(() => !findChatLink(record.id), 5000);
    });
  }

  async function deleteSelected() {
    if (!chrome.runtime?.id) {
      logMessage('Extension was reloaded. Refresh this page, then select chats again.');
      return;
    }
    const records = getSelectedRecords();
    console.debug('[TomatoChatDeleter]', 'delete records:', records.map((r) => r.title));
    if (!records.length) {
      logMessage('Select at least one chat first.');
      return;
    }
    if (records.length > MAX_DELETE_CHATS) {
      logMessage(`Delete is limited to ${MAX_DELETE_CHATS} chats. Run smaller batches.`);
      return;
    }
    if (!window.confirm(`Delete ${records.length} chat${records.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    await runBatchAction('Delete', records, async (record) => {
      const link = await findChatLinkAsync(record.id);
      if (!link) throw new Error('chat link is not loaded in the sidebar');
      let menu;
      try {
        await waitFor(() => !selectors.getDialog() && selectors.getVisibleMenus().length === 0, 5000);
      } catch (error) {
        debugLog('dialog blocking delete', selectors.getDialog());
        debugLog('menus blocking delete', selectors.getVisibleMenus());
        const blocker = selectors.getDialog() ? 'dialog' : 'menu';
        throw new Error(`another ${blocker} is still open: ${error.message}`);
      }
      try {
        menu = await openOptionsMenu(link);
      } catch (error) {
        throw new Error(`could not open chat menu: ${error.message}`);
      }
      try {
        await clickMenuAction('delete', menu);
      } catch (error) {
        throw new Error(`could not find Delete menu item: ${error.message}`);
      }
      let dialog;
      try {
        dialog = await waitFor(() => selectors.getDialog(), 5000);
      } catch (error) {
        throw new Error(`delete confirmation dialog did not appear: ${error.message}`);
      }
      let confirmButton;
      try {
        confirmButton = await waitFor(() => selectors.getDialog() === dialog && selectors.getDialogButtons(dialog)
          .find((button) => !button.disabled && button.getAttribute('aria-disabled') !== 'true'
            && selectors.dialogButtonMatches(button, 'confirmDelete')), 5000);
      } catch (error) {
        throw new Error(`delete confirmation button not found: ${error.message}`);
      }

      realClick(confirmButton);
      try {
        await waitFor(() => !selectors.getDialog(), 5000);
        await waitFor(() => !findChatLink(record.id), 5000);
      } catch (error) {
        throw new Error(`confirmation did not complete or the sidebar row did not go away: ${error.message}`);
      }
    }, 0.4);
  }

  async function runBatchAction(actionName, records, step, delayScale = 1) {
    if (isRunning) return;
    isRunning = true;
    stopRequested = false;
    setPanelDisabled(true);
    const failed = [];
    let successCount = 0;

    try {
      for (let index = 0; index < records.length; index += 1) {
        if (stopRequested) break;
        const record = records[index];
        logMessage(`${actionName} ${index + 1}/${records.length}: ${record.title}`);
        try {
          await step(record);
          successCount += 1;
          selectedIds.delete(record.id);
          syncCheckboxes();
          applyFilter();
          updateStatus();
        } catch (error) {
          if (stopRequested) break;
          const reason = error && error.message ? error.message : 'unknown error';
          failed.push(`${record.title}: ${reason}`);
          logMessage(`Failed: ${record.title} (${reason}).`);
          applyFilter();
          if (actionName === 'Delete' && (selectors.getDialog() || selectors.getVisibleMenus().length)) {
            logMessage('Delete stopped because a dialog or menu is still open.');
            break;
          }
        }
        if (stopRequested) break;
        if (index < records.length - 1) {
          try {
            await sleep(Math.round(randomDelay(actionName === 'Delete' ? 0.2 : 0.3) * delayScale));
          } catch (error) {
            if (!stopRequested) throw error;
            break;
          }
        }
      }
    } finally {
      setPanelDisabled(false);
      const stoppedText = stopRequested ? ' Stopped after the current chat.' : '';
      logMessage(`${actionName} finished: ${successCount} succeeded, ${failed.length} failed.${stoppedText}`);
      if (failed.length) logMessage(`Failed list: ${failed.join(' | ')}`);
      isRunning = false;
      stopRequested = false;
      updateStatus();
    }
  }

  function requestStop() {
    if (!isRunning) return;
    stopRequested = true;
    logMessage('Stop requested; cancelling the current wait.');
  }

  async function openOptionsMenu(link) {
    const row = selectors.getChatRow(link);
    if (!row) {
      debugLog('row not found', link);
      throw new Error('chat row not found');
    }
    if (row.classList.contains('cbm-filter-hidden')) row.classList.remove('cbm-filter-hidden');
    debugLog('row found', row);

    if (selectors.getVisibleMenus().length) {
      throw new Error('another menu is open; close it and retry');
    }
    let lastError = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      hoverElement(row);
      const button = await waitFor(() => selectors.getOptionsButton(link), 5000).catch((error) => {
        lastError = error;
        return null;
      });
      if (!button) {
        debugLog(`options button not found (attempt ${attempt})`, row);
        continue;
      }
      debugLog(`options button found (attempt ${attempt})`, button);
      realClick(button);
      try {
        const menu = await waitFor(() => {
          const menus = selectors.getVisibleMenus();
          const controlledId = button.getAttribute('aria-controls');
          if (controlledId) return menus.find((candidate) => candidate.id === controlledId);
          return menus.length === 1 ? menus[0] : null;
        }, 5000);
        debugLog(`menu opened (attempt ${attempt})`, menu);
        return menu;
      } catch (error) {
        lastError = error;
        debugLog(`menu did not open (attempt ${attempt})`, button);
      }
    }
    throw new Error(lastError ? `options button or menu was not found (${lastError.message})` : 'chat menu did not open');
  }

  async function clickMenuAction(actionName, menu) {
    const item = await waitFor(() => {
      if (!selectors.getVisibleMenus().includes(menu)) return null;
      return selectors.getMenuItems(menu).find((candidate) => selectors.menuItemMatches(candidate, actionName));
    }, 5000);
    realClick(item);
  }

  function hoverElement(element) {
    if (!element) return;
    element.scrollIntoView({ block: 'center' });
    const hoverOptions = { bubbles: true, cancelable: true, view: window, pointerType: 'mouse' };
    ['pointerover', 'mouseover', 'pointerenter', 'mouseenter'].forEach((eventName) => {
      dispatchMouseLikeEvent(element, eventName, hoverOptions);
    });
  }

  function realClick(element) {
    if (!element) return;
    element.scrollIntoView({ block: 'center' });
    hoverElement(element);
    const options = {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      buttons: 1,
      pointerId: 1,
      isPrimary: true,
      pointerType: 'mouse'
    };
    ['pointerdown', 'mousedown'].forEach((eventName) => {
      dispatchMouseLikeEvent(element, eventName, options);
    });
    ['pointerup', 'mouseup', 'click'].forEach((eventName) => {
      dispatchMouseLikeEvent(element, eventName, { ...options, buttons: 0 });
    });
  }

  function dispatchMouseLikeEvent(element, eventName, options) {
    const EventConstructor = eventName.startsWith('pointer') && typeof PointerEvent === 'function'
      ? PointerEvent
      : MouseEvent;
    element.dispatchEvent(new EventConstructor(eventName, options));
  }

  function findChatLink(id) {
    return selectors.getChatLinks().find((link) => selectors.getChatId(link) === id) || null;
  }

  async function findChatLinkAsync(id) {
    const currentLink = findChatLink(id);
    if (currentLink) return currentLink;

    const scrollContainer = findSidebarScrollContainer();
    if (!scrollContainer) return null;
    const originalScrollTop = scrollContainer.scrollTop;
    const maxScrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);

    try {
      const scan = async (startTop) => {
        scrollContainer.scrollTop = Math.min(startTop, maxScrollTop);
        for (let pass = 0; pass < 80; pass += 1) {
          const link = findChatLink(id);
          if (link) return link;
          const before = scrollContainer.scrollTop;
          const nextTop = Math.min(
            maxScrollTop,
            before + Math.max(300, Math.floor(scrollContainer.clientHeight * 0.8))
          );
          scrollContainer.scrollTop = nextTop;
          await sleep(100);
          if (scrollContainer.scrollTop === before) break;
          if (nextTop >= maxScrollTop) {
            const lastLink = findChatLink(id);
            if (lastLink) return lastLink;
            break;
          }
        }
        return findChatLink(id);
      };

      let link = await scan(originalScrollTop);
      if (!link && originalScrollTop > 0) link = await scan(0);
      if (link) return link;
      return findChatLink(id);
    } finally {
      if (!findChatLink(id)) {
        scrollContainer.scrollTop = originalScrollTop;
        await sleep(50);
      }
    }
  }

  function setPanelDisabled(disabled) {
    if (!panel) return;
    panel.querySelectorAll('button, input, select').forEach((control) => {
      control.disabled = disabled && control.id !== 'cbm-stop';
    });
    panel.querySelector('#cbm-stop').disabled = !disabled;
  }

  function randomDelay(spread = 0.2) {
    const low = BASE_DELAY_MS * (1 - spread);
    const high = BASE_DELAY_MS * (1 + spread);
    return Math.round(low + Math.random() * (high - low));
  }

  function waitFor(predicate, timeout = 5000, interval = 50) {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        if (stopRequested) {
          reject(new Error('stopped by user'));
          return;
        }
        let value = false;
        try {
          value = predicate();
        } catch (error) {
          value = false;
        }
        if (value) {
          resolve(value);
          return;
        }
        if (Date.now() - started >= timeout) {
          reject(new Error('timed out waiting for page element'));
          return;
        }
        setTimeout(check, interval);
      };
      check();
    });
  }

  function sleep(milliseconds) {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        if (stopRequested) {
          reject(new Error('stopped by user'));
          return;
        }
        const elapsed = Date.now() - started;
        if (elapsed >= milliseconds) {
          resolve();
          return;
        }
        setTimeout(check, Math.min(100, milliseconds - elapsed));
      };
      check();
    });
  }

  function logMessage(message) {
    if (!panel) return;
    const log = panel.querySelector('#cbm-log');
    const entry = document.createElement('div');
    entry.className = 'cbm-log-entry';
    entry.textContent = `${new Date().toLocaleTimeString()} — ${message}`;
    log.appendChild(entry);
    while (log.children.length > 5) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function debugLog(message, element) {
    try {
      console.debug('[TomatoChatDeleter]', message, element || '');
    } catch (error) {
      // DevTools may be unavailable in restricted environments.
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
