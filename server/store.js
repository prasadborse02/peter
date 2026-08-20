import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { parseTime, formatTimeRemaining, getTodayDateStr, getCurrentTimeStr } from './time.js'

const DATA_DIR = new URL('../data/', import.meta.url)
const TASKS_FILE = new URL('../data/tasks.json', import.meta.url)
const LEGACY_FILE = new URL('../data/reminders.json', import.meta.url)

function generateId() {
  return 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6)
}

export function loadTasks() {
  try {
    if (existsSync(TASKS_FILE)) {
      return JSON.parse(readFileSync(TASKS_FILE, 'utf8'))
    }
    // Migration from legacy reminders.json if present
    if (existsSync(LEGACY_FILE)) {
      const legacy = JSON.parse(readFileSync(LEGACY_FILE, 'utf8'))
      const migrated = legacy.map((r, i) => ({
        id: 't_migrated_' + (i + 1),
        text: r.text,
        type: 'reminder',
        due_at: r.at || null,
        recurrence: 'none',
        status: 'pending',
        created_at: new Date().toISOString(),
        last_reminded_at: null,
        follow_up_interval_min: 10,
        follow_up_status: 'none',
      }))
      saveTasks(migrated)
      return migrated
    }
  } catch (e) {
    console.error('[store] load error:', e.message)
  }
  return []
}

export function saveTasks(tasks) {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2))
  } catch (e) {
    console.error('[store] save error:', e.message)
  }
}

export function addTask({ text, time = null, follow_up_interval_min = 10, recurrence = 'none' }) {
  const tasks = loadTasks()
  const parsedDate = time ? parseTime(time) : null
  const due_at = parsedDate ? parsedDate.toISOString() : null

  const task = {
    id: generateId(),
    text: text.trim(),
    type: recurrence !== 'none' ? 'routine' : 'reminder',
    due_at,
    time_str: parsedDate ? `${String(parsedDate.getHours()).padStart(2, '0')}:${String(parsedDate.getMinutes()).padStart(2, '0')}` : null,
    recurrence,
    status: 'pending',
    created_at: new Date().toISOString(),
    last_reminded_at: null,
    follow_up_interval_min: Number(follow_up_interval_min) || 10,
    follow_up_status: 'none',
  }

  tasks.push(task)
  saveTasks(tasks)
  return task
}

export function addRoutine({ text, time_str, days = 'daily', follow_up_interval_min = 15 }) {
  const tasks = loadTasks()
  let normalizedTime = time_str.trim()

  // Parse time format if needed
  const parsed = parseTime(time_str)
  if (parsed) {
    normalizedTime = `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`
  }

  const routine = {
    id: generateId(),
    text: text.trim(),
    type: 'routine',
    due_at: null,
    time_str: normalizedTime,
    recurrence: days.toLowerCase().includes('weekdays') ? 'weekdays' : (days.toLowerCase().includes('weekends') ? 'weekends' : 'daily'),
    status: 'pending',
    created_at: new Date().toISOString(),
    last_triggered_date: null,
    last_reminded_at: null,
    follow_up_interval_min: Number(follow_up_interval_min) || 15,
    follow_up_status: 'none',
  }

  tasks.push(routine)
  saveTasks(tasks)
  return routine
}

export function findTask(query, tasks = loadTasks()) {
  if (!query) return null
  const q = String(query).trim().toLowerCase()

  // Match by 1-based index (e.g. "1", "2")
  const idx = parseInt(q, 10)
  if (!isNaN(idx) && idx >= 1 && idx <= tasks.length) {
    return tasks[idx - 1]
  }

  // Match by exact ID
  const byId = tasks.find(t => t.id === query || t.id.toLowerCase() === q)
  if (byId) return byId

  // Match by keyword in text
  const byText = tasks.find(t => t.text.toLowerCase().includes(q))
  if (byText) return byText

  return null
}

export function completeTask(query) {
  const tasks = loadTasks()
  const target = findTask(query, tasks)
  if (!target) return { ok: false, message: `Task matching "${query}" not found.` }

  target.status = 'completed'
  target.follow_up_status = 'confirmed_done'
  target.completed_at = new Date().toISOString()
  saveTasks(tasks)
  return { ok: true, task: target, message: `Completed: ${target.text}` }
}

export function removeTask(query) {
  let tasks = loadTasks()
  const target = findTask(query, tasks)
  if (!target) return { ok: false, message: `Task matching "${query}" not found.` }

  tasks = tasks.filter(t => t.id !== target.id)
  saveTasks(tasks)
  return { ok: true, task: target, message: `Removed: ${target.text}` }
}

export function snoozeTask(query, minutes = 10) {
  const tasks = loadTasks()
  const min = Number(minutes) || 10
  let target = findTask(query, tasks)

  if (!target) {
    // default to the most recently reminded task
    const reminded = tasks.filter(t => t.last_reminded_at).sort((a, b) => new Date(b.last_reminded_at) - new Date(a.last_reminded_at))
    target = reminded[0]
  }

  if (!target) return { ok: false, message: 'No active reminder to snooze.' }

  const newDue = new Date(Date.now() + min * 60 * 1000)
  target.due_at = newDue.toISOString()
  target.status = 'pending'
  target.follow_up_status = 'none'
  saveTasks(tasks)
  return { ok: true, task: target, message: `Snoozed "${target.text}" for ${min} minutes.` }
}

export function getFormattedTasks(tasks = loadTasks(), refDate = new Date()) {
  const now = refDate
  return tasks
    .filter(t => t.status !== 'completed' && t.status !== 'dismissed')
    .map((t, i) => {
      let timeLabel = ''
      if (t.type === 'routine' && t.time_str) {
        timeLabel = `${t.recurrence} at ${t.time_str}`
      } else if (t.due_at) {
        const remaining = formatTimeRemaining(t.due_at, now)
        const dateObj = new Date(t.due_at)
        const timeFormatted = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        timeLabel = `${timeFormatted} (${remaining})`
      } else {
        timeLabel = 'no deadline'
      }
      return `${i + 1}. [${t.type.toUpperCase()}] ${t.text} — ${timeLabel} [status: ${t.status}]`
    })
}

export function getDashboardState(refDate = new Date()) {
  const tasks = loadTasks()
  const active = tasks.filter(t => t.status !== 'completed' && t.status !== 'dismissed')
  const completedToday = tasks.filter(t => t.status === 'completed' && t.completed_at && t.completed_at.startsWith(getTodayDateStr(refDate)))

  return {
    tasks: active.map(t => ({
      ...t,
      countdown: t.due_at ? formatTimeRemaining(t.due_at, refDate) : null,
    })),
    completedCount: completedToday.length,
  }
}
