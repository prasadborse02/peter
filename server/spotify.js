import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const AUTH_FILE = new URL('../data/spotify_auth.json', import.meta.url)

export const spotifyConfig = {
  clientId: process.env.SPOTIFY_CLIENT_ID || '',
  clientSecret: process.env.SPOTIFY_CLIENT_SECRET || '',
  redirectUri: process.env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:8080/auth/spotify/callback',
}

let cachedAuth = null

export function loadAuth() {
  if (cachedAuth) return cachedAuth
  try {
    if (existsSync(AUTH_FILE)) {
      cachedAuth = JSON.parse(readFileSync(AUTH_FILE, 'utf8'))
      return cachedAuth
    }
  } catch (e) {
    console.error('[spotify] loadAuth error:', e.message)
  }
  return {
    clientId: spotifyConfig.clientId,
    clientSecret: spotifyConfig.clientSecret,
    refreshToken: process.env.SPOTIFY_REFRESH_TOKEN || '',
    accessToken: null,
    expiresAt: 0,
  }
}

export function saveAuth(data) {
  cachedAuth = { ...loadAuth(), ...data }
  try {
    writeFileSync(AUTH_FILE, JSON.stringify(cachedAuth, null, 2))
  } catch (e) {
    console.error('[spotify] saveAuth error:', e.message)
  }
  return cachedAuth
}

export function isConfigured() {
  const auth = loadAuth()
  const cid = auth.clientId || spotifyConfig.clientId
  const secret = auth.clientSecret || spotifyConfig.clientSecret
  const rt = auth.refreshToken || process.env.SPOTIFY_REFRESH_TOKEN
  return Boolean(cid && secret && rt)
}

export function getAuthUrl(clientId = spotifyConfig.clientId, redirectUri = spotifyConfig.redirectUri) {
  const scopes = [
    'user-read-playback-state',
    'user-modify-playback-state',
    'user-read-currently-playing',
    'playlist-read-private',
    'streaming',
  ].join(' ')

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: scopes,
    redirect_uri: redirectUri,
  })
  return `https://accounts.spotify.com/authorize?${params.toString()}`
}

export async function exchangeCode(code, clientId, clientSecret, redirectUri = spotifyConfig.redirectUri) {
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  })

  const creds = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${creds}`,
    },
    body: params.toString(),
  })

  if (!res.ok) throw new Error(`Spotify token exchange failed: ${res.status} ${await res.text()}`)
  const data = await res.json()

  return saveAuth({
    clientId,
    clientSecret,
    refreshToken: data.refresh_token,
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  })
}

async function getValidToken() {
  const auth = loadAuth()
  const cid = auth.clientId || spotifyConfig.clientId
  const secret = auth.clientSecret || spotifyConfig.clientSecret
  const rt = auth.refreshToken || process.env.SPOTIFY_REFRESH_TOKEN

  if (!cid || !secret || !rt) {
    throw new Error('Spotify not configured. Visit http://127.0.0.1:8080/auth/spotify to connect.')
  }

  if (auth.accessToken && auth.expiresAt > Date.now()) {
    return auth.accessToken
  }

  // Refresh token
  const creds = Buffer.from(`${cid}:${secret}`).toString('base64')
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${creds}`,
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: rt,
    }).toString(),
  })

  if (!res.ok) throw new Error(`Failed to refresh Spotify token: ${res.status} ${await res.text()}`)
  const data = await res.json()

  saveAuth({
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    refreshToken: data.refresh_token || rt,
  })

  return data.access_token
}

async function spotifyFetch(endpoint, options = {}) {
  const token = await getValidToken()
  const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  })
  if (res.status === 204) return null
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Spotify API error ${res.status}: ${text}`)
  }
  return res.json()
}

export async function getPlaybackState() {
  if (!isConfigured()) return null
  try {
    const data = await spotifyFetch('/me/player')
    if (!data || !data.item) return { isPlaying: false }
    return {
      isPlaying: data.is_playing,
      trackName: data.item.name,
      artistName: data.item.artists?.map(a => a.name).join(', ') || 'Unknown Artist',
      albumArt: data.item.album?.images?.[0]?.url || null,
      durationMs: data.item.duration_ms,
      progressMs: data.progress_ms,
      deviceName: data.device?.name || 'Spotify Device',
      volumePercent: data.device?.volume_percent,
    }
  } catch (e) {
    return { isPlaying: false, error: e.message }
  }
}

export async function controlPlayback({ action, query = '', volumePercent = 50 }) {
  if (!isConfigured()) {
    return 'Spotify is not connected yet. Visit http://127.0.0.1:8080/auth/spotify to connect your account.'
  }

  const act = String(action).toLowerCase().trim()

  if (act === 'pause' || act === 'stop') {
    await spotifyFetch('/me/player/pause', { method: 'PUT' })
    return 'Paused Spotify playback.'
  }

  if (act === 'next' || act === 'skip') {
    await spotifyFetch('/me/player/next', { method: 'POST' })
    return 'Skipped to next track.'
  }

  if (act === 'previous' || act === 'prev' || act === 'back') {
    await spotifyFetch('/me/player/previous', { method: 'POST' })
    return 'Playing previous track.'
  }

  if (act === 'volume') {
    const vol = Math.max(0, Math.min(100, Number(volumePercent) || 50))
    await spotifyFetch(`/me/player/volume?volume_percent=${vol}`, { method: 'PUT' })
    return `Set Spotify volume to ${vol}%.`
  }

  if (act === 'status' || act === 'current' || act === 'now_playing') {
    const state = await getPlaybackState()
    if (!state || !state.isPlaying) return 'Nothing is currently playing on Spotify.'
    return `Now playing "${state.trackName}" by ${state.artistName} on ${state.deviceName}.`
  }

  if (act === 'play' || act === 'resume') {
    if (!query) {
      await spotifyFetch('/me/player/play', { method: 'PUT' })
      return 'Resumed Spotify playback.'
    }

    // Search for track, playlist, or album
    const searchRes = await spotifyFetch(`/search?q=${encodeURIComponent(query)}&type=playlist,album,track&limit=1`)
    const playlist = searchRes.playlists?.items?.[0]
    const album = searchRes.albums?.items?.[0]
    const track = searchRes.tracks?.items?.[0]

    if (playlist) {
      await spotifyFetch('/me/player/play', {
        method: 'PUT',
        body: JSON.stringify({ context_uri: playlist.uri }),
      })
      return `Playing playlist "${playlist.name}" on Spotify.`
    }

    if (album) {
      await spotifyFetch('/me/player/play', {
        method: 'PUT',
        body: JSON.stringify({ context_uri: album.uri }),
      })
      return `Playing album "${album.name}" by ${album.artists?.[0]?.name} on Spotify.`
    }

    if (track) {
      await spotifyFetch('/me/player/play', {
        method: 'PUT',
        body: JSON.stringify({ uris: [track.uri] }),
      })
      return `Playing "${track.name}" by ${track.artists?.[0]?.name} on Spotify.`
    }

    return `Could not find anything on Spotify matching "${query}".`
  }

  return `Unknown Spotify action: ${action}`
}
