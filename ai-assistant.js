(function (root) {
  'use strict';

  const AI_STORAGE_KEY = 'copymyflow_ai_settings';
  const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
  const OPENROUTER_AUTH_URL = 'https://openrouter.ai/api/v1/auth/key';

  const DEFAULT_MODELS = [
    'openai/gpt-4o-mini',
    'anthropic/claude-3.5-sonnet',
    'google/gemini-2.0-flash-001',
    'meta-llama/llama-3.3-70b-instruct',
    'deepseek/deepseek-chat'
  ];

  const DEFAULT_AI_SETTINGS = {
    aiEnabled: false,
    apiKey: '',
    model: 'openai/gpt-4o-mini'
  };

  function normalizeAiSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      aiEnabled: Boolean(src.aiEnabled),
      apiKey: typeof src.apiKey === 'string' ? src.apiKey.trim() : '',
      model: typeof src.model === 'string' && src.model.trim()
        ? src.model.trim()
        : DEFAULT_AI_SETTINGS.model
    };
  }

  async function loadAiSettings() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      return normalizeAiSettings(DEFAULT_AI_SETTINGS);
    }
    try {
      const res = await chrome.storage.local.get(AI_STORAGE_KEY);
      return normalizeAiSettings(res ? res[AI_STORAGE_KEY] : null);
    } catch (_err) {
      return normalizeAiSettings(DEFAULT_AI_SETTINGS);
    }
  }

  async function saveAiSettings(partialOrFull) {
    const current = await loadAiSettings();
    const merged = normalizeAiSettings(Object.assign({}, current, partialOrFull));
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {

      await chrome.storage.local.set({ [AI_STORAGE_KEY]: merged });
    }
    return merged;
  }

  function mapHttpError(status, bodyMessage) {
    if (status === 401 || status === 403) {
      return 'Invalid OpenRouter API key.';
    }
    if (status === 402) {
      return 'OpenRouter account has insufficient credits.';
    }
    if (status === 429) {
      return 'OpenRouter rate limit exceeded. Please try again shortly.';
    }
    if (status === 404) {
      return 'Selected OpenRouter model was not found.';
    }
    if (status === 400 && bodyMessage) {
      return `OpenRouter request error: ${bodyMessage}`;
    }
    if (status >= 500) {
      return 'OpenRouter service is temporarily unavailable.';
    }
    return bodyMessage || `OpenRouter API error (HTTP ${status}).`;
  }

  async function testConnection(config, fetchImpl) {
    const cfg = normalizeAiSettings(config);
    if (!cfg.apiKey) {
      return { ok: false, error: 'Please enter an OpenRouter API key.' };
    }
    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) {
      return { ok: false, error: 'Fetch API unavailable.' };
    }

    try {
      const res = await doFetch(OPENROUTER_AUTH_URL, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${cfg.apiKey}`,
          'X-Title': 'CopyMyFlow - Advanced Copy & Smart Input Automation'
        }
      });

      if (!res.ok) {
        let msg = '';
        try {
          const errJson = await res.json();
          msg = errJson && errJson.error && errJson.error.message ? errJson.error.message : '';
        } catch (_e) {

        }
        return { ok: false, error: mapHttpError(res.status, msg) };
      }

      return { ok: true, message: 'Connected to OpenRouter.' };
    } catch (err) {
      const detail = err && err.message ? ` (${err.message})` : '';
      return { ok: false, error: `Network error while connecting to OpenRouter.${detail}` };
    }
  }

  async function generateAnswer(question, config, fetchImpl) {
    const cfg = normalizeAiSettings(config);
    const trimmedQuestion = typeof question === 'string' ? question.trim() : '';
    if (!trimmedQuestion) {
      return { ok: false, error: 'No question text captured.' };
    }
    if (!cfg.apiKey) {
      return { ok: false, error: 'OpenRouter API key is not configured.' };
    }

    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) {
      return { ok: false, error: 'Fetch API unavailable.' };
    }

    try {
      const res = await doFetch(OPENROUTER_CHAT_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'CopyMyFlow - Advanced Copy & Smart Input Automation'
        },
        body: JSON.stringify({
          model: cfg.model,
          messages: [
            {
              role: 'system',
              content: 'You are a helpful assistant. Provide a clear, accurate, direct answer to the user\'s question without unnecessary filler.'
            },
            {
              role: 'user',
              content: trimmedQuestion
            }
          ]
        })
      });

      if (!res.ok) {
        let msg = '';
        try {
          const errJson = await res.json();
          msg = errJson && errJson.error && errJson.error.message ? errJson.error.message : '';
        } catch (_e) {

        }
        return { ok: false, error: mapHttpError(res.status, msg) };
      }

      const data = await res.json();
      const content = data &&
        data.choices &&
        data.choices[0] &&
        data.choices[0].message &&
        typeof data.choices[0].message.content === 'string'
        ? data.choices[0].message.content.trim()
        : '';

      if (!content) {
        return { ok: false, error: 'OpenRouter returned an empty answer.' };
      }

      return { ok: true, answer: content };
    } catch (err) {
      const detail = err && err.message ? ` (${err.message})` : '';
      return { ok: false, error: `Network error while generating AI answer.${detail}` };
    }
  }

  const AiAssistant = {
    AI_STORAGE_KEY,
    DEFAULT_MODELS,
    DEFAULT_AI_SETTINGS,
    normalizeAiSettings,
    loadAiSettings,
    saveAiSettings,
    testConnection,
    generateAnswer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AiAssistant;
  }
  root.CopyFlowAI = AiAssistant;
})(typeof globalThis !== 'undefined' ? globalThis : self);

