(function (root) {
  'use strict';

  const NON_TEXT_INPUT_TYPES = new Set([
    'button', 'checkbox', 'color', 'date', 'datetime-local', 'file',
    'hidden', 'image', 'month', 'radio', 'range', 'reset', 'submit',
    'time', 'week'
  ]);

  function getDeepActiveElement(doc) {
    let active = doc && doc.activeElement ? doc.activeElement : null;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    return active;
  }

  function isEditableElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'TEXTAREA') {
      return !el.disabled && !el.readOnly;
    }
    if (tag === 'INPUT') {
      const type = (el.type || 'text').toLowerCase();
      if (NON_TEXT_INPUT_TYPES.has(type)) return false;
      return !el.disabled && !el.readOnly;
    }
    if (el.isContentEditable) return true;
    const ce = el.getAttribute && el.getAttribute('contenteditable');
    if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
    return false;
  }

  function isEditableOrInsideEditable(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (isEditableElement(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function normalizeExtractedText(text) {
    if (!text) return '';
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  function getSelectionFromShadowRoots(rootNode) {
    if (!rootNode) return '';
    if (typeof rootNode.getSelection === 'function') {
      const sel = rootNode.getSelection();
      if (sel && sel.toString()) {
        return sel.toString();
      }
    }
    return '';
  }

  function getSelectedText(doc) {
    const targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!targetDoc) return '';

    const active = getDeepActiveElement(targetDoc);
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      try {
        const start = active.selectionStart;
        const end = active.selectionEnd;
        if (typeof start === 'number' && typeof end === 'number' && end > start) {
          return normalizeExtractedText(active.value.slice(start, end));
        }
      } catch (_e) {

      }
    }

    if (active && active.getRootNode) {
      const rootNode = active.getRootNode();
      if (rootNode && rootNode !== targetDoc) {
        const shadowText = getSelectionFromShadowRoots(rootNode);
        if (shadowText) return normalizeExtractedText(shadowText);
      }
    }

    const win = targetDoc.defaultView || (typeof window !== 'undefined' ? window : null);
    const sel = (targetDoc.getSelection && targetDoc.getSelection()) || (win && win.getSelection && win.getSelection());
    if (!sel || sel.rangeCount === 0) return '';

    let text = sel.toString();
    if (!text && !sel.isCollapsed && typeof sel.getRangeAt === 'function') {
      try {
        const frag = sel.getRangeAt(0).cloneContents();
        text = frag ? (frag.textContent || '') : '';
      } catch (_e) {
        text = '';
      }
    }

    return normalizeExtractedText(text);
  }

  async function performCopy(doc, clipboardManager) {
    const text = getSelectedText(doc);
    if (!text) {
      return { ok: false, reason: 'no-selection', error: 'No text selected.' };
    }
    const cm = clipboardManager || root.CopyFlowClipboard;
    if (!cm || typeof cm.writeText !== 'function') {
      return { ok: false, reason: 'clipboard-unavailable', error: 'Clipboard manager unavailable.' };
    }
    const res = await cm.writeText(text, doc);
    if (!res.ok) {
      return { ok: false, reason: 'clipboard-error', error: res.error || 'Failed to copy text.' };
    }
    return { ok: true, text, length: text.length, method: res.method };
  }

  const CopyEngine = {
    getDeepActiveElement,
    isEditableElement,
    isEditableOrInsideEditable,
    normalizeExtractedText,
    getSelectedText,
    performCopy
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CopyEngine;
  }
  root.CopyFlowCopyEngine = CopyEngine;
})(typeof globalThis !== 'undefined' ? globalThis : self);

