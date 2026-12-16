'use strict';

importScripts('settings.js', 'ai-assistant.js');

const tabTypingStates = new Map();

let latestAiRequestId = 0;
let currentAiStatus = { state: 'idle', message: '' };
let aiBuffer = {
  requestId: 0,
  status: 'idle',
  question: '',
  answer: '',
  error: ''
};
let extensionStatus = {
  copyStatus: 'Idle',
  charCount: 0,
  clipboardSource: 'None'
};

function broadcastExtensionStatus() {
  chrome.runtime.sendMessage({
    type: 'COPYFLOW_EXTENSION_STATUS_BROADCAST',
    extensionStatus
  }).catch(() => { });
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const existing = await chrome.storage.sync.get(CopyFlowSettings.STORAGE_KEY);
    if (!existing || !existing[CopyFlowSettings.STORAGE_KEY]) {
      await chrome.storage.sync.set({
        [CopyFlowSettings.STORAGE_KEY]: CopyFlowSettings.DEFAULT_SETTINGS
      });
    }
  } catch (_err) {
    const localExisting = await chrome.storage.local.get(CopyFlowSettings.STORAGE_KEY);
    if (!localExisting || !localExisting[CopyFlowSettings.STORAGE_KEY]) {
      await chrome.storage.local.set({
        [CopyFlowSettings.STORAGE_KEY]: CopyFlowSettings.DEFAULT_SETTINGS
      });
    }
  }

  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'copymyflow-enhanced-copy',
        title: 'CopyMyFlow - Advanced Copy & Smart Input Automation: Enhanced Copy',
        contexts: ['selection']
      });
    });
  } catch (_err) {

  }
});

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs.length > 0 ? tabs[0] : null;
}

async function sendToTab(tabId, message, frameId) {
  try {
    if (typeof frameId === 'number') {
      return await chrome.tabs.sendMessage(tabId, message, { frameId });
    }
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (_err) {
    return null;
  }
}

function broadcastAiStatus(statusObj, tabId, frameId) {
  currentAiStatus = statusObj;
  chrome.runtime.sendMessage({
    type: 'COPYFLOW_AI_STATUS_BROADCAST',
    aiStatus: statusObj
  }).catch(() => { });

  if (typeof tabId === 'number') {
    sendToTab(tabId, {
      type: 'COPYFLOW_AI_STATUS',
      aiStatus: statusObj
    }, frameId);
  }
}

function resetAiBuffer() {
  latestAiRequestId += 1;
  aiBuffer = {
    requestId: latestAiRequestId,
    status: 'idle',
    question: '',
    answer: '',
    error: ''
  };
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'copymyflow-enhanced-copy' && tab && typeof tab.id === 'number') {
    await sendToTab(tab.id, { type: 'COPYFLOW_TRIGGER_COPY' }, info.frameId);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const tab = await getActiveTab();
  if (!tab || typeof tab.id !== 'number') return;

  const state = tabTypingStates.get(tab.id);
  const frameId = state && typeof state.frameId === 'number' ? state.frameId : undefined;

  if (command === 'enhanced-copy') {
    await sendToTab(tab.id, { type: 'COPYFLOW_TRIGGER_COPY' });
  } else if (command === 'stop-typing') {
    await sendToTab(tab.id, { type: 'COPYFLOW_STOP_TYPING' }, frameId);
  } else if (command === 'resume-typing') {
    await sendToTab(tab.id, { type: 'COPYFLOW_RESUME_TYPING' }, frameId);
  } else if (command === 'toggle-ai') {
    const cur = await CopyFlowAI.loadAiSettings();
    const next = await CopyFlowAI.saveAiSettings({ aiEnabled: !cur.aiEnabled });
    broadcastAiStatus({
      state: next.aiEnabled ? 'connected' : 'idle',
      message: next.aiEnabled ? 'AI Assistant ON' : 'AI Assistant OFF'
    }, tab.id, frameId);
  } else if (command === 'cancel-typing') {
    await sendToTab(tab.id, { type: 'COPYFLOW_CANCEL_TYPING' }, frameId);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabTypingStates.delete(tabId);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[CopyFlowAI.AI_STORAGE_KEY]) {
    const nextAi = CopyFlowAI.normalizeAiSettings(changes[CopyFlowAI.AI_STORAGE_KEY].newValue);
    if (!nextAi.aiEnabled) {
      resetAiBuffer();
      broadcastAiStatus({ state: 'idle', message: '' });
    }
  }
});

async function handleAiQuestionCopied(questionText, tabId, frameId) {
  extensionStatus = {
    copyStatus: 'Captured',
    charCount: typeof questionText === 'string' ? Array.from(questionText).length : 0,
    clipboardSource: 'Original text ready'
  };
  broadcastExtensionStatus();

  const aiConfig = await CopyFlowAI.loadAiSettings();
  if (!aiConfig.aiEnabled) {
    resetAiBuffer();
    return { aiActive: false };
  }

  const requestId = ++latestAiRequestId;
  aiBuffer = {
    requestId,
    status: 'captured',
    question: questionText,
    answer: '',
    error: ''
  };
  broadcastAiStatus({ state: 'captured', message: 'Question Captured' }, tabId, frameId);

  aiBuffer.status = 'generating';
  broadcastAiStatus({ state: 'generating', message: 'Generating Answer...' }, tabId, frameId);

  const result = await CopyFlowAI.generateAnswer(questionText, aiConfig);

  if (requestId !== latestAiRequestId) {
    return { aiActive: true, stale: true };
  }

  const latestConfig = await CopyFlowAI.loadAiSettings();
  if (!latestConfig.aiEnabled) {
    return { aiActive: false, stale: true };
  }

  if (!result.ok) {
    const errMsg = result.error || 'OpenRouter API error.';
    aiBuffer = {
      requestId,
      status: 'error',
      question: questionText,
      answer: '',
      error: errMsg
    };
    broadcastAiStatus({ state: 'error', message: errMsg }, tabId, frameId);
    return { aiActive: true, ok: false, error: errMsg };
  }

  aiBuffer = {
    requestId,
    status: 'ready',
    question: questionText,
    answer: result.answer,
    error: ''
  };
  extensionStatus = {
    copyStatus: 'Captured',
    charCount: Array.from(result.answer).length,
    clipboardSource: 'Generated answer ready'
  };
  broadcastExtensionStatus();

  if (typeof tabId === 'number') {
    await sendToTab(tabId, {
      type: 'COPYFLOW_AI_SET_CLIPBOARD',
      text: result.answer,
      requestId
    }, frameId);
  }

  broadcastAiStatus({ state: 'ready', message: 'Answer Ready' }, tabId, frameId);
  return { aiActive: true, ok: true };
}

async function handleGetPastePayload() {
  const aiConfig = await CopyFlowAI.loadAiSettings();
  if (!aiConfig.aiEnabled) {
    return { mode: 'clipboard' };
  }

  if (aiBuffer.status === 'captured' || aiBuffer.status === 'generating') {
    return { mode: 'generating', message: 'Generating Answer... Please wait.' };
  }

  if (aiBuffer.status === 'error') {
    return { mode: 'error', error: aiBuffer.error || 'OpenRouter API error.' };
  }

  if (aiBuffer.status === 'ready' && aiBuffer.answer) {
    return { mode: 'ai-answer', text: aiBuffer.answer };
  }

  return { mode: 'clipboard' };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'COPYFLOW_TYPING_STATE') {
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (typeof tabId === 'number') {
      const nextState = Object.assign({}, message.state, {
        frameId: sender.frameId
      });
      if (nextState.status === 'typing' || nextState.status === 'paused' || nextState.status === 'stopped') {
        tabTypingStates.set(tabId, nextState);
      } else {
        tabTypingStates.delete(tabId);
      }
      chrome.runtime.sendMessage({
        type: 'COPYFLOW_STATE_BROADCAST',
        tabId,
        state: nextState
      }).catch(() => { });
    }
    return false;
  }

  if (message.type === 'COPYFLOW_GET_TAB_STATE') {
    (async () => {
      const tabId = message.tabId;
      const cached = tabTypingStates.get(tabId);
      if (cached) {
        sendResponse({ state: cached });
        return;
      }
      const live = await sendToTab(tabId, { type: 'COPYFLOW_GET_STATUS' });
      sendResponse({ state: (live && live.state) || { status: 'idle', typed: 0, total: 0 } });
    })();
    return true;
  }

  if (
    message.type === 'COPYFLOW_PAUSE_TYPING' ||
    message.type === 'COPYFLOW_STOP_TYPING' ||
    message.type === 'COPYFLOW_RESUME_TYPING' ||
    message.type === 'COPYFLOW_CANCEL_TYPING'
  ) {
    (async () => {
      const tabId = message.tabId;
      const cached = tabTypingStates.get(tabId);
      const frameId = cached && typeof cached.frameId === 'number' ? cached.frameId : undefined;
      const res = await sendToTab(tabId, { type: message.type }, frameId);
      sendResponse(res || { ok: false });
    })();
    return true;
  }

  if (message.type === 'COPYFLOW_AI_QUESTION_COPIED') {
    const tabId = sender && sender.tab ? sender.tab.id : undefined;
    const frameId = sender ? sender.frameId : undefined;
    handleAiQuestionCopied(message.text, tabId, frameId).then(sendResponse);
    return true;
  }

  if (message.type === 'COPYFLOW_GET_PASTE_PAYLOAD') {
    handleGetPastePayload().then(sendResponse);
    return true;
  }

  if (message.type === 'COPYFLOW_TOGGLE_AI') {
    const tabId = sender && sender.tab ? sender.tab.id : undefined;
    const frameId = sender ? sender.frameId : undefined;
    (async () => {
      const cur = await CopyFlowAI.loadAiSettings();
      const next = await CopyFlowAI.saveAiSettings({ aiEnabled: !cur.aiEnabled });
      broadcastAiStatus({
        state: next.aiEnabled ? 'connected' : 'idle',
        message: next.aiEnabled ? 'AI Assistant ON' : 'AI Assistant OFF'
      }, tabId, frameId);
      sendResponse({ ok: true, aiEnabled: next.aiEnabled });
    })();
    return true;
  }

  if (message.type === 'COPYFLOW_AI_TEST_CONNECTION') {
    CopyFlowAI.testConnection(message.config).then((res) => {
      if (res.ok) {
        broadcastAiStatus({ state: 'connected', message: res.message });
      } else {
        broadcastAiStatus({ state: 'error', message: res.error });
      }
      sendResponse(res);
    });
    return true;
  }

  if (message.type === 'COPYFLOW_AI_GET_STATUS') {
    sendResponse({ aiStatus: currentAiStatus, extensionStatus });
    return false;
  }

  return false;
});
