# Complete Setup Guide: Peter on Your Desk

Peter uses a **two-tier architecture**:
1. **Host Machine (Laptop / PC / Home Server)**: Runs Ollama with GPU acceleration on your local Wi-Fi network.
2. **Desk Terminal (Samsung Galaxy A30 / Android Phone)**: Always-on hardware running Node.js in Termux and Chrome PWA for the visual dashboard, microphone (STT), and speaker (TTS).

---

## Phase 1 — Set Up the Host Machine (Laptop / PC / Server)

### 1. Install Ollama
* **macOS / Linux**:
  ```sh
  curl -fsSL https://ollama.com/install.sh | sh
  ```
* **Windows**: Download installer from [ollama.com](https://ollama.com).

### 2. Download the Recommended Model
We recommend **Qwen 2.5 7B** or **Qwen 3.5 9B** for sub-second responses and flawless tool-calling:
```sh
ollama pull qwen2.5:7b
# or: ollama pull qwen3.5:9b
```

### 3. Expose Ollama to Your Local Wi-Fi Network
By default, Ollama only listens on `127.0.0.1`. You must tell it to listen on `0.0.0.0`:

* **macOS**:
  ```sh
  # In terminal:
  OLLAMA_HOST=0.0.0.0:11434 ollama serve
  ```
  *(To make this permanent on macOS across reboots, run: `launchctl setenv OLLAMA_HOST "0.0.0.0:11434"`)*

* **Linux (systemd)**:
  ```sh
  sudo systemctl edit ollama.service
  # Add the following lines:
  # [Service]
  # Environment="OLLAMA_HOST=0.0.0.0:11434"
  sudo systemctl daemon-reload
  sudo systemctl restart ollama
  ```

* **Windows**:
  1. Open Windows Search -> type **Environment Variables**.
  2. Under User Variables, click **New** -> Variable name: `OLLAMA_HOST`, Variable value: `0.0.0.0:11434`.
  3. Close Ollama from the system tray and reopen it.

### 4. Find Your Host Machine's Wi-Fi IP
* **macOS**: `ipconfig getifaddr en0` (e.g. `192.168.1.25`)
* **Linux**: `hostname -I | awk '{print $1}'`
* **Windows**: `ipconfig` (look for IPv4 Address under Wireless LAN)

✅ **Verification Check**: From another device on the same Wi-Fi, run:
```sh
curl http://<HOST_IP>:11434/api/tags
```
It should return a JSON list of your downloaded models.

---

## Phase 2 — Prepare the Phone Hardware (Samsung Galaxy A30)

No custom ROM, no root needed. Stock Android One UI with battery nannying disabled works reliably.

### 1. Wipe & Keep IP Fixed
1. Back up anything important, then **Settings → General management → Reset → Factory data reset**.
2. Connect to your home Wi-Fi. (Recommended: On your router, set a DHCP reservation so the phone keeps a static local IP).

### 2. Stop Android from Sleeping the Terminal
1. **Developer Options**:
   * **Settings → About phone → Software information → tap "Build number" 7 times**.
   * Go back to **Settings → Developer options** → turn ON **Stay awake** (*Screen will never sleep while charging*).
2. **Battery Optimizations (Disable Background Killing)**:
   * **Settings → Battery and device care → Battery → Background usage limits**:
     * "Put unused apps to sleep" → **OFF**
     * "Auto-disable unused apps" → **OFF**
     * "Never sleeping apps" → add **Termux** and **Chrome**.
   * **Settings → Apps → Termux → Battery → Unrestricted**. Repeat for **Chrome**.
3. **Display Settings**:
   * **Settings → Display** → Dark mode **ON**, Adaptive brightness **OFF**, brightness down to ~20–30%.
   * Lock screen rotation to how the phone sits on your desk dock.
4. **Battery Health (85% Charge Cap)**:
   * A phone plugged in 24/7 at 100% will swell its battery. Turn on **Settings → Battery → More battery settings → Protect battery** (limits charging to 85%).

---

## Phase 3 — Install Apps on the Phone

> **Important**: Termux must come from **F-Droid**. The Google Play Store version is abandoned and will not install packages.

1. Open Chrome on the phone, go to [f-droid.org](https://f-droid.org), download and install **F-Droid**.
2. Open F-Droid, let it update its repository index, then search and install:
   * **Termux**
   * **Termux:Boot** (starts Peter automatically if phone reboots)
   * **Termux:API** (allows background scripts to access hardware TTS / alerts)
3. **Open Termux:Boot once manually.** (Android requires launching it by hand once before it can trigger at boot).

---

## Phase 4 — Set Up Peter in Termux

Inside Termux on your phone:

```sh
# 1. Update packages and install Node.js & Git
pkg update -y && pkg upgrade -y
pkg install nodejs-lts git openssh -y

# 2. Acquire wake lock so Termux CPU never sleeps in the background
termux-wake-lock

# 3. Clone your Peter repository
git clone <YOUR_GIT_REPO_URL> peter
cd peter

# 4. Run tests to verify everything is working
npm test
```

---

## Phase 5 — Launch Peter & Fullscreen Display

### 1. Start the Node Server
In Termux on the phone, start Peter pointing to your Host Machine's IP address:

```sh
LLM_BASE=http://<HOST_IP>:11434/v1 LLM_MODEL=qwen2.5:7b npm start
```
*(Replace `<HOST_IP>` with your host machine's IP, e.g. `192.168.1.25`)*

You will see:
```text
[peter] server running on http://127.0.0.1:8080 (model: qwen2.5:7b)
```

### 2. Set Up the Fullscreen Screen
1. Open **Chrome** on the phone and navigate to:
   ```text
   http://127.0.0.1:8080
   ```
2. **Tap anywhere** on the screen once. Chrome will ask for microphone permission — tap **Allow**.
3. Tap **⋮ (Chrome menu) → Add to Home screen** (or *"Install app"*).
4. Exit Chrome and open **Peter** from your phone's home screen icon.
5. It will open in edge-to-edge fullscreen without browser address bars!

---

## Phase 6 — Survive a Phone Reboot (Auto-Start)

To have Peter start automatically whenever the phone is powered on or rebooted:

In Termux on the phone:
```sh
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/peter.sh <<'EOF'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
sleep 5
cd ~/peter && LLM_BASE=http://192.168.1.25:11434/v1 LLM_MODEL=qwen2.5:7b node server/index.js
EOF
chmod +x ~/.termux/boot/peter.sh
```
*(Make sure to update `192.168.1.25` to your host machine's IP)*

---

## Phase 7 — Spotify Voice Control Setup (Optional)

1. Open [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) on your PC and log in.
2. Click **Create App**:
   * App name: `Peter Desk Assistant`
   * Redirect URI: `http://127.0.0.1:8080/auth/spotify/callback`
   * Select **Web API**.
3. Copy your **Client ID** and **Client Secret**.
4. In your browser on the phone or PC, open:
   ```text
   http://127.0.0.1:8080/auth/spotify
   ```
5. Enter the Client ID and Client Secret, then click **Connect with Spotify**.
6. Credentials are saved locally to `data/spotify_auth.json`. Now you can control Spotify playback on any device on your Wi-Fi!

---

## Daily Voice Commands to Try

* **Deadlines**: *"Peter, remind me to have coffee in 10 minutes"* (watch the countdown card appear; Peter will speak at time and follow up after 10m).
* **Routines**: *"Peter, add routine gym every day at 7am"* / *"Routine shower at 8am"*.
* **Spotify**: *"Peter, play lo-fi beats on Spotify"* / *"Pause music"* / *"Set volume to 75%"*.
* **Time & Status**: *"Peter, what time is it?"* / *"List my tasks"*.
