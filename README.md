# Peter — Voice AI Desk Assistant

Peter is a voice-first personal OS and desk assistant. It turns a dedicated smartphone (such as a Samsung Galaxy A30) into an always-on interactive desk terminal with a live dashboard, proactive spoken routines, deadline reminders, and Spotify voice control.

To achieve sub-second conversational latency with complex multi-turn tool calling, Peter utilizes a **two-tier architecture**: the phone handles the display, microphone, audio, and scheduler, while LLM inference is hosted on a laptop, desktop GPU, or home server over local Wi-Fi.

```
web/      ambient dashboard (clock, orb visualizer, live task cards, Spotify player)
server/   Node.js backend: HTTP + SSE stream + proactive scheduler + tool registry (zero dependencies)
```

---

## Key Features

* 🕒 **Ambient Desk Screen**: Minimalist clock, date, glowing voice visualizer orb, and anti-burn-in continuous drift animation.
* 📋 **Live Tasks & Deadlines**: Voice scheduling (*"Remind me to have coffee in 15 minutes"* or *"at 10:00 AM"*), interactive tap-to-complete checkmarks, and real-time countdown badges (*"in 15m"*, *"overdue"*).
* 🔁 **Daily Recurring Routines**: Automatic habit reminders (*"Peter, add routine gym daily at 7am"*, *"Shower at 8am"*, *"Journal at 10pm"*).
* 🗣️ **Proactive Voice & Follow-Up Loop**: When time is up, Peter proactively speaks without tapping. After a set interval (e.g. 10m), Peter follows up (*"Did you finish your coffee? Can I mark it as done?"*) and automatically listens for your spoken reply.
* 🎵 **Spotify Voice Control**: Full Spotify Connect control (*"Play lo-fi beats"*, *"Pause"*, *"Skip track"*, *"Set volume to 80%"*) with a live now-playing widget.

---

## Quickstart Guide

### Tier 1: Host Machine (Laptop / PC / Home Server)

1. **Install Ollama**:
   * macOS / Linux: `curl -fsSL https://ollama.com/install.sh | sh`
   * Windows: Download from [ollama.com](https://ollama.com)

2. **Pull a fast tool-calling model**:
   ```sh
   ollama pull qwen2.5:7b      # or qwen3.5:9b / llama3.1:8b
   ```

3. **Expose Ollama to your local Wi-Fi**:
   * **macOS**:
     ```sh
     OLLAMA_HOST=0.0.0.0:11434 ollama serve
     ```
   * **Linux**: In `/etc/systemd/system/ollama.service.d/override.conf` add `Environment="OLLAMA_HOST=0.0.0.0:11434"` then `sudo systemctl restart ollama`.
   * **Windows**: Set user environment variable `OLLAMA_HOST` to `0.0.0.0:11434` and restart Ollama.

4. **Find your host machine's IP address**:
   * macOS: `ipconfig getifaddr en0` (e.g. `192.168.1.25`)
   * Linux: `hostname -I | awk '{print $1}'`
   * Windows: `ipconfig`

---

### Tier 2: Desk Terminal (Phone / Termux)

1. **Install Termux from F-Droid** (do not use Play Store version).
2. **Install Node.js & Git**:
   ```sh
   pkg update -y && pkg install nodejs-lts git openssh -y
   termux-wake-lock
   ```
3. **Clone and Run**:
   ```sh
   git clone <YOUR_REPO_URL> peter && cd peter
   
   # Start Peter pointing to your host machine's Ollama IP:
   LLM_BASE=http://192.168.1.25:11434/v1 LLM_MODEL=qwen2.5:7b npm start
   ```

4. **Open in Chrome on the Phone**:
   * Open `http://127.0.0.1:8080`.
   * Tap anywhere to grant microphone permission.
   * Tap **⋮ (menu) → Add to Home screen** (or "Install app") and launch fullscreen.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `LLM_BASE` | `http://127.0.0.1:11434/v1` | OpenAI-compatible endpoint (Ollama on laptop, local server, or hosted API) |
| `LLM_MODEL` | `llama3.2:1b` | Model name (e.g. `qwen2.5:7b`, `qwen3.5:9b`, `gpt-4o-mini`) |
| `LLM_KEY` | `ollama` | API key (required if using hosted endpoints like OpenRouter / Groq / OpenAI) |
| `PORT` | `8080` | Port for the web interface and API |
| `SPOTIFY_CLIENT_ID` | `""` | Optional Spotify Developer Client ID |
| `SPOTIFY_CLIENT_SECRET` | `""` | Optional Spotify Developer Client Secret |

---

## Spotify Setup (Optional)

1. Create a free app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and add `http://127.0.0.1:8080/auth/spotify/callback` to the **Redirect URIs**.
2. Open `http://127.0.0.1:8080/auth/spotify` in Chrome.
3. Enter your Client ID and Client Secret, then tap **Connect**.
4. Spotify credentials will be stored in `data/spotify_auth.json`. You can now control playback by voice!

---

## Adding Voice Skills

Add a single entry in `server/tools.js` (schema + `run()`). The LLM immediately gains access to it on the next turn:

```js
lights_off: {
  description: 'Turn off the living room lights via Home Assistant.',
  parameters: { type: 'object', properties: {} },
  run: async () => {
    await fetch('http://homeassistant.local:8123/api/services/light/turn_off', { ... })
    return 'Living room lights turned off.'
  },
}
```

Run `npm test` to verify all tool calling loops, time parsing, and scheduler functionality.
