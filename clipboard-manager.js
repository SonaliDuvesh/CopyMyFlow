(function (root) {
  'use strict';

  function saveSelectionState(doc) {
    const activeEl = doc.activeElement;
    let selectionRanges = [];
    try {
      const sel = doc.getSelection ? doc.getSelection() : null;
      if (sel && sel.rangeCount > 0) {
        for (let i = 0; i < sel.rangeCount; i++) {
          selectionRanges.push(sel.getRangeAt(i).cloneRange());
        }
      }
    } catch (_e) {

    }

    let inputSelection = null;
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
      try {
        inputSelection = {
          start: activeEl.selectionStart,
          end: activeEl.selectionEnd
        };
      } catch (_e) {

      }
    }

    return { activeEl, selectionRanges, inputSelection };
  }

  function restoreSelectionState(doc, state) {
    if (!state) return;
    try {
      if (state.activeEl && typeof state.activeEl.focus === 'function' && state.activeEl.isConnected) {
        state.activeEl.focus({ preventScroll: true });
      }
      if (state.inputSelection && state.activeEl && typeof state.activeEl.setSelectionRange === 'function') {
        state.activeEl.setSelectionRange(state.inputSelection.start, state.inputSelection.end);
        return;
      }
      const sel = doc.getSelection ? doc.getSelection() : null;
      if (sel && state.selectionRanges.length > 0) {
        sel.removeAllRanges();
        for (const range of state.selectionRanges) {
          sel.addRange(range);
        }
      }
    } catch (_e) {

    }
  }

  function execCommandCopyFallback(text, doc) {
    const targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!targetDoc) return { ok: false, error: 'Document unavailable for clipboard fallback.' };

    const container = targetDoc.body || targetDoc.documentElement;
    if (!container) return { ok: false, error: 'DOM container unavailable.' };

    const saved = saveSelectionState(targetDoc);
    const textarea = targetDoc.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none;';

    container.appendChild(textarea);
    let copied = false;
    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      copied = targetDoc.execCommand('copy');
    } catch (_err) {
      copied = false;
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
      restoreSelectionState(targetDoc, saved);
    }

    return copied
      ? { ok: true, method: 'execCommand' }
      : { ok: false, error: 'Clipboard write was blocked by the browser or page.' };
  }

  function execCommandPasteFallback(doc) {
    const targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!targetDoc) return { ok: false, error: 'Document unavailable for clipboard read.' };

    const container = targetDoc.body || targetDoc.documentElement;
    if (!container) return { ok: false, error: 'DOM container unavailable.' };

    const saved = saveSelectionState(targetDoc);
    const textarea = targetDoc.createElement('textarea');
    textarea.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none;';
    container.appendChild(textarea);

    let text = '';
    let ok = false;
    try {
      textarea.focus({ preventScroll: true });
      ok = targetDoc.execCommand('paste');
      if (ok) {
        text = textarea.value;
      }
    } catch (_err) {
      ok = false;
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
      restoreSelectionState(targetDoc, saved);
    }

    return ok
      ? { ok: true, text, method: 'execCommand' }
      : { ok: false, error: 'Clipboard read permission was denied.' };
  }

  async function writeText(text, doc) {
    const value = typeof text === 'string' ? text : String(text ?? '');
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(value);
        return { ok: true, method: 'clipboard-api' };
      } catch (_err) {

      }
    }
    return execCommandCopyFallback(value, doc);
  }

  async function readText(doc) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        const text = await navigator.clipboard.readText();
        return { ok: true, text: text || '', method: 'clipboard-api' };
      } catch (err) {
        const fallback = execCommandPasteFallback(doc);
        if (fallback.ok) return fallback;
        return {
          ok: false,
          error: err && err.name === 'NotAllowedError'
            ? 'Clipboard read permission denied. Allow clipboard access for this site or extension.'
            : (err && err.message) || fallback.error || 'Failed to read clipboard.'
        };
      }
    }
    return execCommandPasteFallback(doc);
  }

  const ClipboardManager = {
    writeText,
    readText
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ClipboardManager;
  }
  root.CopyFlowClipboard = ClipboardManager;
})(typeof globalThis !== 'undefined' ? globalThis : self);

