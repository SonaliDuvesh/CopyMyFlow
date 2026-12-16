<div align="center">
  <img src="icons/icon128.png" alt="CopyMyFlow - Advanced Copy & Smart Input Automation" width="72" height="72" />
  <h1>CopyMyFlow - Advanced Copy &amp; Smart Input Automation</h1>
  <p><strong>Manifest V3 Chrome Extension for Unrestricted Copying, Realistic Character-by-Character Input Automation, and Optional OpenRouter AI Answer Generation</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-2563eb?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Platform-Chromium-0ea5e9?style=flat-square" alt="Chromium" />
    <img src="https://img.shields.io/badge/AI%20Gateway-OpenRouter-059669?style=flat-square" alt="OpenRouter" />
    <img src="https://img.shields.io/badge/License-Proprietary-dc2626?style=flat-square" alt="Proprietary License" />
  </p>
</div>

---

## Overview

**CopyMyFlow - Advanced Copy & Smart Input Automation** is a lightweight, production-oriented Chrome Manifest V3 extension engineered to solve two everyday browser workflow bottlenecks:

1. **Enhanced Copy:** Restores copy access for selectable webpage text on sites that disable `Ctrl+C`, intercept `copy` events, or suppress right-click context menus-while respecting browser security boundaries and never bypassing DRM or authentication gates.
2. **Smart Input Automation:** Replaces instant clipboard pasting (`Ctrl+V`) with progressive, character-by-character typing across `<input>`, `<textarea>`, and `contenteditable` editors, complete with **Sequential**, **Random Speed**, and **Custom** cadence profiles, plus **Restart**, **Stop**, **Resume**, and **Cancel** controls.
3. **Optional OpenRouter AI Assistant:** When enabled, copying a question (`Ctrl+C`) automatically queries your configured OpenRouter model, stages the generated answer in a race-safe pending paste buffer, and types the answer on `Ctrl+V`.

---

## Vision & Core Purpose

Modern web applications frequently restrict native clipboard interactions or require natural, progressive text entry across dynamic forms and rich-text editors. CopyMyFlow unifies resilient text capture, human-paced input automation, and optional AI-assisted question answering inside a single, zero-backend browser extension-keeping user preferences and API credentials strictly under local browser control.

---

## Key Features & Capabilities

### Enhanced Copy
- **Capture-Phase Interception:** Listens on `window` at `document_start` in capture phase so page-level `keydown`, `copy`, and `contextmenu` blockers do not prevent copying selectable text.
- **Formatting Preservation:** Normalizes line endings and preserves paragraph/line breaks across standard DOM selections, Shadow DOM roots, and form controls.
- **Extension-Level Fallback:** Provides both a context menu action (**CopyMyFlow - Advanced Copy & Smart Input Automation: Enhanced Copy**) and a global Chrome Command (`Ctrl+Shift+C`).
- **Selection Highlight Toggle:** ON by default to show the standard blue selection highlight; toggle it OFF in the popup or Options page to hide the visual highlight while still copying selected text normally.
- **Non-Intrusive:** Leaves native browser shortcuts and editable field `Ctrl+C` behavior untouched unless a custom shortcut is configured.

### Smart Typing Engine
- **Three Configurable Modes:**
  - **Sequential Mode (Default):** Consistent per-character delay with configurable word, sentence, and paragraph pauses.
  - **Random Speed Mode:** Variable typing bursts between `minDelay` and `maxDelay` paired with natural punctuation pauses.
  - **Custom Mode:** Explicit user-defined character delay bounds and word/sentence/paragraph pause durations.
- **Full Execution Control:**
  - **Start / Restart (`Ctrl+V`):** Begins from character `0`; if an unfinished session is active or stopped on the same field, removes partial unfinished characters first to prevent duplicate text.
  - **Stop (`Alt+Shift+S`):** Halts typing immediately while preserving entered text and internal cursor index.
  - **Resume (`Alt+Shift+R`):** Continues from the exact stopped character without repeating prior text.
  - **Cancel (`Esc`):** Terminates the active or stopped typing session.
- **Framework Compatibility:** Uses native `HTMLInputElement`/`HTMLTextAreaElement` value setters and `InputEvent` dispatching for React/Vue/Angular controlled inputs, plus `execCommand` / `Range` insertion for `contenteditable` editors.

### OpenRouter AI Answer Assistant
- **Local-Only Credential Storage:** Stores your OpenRouter API key exclusively in `chrome.storage.local` (never synced across devices, never exposed to webpage scripts).
- **Race-Safe Pending Paste Buffer:** Uses monotonic request IDs (`latestAiRequestId`) so stale API responses never overwrite newer copied questions.
- **Clear Lifecycle Feedback:** Reports `Question Captured` → `Generating Answer...` → `Answer Ready` (or `API error: ...` without silently falling back to typing the original question).
- **Model Flexibility:** Includes quick presets (`openai/gpt-4o-mini`, `anthropic/claude-3.5-sonnet`, `google/gemini-2.0-flash-001`, `meta-llama/llama-3.3-70b-instruct`, `deepseek/deepseek-chat`) and supports any custom OpenRouter model ID.

### Optional Show Status Indicator
- **OFF by Default:** Controlled via the **Show Status** toggle in the popup or Options page.
- **Compact Live Panel:** Displays Copy status, Character Count, AI Assistant state, AI Generation state, Typing state, Progress (`typed / total`), Elapsed Timer, and Clipboard readiness (`Original text ready` / `Generated answer ready`) without ever displaying sensitive clipboard text.

---

## Screenshots

| Main Extension Popup | OpenRouter API Configuration |
| :---: | :---: |
| ![Main Extension Popup](docs/screenshots/popup-main.png) | ![OpenRouter API Configuration](docs/screenshots/openrouter-config.png) |

| Live Show Status Panel & Typing Controls | Enhanced Copy on Webpage |
| :---: | :---: |
| ![Show Status Indicator](docs/screenshots/status-indicator.png) | ![Enhanced Copy](docs/screenshots/enhanced-copy.png) |

<p align="center">
  <img src="docs/screenshots/options-settings.png" alt="CopyMyFlow Options Page" width="640" />
</p>

---

## Architecture & Workflows

### System Architecture

```mermaid
flowchart LR
    Popup["Extension Popup (popup.html / popup.js)"] <-->|Runtime Messages| BG["Background Service Worker (background.js)"]
    Options["Options Page (options.html / options.js)"] <-->|Read / Write| SyncStore[("chrome.storage.sync")]
    Popup <-->|Read / Write Preferences| SyncStore
    Popup <-->|API Key & AI Config| LocalStore[("chrome.storage.local")]
    BG <-->|Load AI Config| LocalStore
    BG <-->|HTTPS Chat & Auth API| OpenRouter["OpenRouter API"]
    BG <-->|Commands & Paste Payload| Content["Content Script (content.js)"]
    Content --> CopyEng["Enhanced Copy Engine (copy-engine.js)"]
    Content --> TypingEng["Smart Typing Engine (typing-engine.js)"]
    Content --> ClipMgr["Clipboard Manager (clipboard-manager.js)"]
    Content <-->|Settings Sync| SyncStore
```

### Core Copy-to-Paste Workflow

```mermaid
flowchart TD
    Copy["User Presses Ctrl+C"] --> Capture["Extract Selection (copy-engine.js)"]
    Capture --> WriteClip["Write to Clipboard (clipboard-manager.js)"]
    WriteClip --> CheckAI{"AI Assistant Enabled?"}

    CheckAI -- "No (AI OFF)" --> NormalClip["Keep Original Text in Clipboard"]
    NormalClip --> PasteOff["User Presses Ctrl+V"]
    PasteOff --> TypeOrig["Type Original Clipboard Text (typing-engine.js)"]

    CheckAI -- "Yes (AI ON)" --> StatusCap["Status: Question Captured"]
    StatusCap --> StatusGen["Status: Generating Answer..."]
    StatusGen --> CallOR["POST /api/v1/chat/completions (ai-assistant.js)"]
    CallOR --> CheckRes{"Request Succeeded?"}

    CheckRes -- "Error" --> StatusErr["Status: API Error (No Silent Fallback)"]
    CheckRes -- "Success & Not Stale" --> StageBuf["Store Answer in Pending Buffer & Clipboard"]
    StageBuf --> StatusReady["Status: Answer Ready"]
    StatusReady --> PasteOn["User Presses Ctrl+V"]
    PasteOn --> TypeAns["Type AI Answer Character-by-Character"]
```

### Typing Controller State Machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Running : "Ctrl+V (Start)"
    Running --> Running : "Ctrl+V (Restart from 0)"
    Running --> Paused : "Pause"
    Running --> Stopped : "Alt+Shift+S (Stop)"
    Paused --> Running : "Resume"
    Stopped --> Running : "Alt+Shift+R (Resume)"
    Stopped --> Running : "Ctrl+V (Restart from 0)"
    Running --> Completed : "All Characters Typed"
    Running --> Cancelled : "Esc / Cancel"
    Paused --> Cancelled : "Esc / Cancel"
    Stopped --> Cancelled : "Esc / Cancel"
    Completed --> Idle
    Cancelled --> Idle
```

---

## Keyboard Shortcuts

| Shortcut | Action | Behaviour |
|---|---|---|
| `Ctrl + C` (`Cmd + C` on Mac) | **Enhanced Copy** | Copies selected text even on copy-restricted pages; triggers AI answer generation when AI Assistant is ON. |
| `Ctrl + V` (`Cmd + V` on Mac) | **Start / Restart Typing** | Starts typing from character `0`; if already running or stopped, restarts cleanly without duplicating partial text. |
| `Alt + Shift + S` | **Stop Typing** | Immediately stops typing while preserving entered text and exact character position. |
| `Alt + Shift + R` | **Resume Typing** | Resumes typing from the exact stopped character using current speed/mode settings. |
| `Alt + Shift + A` | **Toggle AI Assistant** | Enables or disables the OpenRouter AI Answer Assistant on the fly. |
| `Esc` | **Cancel Typing** | Cancels the active or stopped typing session immediately. |
| `Ctrl + Shift + C` | **Global Enhanced Copy** | Chrome Command triggering Enhanced Copy on the active tab (including overlay-blocked elements). |

### Customizing Shortcuts
- **In-page shortcuts:** Open the popup → click the **Settings** (gear) icon → click any shortcut button under **Keyboard Shortcuts**, press your desired key combination, and click **Save Settings**.
- **Global Chrome commands:** Open `chrome://extensions/shortcuts` (or click the link in the Options page) to rebind Chrome-level commands.

---

## Installation & Setup

1. Clone or download this repository locally.
2. Open Chrome (or a Chromium-based browser) and navigate to `chrome://extensions`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the project root directory (containing `manifest.json`).
5. Pin **CopyMyFlow - Advanced Copy & Smart Input Automation** to your toolbar.

### OpenRouter AI Configuration
1. Create an account at [openrouter.ai](https://openrouter.ai) and generate an API key under **Keys**.
2. Open the **CopyMyFlow** popup and scroll to **AI Answer Assistant**.
3. Enter your key (`sk-or-v1-...`), optionally verify with **Show**, and click **Save**.
4. Enter or select a model in **Model** (default: `openai/gpt-4o-mini`).
5. Click **Test** to confirm connectivity (`Connected to OpenRouter.`).
6. Toggle **AI Answer Assistant** ON.

---

## Technical Architecture & Stack

- **Platform:** Chrome Extension Manifest V3
- **Language:** Vanilla JavaScript (ES2020+), HTML5, CSS3
- **APIs Used:**
  - `chrome.storage.sync` (user preferences, typing speeds, shortcuts)
  - `chrome.storage.local` (OpenRouter API key and AI configuration)
  - `chrome.commands`, `chrome.contextMenus`, `chrome.runtime`, `chrome.tabs`
  - Web Clipboard API (`navigator.clipboard`) with `execCommand` fallback
  - Shadow DOM (closed mode) for isolated, non-intrusive page status pills
  - OpenRouter Chat Completions & Auth Key REST APIs (`https://openrouter.ai/api/v1/*`)
- **Testing:** Node.js built-in test runner (`node --test tests/copyflow.test.js`)

---

## Privacy, Security & API-Key Handling

- **Local-Only Key Storage:** Your OpenRouter API key is stored solely in `chrome.storage.local` and is never synchronized via `chrome.storage.sync`.
- **Zero Webpage Exposure:** Content scripts (`content.js`) never read or receive the API key. All OpenRouter HTTP requests execute inside the extension's background service worker (`background.js`).
- **No Telemetry or External Servers:** Aside from optional user-initiated requests to `https://openrouter.ai`, CopyMyFlow makes zero external network calls.
- **No Sensitive Clipboard Logging:** Neither the **Show Status** panel nor error toasts display raw clipboard contents or API keys.

---

## Browser Compatibility & Known Limitations

- **Supported Browsers:** Google Chrome and Chromium-based browsers (Edge, Brave, Arc, Opera) supporting Manifest V3.
- **Restricted URLs:** Chrome prohibits content script injection on `chrome://`, `chrome-extension://`, and Chrome Web Store pages.
- **Cross-Origin Iframes:** Sandboxed or cross-origin iframes with restrictive `Permissions-Policy` headers may block clipboard reads.
- **Custom Canvas Editors:** Applications rendering text purely on `<canvas>` or rejecting synthetic DOM `InputEvent`s (`isTrusted: true` enforcement) may not accept simulated typing.
- **Single-Line `<input>` Fields:** Newline characters (`\n`) are converted to spaces when typing into single-line `<input>` elements.
- **DRM & Protected Content:** CopyMyFlow uses only permitted DOM and Chrome Extension APIs; it does not bypass DRM, paywalls, authentication gates, or non-selectable image text.

---

## Project Structure

```text
CopyMyFlow/
├── manifest.json          # Manifest V3 configuration, permissions, commands
├── background.js          # Service worker: AI requests, pending paste buffer, state routing
├── content.js             # Capture-phase event handlers & Shadow DOM indicator pill
├── settings.js            # Settings schema, normalization, shortcut matching, storage helpers
├── clipboard-manager.js   # Clipboard read/write with selection-preserving fallbacks
├── copy-engine.js         # Deep active element & selection extraction
├── typing-engine.js       # Sequential/Random/Custom typing controller & timer tracking
├── ai-assistant.js        # Modular OpenRouter API client & local AI config storage
├── popup.html / popup.js  # Compact popup UI, AI controls, and Show Status panel
├── options.html / options.js # Full preferences page & interactive shortcut recorder
├── styles.css             # Shared UI styles
├── icons/                 # Extension icons (16px, 48px, 128px)
├── docs/screenshots/      # Extension UI screenshots
├── tests/copyflow.test.js # Automated unit test suite
├── .gitignore             # Excludes secrets, logs, temp files, build artifacts
├── LICENSE                # Proprietary All-Rights-Reserved license
└── README.md              # Project documentation
```

---

## Troubleshooting & FAQ

- **Why do I see `API error: Invalid OpenRouter API key.`?**
  Open the popup, click **Show** on the API key field to ensure there are no typos or extra spaces, click **Save**, and verify with **Test**.
- **Why does `Ctrl+V` say `Generating Answer... Please wait.`?**
  AI Assistant is waiting for OpenRouter to finish generating the answer. Wait for **Answer Ready** before pressing `Ctrl+V`.
- **I reloaded the extension and `Ctrl+C` stopped working on an open tab.**
  Refresh the open tab (`F5`) so Chrome attaches the updated content script.
- **How do I run the unit tests?**
  ```bash
  node --test tests/copyflow.test.js
  ```

---

## Future Development Possibilities

- Per-domain typing speed and mode profiles.
- Optional custom system prompt templates for the AI Assistant.
- Multi-snippet clipboard history buffer for rapid sequential form entry.

---

## License

Copyright (c) 2026 Sonali Duvesh (@SonaliDuvesh). All rights reserved.

This project is licensed under a **Proprietary, All-Rights-Reserved License**. See [LICENSE](LICENSE) for full terms. Unauthorized copying, modification, redistribution, sublicensing, or commercial use is strictly prohibited without explicit written permission.
