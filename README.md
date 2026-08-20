# Peter

Voice desk assistant. Everything runs on the phone: Termux hosts the brain, Chrome shows the live dashboard.

```
web/      dashboard (ambient orb, live task cards, countdowns, Spotify player)
server/   brain: HTTP + SSE stream + proactive scheduler + tool loop (zero dependencies)
```

## Features

- 🕒 **Live Desk Screen**: Ambient clock, date, glowing voice visualizer orb, subtle anti-burn-in drift.
- 📋 **Live Tasks & Deadlines**: Natural voice scheduling (*"Remind me to have coffee at 10"* or *"in 15 minutes"*), interactive tap-to-complete checkmarks, countdown badges (*"in 15m"*, *"overdue"*).
- 🔁 **Daily Recurring Routines**: Automatic habit reminders (*"Daily routine gym at 7am"*, *"Shower at 8am"*, *"Journal at 10pm"*).
- 🗣️ **Proactive Voice & Follow-Up Loop**: When time is up, Peter proactively speaks. After a set interval (e.g. 10m), Peter follows up (*"Did you finish your coffee? Can I mark it done?"*) and automatically listens for your confirmation (*"Yes"*, *"Done"*, or *"Snooze 10m"*).
- 🎵 **Spotify Voice Control**: Full Spotify Connect control (*"Play lo-fi beats"*, *"Pause"*, *"Skip song"*, *"Volume 70%"*) with live mini-player widget.

---

## On the phone (Termux)

```sh
pkg install nodejs git
# Ollama: try `pkg install tur-repo && pkg install ollama`, else the official
# linux-arm64 tarball from ollama.com/download/linux
ollama serve &
ollama pull llama3.2:1b        # 3GB RAM total — 1B is the realistic ceiling

git clone <this> peter && cd peter
node bench.js                  # DO THIS FIRST — see below
npm start
```

Open `http://127.0.0.1:8080` in Chrome and tap anywhere to talk. `localhost` counts as a secure context, so mic and speech APIs work over plain HTTP.

Keep it alive: `termux-wake-lock`, and add `npm start` to `~/.termux/boot/` (Termux:Boot) so it survives a reboot.

---

## Spotify Setup (Optional)

1. Open `http://127.0.0.1:8080/auth/spotify` in your browser.
2. Enter your Spotify Client ID & Secret from [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) (set redirect URI to `http://127.0.0.1:8080/auth/spotify/callback`).
3. Tap **Connect** — credentials will be saved to `data/spotify_auth.json`.
4. Now you can say *"Play some jazz on Spotify"* or *"Pause the music"*.

---

## Read the benchmark before building more

`node bench.js` prints seconds-to-reply for three real prompts. If a 1B model on this phone lands over ~3s, the fix is moving `LLM_BASE` to a machine that can keep up (PC on local Wi-Fi or fast cloud endpoint):

```sh
LLM_BASE=http://192.168.1.x:11434/v1 LLM_MODEL=qwen2.5:7b npm start
```

Env options: `LLM_BASE`, `LLM_MODEL`, `LLM_KEY`, `PORT`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`.

---

## Adding a capability

One entry in `server/tools.js` — schema plus a function. The model picks it up on the next turn; no wiring anywhere else.

```js
lights_off: {
  description: 'Turn off the living room lights.',
  parameters: { type: 'object', properties: {} },
  run: async () => fetch(HA + '/api/services/light/turn_off', { ... }) && 'Done',
},
```

`npm test` covers time parsing, store, proactive scheduler, and tool calling with a fake model — no network needed.
