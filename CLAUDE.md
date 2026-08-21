# Peter — project context

Voice-first AI desk assistant. 
**Two-tier architecture**: A dedicated old phone (Samsung Galaxy A30) serves as the always-on desk display, microphone, speaker, and scheduler terminal, while LLM inference is offloaded to a host machine (laptop/home server) over local Wi-Fi.

`README.md` = how it works & quickstart. `SETUP.md` = complete step-by-step setup guide.

---

## Architecture & Hardware Roles

```mermaid
graph LR
    subgraph DeskTerminal ["Desk Terminal (Galaxy A30)"]
        UI[Chrome PWA: Ambient Screen & STT/TTS]
        Node[Node.js Server: Scheduler & Tools]
        State[data/tasks.json & spotify_auth.json]
    end

    subgraph HomeServer ["Inference Host (Laptop / Home PC)"]
        Ollama[Ollama Server: qwen2.5:7b / qwen3.5:9b]
    end

    subgraph Cloud ["Cloud APIs (Optional)"]
        SpotifyAPI[Spotify Web API]
        CloudLLM[Claude / OpenAI / Gemini]
    end

    UI <-->|HTTP / SSE| Node
    Node <-->|OpenAI HTTP via LLM_BASE| Ollama
    Node <-->|Optional Cloud Fallback| CloudLLM
    Node <-->|Spotify Connect| SpotifyAPI
```

### 1. Desk Terminal (Galaxy A30 — Exynos 7904, 3 GB RAM, 64 GB, IPS Panel)
* **Role**: Always-on interactive hardware terminal.
* **Why local on-phone LLM was ruled out**: 3 GB RAM and a 2019 Exynos CPU lack NPU/GPU acceleration. Generating tool calls and evaluating prompts with large schemas on CPU took >60s/turn. 
* **What runs on the phone**:
  * **Termux**: Runs the zero-dependency Node.js backend (`server/`), task scheduler, and tool registry.
  * **Chrome PWA**: Fullscreen kiosk UI, Web Speech API (STT), Web Speech & primed Web Audio (TTS), animated visualizer orb, live task cards, countdowns, and Screen WakeLock.
  * **IPS Display Protection**: Continuous 10-minute anti-burn-in drift animation in CSS.

### 2. Inference Host (Laptop / PC / Home Server on Wi-Fi)
* **Role**: Fast LLM inference engine with GPU acceleration.
* Runs **Ollama** (`qwen2.5:7b`, `qwen3.5:9b`, or `llama3.1:8b`) listening on local network via `OLLAMA_HOST=0.0.0.0:11434`.
* Latency target: **<1.5s per turn** (multi-pass tool calling + voice response).

---

## Decisions Already Made (Don't Re-litigate)

| Decision | Why |
|---|---|
| Stock Android + Termux (No custom ROM, no root) | Custom ROM trips Knox, breaks camera/audio power profiles, and buys nothing. Stock with battery optimizations disabled is rock solid |
| Brain speaks **OpenAI-compatible HTTP** behind `LLM_BASE` | Seamlessly switch between local laptop Ollama, desktop GPU, or cloud API via single env var |
| **Chrome PWA, not Fully Kiosk** | Fully Kiosk uses Android WebView; WebView has no Web Speech API for voice recognition |
| Zero npm dependencies | Node.js stdlib covers the entire backend (HTTP, SSE, file store, scheduler, Spotify client) |
| Web Speech API + Web Audio Priming | Browser handles STT; AudioContext priming ensures unprompted proactive TTS alarms play unblocked |
| Proactive Cron & Follow-Up State Machine | Server-side scheduler checks deadlines and daily routines, pushes alarms over SSE, and initiates conversational follow-ups |

---

## Codebase Layout

```
server/time.js       zero-dep natural time parsing & countdown formatting
server/store.js      tasks, recurring routines & JSON persistence (data/tasks.json)
server/scheduler.js  proactive alarm loop, follow-up state machine & SSE broadcaster
server/spotify.js    Spotify Web API Connect controller & OAuth flow
server/tools.js      capability registry — schema + run(). One entry per skill
server/brain.js      tool loop (max 5 rounds), LLM_BASE/LLM_MODEL/LLM_KEY
server/index.js      HTTP + SSE streaming + static files
server/test.js       unit assertions against time, store, scheduler, brain. `npm test`
web/                 index.html (ambient orb, live task cards, Spotify player) + app.js + manifest.json
bench.js             quick latency benchmark tool
data/                tasks.json, spotify_auth.json (gitignored)
```

---

## Adding a Capability

Adding a new voice skill is a single entry in `server/tools.js` (schema + `run()`). The LLM picks it up automatically on the next turn with zero extra wiring.

```js
lights_off: {
  description: 'Turn off the living room lights.',
  parameters: { type: 'object', properties: {} },
  run: async () => fetch(HA + '/api/services/light/turn_off', { ... }) && 'Done',
},
```

---

## Working Style

* **Ladder before code**: Does it need to exist, does stdlib do it, does the platform do it, can it be one line. Shortest diff that works.
* Mark deliberate shortcuts with a `ponytail:` comment naming the ceiling.
* Non-trivial logic must have runnable assertions in `server/test.js` (`npm test`).
* **Latency is the feature**. Response time from speech end to reply start must feel conversational (<1.5s).
