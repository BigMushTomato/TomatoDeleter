(function () {
  'use strict';

  const CHAT_LINK_SELECTOR = 'a[href*="/c/"]';
  const CHAT_GROUP_LABELS = {
    pinned: ['pinned', '置顶', '置頂'],
    projects: ['projects', 'project', '项目', '專案'],
    recents: ['recents', 'recent', '最近', '最近使用']
  };

  function isVisible(element) {
    if (!element || !(element instanceof Element)) return false;
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  function isRendered(element) {
    if (!isVisible(element) || element.getClientRects().length === 0) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (node.hidden || node.getAttribute('aria-hidden') === 'true'
        || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    }
    return true;
  }

  function getChatLinks(root = document) {
    const links = Array.from(root.querySelectorAll(CHAT_LINK_SELECTOR));
    const seen = new Set();
    return links.filter((link) => {
      const id = getChatId(link);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  function getChatId(link) {
    if (!link) return '';
    try {
      const url = new URL(link.href || link.getAttribute('href'), window.location.origin);
      const match = url.pathname.match(/\/c\/([^/]+)/);
      return match ? decodeURIComponent(match[1]) : '';
    } catch (error) {
      return '';
    }
  }

  function getChatTitle(link) {
    if (!link) return '';
    const label = link.getAttribute('aria-label') || link.getAttribute('title');
    if (label && label.trim()) return label.trim();

    const clone = link.cloneNode(true);
    clone.querySelectorAll('button, [role="button"], svg').forEach((element) => element.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim() || 'Untitled chat';
  }

  function getChatRow(link) {
    if (!link) return null;
    const preferred = link.closest('li, [role="listitem"], [role="treeitem"]');
    if (preferred && countChatLinks(preferred) === 1) return preferred;

    let node = link.parentElement;
    while (node && node !== document.body) {
      if (countChatLinks(node) === 1) return node;
      node = node.parentElement;
    }
    return link;
  }

  function getChatGroup(link) {
    // Start at the link: getChatRow can include the section heading when
    // there is only one chat. Modern sidebars also nest lists beyond 8 levels.
    let node = link;
    while (node && node !== document.body) {
      const parent = node.parentElement;
      if (!parent) break;
      for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        const group = groupFromElement(sibling);
        if (group) return group;
      }
      // Never borrow a heading from outside this sidebar.
      if (parent.matches('nav, aside, [role="navigation"]')) break;
      node = parent;
    }
    return 'unknown';
  }

  function countChatLinks(root) {
    if (!root) return 0;
    const ownLink = root.matches && root.matches(CHAT_LINK_SELECTOR) ? 1 : 0;
    return ownLink + root.querySelectorAll(CHAT_LINK_SELECTOR).length;
  }

  function groupFromElement(element) {
    // Headings may be ordinary div/span nodes, not semantic h2 elements.
    // Search backwards so the nearest heading wins in a shared wrapper.
    // A chat titled "Pinned" or "Recents" must never become a heading.
    if (!element || element.matches(CHAT_LINK_SELECTOR + ', .cbm-checkbox-wrap')
      || element.hidden || element.getAttribute('aria-hidden') === 'true') return '';
    const directGroup = groupFromText(element.textContent);
    if (directGroup && countChatLinks(element) === 0) return directGroup;
    for (const child of Array.from(element.children).reverse()) {
      const group = groupFromElement(child);
      if (group) return group;
    }
    return '';
  }

  function groupFromText(value) {
    const text = normalizeText(value);
    for (const [group, labels] of Object.entries(CHAT_GROUP_LABELS)) {
      if (labels.some((label) => text === label || new RegExp(`^${escapeRegExp(label)}\\s*\\(\\d+\\)$`).test(text))) {
        return group;
      }
    }
    return '';
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function getOptionsButton(link) {
    if (!link) return null;
    const buttonSelector = [
      '[data-testid$="-options"]',
      '[aria-label*="options" i]',
      '[aria-label*="more" i]',
      '[aria-label*="选项"]',
      '[aria-label*="更多"]',
      '[aria-label*="選項"]',
      '[title*="options" i]',
      '[title*="more" i]',
      '[title*="选项"]',
      '[title*="更多"]',
      '[title*="選項"]',
      'button[aria-haspopup="menu"]',
      '[role="button"][aria-haspopup="menu"]'
    ].join(', ');

    let node = link.parentElement;
    for (let depth = 0; node && node !== document.body && depth < 8; depth += 1) {
      const hasThisChat = countChatLinks(node) === 1;
      const candidates = Array.from(node.querySelectorAll(buttonSelector))
        .filter((candidate) => !candidate.disabled && candidate.getAttribute('aria-disabled') !== 'true');
      if (hasThisChat && candidates.length === 1) return candidates[0];
      if (hasThisChat && candidates.length > 1) return null;
      node = node.parentElement;
    }
    return null;
  }

  function getVisibleMenus() {
    return Array.from(document.querySelectorAll('[role="menu"], [data-radix-menu-content]'))
      .filter(isRendered);
  }

  function getMenuItems(menu) {
    if (!menu) return [];
    return Array.from(menu.querySelectorAll('[role="menuitem"], [role="option"], button'))
      .filter(isVisible);
  }

  function normalizeText(value) {
    return (value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function menuItemMatches(item, actionName) {
    const text = normalizeText(item && item.textContent);
    const labels = {
      archive: ['archive', '归档', '封存'],
      delete: ['delete', '删除', '刪除']
    };
    return (labels[actionName] || []).some((label) => text === label || text.startsWith(`${label} `));
  }

  function getDialog() {
    return Array.from(document.querySelectorAll('[role="dialog"]')).filter(isRendered).at(-1) || null;
  }

  function getDialogButtons(dialog) {
    if (!dialog) return [];
    return Array.from(dialog.querySelectorAll('button, [role="button"]')).filter(isVisible);
  }

  function dialogButtonMatches(button, actionName) {
    const text = normalizeText(button && (button.textContent || button.getAttribute('aria-label')));
    const labels = {
      confirmDelete: ['delete', '删除', '刪除'],
      cancel: ['cancel', '取消']
    };
    return (labels[actionName] || []).some((label) => text === label || text.startsWith(`${label} `));
  }

  window.ChatBatchSelectors = {
    getChatLinks,
    getChatId,
    getChatTitle,
    getChatRow,
    getChatGroup,
    getOptionsButton,
    getVisibleMenus,
    getMenuItems,
    menuItemMatches,
    getDialog,
    getDialogButtons,
    dialogButtonMatches,
    isVisible
  };
})();
