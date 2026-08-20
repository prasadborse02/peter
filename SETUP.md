# Getting Peter onto the phone

Stock Android. **No flashing, no root, no custom ROM.** Everything below runs on
the A30 as it shipped. Each phase ends with a check — don't move on until it passes.

Budget about 2 hours, most of it waiting on downloads.

---

## Phase 0 — Wipe and update (20 min)

1. Back up anything you care about. This wipes the phone.
2. **Settings → General management → Reset → Factory data reset.**
3. On first boot, sign in with a Google account — you'll want it later for Calendar.
   Skip everything else (Samsung account, Bixby, restore from backup).
4. **Settings → Software update → Download and install.** Repeat until it says
   you're current. Reboot as asked.
5. Join Wi-Fi. On your router, give the phone a **DHCP reservation** (a fixed IP)
   — you'll be SSH-ing to this address constantly and you don't want it moving.

✅ Check: Settings → About phone → Status → IP address shows the address you reserved.

---

## Phase 1 — Stop Android killing your assistant (15 min)

This is the phase people skip and then spend a week wondering why Peter dies
overnight. One UI is aggressive about background apps.

**Developer options**
1. **Settings → About phone → Software information → tap "Build number" 7 times.**
2. **Settings → Developer options** → turn on **Stay awake** and **USB debugging**.

**Battery — turn the nannying off**
3. **Settings → Battery and device care → Battery → Background usage limits**
   - "Put unused apps to sleep" → **OFF**
   - "Auto-disable unused apps" → **OFF**
   - "Never sleeping apps" → **add Termux and Chrome**
4. **Settings → Apps → Termux → Battery → Unrestricted.** Same for Chrome.

**Display — it's an IPS panel that will never turn off**
5. **Settings → Display** → Dark mode **ON**, Adaptive brightness **OFF**,
   brightness down to ~20%, Screen timeout → 10 minutes.
   (The app holds a wake lock itself, so the timeout is only a fallback.)
6. **Settings → Display → Screen rotation** → lock it to however the phone sits.

**Battery health — read this one**
7. A phone held at 100% charge permanently will swell its battery within a year
   or two, and this one has a glued-on replacement screen. Either put the charger
   on a smart plug that runs a few hours a day, or check whether
   **Settings → Battery → More battery settings → Protect battery** (85% cap)
   exists on your build and turn it on. Don't skip this; a swollen cell on your
   desk is a fire, not an inconvenience.

✅ Check: Termux appears under "Never sleeping apps".

---

## Phase 2 — Install the apps (15 min)

**Termux must come from F-Droid.** The Play Store version is abandoned and years
out of date — packages won't install. Add-ons must come from the same source or
Android rejects them for signature mismatch.

1. In Chrome on the phone, go to **f-droid.org** → download **F-Droid.apk** →
   install (allow "install unknown apps" when prompted).
2. Open F-Droid, let it refresh its index (slow the first time), then install:
   - **Termux**
   - **Termux:Boot** — starts Peter after a reboot
   - **Termux:API** — lets scripts touch Android (battery, notifications, TTS)
3. Open **Termux:Boot once, manually.** It does nothing visible, but it will
   never run on boot until it's been launched by hand at least once.

Skip Fully Kiosk Browser. It's the standard pick for wall panels, but it renders
in Android WebView, which has no speech recognition — the microphone would simply
not work. Chrome is doing the kiosk job here.

✅ Check: Termux opens to a `$` prompt.

---

## Phase 3 — Termux basics + SSH (15 min)

Typing on a phone keyboard is misery. First job is getting a shell from your Mac.

In Termux:

```sh
pkg update && pkg upgrade -y      # say yes to any prompt
pkg install nodejs-lts git openssh rsync -y
termux-setup-storage              # tap Allow

passwd                            # set a password, you'll type it once
whoami                            # note this, e.g. u0_a231
sshd                              # starts SSH on port 8022
```

Now from your Mac (using the IP you reserved in Phase 0):

```sh
ssh -p 8022 u0_a231@192.168.1.50
```

✅ Check: you get a Termux prompt in your Mac terminal. Do everything from here on
in that window.

---

## Phase 4 — Push the code (5 min)

From your **Mac**, in the folder above `peter/`:

```sh
rsync -avz --exclude node_modules --exclude data \
  -e "ssh -p 8022" \
  ~/dev/prasad02/peter/ u0_a231@192.168.1.50:~/peter/
```

Re-run that same line any time you change code on the Mac. (Once you put this on
GitHub, `git pull` on the phone replaces it — but rsync needs no setup today.)

✅ Check: on the phone, `ls ~/peter` lists `server`, `web`, `package.json`.

---

## Phase 5 — Ollama on the phone (30 min, the flaky one)

This is the step most likely to fight you. Try the packaged route first:

```sh
pkg install tur-repo -y
pkg install ollama -y
```

If that fails, fall back to a Debian container:

```sh
pkg install proot-distro -y
proot-distro install debian
proot-distro login debian
# inside debian:
apt update && apt install -y curl
curl -fsSL https://ollama.com/install.sh | sh
```

Then, whichever route worked:

```sh
export OLLAMA_KEEP_ALIVE=-1        # keep the model resident; reloading from
export OLLAMA_NUM_PARALLEL=1       # flash every turn is worse than the RAM cost
export OLLAMA_MAX_LOADED_MODELS=1
ollama serve &

ollama pull llama3.2:1b            # ~1.3GB. 3GB total RAM — this is the ceiling.
```

✅ Check: `curl localhost:11434/api/tags` lists the model.

---

## Phase 6 — Run it, and find out (10 min)

```sh
cd ~/peter
node bench.js
```

**Stop and read the numbers before doing anything else.** Three prompts, timed.
Over ~3 seconds a turn and it stops feeling like talking to something. If a 1B
model on this CPU can't clear that bar — and it may well not — the fix isn't in
this repo, it's moving one variable to a machine with headroom:

```sh
LLM_BASE=http://192.168.1.x:11434/v1 LLM_MODEL=qwen2.5:7b npm start
```

Also watch what the reminder prompt does. 1B models are shaky at tool calling; if
it answers "I've set a reminder" without the reminder appearing in
`data/reminders.json`, it's bluffing, and that's a model-size problem, not a bug.

Otherwise:

```sh
npm start
```

✅ Check: `curl localhost:8080/api/state` returns JSON.

---

## Phase 7 — The screen (10 min)

On the **phone**, in Chrome:

1. Go to `http://127.0.0.1:8080`.
2. Tap the screen once — Chrome asks for the microphone. **Allow.**
   (`127.0.0.1` counts as a secure origin, so this sticks.)
3. **⋮ menu → Add to Home screen** (or "Install app").
4. Launch Peter from the home screen icon — not from Chrome. It opens fullscreen:
   no address bar, no status bar, no nav bar.

Tap anywhere to talk. The app holds a screen wake lock while it's in front, so it
won't sleep.

✅ Check: say "what time is it" and hear the answer.

---

## Phase 8 — Survive a reboot (10 min)

```sh
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/peter.sh <<'EOF'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
export OLLAMA_KEEP_ALIVE=-1
export OLLAMA_NUM_PARALLEL=1
export OLLAMA_MAX_LOADED_MODELS=1
ollama serve &
sleep 5
cd ~/peter && node server/index.js
EOF
chmod +x ~/.termux/boot/peter.sh
```

Reboot the phone. Wait a minute. Open Peter from the home screen.

✅ Check: it works without you touching Termux. If it doesn't, you didn't open
Termux:Boot manually in Phase 2.

---

## Later, in rough order of payoff

- **Debloat** (optional, from the Mac, `brew install --cask android-platform-tools`):
  `adb shell pm uninstall -k --user 0 com.samsung.android.bixby.agent`
  Only remove packages you recognise. `-k --user 0` is reversible by factory reset.
- **Wake word** — Porcupine's web SDK, so you stop tapping.
- **Calendar / Spotify / Home Assistant** — one entry each in `server/tools.js`.
- **Bluetooth** — Tasker (~£3, Play Store) with an HTTP trigger. No browser API and
  no unrooted Termux command exists for this; Tasker is the only way in.
