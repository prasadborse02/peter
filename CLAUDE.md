# Peter — project context

Voice-first AI desk assistant. Old phone as dedicated always-on hardware, running
everything itself. Goal is a personal OS on a desk, not a smart speaker.

`README.md` = how it works. `SETUP.md` = how to get it on the phone.

## Hardware, and what it rules out

Samsung Galaxy A30 (Exynos 7904, **3 GB RAM**, 64 GB), replacement IPS panel,
permanently powered, never moves. It is the *only* machine — no PC, no Pi, no VPS.

Consequences that keep coming up:
- 3 GB total means a **1B model is the ceiling**, and 1B models are unreliable at
  tool calling. Expect bluffing ("I've set a reminder" with nothing written).
- No GPU compute worth using. Latency is the constraint on this project, not features.
- IPS panel, never off → dark theme, no static elements, subtle drift animation.
- Battery held at 100% forever will swell under a glued screen. Real hazard.

## Decisions already made (don't re-litigate)

| Decision | Why |
|---|---|
| No flashing, no root, stock Android | Custom ROM costs a weekend, trips Knox, buys nothing here |
| Brain speaks **OpenAI-compatible HTTP** behind `LLM_BASE` | Ollama on phone today, PC or hosted API later = one env var |
| Local Ollama chosen over Claude API | User's call, made knowing the latency warning |
| **Chrome PWA, not Fully Kiosk** | Fully Kiosk is Android WebView; WebView has no speech recognition. Mic would be dead |
| No React, no build step | Plain modern DOM with zero build toolchain. Fast and lightweight on 3 GB |
| Zero npm dependencies | Node stdlib covers all of it |
| Web Speech API for STT | Zero code, but round-trips to Google on Android. Vosk (~40 MB, realtime on ARM) is the offline swap |
| Proactive Voice + SSE | Background scheduler in Node checks alarms and follow-ups, pushes over SSE to Chrome |

## Layout

```
server/time.js       zero-dep natural time parsing & countdown formatting
server/store.js      tasks, recurring routines & JSON persistence
server/scheduler.js  proactive alarm loop, follow-up state machine & SSE broadcaster
server/spotify.js    Spotify Web API Connect controller & OAuth flow
server/tools.js      capability registry — schema + run(). One entry per skill
server/brain.js      tool loop (max 5 rounds), LLM_BASE/LLM_MODEL/LLM_KEY
server/index.js      HTTP + SSE streaming + static files
server/test.js       unit assertions against time, store, scheduler, brain. `npm test`
web/                 index.html (ambient orb, live task cards, Spotify player) + app.js + manifest.json
bench.js             run ON THE PHONE — the go/no-go on local inference
data/                tasks.json, spotify_auth.json (gitignored)
```

Adding a capability = one entry in `server/tools.js`. That's the extension point;
keep it that way.

## State

Done and verified end to end:
- Ambient clock + dynamic routine & task dashboard with live countdown badges and tap-to-complete.
- Proactive voice alarm scheduler for deadlines + recurring daily routines (gym, shower, journal).
- Conversational follow-up loop: Peter asks "Did you finish X?" and auto-listens for confirmation.
- Spotify Web API voice control (play/pause/skip/volume/search playlist) + now-playing UI card.
- SSE real-time sync + Web Audio priming (unprompted proactive TTS speech).

## Working style here

Ladder before code: does it need to exist, does stdlib do it, does the platform do
it, can it be one line. Shortest diff that works. Mark deliberate corners with a
`ponytail:` comment naming the ceiling. Non-trivial logic leaves runnable assertions.

Latency is the feature. Every addition gets weighed against 3 GB and a 2019 CPU.
