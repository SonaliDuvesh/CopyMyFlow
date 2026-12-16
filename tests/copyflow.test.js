'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Settings = require('../settings.js');
const CopyEngine = require('../copy-engine.js');
const TypingEngine = require('../typing-engine.js');
const AiAssistant = require('../ai-assistant.js');

test('manifest.json is valid MV3 with required permissions and files', () => {
  const manifestPath = path.join(__dirname, '..', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'CopyMyFlow - Advanced Copy & Smart Input Automation');
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('clipboardRead'));
  assert.ok(manifest.permissions.includes('clipboardWrite'));
  assert.ok(manifest.background && manifest.background.service_worker === 'background.js');
  assert.ok(manifest.action && manifest.action.default_popup === 'popup.html');
  assert.equal(manifest.options_page, 'options.html');

  for (const script of manifest.content_scripts[0].js) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', script)), `Missing content script: ${script}`);
  }
  for (const size of ['16', '48', '128']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', manifest.icons[size])), `Missing icon ${size}`);
  }
});

test('Settings normalization clamps invalid delays and preserves valid modes', () => {
  const s = Settings.normalizeSettings({
    typingMode: 'random',
    minDelay: 120,
    maxDelay: 50,
    wordPause: -10
  });

  assert.equal(s.typingMode, 'random');
  assert.equal(s.minDelay, 120);
  assert.equal(s.maxDelay, 120);
  assert.equal(s.wordPause, 0);

  const fallback = Settings.normalizeSettings({ typingMode: 'invalid-mode' });
  assert.equal(fallback.typingMode, 'sequential');
  assert.equal(fallback.showStatus, false);
  assert.equal(Settings.normalizeSettings({ showStatus: true }).showStatus, true);
  assert.equal(fallback.showSelectionHighlight, true);
  assert.equal(Settings.normalizeSettings({ showSelectionHighlight: false }).showSelectionHighlight, false);
});

test('Shortcut matching handles Ctrl vs Cmd across platforms', () => {
  const ctrlC = Settings.DEFAULT_SETTINGS.shortcuts.enhancedCopy;
  assert.equal(Settings.matchesShortcut({ key: 'c', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }, ctrlC, false), true);
  assert.equal(Settings.matchesShortcut({ key: 'c', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }, ctrlC, false), false);
  assert.equal(Settings.matchesShortcut({ key: 'c', ctrlKey: false, metaKey: true, shiftKey: false, altKey: false }, ctrlC, true), true);
  assert.equal(Settings.matchesShortcut({ key: 'c', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }, ctrlC, true), false);
});

test('TypingEngine computeCharDelay respects sequential, random, and custom modes', () => {
  const seqSettings = Settings.normalizeSettings({
    typingMode: 'sequential',
    minDelay: 40,
    maxDelay: 100,
    wordPause: 50,
    sentencePause: 200,
    paragraphPause: 400
  });

  assert.equal(TypingEngine.computeCharDelay('a', 'b', 'c', seqSettings), 40);
  assert.equal(TypingEngine.computeCharDelay(' ', 'a', 'b', seqSettings), 40 + 50);
  assert.equal(TypingEngine.computeCharDelay(' ', '.', 'A', seqSettings), 40 + 200);
  assert.equal(TypingEngine.computeCharDelay('\n', '.', 'A', seqSettings), 40 + 400);

  const randSettings = Settings.normalizeSettings({
    typingMode: 'random',
    minDelay: 30,
    maxDelay: 90,
    wordPause: 60,
    sentencePause: 200,
    paragraphPause: 400
  });
  const rhythm = TypingEngine.createRhythmState();
  const delays = new Set();
  for (let i = 0; i < 25; i++) {
    delays.add(TypingEngine.computeCharDelay('x', 'y', 'z', randSettings, rhythm));
  }
  assert.ok(delays.size > 1, 'Random mode should produce variable delays');

  const customSettings = Settings.normalizeSettings({
    typingMode: 'custom',
    minDelay: 50,
    maxDelay: 150,
    wordPause: 80,
    sentencePause: 250,
    paragraphPause: 500
  });
  const customWordDelay = TypingEngine.computeCharDelay(' ', 'a', 'b', customSettings);
  assert.ok(customWordDelay >= 50 + 80 && customWordDelay <= 150 + 80, 'Custom mode should respect min/max delay + wordPause');
});

test('TypingController types progressively, supports pause/resume/cancel, and prevents overlap', async () => {
  const events = [];
  const fakeDoc = {
    defaultView: {
      Event: class Event { constructor(t, o) { this.type = t; Object.assign(this, o); } },
      InputEvent: class InputEvent { constructor(t, o) { this.type = t; Object.assign(this, o); } },
      HTMLTextAreaElement: function () { }
    }
  };
  fakeDoc.defaultView.HTMLTextAreaElement.prototype = {};

  const target = {
    tagName: 'TEXTAREA',
    isConnected: true,
    disabled: false,
    readOnly: false,
    value: 'Start: ',
    selectionStart: 7,
    selectionEnd: 7,
    ownerDocument: fakeDoc,
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
    dispatchEvent(ev) { events.push(ev); },
    focus() { }
  };

  const controller = TypingEngine.createTypingController();
  const fastSettings = Settings.normalizeSettings({
    typingMode: 'sequential',
    minDelay: 2,
    maxDelay: 2,
    wordPause: 0,
    sentencePause: 0,
    paragraphPause: 0,
    preserveExistingText: true
  });

  const states = [];
  const startRes = controller.start(target, 'Hello\nWorld', fastSettings, {
    onStateChange(st) { states.push(st.status); }
  });
  assert.equal(startRes.ok, true);
  assert.equal(controller.isActive(), true);

  const overlapRes = controller.start(target, 'Other', fastSettings);
  assert.equal(overlapRes.ok, false);
  assert.equal(overlapRes.reason, 'already-typing');

  assert.equal(controller.pause(), true);
  assert.equal(controller.getState().status, 'paused');
  assert.equal(controller.resume(), true);

  await new Promise((resolve) => setTimeout(resolve, 120));

  assert.equal(controller.isActive(), false);
  assert.equal(target.value, 'Start: Hello\nWorld');
  assert.ok(states.includes('completed'));
  assert.ok(events.some((e) => e.type === 'change'));
});

test('TypingController cancel stops typing immediately and preserveExistingText=false clears field', async () => {
  const fakeDoc = {
    defaultView: {
      Event: class Event { constructor(t, o) { this.type = t; Object.assign(this, o); } },
      InputEvent: class InputEvent { constructor(t, o) { this.type = t; Object.assign(this, o); } },
      HTMLInputElement: function () { }
    }
  };
  fakeDoc.defaultView.HTMLInputElement.prototype = {};

  const target = {
    tagName: 'INPUT',
    type: 'text',
    isConnected: true,
    disabled: false,
    readOnly: false,
    value: 'Old text',
    selectionStart: 8,
    selectionEnd: 8,
    ownerDocument: fakeDoc,
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
    dispatchEvent() { },
    focus() { }
  };

  const controller = TypingEngine.createTypingController();
  const slowSettings = Settings.normalizeSettings({
    typingMode: 'sequential',
    minDelay: 40,
    maxDelay: 40,
    preserveExistingText: false
  });

  controller.start(target, 'NewLongText', slowSettings);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(controller.cancel(), true);
  assert.equal(controller.isActive(), false);
  assert.ok(target.value.length < 'NewLongText'.length);
  assert.ok(!target.value.includes('Old text'));
});

test('CopyEngine detects editable elements and extracts selection from inputs', () => {
  assert.equal(CopyEngine.isEditableElement({ nodeType: 1, tagName: 'TEXTAREA', disabled: false, readOnly: false }), true);
  assert.equal(CopyEngine.isEditableElement({ nodeType: 1, tagName: 'INPUT', type: 'text', disabled: false, readOnly: false }), true);
  assert.equal(CopyEngine.isEditableElement({ nodeType: 1, tagName: 'INPUT', type: 'checkbox', disabled: false, readOnly: false }), false);
  assert.equal(CopyEngine.isEditableElement({ nodeType: 1, tagName: 'DIV', isContentEditable: true }), true);

  const fakeDoc = {
    activeElement: {
      tagName: 'TEXTAREA',
      value: 'Hello CopyMyFlow',
      selectionStart: 6,
      selectionEnd: 16
    }
  };
  assert.equal(CopyEngine.getSelectedText(fakeDoc), 'CopyMyFlow');
});

test('TypingController supports stop (preserving position), resume (no repeats), and restart (no duplicate partial text)', async () => {
  const fakeDoc = {
    defaultView: {
      Event: class Event { constructor(t, o) { this.type = t; Object.assign(this, o); } },
      InputEvent: class InputEvent { constructor(t, o) { this.type = t; Object.assign(this, o); } },
      HTMLTextAreaElement: function () { }
    }
  };
  fakeDoc.defaultView.HTMLTextAreaElement.prototype = {};

  const target = {
    tagName: 'TEXTAREA',
    isConnected: true,
    disabled: false,
    readOnly: false,
    value: 'Prefix: ',
    selectionStart: 8,
    selectionEnd: 8,
    ownerDocument: fakeDoc,
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
    dispatchEvent() { },
    focus() { }
  };

  const controller = TypingEngine.createTypingController();
  const s = Settings.normalizeSettings({
    typingMode: 'sequential',
    minDelay: 15,
    maxDelay: 15,
    wordPause: 0,
    sentencePause: 0,
    paragraphPause: 0,
    preserveExistingText: true
  });

  controller.start(target, 'ABCDEFGHIJ', s);
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(controller.stop(), true);
  assert.equal(controller.getState().status, 'stopped');
  const stoppedVal = target.value;
  assert.ok(stoppedVal.startsWith('Prefix: A'));
  assert.ok(stoppedVal.length < 'Prefix: ABCDEFGHIJ'.length);

  assert.equal(controller.resume(), true);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(target.value, 'Prefix: ABCDEFGHIJ');

  controller.start(target, '1234567890', s);
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(controller.stop(), true);
  controller.restart(target, 'NEW', s);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(target.value, 'Prefix: ABCDEFGHIJNEW');
});

test('AiAssistant handles success, invalid key, rate limit, and network errors', async () => {
  const okFetch = async (_url, init) => {

    assert.doesNotThrow(() => new Headers(init.headers));
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '42' } }]
      })
    };
  };

  const resOk = await AiAssistant.generateAnswer('What is 6*7?', {
    aiEnabled: true,
    apiKey: 'sk-or-test',
    model: 'openai/gpt-4o-mini'
  }, okFetch);
  assert.equal(resOk.ok, true);
  assert.equal(resOk.answer, '42');

  const res401 = await AiAssistant.generateAnswer('Hi', {
    aiEnabled: true,
    apiKey: 'bad-key'
  }, async () => ({ ok: false, status: 401, json: async () => ({}) }));
  assert.equal(res401.ok, false);
  assert.match(res401.error, /Invalid OpenRouter API key/i);

  const res429 = await AiAssistant.generateAnswer('Hi', {
    aiEnabled: true,
    apiKey: 'sk-or-test'
  }, async () => ({ ok: false, status: 429, json: async () => ({}) }));
  assert.equal(res429.ok, false);
  assert.match(res429.error, /rate limit/i);

  const resNet = await AiAssistant.testConnection({
    apiKey: 'sk-or-test'
  }, async () => { throw new Error('offline'); });
  assert.equal(resNet.ok, false);
  assert.match(resNet.error, /Network error/i);
});
