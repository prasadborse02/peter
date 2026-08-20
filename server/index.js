import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { chat, config } from './brain.js'
import { getDashboardState, completeTask, snoozeTask } from './store.js'
import { addClient, broadcast, startScheduler } from './scheduler.js'
import {
  isConfigured as isSpotifyConfigured,
  getAuthUrl,
  exchangeCode,
  getPlaybackState,
  spotifyConfig,
  saveAuth,
} from './spotify.js'

const PORT = Number(process.env.PORT) || 8080
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

let history = []

const json = (res, code, body) => {
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
  })
  res.end(JSON.stringify(body))
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)

  // 1. Live SSE Events Stream
  if (url.pathname === '/api/events') {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      'connection': 'keep-alive',
      'access-control-allow-origin': '*',
    })
    res.write(': connected\n\n')
    addClient(res)
    return
  }

  // 2. Full State Endpoint
  if (url.pathname === '/api/state') {
    const dashboard = getDashboardState()
    const spotify = await getPlaybackState()
    return json(res, 200, {
      ...dashboard,
      spotify,
      spotifyConnected: isSpotifyConfigured(),
      model: config.model,
    })
  }

  // 3. Conversational Voice/Chat Endpoint
  if (url.pathname === '/api/chat' && req.method === 'POST') {
    try {
      const body = JSON.parse(await new Response(req).text())
      const started = Date.now()
      const out = await chat(history, body.text)
      history = out.messages.slice(-20)
      broadcast('state_updated')
      return json(res, 200, { reply: out.reply, ms: Date.now() - started })
    } catch (e) {
      return json(res, 500, { error: e.message })
    }
  }

  // 4. Interactive Task Complete
  if (url.pathname === '/api/complete' && req.method === 'POST') {
    try {
      const body = JSON.parse(await new Response(req).text())
      const result = completeTask(body.id || body.query)
      broadcast('state_updated')
      return json(res, 200, result)
    } catch (e) {
      return json(res, 500, { error: e.message })
    }
  }

  // 5. Interactive Task Snooze
  if (url.pathname === '/api/snooze' && req.method === 'POST') {
    try {
      const body = JSON.parse(await new Response(req).text())
      const result = snoozeTask(body.id || body.query, body.minutes || 10)
      broadcast('state_updated')
      return json(res, 200, result)
    } catch (e) {
      return json(res, 500, { error: e.message })
    }
  }

  // 6. Reset History
  if (url.pathname === '/api/reset') {
    history = []
    return json(res, 200, { ok: true })
  }

  // 7. Spotify OAuth Flow
  if (url.pathname === '/auth/spotify') {
    const cid = url.searchParams.get('client_id') || spotifyConfig.clientId
    const secret = url.searchParams.get('client_secret') || spotifyConfig.clientSecret

    if (cid && secret) {
      saveAuth({ clientId: cid, clientSecret: secret })
      const authUrl = getAuthUrl(cid)
      res.writeHead(302, { location: authUrl }).end()
      return
    }

    // Render simple setup form
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html>
<html>
<head><title>Connect Spotify to Peter</title>
<style>body{background:#111;color:#eee;font-family:sans-serif;max-width:500px;margin:40px auto;padding:20px}input{width:100%;padding:10px;margin:8px 0 16px;background:#222;border:1px solid #444;color:#fff;border-radius:6px}button{padding:12px 20px;background:#1db954;border:none;color:#fff;font-weight:bold;border-radius:20px;cursor:pointer}</style>
</head>
<body>
<h2>Connect Spotify to Peter</h2>
<p>Create an app in the <a href="https://developer.spotify.com/dashboard" target="_blank" style="color:#1db954">Spotify Developer Dashboard</a> with redirect URI <code>http://127.0.0.1:8080/auth/spotify/callback</code>.</p>
<form method="GET" action="/auth/spotify">
<label>Client ID</label>
<input name="client_id" required placeholder="Spotify Client ID" value="${spotifyConfig.clientId}">
<label>Client Secret</label>
<input name="client_secret" type="password" required placeholder="Spotify Client Secret" value="${spotifyConfig.clientSecret}">
<button type="submit">Connect with Spotify</button>
</form>
</body></html>`)
    return
  }

  if (url.pathname === '/auth/spotify/callback') {
    const code = url.searchParams.get('code')
    const error = url.searchParams.get('error')
    if (error) {
      res.writeHead(400, { 'content-type': 'text/html' }).end(`<h3>Spotify Auth Error: ${error}</h3>`)
      return
    }
    if (!code) {
      res.writeHead(400, { 'content-type': 'text/html' }).end(`<h3>Missing auth code</h3>`)
      return
    }

    try {
      const auth = await exchangeCode(code, spotifyConfig.clientId, spotifyConfig.clientSecret)
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><head><meta http-equiv="refresh" content="3;url=/"><style>body{background:#111;color:#eee;font-family:sans-serif;text-align:center;padding-top:50px}</style></head><body><h2>Spotify Connected!</h2><p>Redirecting to Peter in 3 seconds...</p></body></html>`)
      return
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/html' }).end(`<h3>Auth Exchange Failed</h3><p>${e.message}</p>`)
      return
    }
  }

  // 8. Static Web Assets
  const file = url.pathname === '/' ? '/index.html' : url.pathname
  try {
    const buf = await readFile(new URL(`../web${file}`, import.meta.url))
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
    res.end(buf)
  } catch {
    res.writeHead(404).end('not found')
  }
})

// Start proactive reminder & routine scheduler
startScheduler(4000)

server.listen(PORT, () => {
  console.log(`[peter] server running on http://127.0.0.1:${PORT} (model: ${config.model})`)
})
