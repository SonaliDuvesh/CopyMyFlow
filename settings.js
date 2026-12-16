(function (root) {
  'use strict';

  const STORAGE_KEY = 'copyflow_settings';

  const DEFAULT_SETTINGS = {
    enabled: true,
    enhancedCopyEnabled: true,
    smartTypingEnabled: true,
    typingMode: 'sequential',
    minDelay: 35,
    maxDelay: 95,
    wordPause: 60,
    sentencePause: 220,
    paragraphPause: 450,
    preserveExistingText: true,
    showIndicators: true,
    showStatus: false,
    showSelectionHighlight: true,
    shortcuts: {
      enhancedCopy: { key: 'c', ctrlOrCmd: true, shift: false, alt: false },
      smartPaste: { key: 'v', ctrlOrCmd: true, shift: false, alt: false },
      stopTyping: { key: 's', ctrlOrCmd: false, shift: true, alt: true },
      resumeTyping: { key: 'r', ctrlOrCmd: false, shift: true, alt: true },
      toggleAi: { key: 'a', ctrlOrCmd: false, shift: true, alt: true },
      pauseResume: { key: 'p', ctrlOrCmd: true, shift: true, alt: false },
      cancelTyping: { key: 'Escape', ctrlOrCmd: false, shift: false, alt: false }
    }
  };

  function clampNumber(value, fallback, min, max) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function sanitizeShortcut(raw, fallback) {
    if (!raw || typeof raw !== 'object' || typeof raw.key !== 'string' || !raw.key.trim()) {
      return Object.assign({}, fallback);
    }
    return {
      key: raw.key.trim(),
      ctrlOrCmd: Boolean(raw.ctrlOrCmd),
      shift: Boolean(raw.shift),
      alt: Boolean(raw.alt)
    };
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const validModes = ['sequential', 'random', 'custom'];
    const typingMode = validModes.includes(src.typingMode) ? src.typingMode : DEFAULT_SETTINGS.typingMode;

    let minDelay = clampNumber(src.minDelay, DEFAULT_SETTINGS.minDelay, 0, 5000);
    let maxDelay = clampNumber(src.maxDelay, DEFAULT_SETTINGS.maxDelay, 0, 5000);
    if (maxDelay < minDelay) {
      maxDelay = minDelay;
    }

    const rawShortcuts = src.shortcuts && typeof src.shortcuts === 'object' ? src.shortcuts : {};

    return {
      enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_SETTINGS.enabled,
      enhancedCopyEnabled: src.enhancedCopyEnabled !== undefined ? Boolean(src.enhancedCopyEnabled) : DEFAULT_SETTINGS.enhancedCopyEnabled,
      smartTypingEnabled: src.smartTypingEnabled !== undefined ? Boolean(src.smartTypingEnabled) : DEFAULT_SETTINGS.smartTypingEnabled,
      typingMode,
      minDelay,
      maxDelay,
      wordPause: clampNumber(src.wordPause, DEFAULT_SETTINGS.wordPause, 0, 10000),
      sentencePause: clampNumber(src.sentencePause, DEFAULT_SETTINGS.sentencePause, 0, 15000),
      paragraphPause: clampNumber(src.paragraphPause, DEFAULT_SETTINGS.paragraphPause, 0, 20000),
      preserveExistingText: src.preserveExistingText !== undefined ? Boolean(src.preserveExistingText) : DEFAULT_SETTINGS.preserveExistingText,
      showIndicators: src.showIndicators !== undefined ? Boolean(src.showIndicators) : DEFAULT_SETTINGS.showIndicators,
      showStatus: src.showStatus !== undefined ? Boolean(src.showStatus) : DEFAULT_SETTINGS.showStatus,
      showSelectionHighlight: src.showSelectionHighlight !== undefined ? Boolean(src.showSelectionHighlight) : DEFAULT_SETTINGS.showSelectionHighlight,
      shortcuts: {
        enhancedCopy: sanitizeShortcut(rawShortcuts.enhancedCopy, DEFAULT_SETTINGS.shortcuts.enhancedCopy),
        smartPaste: sanitizeShortcut(rawShortcuts.smartPaste, DEFAULT_SETTINGS.shortcuts.smartPaste),
        stopTyping: sanitizeShortcut(rawShortcuts.stopTyping, DEFAULT_SETTINGS.shortcuts.stopTyping),
        resumeTyping: sanitizeShortcut(rawShortcuts.resumeTyping, DEFAULT_SETTINGS.shortcuts.resumeTyping),
        toggleAi: sanitizeShortcut(rawShortcuts.toggleAi, DEFAULT_SETTINGS.shortcuts.toggleAi),
        pauseResume: sanitizeShortcut(rawShortcuts.pauseResume, DEFAULT_SETTINGS.shortcuts.pauseResume),
        cancelTyping: sanitizeShortcut(rawShortcuts.cancelTyping, DEFAULT_SETTINGS.shortcuts.cancelTyping)
      }
    };
  }

  function matchesShortcut(event, shortcut, isMac) {
    if (!event || !shortcut || !shortcut.key) return false;
    const eventKey = (event.key || '').toLowerCase();
    const targetKey = shortcut.key.toLowerCase();
    if (eventKey !== targetKey) return false;

    const primaryMod = isMac ? event.metaKey : event.ctrlKey;
    const otherMod = isMac ? event.ctrlKey : event.metaKey;
    if (Boolean(shortcut.ctrlOrCmd) !== Boolean(primaryMod)) return false;
    if (otherMod) return false;
    if (Boolean(shortcut.shift) !== Boolean(event.shiftKey)) return false;
    if (Boolean(shortcut.alt) !== Boolean(event.altKey)) return false;
    return true;
  }

  function formatShortcut(shortcut, isMac) {
    if (!shortcut || !shortcut.key) return '';
    const parts = [];
    if (shortcut.ctrlOrCmd) parts.push(isMac ? 'Cmd' : 'Ctrl');
    if (shortcut.alt) parts.push(isMac ? 'Option' : 'Alt');
    if (shortcut.shift) parts.push('Shift');
    const keyLabel = shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key;
    parts.push(keyLabel);
    return parts.join('+');
  }

  function getStorageArea() {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return chrome.storage.sync || chrome.storage.local;
    }
    return null;
  }

  async function loadSettings() {
    const area = getStorageArea();
    if (!area) return normalizeSettings(DEFAULT_SETTINGS);
    try {
      const result = await area.get(STORAGE_KEY);
      return normalizeSettings(result ? result[STORAGE_KEY] : null);
    } catch (_err) {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        try {
          const localRes = await chrome.storage.local.get(STORAGE_KEY);
          return normalizeSettings(localRes ? localRes[STORAGE_KEY] : null);
        } catch (_e) {
          return normalizeSettings(DEFAULT_SETTINGS);
        }
      }
      return normalizeSettings(DEFAULT_SETTINGS);
    }
  }

  async function saveSettings(partialOrFull) {
    const current = await loadSettings();
    const merged = normalizeSettings(Object.assign({}, current, partialOrFull, {
      shortcuts: Object.assign({}, current.shortcuts, (partialOrFull && partialOrFull.shortcuts) || {})
    }));
    const area = getStorageArea();
    if (area) {
      await area.set({ [STORAGE_KEY]: merged });
    }
    return merged;
  }

  const CopyFlowSettings = {
    STORAGE_KEY,
    DEFAULT_SETTINGS,
    normalizeSettings,
    matchesShortcut,
    formatShortcut,
    loadSettings,
    saveSettings
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CopyFlowSettings;
  }
  root.CopyFlowSettings = CopyFlowSettings;
})(typeof globalThis !== 'undefined' ? globalThis : self);

