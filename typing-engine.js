(function (root) {
  'use strict';

  const SENTENCE_ENDINGS = new Set(['.', '!', '?']);

  function isWhitespace(ch) {
    return ch === ' ' || ch === '\t';
  }

  function isNewline(ch) {
    return ch === '\n';
  }

  function randomBetween(min, max, rng) {
    const r = typeof rng === 'function' ? rng() : Math.random();
    return min + r * (max - min);
  }

  function createRhythmState() {
    return {
      burstRemaining: 0,
      burstFactor: 1.0
    };
  }

  function computeCharDelay(char, prevChar, nextChar, settings, rhythmState, rng) {
    const mode = (settings && settings.typingMode) || 'sequential';
    const minDelay = Math.max(0, Number(settings && settings.minDelay) || 0);
    const maxDelay = Math.max(minDelay, Number(settings && settings.maxDelay) || minDelay);
    const wordPause = Math.max(0, Number(settings && settings.wordPause) || 0);
    const sentencePause = Math.max(0, Number(settings && settings.sentencePause) || 0);
    const paragraphPause = Math.max(0, Number(settings && settings.paragraphPause) || 0);
    const rand = typeof rng === 'function' ? rng : Math.random;

    let baseDelay = minDelay;

    if (mode === 'sequential') {
      baseDelay = minDelay;
    } else if (mode === 'random') {
      if (rhythmState) {
        if (rhythmState.burstRemaining <= 0) {
          rhythmState.burstRemaining = Math.floor(randomBetween(6, 18, rand));

          rhythmState.burstFactor = rand() < 0.5
            ? randomBetween(0.65, 0.95, rand)
            : randomBetween(1.05, 1.45, rand);
        }
        rhythmState.burstRemaining -= 1;
      }
      const raw = randomBetween(minDelay, maxDelay, rand) * (rhythmState ? rhythmState.burstFactor : 1);
      baseDelay = Math.min(Math.max(raw, minDelay * 0.75), Math.max(maxDelay * 1.25, minDelay));
    } else {

      baseDelay = randomBetween(minDelay, maxDelay, rand);
    }

    let extraPause = 0;

    if (isNewline(char)) {
      extraPause += mode === 'random'
        ? paragraphPause * randomBetween(0.8, 1.4, rand)
        : paragraphPause;
    } else if (isWhitespace(char) && prevChar && !isWhitespace(prevChar) && !isNewline(prevChar)) {
      if (SENTENCE_ENDINGS.has(prevChar)) {
        extraPause += mode === 'random'
          ? sentencePause * randomBetween(0.7, 1.4, rand)
          : sentencePause;
      } else {
        extraPause += mode === 'random'
          ? wordPause * randomBetween(0.5, 1.3, rand)
          : wordPause;
      }
    } else if (SENTENCE_ENDINGS.has(char) && (!nextChar || isWhitespace(nextChar) || isNewline(nextChar))) {

      extraPause += mode === 'random'
        ? Math.round(sentencePause * 0.25 * randomBetween(0.6, 1.4, rand))
        : Math.round(sentencePause * 0.25);
    }

    return Math.max(0, Math.round(baseDelay + extraPause));
  }

  function setNativeInputValue(el, value) {
    const win = el.ownerDocument && el.ownerDocument.defaultView;
    const proto = el.tagName === 'TEXTAREA'
      ? (win && win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : HTMLTextAreaElement.prototype)
      : (win && win.HTMLInputElement ? win.HTMLInputElement.prototype : HTMLInputElement.prototype);
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  function dispatchInputEvents(el, char, inputType) {
    const doc = el.ownerDocument;
    const win = doc && doc.defaultView;
    const InputEvt = (win && win.InputEvent) || (typeof InputEvent !== 'undefined' ? InputEvent : null);
    const Evt = (win && win.Event) || Event;

    if (InputEvt) {
      el.dispatchEvent(new InputEvt('input', {
        bubbles: true,
        cancelable: false,
        inputType: inputType || 'insertText',
        data: char
      }));
    } else {
      el.dispatchEvent(new Evt('input', { bubbles: true }));
    }
  }

  function clearTargetField(el) {
    const tag = el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      setNativeInputValue(el, '');
      if (typeof el.setSelectionRange === 'function') {
        try {
          el.setSelectionRange(0, 0);
        } catch (_e) {

        }
      }
      dispatchInputEvents(el, null, 'deleteContentBackward');
      return;
    }

    const doc = el.ownerDocument;
    const win = doc && doc.defaultView;
    const sel = (doc.getSelection && doc.getSelection()) || (win && win.getSelection && win.getSelection());
    if (sel) {
      const range = doc.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      if (!doc.execCommand || !doc.execCommand('delete', false)) {
        range.deleteContents();
      }
      dispatchInputEvents(el, null, 'deleteContentBackward');
    }
  }

  function insertIntoInputOrTextarea(el, char) {
    const isSingleLine = el.tagName && el.tagName.toUpperCase() === 'INPUT';
    const toInsert = isSingleLine && char === '\n' ? ' ' : char;

    const current = el.value || '';
    let start = current.length;
    let end = current.length;
    let supportsSelection = true;
    try {
      if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
        start = el.selectionStart;
        end = el.selectionEnd;
      } else {
        supportsSelection = false;
      }
    } catch (_e) {
      supportsSelection = false;
    }

    const nextValue = current.slice(0, start) + toInsert + current.slice(end);
    setNativeInputValue(el, nextValue);

    if (supportsSelection && typeof el.setSelectionRange === 'function') {
      const nextPos = start + toInsert.length;
      try {
        el.setSelectionRange(nextPos, nextPos);
      } catch (_e) {

      }
    }

    dispatchInputEvents(
      el,
      isSingleLine && char === '\n' ? ' ' : (char === '\n' ? null : char),
      char === '\n' && !isSingleLine ? 'insertLineBreak' : 'insertText'
    );
    return true;
  }

  function insertIntoContentEditable(el, char) {
    const doc = el.ownerDocument;
    const win = doc && doc.defaultView;

    if (char === '\n') {

      if (doc.execCommand) {
        if (doc.execCommand('insertLineBreak', false)) return true;
        if (doc.execCommand('insertParagraph', false)) return true;
      }
    } else if (doc.execCommand) {
      if (doc.execCommand('insertText', false, char)) return true;
    }

    const sel = (doc.getSelection && doc.getSelection()) || (win && win.getSelection && win.getSelection());
    if (!sel) return false;

    let range;
    if (sel.rangeCount > 0) {
      range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) {
        range = doc.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
      }
    } else {
      range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }

    range.deleteContents();
    if (char === '\n') {
      const br = doc.createElement('br');
      range.insertNode(br);
      range.setStartAfter(br);
      range.collapse(true);
    } else {
      const textNode = doc.createTextNode(char);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(range);

    dispatchInputEvents(
      el,
      char === '\n' ? null : char,
      char === '\n' ? 'insertLineBreak' : 'insertText'
    );
    return true;
  }

  function insertCharacter(el, char) {
    if (!el || !el.isConnected) return false;
    const tag = el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (el.disabled || el.readOnly) return false;
      return insertIntoInputOrTextarea(el, char);
    }
    return insertIntoContentEditable(el, char);
  }

  function removePreviousUnfinishedText(session) {
    if (!session || !session.target || !session.target.isConnected || session.insertedCount <= 0) {
      return;
    }
    const el = session.target;
    const tag = el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      const current = el.value || '';
      const start = Math.min(session.startOffset, current.length);
      const end = Math.min(start + session.insertedCount, current.length);
      const nextValue = current.slice(0, start) + current.slice(end);
      setNativeInputValue(el, nextValue);
      if (typeof el.setSelectionRange === 'function') {
        try {
          el.setSelectionRange(start, start);
        } catch (_e) {

        }
      }
      dispatchInputEvents(el, null, 'deleteContentBackward');
      return;
    }

    const doc = el.ownerDocument;
    if (doc && doc.execCommand) {
      el.focus({ preventScroll: true });
      for (let i = 0; i < session.insertedCount; i++) {
        doc.execCommand('delete', false);
      }
    }
  }

  function createTypingController() {
    let activeSession = null;

    function getState() {
      if (!activeSession) {
        return { status: 'idle', typed: 0, total: 0, elapsedMs: 0 };
      }
      const runningDelta = activeSession.status === 'typing' && activeSession.segmentStartTime
        ? Date.now() - activeSession.segmentStartTime
        : 0;
      return {
        status: activeSession.status,
        typed: activeSession.index,
        total: activeSession.chars.length,
        elapsedMs: activeSession.accumulatedMs + runningDelta
      };
    }

    function isActive() {
      return Boolean(activeSession && (activeSession.status === 'typing' || activeSession.status === 'paused'));
    }

    function isResumable() {
      return Boolean(activeSession && (activeSession.status === 'paused' || activeSession.status === 'stopped'));
    }

    function pause() {
      if (!activeSession || activeSession.status !== 'typing') return false;
      if (activeSession.segmentStartTime) {
        activeSession.accumulatedMs += Date.now() - activeSession.segmentStartTime;
        activeSession.segmentStartTime = 0;
      }
      activeSession.status = 'paused';
      if (activeSession.timerId !== null) {
        clearTimeout(activeSession.timerId);
        activeSession.timerId = null;
      }
      activeSession.notifyProgress(true);
      return true;
    }

    function stop() {
      if (!activeSession || (activeSession.status !== 'typing' && activeSession.status !== 'paused')) {
        return false;
      }
      if (activeSession.status === 'typing' && activeSession.segmentStartTime) {
        activeSession.accumulatedMs += Date.now() - activeSession.segmentStartTime;
        activeSession.segmentStartTime = 0;
      }
      activeSession.status = 'stopped';
      if (activeSession.timerId !== null) {
        clearTimeout(activeSession.timerId);
        activeSession.timerId = null;
      }
      activeSession.notifyProgress(true);
      return true;
    }

    function resume(updatedSettings) {
      if (!activeSession || (activeSession.status !== 'paused' && activeSession.status !== 'stopped')) {
        return false;
      }
      if (!activeSession.target || !activeSession.target.isConnected) {
        return false;
      }
      if (updatedSettings) {
        activeSession.settings = updatedSettings;
      }
      activeSession.status = 'typing';
      activeSession.segmentStartTime = Date.now();
      if (typeof activeSession.target.focus === 'function') {
        activeSession.target.focus({ preventScroll: true });
      }
      activeSession.notifyProgress(true);
      activeSession.scheduleNext(0);
      return true;
    }

    function cancel() {
      if (!activeSession) return false;
      const session = activeSession;
      session.status = 'cancelled';
      if (session.timerId !== null) {
        clearTimeout(session.timerId);
        session.timerId = null;
      }
      activeSession = null;
      session.onStateChange({ status: 'cancelled', typed: session.index, total: session.chars.length });
      return true;
    }

    function start(target, rawText, settings, callbacks) {
      const cb = callbacks || {};
      const allowRestart = Boolean(cb.allowRestart);

      if (activeSession && (activeSession.status === 'typing' || activeSession.status === 'paused' || activeSession.status === 'stopped')) {
        if (!allowRestart) {
          return { ok: false, reason: 'already-typing', error: 'Typing is already in progress.' };
        }
        const prev = activeSession;
        if (prev.timerId !== null) {
          clearTimeout(prev.timerId);
          prev.timerId = null;
        }
        activeSession = null;
        if (prev.target === target && (!settings || settings.preserveExistingText !== false)) {
          removePreviousUnfinishedText(prev);
        }
      }

      if (!target || !target.isConnected) {
        return { ok: false, reason: 'invalid-target', error: 'No active editable field found.' };
      }

      const normalized = String(rawText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      if (!normalized.length) {
        return { ok: false, reason: 'empty-text', error: 'Clipboard is empty.' };
      }

      const chars = Array.from(normalized);
      const onStateChange = typeof cb.onStateChange === 'function' ? cb.onStateChange : () => {};

      if (settings && settings.preserveExistingText === false) {
        clearTargetField(target);
      }

      let startOffset = 0;
      const tag = target.tagName ? target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        try {
          startOffset = typeof target.selectionStart === 'number'
            ? target.selectionStart
            : (target.value || '').length;
        } catch (_e) {
          startOffset = (target.value || '').length;
        }
      }

      let lastNotifyTime = 0;
      const session = {
        target,
        chars,
        index: 0,
        insertedCount: 0,
        startOffset,
        settings,
        status: 'typing',
        timerId: null,
        accumulatedMs: 0,
        segmentStartTime: Date.now(),
        rhythmState: createRhythmState(),
        onStateChange,
        getElapsedMs() {
          const delta = session.status === 'typing' && session.segmentStartTime
            ? Date.now() - session.segmentStartTime
            : 0;
          return session.accumulatedMs + delta;
        },
        notifyProgress(force) {
          const now = Date.now();
          if (force || now - lastNotifyTime >= 150) {
            lastNotifyTime = now;
            onStateChange({
              status: session.status,
              typed: session.index,
              total: session.chars.length,
              elapsedMs: session.getElapsedMs()
            });
          }
        },
        scheduleNext(delayMs) {
          if (session.status !== 'typing' || activeSession !== session) return;
          session.timerId = setTimeout(step, delayMs);
        }
      };

      function finish(status, error) {
        if (session.timerId !== null) {
          clearTimeout(session.timerId);
          session.timerId = null;
        }
        if (session.segmentStartTime) {
          session.accumulatedMs += Date.now() - session.segmentStartTime;
          session.segmentStartTime = 0;
        }
        session.status = status;
        if (activeSession === session) {
          activeSession = null;
        }
        onStateChange({
          status,
          typed: session.index,
          total: session.chars.length,
          elapsedMs: session.accumulatedMs,
          error
        });
      }

      function step() {
        session.timerId = null;
        if (activeSession !== session || session.status !== 'typing') return;

        if (!session.target || !session.target.isConnected) {
          finish('error', 'Target input field was removed from the page.');
          return;
        }

        const char = session.chars[session.index];
        const inserted = insertCharacter(session.target, char);
        if (!inserted) {
          finish('error', 'Unable to insert text into the target field.');
          return;
        }

        session.index += 1;
        session.insertedCount += 1;

        if (session.index >= session.chars.length) {
          try {
            const Evt = (session.target.ownerDocument && session.target.ownerDocument.defaultView && session.target.ownerDocument.defaultView.Event) || Event;
            session.target.dispatchEvent(new Evt('change', { bubbles: true }));
          } catch (_e) {

          }
          finish('completed');
          return;
        }

        session.notifyProgress(false);

        const prevChar = session.index >= 2 ? session.chars[session.index - 2] : '';
        const nextChar = session.index < session.chars.length ? session.chars[session.index] : '';
        const delay = computeCharDelay(char, prevChar, nextChar, session.settings, session.rhythmState);
        session.scheduleNext(delay);
      }

      activeSession = session;
      session.notifyProgress(true);
      session.scheduleNext(0);

      return { ok: true, total: chars.length };
    }

    function restart(target, rawText, settings, callbacks) {
      return start(target, rawText, settings, Object.assign({}, callbacks, { allowRestart: true }));
    }

    return {
      start,
      restart,
      pause,
      stop,
      resume,
      cancel,
      isActive,
      isResumable,
      getState
    };
  }

  const TypingEngine = {
    computeCharDelay,
    createRhythmState,
    createTypingController,
    insertCharacter,
    clearTargetField
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TypingEngine;
  }
  root.CopyFlowTypingEngine = TypingEngine;
})(typeof globalThis !== 'undefined' ? globalThis : self);

