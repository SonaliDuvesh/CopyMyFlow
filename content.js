(function () {
  'use strict';

  if (window.__copyFlowInitialized) return;
  window.__copyFlowInitialized = true;

  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '');
  let settings = CopyFlowSettings.normalizeSettings(CopyFlowSettings.DEFAULT_SETTINGS);
  const typingController = CopyFlowTypingEngine.createTypingController();

  const SELECT_STYLE_ID = 'copymyflow-unblock-select';
  const HIDE_HIGHLIGHT_STYLE_ID = 'copymyflow-hide-selection';

  function syncSelectUnblockStyle() {
    const shouldUnblock = Boolean(settings.enabled && settings.enhancedCopyEnabled);
    const existing = document.getElementById(SELECT_STYLE_ID);
    if (!shouldUnblock) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    } else if (!existing) {
      const parent = document.head || document.documentElement;
      if (parent) {
        const style = document.createElement('style');
        style.id = SELECT_STYLE_ID;
        style.textContent = '*, *::before, *::after { -webkit-user-select: text !important; user-select: text !important; }';
        parent.appendChild(style);
      }
    }

    const shouldHideHighlight = Boolean(settings.enabled && settings.showSelectionHighlight === false);
    const existingHide = document.getElementById(HIDE_HIGHLIGHT_STYLE_ID);
    if (!shouldHideHighlight) {
      if (existingHide && existingHide.parentNode) existingHide.parentNode.removeChild(existingHide);
    } else if (!existingHide) {
      const parent = document.head || document.documentElement;
      if (parent) {
        const style = document.createElement('style');
        style.id = HIDE_HIGHLIGHT_STYLE_ID;
        style.textContent = '::selection, *::selection { background: transparent !important; color: inherit !important; }';
        parent.appendChild(style);
      }
    }
  }

  syncSelectUnblockStyle();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSelectUnblockStyle, { once: true });
  }

  CopyFlowSettings.loadSettings().then((loaded) => {
    settings = loaded;
    syncSelectUnblockStyle();
  }).catch(() => {});

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' || areaName === 'local') {
        if (changes[CopyFlowSettings.STORAGE_KEY]) {
          settings = CopyFlowSettings.normalizeSettings(changes[CopyFlowSettings.STORAGE_KEY].newValue);
          syncSelectUnblockStyle();
        }
      }
    });
  }

  let hostEl = null;
  let shadowRoot = null;
  let pillEl = null;
  let textEl = null;
  let actionBtn = null;
  let cancelBtn = null;
  let hideTimer = null;

  function ensureIndicator() {
    if (pillEl && hostEl && hostEl.isConnected) return true;
    const container = document.body || document.documentElement;
    if (!container) return false;

    hostEl = document.createElement('div');
    hostEl.id = 'copyflow-indicator-host';
    hostEl.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:2147483647;pointer-events:none;';
    shadowRoot = hostEl.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      .cf-pill {
        display: none;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        border-radius: 8px;
        background: #0f172a;
        color: #f8fafc;
        font: 500 12px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 6px 20px rgba(15, 23, 42, 0.28);
        border: 1px solid rgba(148, 163, 184, 0.25);
        pointer-events: auto;
        user-select: none;
      }
      .cf-pill.visible { display: inline-flex; }
      .cf-pill.error { background: #7f1d1d; border-color: rgba(248, 113, 113, 0.4); }
      .cf-pill.success { background: #064e3b; border-color: rgba(52, 211, 153, 0.35); }
      .cf-pill.stopped { background: #78350f; border-color: rgba(251, 191, 36, 0.35); }
      .cf-btn {
        background: rgba(255, 255, 255, 0.14);
        color: #f8fafc;
        border: none;
        border-radius: 5px;
        padding: 3px 8px;
        font: 500 11px/1.2 inherit;
        cursor: pointer;
      }
      .cf-btn:hover { background: rgba(255, 255, 255, 0.24); }
    `;

    pillEl = document.createElement('div');
    pillEl.className = 'cf-pill';
    pillEl.setAttribute('role', 'status');
    pillEl.setAttribute('aria-live', 'polite');

    textEl = document.createElement('span');

    actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'cf-btn';
    actionBtn.textContent = 'Stop';
    actionBtn.addEventListener('mousedown', (e) => e.preventDefault());
    actionBtn.addEventListener('click', () => {
      const state = typingController.getState();
      if (state.status === 'typing') typingController.stop();
      else if (state.status === 'paused' || state.status === 'stopped') typingController.resume(settings);
    });

    cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'cf-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('mousedown', (e) => e.preventDefault());
    cancelBtn.addEventListener('click', () => {
      typingController.cancel();
    });

    pillEl.appendChild(textEl);
    pillEl.appendChild(actionBtn);
    pillEl.appendChild(cancelBtn);
    shadowRoot.appendChild(style);
    shadowRoot.appendChild(pillEl);
    container.appendChild(hostEl);
    return true;
  }

  function showToast(message, variant, autoHideMs) {
    if (!settings.showIndicators) return;
    if (!ensureIndicator()) return;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    pillEl.className = 'cf-pill visible' + (variant ? ' ' + variant : '');
    textEl.textContent = message;
    actionBtn.style.display = 'none';
    cancelBtn.style.display = 'none';
    if (autoHideMs > 0) {
      hideTimer = setTimeout(() => {
        if (pillEl) pillEl.className = 'cf-pill';
      }, autoHideMs);
    }
  }

  function updateTypingIndicator(state) {
    if (!settings.showIndicators) {
      if (pillEl) pillEl.className = 'cf-pill';
      return;
    }
    if (!ensureIndicator()) return;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }

    if (state.status === 'typing') {
      pillEl.className = 'cf-pill visible';
      textEl.textContent = `Running ${state.typed}/${state.total}`;
      actionBtn.style.display = 'inline-block';
      actionBtn.textContent = 'Stop';
      cancelBtn.style.display = 'inline-block';
    } else if (state.status === 'paused' || state.status === 'stopped') {
      pillEl.className = 'cf-pill visible stopped';
      const label = state.status === 'paused' ? 'Paused' : 'Stopped';
      textEl.textContent = `${label} ${state.typed}/${state.total}`;
      actionBtn.style.display = 'inline-block';
      actionBtn.textContent = 'Resume';
      cancelBtn.style.display = 'inline-block';
    } else if (state.status === 'completed') {
      showToast(`Typed ${state.total} chars`, 'success', 1600);
    } else if (state.status === 'cancelled') {
      showToast('Typing cancelled', '', 1400);
    } else if (state.status === 'error') {
      showToast(state.error || 'Typing stopped', 'error', 2800);
    }
  }

  function safeSendMessage(message) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && typeof chrome.runtime.sendMessage === 'function') {
        const res = chrome.runtime.sendMessage(message);
        if (res && typeof res.catch === 'function') {
          return res.catch(() => null);
        }
        return Promise.resolve(res || null);
      }
    } catch (_err) {

    }
    return Promise.resolve(null);
  }

  function notifyBackgroundState(state) {
    safeSendMessage({
      type: 'COPYFLOW_TYPING_STATE',
      state
    });
  }

  function notifyCopiedForAi(text) {
    if (!text) return;
    safeSendMessage({
      type: 'COPYFLOW_AI_QUESTION_COPIED',
      text
    });
  }

  let lastContextTarget = null;
  let lastPointer = { x: 0, y: 0 };

  function findTextElementAtPoint(x, y) {
    if (typeof document.elementsFromPoint !== 'function') return null;
    const stack = document.elementsFromPoint(x, y);
    for (const el of stack) {
      if (!el || el.nodeType !== 1) continue;
      if (el.id === 'copyflow-indicator-host') continue;
      const tag = el.tagName ? el.tagName.toUpperCase() : '';
      if (tag === 'HTML' || tag === 'BODY') continue;
      const txt = (el.innerText || el.textContent || '').trim();
      if (txt.length > 0) return el;
    }
    return null;
  }

  async function handleEnhancedCopy(allowElementFallback) {
    let res = await CopyFlowCopyEngine.performCopy(document, CopyFlowClipboard);
    if (!res.ok && res.reason === 'no-selection' && allowElementFallback) {
      const candidate = (lastContextTarget && lastContextTarget.isConnected)
        ? lastContextTarget
        : findTextElementAtPoint(lastPointer.x, lastPointer.y);
      if (candidate) {
        const fallbackText = CopyFlowCopyEngine.normalizeExtractedText(
          (candidate.innerText || candidate.textContent || '').trim()
        );
        if (fallbackText) {
          const writeRes = await CopyFlowClipboard.writeText(fallbackText, document);
          if (writeRes.ok) {
            res = { ok: true, text: fallbackText, length: fallbackText.length, method: writeRes.method };
          }
        }
      }
    }
    if (res.ok) {
      showToast(`Copied ${res.length} chars`, 'success', 1400);
      notifyCopiedForAi(res.text);
    } else if (res.reason === 'clipboard-error') {
      showToast(res.error || 'Copy failed', 'error', 2500);
    } else if (res.reason === 'no-selection' && allowElementFallback) {
      showToast('No text found to copy', 'error', 1800);
    }
    return res;
  }

  async function handleSmartPaste() {
    const active = CopyFlowCopyEngine.getDeepActiveElement(document);
    const target = CopyFlowCopyEngine.isEditableOrInsideEditable(active);
    if (!target) return;

    let textToType = '';
    const payload = await safeSendMessage({ type: 'COPYFLOW_GET_PASTE_PAYLOAD' });
    if (payload) {
      if (payload.mode === 'generating') {
        showToast(payload.message || 'Generating Answer... Please wait.', '', 2200);
        return;
      }
      if (payload.mode === 'error') {
        showToast(`API error: ${payload.error || 'Request failed'}`, 'error', 3500);
        return;
      }
      if (payload.mode === 'ai-answer' && typeof payload.text === 'string') {
        textToType = payload.text;
        CopyFlowClipboard.writeText(textToType, document).catch(() => {});
      }
    }

    if (!textToType) {
      const clip = await CopyFlowClipboard.readText(document);
      if (!clip.ok) {
        showToast(clip.error || 'Clipboard access denied', 'error', 2800);
        return;
      }
      if (!clip.text) {
        showToast('Clipboard is empty', '', 1500);
        return;
      }
      textToType = clip.text;
    }

    const res = typingController.restart(target, textToType, settings, {
      onStateChange(state) {
        updateTypingIndicator(state);
        notifyBackgroundState(state);
      }
    });

    if (!res.ok) {
      showToast(res.error || 'Unable to start typing', 'error', 2200);
    }
  }

  function isDefaultCopyShortcut(shortcut) {
    return (
      shortcut &&
      shortcut.key.toLowerCase() === 'c' &&
      shortcut.ctrlOrCmd &&
      !shortcut.shift &&
      !shortcut.alt
    );
  }

  window.addEventListener('keydown', (e) => {
    if (!settings.enabled) return;

    if (
      settings.shortcuts.toggleAi &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.toggleAi, isMac)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      safeSendMessage({ type: 'COPYFLOW_TOGGLE_AI' }).then((res) => {
        if (res && res.ok) {
          showToast(res.aiEnabled ? 'AI Assistant ON' : 'AI Assistant OFF', res.aiEnabled ? 'success' : '', 1600);
        }
      });
      return;
    }

    if (
      typingController.isActive() &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.stopTyping, isMac)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      typingController.stop();
      return;
    }

    if (
      typingController.isResumable() &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.resumeTyping, isMac)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      typingController.resume(settings);
      return;
    }

    if (
      (typingController.isActive() || typingController.isResumable()) &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.pauseResume, isMac)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const st = typingController.getState();
      if (st.status === 'typing') typingController.pause();
      else if (st.status === 'paused' || st.status === 'stopped') typingController.resume(settings);
      return;
    }

    if (
      (typingController.isActive() || typingController.isResumable()) &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.cancelTyping, isMac)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      typingController.cancel();
      return;
    }

    if (
      settings.enhancedCopyEnabled &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.enhancedCopy, isMac)
    ) {
      const selected = CopyFlowCopyEngine.getSelectedText(document);
      if (selected) {
        const active = CopyFlowCopyEngine.getDeepActiveElement(document);
        const insideEditable = Boolean(CopyFlowCopyEngine.isEditableOrInsideEditable(active));
        if (!insideEditable || !isDefaultCopyShortcut(settings.shortcuts.enhancedCopy)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handleEnhancedCopy();
          return;
        }
      }
    }

    if (
      settings.smartTypingEnabled &&
      CopyFlowSettings.matchesShortcut(e, settings.shortcuts.smartPaste, isMac)
    ) {
      const active = CopyFlowCopyEngine.getDeepActiveElement(document);
      const target = CopyFlowCopyEngine.isEditableOrInsideEditable(active);
      if (target) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        handleSmartPaste();
      }
    }
  }, true);

  window.addEventListener('mousemove', (e) => {
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;
  }, { capture: true, passive: true });

  window.addEventListener('selectstart', (e) => {
    if (!settings.enabled || !settings.enhancedCopyEnabled) return;
    e.stopImmediatePropagation();
  }, true);

  window.addEventListener('contextmenu', (e) => {
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;
    const direct = e.target && e.target.nodeType === 1 ? e.target : null;
    const directText = direct ? (direct.innerText || direct.textContent || '').trim() : '';
    lastContextTarget = directText ? direct : findTextElementAtPoint(e.clientX, e.clientY);
    if (!settings.enabled || !settings.enhancedCopyEnabled) return;
    const selected = CopyFlowCopyEngine.getSelectedText(document);
    if (selected || lastContextTarget) {
      e.stopImmediatePropagation();
    }
  }, true);

  window.addEventListener('copy', (e) => {
    if (!settings.enabled) return;
    const selected = CopyFlowCopyEngine.getSelectedText(document);
    if (!selected) return;

    const active = CopyFlowCopyEngine.getDeepActiveElement(document);
    const insideEditable = Boolean(CopyFlowCopyEngine.isEditableOrInsideEditable(active));

    if (settings.enhancedCopyEnabled && !insideEditable) {
      e.stopImmediatePropagation();
      if (e.clipboardData) {
        e.clipboardData.setData('text/plain', selected);
        e.preventDefault();
        showToast(`Copied ${selected.length} chars`, 'success', 1400);
      }
    }

    notifyCopiedForAi(selected);
  }, true);

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message.type !== 'string') return false;

      if (message.type === 'COPYFLOW_TRIGGER_COPY') {
        if (!settings.enabled || !settings.enhancedCopyEnabled) {
          sendResponse({ ok: false, reason: 'disabled' });
          return false;
        }
        handleEnhancedCopy(true).then(sendResponse);
        return true;
      }

      if (message.type === 'COPYFLOW_STOP_TYPING') {
        sendResponse({ ok: typingController.stop() });
        return false;
      }

      if (message.type === 'COPYFLOW_PAUSE_TYPING') {
        sendResponse({ ok: typingController.pause() });
        return false;
      }

      if (message.type === 'COPYFLOW_RESUME_TYPING') {
        sendResponse({ ok: typingController.resume(settings) });
        return false;
      }

      if (message.type === 'COPYFLOW_CANCEL_TYPING') {
        sendResponse({ ok: typingController.cancel() });
        return false;
      }

      if (message.type === 'COPYFLOW_GET_STATUS') {
        sendResponse({ state: typingController.getState() });
        return false;
      }

      if (message.type === 'COPYFLOW_AI_SET_CLIPBOARD') {
        CopyFlowClipboard.writeText(message.text, document).then(sendResponse);
        return true;
      }

      if (message.type === 'COPYFLOW_AI_STATUS') {
        const st = message.aiStatus || {};
        if (st.state === 'captured') {
          showToast('Question Captured', '', 1500);
        } else if (st.state === 'generating') {
          showToast('Generating Answer...', '', 0);
        } else if (st.state === 'ready') {
          showToast('Answer Ready', 'success', 2000);
        } else if (st.state === 'connected' || (st.state === 'idle' && st.message)) {
          showToast(st.message, st.state === 'connected' ? 'success' : '', 1600);
        } else if (st.state === 'error') {
          showToast(`API error: ${st.message || 'Request failed'}`, 'error', 3500);
        }
        return false;
      }

      return false;
    });
  }
})();
