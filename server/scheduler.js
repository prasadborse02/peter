import { exec } from 'node:child_process'
import { loadTasks, saveTasks } from './store.js'
import { getTodayDateStr, getCurrentTimeStr } from './time.js'

export const clients = new Set()

export function addClient(res) {
  clients.add(res)
  res.on('close', () => clients.delete(res))
}

export function broadcast(type, payload = {}) {
  const msg = `data: ${JSON.stringify({ type, ...payload })}\n\n`
  for (const res of clients) {
    try {
      res.write(msg)
    } catch {
      clients.delete(res)
    }
  }
}

// Optional Termux TTS fallback for background alerts
function speakTermux(text) {
  if (process.platform === 'android' || process.env.TERMUX_VERSION) {
    exec(`termux-tts-speak ${JSON.stringify(text)}`, () => {})
  }
}

let schedulerTimer = null

export function checkSchedule(refDate = new Date()) {
  const now = refDate
  const tasks = loadTasks()
  const todayStr = getTodayDateStr(now)
  const currentTimeStr = getCurrentTimeStr(now)
  const dayOfWeek = now.getDay() // 0 = Sunday, 1-5 = Weekdays, 6 = Saturday

  let updated = false
  const triggeredSpeeches = []

  for (const t of tasks) {
    // 1. One-time Reminders with due_at
    if (t.type === 'reminder' && t.status === 'pending' && t.due_at) {
      const dueDate = new Date(t.due_at)
      if (dueDate <= now) {
        t.status = 'reminded'
        t.last_reminded_at = now.toISOString()
        t.follow_up_status = 'none'
        updated = true

        const text = `Reminder: time to ${t.text}.`
        triggeredSpeeches.push({ text, taskId: t.id, isFollowUp: false })
      }
    }

    // 2. Recurring Routines
    if (t.type === 'routine' && t.time_str) {
      let isDayMatch = true
      if (t.recurrence === 'weekdays' && (dayOfWeek === 0 || dayOfWeek === 6)) isDayMatch = false
      if (t.recurrence === 'weekends' && (dayOfWeek >= 1 && dayOfWeek <= 5)) isDayMatch = false

      if (isDayMatch && currentTimeStr >= t.time_str && t.last_triggered_date !== todayStr) {
        t.last_triggered_date = todayStr
        t.status = 'reminded'
        t.last_reminded_at = now.toISOString()
        t.follow_up_status = 'none'
        updated = true

        const text = `Routine reminder: time to ${t.text}.`
        triggeredSpeeches.push({ text, taskId: t.id, isFollowUp: false })
      }
    }

    // 3. Follow-up Check for Reminded Tasks
    if (t.status === 'reminded' && t.follow_up_status === 'none' && t.last_reminded_at) {
      const remindedAt = new Date(t.last_reminded_at).getTime()
      const intervalMs = (t.follow_up_interval_min || 10) * 60 * 1000
      if (now.getTime() - remindedAt >= intervalMs) {
        t.follow_up_status = 'waiting_confirmation'
        updated = true

        const text = `Hey Prasad, did you finish ${t.text}? Can I mark it as done?`
        triggeredSpeeches.push({ text, taskId: t.id, isFollowUp: true })
      }
    }
  }

  if (updated) {
    saveTasks(tasks)
    broadcast('state_updated')
  }

  for (const s of triggeredSpeeches) {
    broadcast('proactive_speak', s)
    speakTermux(s.text)
  }

  return triggeredSpeeches
}

export function startScheduler(intervalMs = 5000) {
  if (schedulerTimer) clearInterval(schedulerTimer)
  schedulerTimer = setInterval(() => checkSchedule(), intervalMs)
  return schedulerTimer
}

export function stopScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer)
    schedulerTimer = null
  }
}
