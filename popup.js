(function () {
  'use strict';

  const els = {
    controls: document.getElementById('popup-controls'),
    enabled: document.getElementById('toggle-enabled'),
    enhancedCopy: document.getElementById('toggle-copy'),
    smartTyping: document.getElementById('toggle-typing'),
    selectionHighlight: document.getElementById('toggle-selection-highlight'),
    typingMode: document.getElementById('typing-mode'),
    minDelay: document.getElementById('min-delay'),
    maxDelay: document.getElementById('max-delay'),
    openOptions: document.getElementById('open-options'),
    typingControls: document.getElementById('typing-controls'),
    typingStatus: document.getElementById('typing-status'),
    stopResumeBtn: document.getElementById('btn-stop-resume'),
    cancelBtn: document.getElementById('btn-cancel'),
    aiEnabled: document.getElementById('toggle-ai'),
    aiApiKey: document.getElementById('ai-api-key'),
    toggleKeyBtn: document.getElementById('btn-toggle-key'),
    saveAiBtn: document.getElementById('btn-save-ai'),
    aiModel: document.getElementById('ai-model'),
    testAiBtn: document.getElementById('btn-test-ai'),
    aiStatusDot: document.getElementById('ai-status-dot'),
    aiStatusText: document.getElementById('ai-status-text'),
    showStatus: document.getElementById('toggle-show-status'),
    statusPanel: document.getElementById('status-panel'),
    stCopy: document.getElementById('st-copy'),
    stChars: document.getElementById('st-chars'),
    stAiEnabled: document.getElementById('st-ai-enabled'),
    stAiGen: document.getElementById('st-ai-gen'),
    stTyping: document.getElementById('st-typing'),
    stProgress: document.getElementById('st-progress'),
    stTimer: document.getElementById('st-timer'),
    stClipboard: document.getElementById('st-clipboard')
  };

  let activeTabId = null;
  let currentTypingStatus = 'idle';
  let latestTypingState = { status: 'idle', typed: 0, total: 0, elapsedMs: 0 };
  let latestAiStatus = { state: 'idle', message: '' };
  let latestAiSettings = { aiEnabled: false, apiKey: '' };
  let latestExtensionStatus = { copyStatus: 'Idle', charCount: 0, clipboardSource: 'None' };

  function renderSettings(s) {
    els.enabled.checked = s.enabled;
    els.enhancedCopy.checked = s.enhancedCopyEnabled;
    els.smartTyping.checked = s.smartTypingEnabled;
    els.selectionHighlight.checked = s.showSelectionHighlight !== false;
    els.typingMode.value = s.typingMode;
    els.minDelay.value = s.minDelay;
    els.maxDelay.value = s.maxDelay;
    els.showStatus.checked = Boolean(s.showStatus);
    els.statusPanel.classList.toggle('active', Boolean(s.showStatus));
    els.controls.classList.toggle('disabled-overlay', !s.enabled);
  }

  function renderStatusPanel() {
    els.stCopy.textContent = latestExtensionStatus.copyStatus || 'Idle';
    els.stChars.textContent = String(latestExtensionStatus.charCount || 0);
    els.stAiEnabled.textContent = latestAiSettings.aiEnabled ? 'Enabled' : 'Disabled';

    const genMap = {
      idle: 'Idle',
      captured: 'Captured',
      generating: 'Generating',
      ready: 'Ready',
      connected: 'Ready',
      error: 'Failed'
    };
    els.stAiGen.textContent = genMap[latestAiStatus.state] || 'Idle';

    const typingMap = {
      idle: 'Idle',
      typing: 'Running',
      paused: 'Paused',
      stopped: 'Stopped',
      completed: 'Completed',
      cancelled: 'Cancelled',
      error: 'Failed'
    };
    els.stTyping.textContent = typingMap[latestTypingState.status] || 'Idle';
    els.stProgress.textContent = `${latestTypingState.typed || 0} / ${latestTypingState.total || 0}`;
    const sec = ((latestTypingState.elapsedMs || 0) / 1000).toFixed(1);
    els.stTimer.textContent = `${sec}s`;
    els.stClipboard.textContent = latestExtensionStatus.clipboardSource || 'None';
  }

  function renderTypingState(state) {
    latestTypingState = state || { status: 'idle', typed: 0, total: 0, elapsedMs: 0 };
    renderStatusPanel();
    if (!state || (state.status !== 'typing' && state.status !== 'paused' && state.status !== 'stopped')) {
      currentTypingStatus = 'idle';
      els.typingControls.classList.remove('active');
      return;
    }
    currentTypingStatus = state.status;
    els.typingControls.classList.add('active');
    const verb = state.status === 'paused'
      ? 'Paused'
      : (state.status === 'stopped' ? 'Stopped' : 'Running');
    els.typingStatus.textContent = `${verb}: ${state.typed} / ${state.total} chars`;
    els.stopResumeBtn.textContent = (state.status === 'paused' || state.status === 'stopped') ? 'Resume' : 'Stop';
  }

  function renderAiStatus(statusObj, aiSettings) {
    if (aiSettings) latestAiSettings = aiSettings;
    latestAiStatus = statusObj || { state: 'idle', message: '' };
    renderStatusPanel();
    const st = latestAiStatus;
    els.aiStatusDot.className = 'status-dot';

    if (st.state === 'captured' || st.state === 'generating') {
      els.aiStatusDot.classList.add('busy');
      els.aiStatusText.textContent = st.message || 'Generating answer...';
      return;
    }
    if (st.state === 'ready' || st.state === 'connected') {
      els.aiStatusDot.classList.add('ok');
      els.aiStatusText.textContent = st.message || 'Connected';
      return;
    }
    if (st.state === 'error') {
      els.aiStatusDot.classList.add('err');
      els.aiStatusText.textContent = st.message || 'API error';
      return;
    }

    if (aiSettings && aiSettings.apiKey) {
      if (aiSettings.aiEnabled) {
        els.aiStatusDot.classList.add('ok');
      }
      els.aiStatusText.textContent = aiSettings.aiEnabled ? 'AI Assistant enabled' : 'Key saved (AI OFF)';
    } else {
      els.aiStatusText.textContent = 'Not configured';
    }
  }

  async function saveFromInputs(clampMaxToMin) {
    const rawMin = Number(els.minDelay.value);
    const rawMax = Number(els.maxDelay.value);
    const minVal = Number.isFinite(rawMin) ? Math.max(0, Math.round(rawMin)) : 0;
    let maxVal = Number.isFinite(rawMax) ? Math.max(0, Math.round(rawMax)) : minVal;
    if (clampMaxToMin && maxVal < minVal) {
      maxVal = minVal;
      els.maxDelay.value = maxVal;
    }

    const updated = await CopyFlowSettings.saveSettings({
      enabled: els.enabled.checked,
      enhancedCopyEnabled: els.enhancedCopy.checked,
      smartTypingEnabled: els.smartTyping.checked,
      showSelectionHighlight: els.selectionHighlight.checked,
      typingMode: els.typingMode.value,
      minDelay: minVal,
      maxDelay: Math.max(minVal, maxVal),
      showStatus: els.showStatus.checked
    });
    if (clampMaxToMin) {
      renderSettings(updated);
    } else {
      els.controls.classList.toggle('disabled-overlay', !updated.enabled);
    }
    renderStatusPanel();
  }

  async function saveAiFromInputs() {
    const saved = await CopyFlowAI.saveAiSettings({
      aiEnabled: els.aiEnabled.checked,
      apiKey: els.aiApiKey.value,
      model: els.aiModel.value
    });
    els.aiApiKey.value = saved.apiKey;
    els.aiModel.value = saved.model;
    renderAiStatus({ state: 'idle' }, saved);
    return saved;
  }

  async function init() {
    const [loaded, aiLoaded] = await Promise.all([
      CopyFlowSettings.loadSettings(),
      CopyFlowAI.loadAiSettings()
    ]);

    renderSettings(loaded);
    els.aiEnabled.checked = aiLoaded.aiEnabled;
    els.aiApiKey.value = aiLoaded.apiKey;
    els.aiModel.value = aiLoaded.model;
    renderAiStatus({ state: 'idle' }, aiLoaded);

    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs && tabs.length > 0 && typeof tabs[0].id === 'number') {
        activeTabId = tabs[0].id;
        const res = await chrome.runtime.sendMessage({
          type: 'COPYFLOW_GET_TAB_STATE',
          tabId: activeTabId
        });
        if (res && res.state) {
          renderTypingState(res.state);
        }
      }
      const aiRes = await chrome.runtime.sendMessage({ type: 'COPYFLOW_AI_GET_STATUS' });
      if (aiRes) {
        if (aiRes.extensionStatus) {
          latestExtensionStatus = aiRes.extensionStatus;
        }
        if (aiRes.aiStatus && aiRes.aiStatus.state !== 'idle') {
          renderAiStatus(aiRes.aiStatus, aiLoaded);
        } else {
          renderStatusPanel();
        }
      }
    } catch (_err) {

    }

    els.enabled.addEventListener('change', () => saveFromInputs(true));
    els.enhancedCopy.addEventListener('change', () => saveFromInputs(true));
    els.smartTyping.addEventListener('change', () => saveFromInputs(true));
    els.selectionHighlight.addEventListener('change', () => saveFromInputs(true));
    els.typingMode.addEventListener('change', () => saveFromInputs(true));
    els.minDelay.addEventListener('input', () => saveFromInputs(false));
    els.maxDelay.addEventListener('input', () => saveFromInputs(false));
    els.minDelay.addEventListener('change', () => saveFromInputs(true));
    els.maxDelay.addEventListener('change', () => saveFromInputs(true));
    els.showStatus.addEventListener('change', () => saveFromInputs(true));

    els.openOptions.addEventListener('click', () => {
      if (chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      }
    });

    els.stopResumeBtn.addEventListener('click', async () => {
      if (activeTabId === null) return;
      const type = (currentTypingStatus === 'paused' || currentTypingStatus === 'stopped')
        ? 'COPYFLOW_RESUME_TYPING'
        : 'COPYFLOW_STOP_TYPING';
      await chrome.runtime.sendMessage({ type, tabId: activeTabId }).catch(() => {});
    });

    els.cancelBtn.addEventListener('click', async () => {
      if (activeTabId === null) return;
      await chrome.runtime.sendMessage({ type: 'COPYFLOW_CANCEL_TYPING', tabId: activeTabId }).catch(() => {});
      renderTypingState({ status: 'idle' });
    });

    els.toggleKeyBtn.addEventListener('click', () => {
      const isPassword = els.aiApiKey.type === 'password';
      els.aiApiKey.type = isPassword ? 'text' : 'password';
      els.toggleKeyBtn.textContent = isPassword ? 'Hide' : 'Show';
    });

    els.aiEnabled.addEventListener('change', saveAiFromInputs);
    els.aiModel.addEventListener('change', saveAiFromInputs);
    els.saveAiBtn.addEventListener('click', async () => {
      const saved = await saveAiFromInputs();
      if (saved.apiKey) {
        renderAiStatus({ state: 'connected', message: 'API key saved locally' }, saved);
      }
    });

    els.testAiBtn.addEventListener('click', async () => {
      const saved = await saveAiFromInputs();
      renderAiStatus({ state: 'generating', message: 'Testing connection...' }, saved);
      const res = await chrome.runtime.sendMessage({
        type: 'COPYFLOW_AI_TEST_CONNECTION',
        config: saved
      }).catch(() => ({ ok: false, error: 'Background service unavailable.' }));

      if (res && res.ok) {
        renderAiStatus({ state: 'connected', message: res.message || 'Connected' }, saved);
      } else {
        renderAiStatus({ state: 'error', message: (res && res.error) || 'Connection failed' }, saved);
      }
    });

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'COPYFLOW_STATE_BROADCAST' && msg.tabId === activeTabId) {
        renderTypingState(msg.state);
      } else if (msg && msg.type === 'COPYFLOW_AI_STATUS_BROADCAST') {
        renderAiStatus(msg.aiStatus);
      } else if (msg && msg.type === 'COPYFLOW_EXTENSION_STATUS_BROADCAST') {
        latestExtensionStatus = msg.extensionStatus || latestExtensionStatus;
        renderStatusPanel();
      }
    });
  }

  init();
})();
