const $ = (id) => document.getElementById(id)

// State variables
let activeTaskIdForFollowUp = null
let listening = false
let audioContextPrimed = false

// Visualizer State Helper
const setOrbState = (state) => {
  const container = $('orb-container')
  if (!container) return
  container.className = 'orb-container'
  if (state) container.classList.add(`state-${state}`)
}

const say = (text, cls = '') => {
  const statusEl = $('status')
  if (statusEl) {
    statusEl.textContent = text
    statusEl.className = cls
  }
}

// 1. Clock & Date
const tick = () => {
  const now = new Date()
  const clock = $('clock')
  const date = $('date')
  if (clock) clock.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (date) date.textContent = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
}
tick()
setInterval(tick, 1000)

// 2. Audio Subsystem Priming (Keeps audio alive 24/7 for unprompted proactive TTS)
const primeAudioContext = () => {
  if (audioContextPrimed) return
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (AudioContext) {
      const ctx = new AudioContext()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      gain.gain.value = 0.001 // practically silent
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(0)
      setTimeout(() => {
        try { osc.stop() } catch {}
      }, 300)
      audioContextPrimed = true
    }
  } catch (e) {
    console.warn('Audio priming skipped:', e)
  }
}

// 3. Screen Wake Lock
const acquireWakeLock = async () => {
  try {
    if ('wakeLock' in navigator) {
      await navigator.wakeLock.request('screen')
    }
  } catch (e) {
    console.log('WakeLock:', e.message)
  }
}
acquireWakeLock()
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') acquireWakeLock()
})

// 4. Speech Out (Web Speech TTS)
const speak = (text, onEnd) => {
  primeAudioContext()
  window.speechSynthesis.cancel()

  const u = new SpeechSynthesisUtterance(text)
  u.rate = 1.05
  u.pitch = 1.0

  u.onstart = () => setOrbState('speaking')
  u.onend = () => {
    setOrbState('')
    if (onEnd) onEnd()
  }
  u.onerror = () => {
    setOrbState('')
    if (onEnd) onEnd()
  }

  window.speechSynthesis.speak(u)
}

// 5. Speech In (Web Speech STT)
const SR = window.SpeechRecognition || window.webkitSpeechRecognition
let recognition = null

const startListening = () => {
  primeAudioContext()
  if (!SR) {
    say('Speech API unavailable. Open http://127.0.0.1:8080 in Chrome')
    return
  }
  if (listening) return

  try {
    if (recognition) {
      try { recognition.abort() } catch {}
    }
    recognition = new SR()
    recognition.lang = navigator.language || 'en-US'
    recognition.interimResults = true
    recognition.continuous = false

    recognition.onstart = () => {
      listening = true
      setOrbState('listening')
      say('Listening…', 'live')
    }

    recognition.onresult = (e) => {
      const transcript = [...e.results].map((r) => r[0].transcript).join('')
      if (e.results[e.results.length - 1].isFinal) {
        ask(transcript)
      } else {
        say(transcript, 'live')
      }
    }

    recognition.onerror = (e) => {
      listening = false
      setOrbState('')
      if (e.error === 'not-allowed') {
        say('Mic blocked: Allow mic permissions or use http://127.0.0.1:8080')
      } else if (e.error !== 'no-speech') {
        say(`Mic error: ${e.error}`)
      } else {
        say('Tap anywhere to talk')
      }
    }

    recognition.onend = () => {
      listening = false
      if ($('status')?.className === 'live') {
        setOrbState('')
      }
    }

    recognition.start()
  } catch (e) {
    console.error('STT error:', e)
    listening = false
    setOrbState('')
    say(`Mic error: ${e.message}`)
  }
}

// 6. Conversational Chat API
const ask = async (text) => {
  hideActionChips()
  say('…', 'live')
  setOrbState('thinking')

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    const { reply, error, ms } = await res.json()
    if (error) {
      if (error.includes('fetch failed')) {
        throw new Error('Ollama not running. Run "ollama serve &" in Termux.')
      }
      throw new Error(error)
    }

    console.log(`[peter] response in ${ms}ms:`, reply)
    say(reply, 'speaking')
    speak(reply, () => {
      setTimeout(() => say('Tap anywhere to talk'), 8000)
    })
    fetchState()
  } catch (e) {
    setOrbState('')
    say(`${e.message}`)
    setTimeout(() => say('Tap anywhere to talk'), 8000)
  }
}

// 7. Render Dashboard State
const renderTasks = (tasks = []) => {
  const listEl = $('task-list')
  if (!listEl) return
  listEl.innerHTML = ''

  if (!tasks.length) {
    listEl.innerHTML = '<li class="empty-tasks">No upcoming tasks. Say "Remind me to..."</li>'
    return
  }

  for (const t of tasks.slice(0, 6)) {
    const li = document.createElement('li')
    li.className = `task-card ${t.status === 'reminded' ? 'reminded' : ''}`

    let timeBadgeText = ''
    let isUrgent = false

    if (t.type === 'routine' && t.time_str) {
      timeBadgeText = `${t.recurrence} • ${t.time_str}`
    } else if (t.due_at) {
      timeBadgeText = t.countdown || new Date(t.due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      if (t.countdown && t.countdown.includes('overdue')) isUrgent = true
    } else {
      timeBadgeText = 'Pending'
    }

    li.innerHTML = `
      <div class="task-left">
        <button class="check-btn" data-id="${t.id}" title="Mark Complete">✓</button>
        <div class="task-info">
          <div class="task-tag ${t.type}">${t.type}</div>
          <div class="task-text">${t.text}</div>
        </div>
      </div>
      <div class="task-time-badge ${isUrgent ? 'urgent' : ''}">${timeBadgeText}</div>
    `

    // Tap checkmark to complete
    li.querySelector('.check-btn').onclick = async (e) => {
      e.stopPropagation()
      try {
        await fetch('/api/complete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: t.id }),
        })
        fetchState()
      } catch (err) {
        console.error('Complete task error:', err)
      }
    }

    listEl.append(li)
  }
}

const renderSpotify = (spotify, connected) => {
  const badge = $('spotify-badge')
  if (badge) {
    if (connected) badge.classList.add('connected')
    else badge.classList.remove('connected')
  }

  const card = $('spotify-card')
  if (card) {
    if (spotify && spotify.isPlaying && spotify.trackName) {
      card.classList.add('active')
      $('spotify-track').textContent = spotify.trackName
      $('spotify-artist').textContent = spotify.artistName || 'Spotify'
      if (spotify.albumArt) {
        $('spotify-art').src = spotify.albumArt
        $('spotify-art').style.display = 'block'
      } else {
        $('spotify-art').style.display = 'none'
      }
    } else {
      card.classList.remove('active')
    }
  }
}

const fetchState = async () => {
  try {
    const data = await (await fetch('/api/state')).json()
    renderTasks(data.tasks)
    renderSpotify(data.spotify, data.spotifyConnected)
    if (data.model && $('model-name')) $('model-name').textContent = data.model.split(':')[0]
  } catch (e) {
    console.warn('Fetch state:', e.message)
  }
}

// 8. Proactive Spoken Alert Handler
const handleProactiveSpeak = (event) => {
  activeTaskIdForFollowUp = event.taskId
  say(event.text, 'alert')
  setOrbState('alert')

  if (event.isFollowUp) {
    showActionChips()
  }

  speak(event.text, () => {
    // If it is a follow-up ("Did you finish coffee?"), automatically listen for the user's answer!
    if (event.isFollowUp) {
      setTimeout(() => startListening(), 300)
    } else {
      setTimeout(() => say('Tap anywhere to talk'), 10000)
    }
  })
}

const showActionChips = () => $('action-chips')?.classList.add('visible')
const hideActionChips = () => $('action-chips')?.classList.remove('visible')

// Action chip buttons
$('btn-done')?.addEventListener('click', async (e) => {
  e.stopPropagation()
  hideActionChips()
  if (activeTaskIdForFollowUp) {
    await fetch('/api/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: activeTaskIdForFollowUp }),
    })
    speak('Marked as done.')
    say('Marked as done.')
    fetchState()
  }
})

$('btn-snooze')?.addEventListener('click', async (e) => {
  e.stopPropagation()
  hideActionChips()
  if (activeTaskIdForFollowUp) {
    await fetch('/api/snooze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: activeTaskIdForFollowUp, minutes: 10 }),
    })
    speak('Snoozed for 10 minutes.')
    say('Snoozed for 10 minutes.')
    fetchState()
  }
})

// 9. Server-Sent Events (SSE) for Real-Time Sync
const connectSSE = () => {
  const es = new EventSource('/api/events')
  es.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data)
      if (msg.type === 'state_updated') {
        fetchState()
      } else if (msg.type === 'proactive_speak') {
        handleProactiveSpeak(msg)
      }
    } catch (err) {
      console.error('SSE parse:', err)
    }
  }
  es.onerror = () => {
    es.close()
    setTimeout(connectSSE, 4000)
  }
}

// 10. Tap to Talk on Screen Body
document.body.addEventListener('click', (e) => {
  // Ignore clicks on action buttons/links
  if (e.target.closest('button') || e.target.closest('a') || e.target.closest('input')) {
    return
  }
  startListening()
})

// Initial fetch and connect
fetchState()
connectSSE()
setInterval(fetchState, 15000)
