(function () {
  'use strict';

  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '');

  const els = {
    enabled: document.getElementById('opt-enabled'),
    enhancedCopy: document.getElementById('opt-enhanced-copy'),
    smartTyping: document.getElementById('opt-smart-typing'),
    typingMode: document.getElementById('opt-typing-mode'),
    minDelay: document.getElementById('opt-min-delay'),
    maxDelay: document.getElementById('opt-max-delay'),
    wordPause: document.getElementById('opt-word-pause'),
    sentencePause: document.getElementById('opt-sentence-pause'),
    paragraphPause: document.getElementById('opt-paragraph-pause'),
    preserveText: document.getElementById('opt-preserve-text'),
    showIndicators: document.getElementById('opt-show-indicators'),
    showStatus: document.getElementById('opt-show-status'),
    selectionHighlight: document.getElementById('opt-selection-highlight'),
    saveBtn: document.getElementById('btn-save'),
    resetBtn: document.getElementById('btn-reset'),
    statusMsg: document.getElementById('status-msg'),
    chromeShortcutsBtn: document.getElementById('open-chrome-shortcuts'),
    shortcutBtns: Array.from(document.querySelectorAll('.shortcut-btn'))
  };

  let currentShortcuts = Object.assign({}, CopyFlowSettings.DEFAULT_SETTINGS.shortcuts);
  let recordingTarget = null;

  function showStatus(text, isError) {
    els.statusMsg.textContent = text;
    els.statusMsg.classList.toggle('error', Boolean(isError));
    if (text) {
      setTimeout(() => {
        if (els.statusMsg.textContent === text) {
          els.statusMsg.textContent = '';
        }
      }, 2500);
    }
  }

  function renderShortcuts() {
    for (const btn of els.shortcutBtns) {
      const key = btn.getAttribute('data-shortcut');
      if (recordingTarget === key) {
        btn.textContent = 'Press keys...';
        btn.classList.add('recording');
      } else {
        btn.textContent = CopyFlowSettings.formatShortcut(currentShortcuts[key], isMac) || 'Unset';
        btn.classList.remove('recording');
      }
    }
  }

  function renderSettings(s) {
    els.enabled.checked = s.enabled;
    els.enhancedCopy.checked = s.enhancedCopyEnabled;
    els.smartTyping.checked = s.smartTypingEnabled;
    els.typingMode.value = s.typingMode;
    els.minDelay.value = s.minDelay;
    els.maxDelay.value = s.maxDelay;
    els.wordPause.value = s.wordPause;
    els.sentencePause.value = s.sentencePause;
    els.paragraphPause.value = s.paragraphPause;
    els.preserveText.checked = s.preserveExistingText;
    els.showIndicators.checked = s.showIndicators;
    els.showStatus.checked = Boolean(s.showStatus);
    els.selectionHighlight.checked = s.showSelectionHighlight !== false;
    currentShortcuts = JSON.parse(JSON.stringify(s.shortcuts));
    renderShortcuts();
  }

  async function saveAll() {
    const minDelay = Math.max(0, Number(els.minDelay.value) || 0);
    let maxDelay = Math.max(0, Number(els.maxDelay.value) || 0);
    if (maxDelay < minDelay) {
      maxDelay = minDelay;
      els.maxDelay.value = maxDelay;
    }

    const saved = await CopyFlowSettings.saveSettings({
      enabled: els.enabled.checked,
      enhancedCopyEnabled: els.enhancedCopy.checked,
      smartTypingEnabled: els.smartTyping.checked,
      typingMode: els.typingMode.value,
      minDelay,
      maxDelay,
      wordPause: Math.max(0, Number(els.wordPause.value) || 0),
      sentencePause: Math.max(0, Number(els.sentencePause.value) || 0),
      paragraphPause: Math.max(0, Number(els.paragraphPause.value) || 0),
      preserveExistingText: els.preserveText.checked,
      showIndicators: els.showIndicators.checked,
      showStatus: els.showStatus.checked,
      showSelectionHighlight: els.selectionHighlight.checked,
      shortcuts: currentShortcuts
    });
    renderSettings(saved);
    showStatus('Settings saved.');
  }

  for (const btn of els.shortcutBtns) {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-shortcut');
      recordingTarget = recordingTarget === target ? null : target;
      renderShortcuts();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (!recordingTarget) return;
    const ignored = ['Control', 'Shift', 'Alt', 'Meta'];
    if (ignored.includes(e.key)) return;

    e.preventDefault();
    e.stopPropagation();

    currentShortcuts[recordingTarget] = {
      key: e.key.length === 1 ? e.key.toLowerCase() : e.key,
      ctrlOrCmd: isMac ? e.metaKey : e.ctrlKey,
      shift: e.shiftKey,
      alt: e.altKey
    };
    recordingTarget = null;
    renderShortcuts();
  }, true);

  els.saveBtn.addEventListener('click', saveAll);

  els.resetBtn.addEventListener('click', async () => {
    const defaults = CopyFlowSettings.normalizeSettings(CopyFlowSettings.DEFAULT_SETTINGS);
    await CopyFlowSettings.saveSettings(defaults);
    renderSettings(defaults);
    showStatus('Defaults restored.');
  });

  els.chromeShortcutsBtn.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    }
  });

  CopyFlowSettings.loadSettings().then(renderSettings);
})();

