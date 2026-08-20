/**
 * Zero-dependency time parsing & formatting utilities.
 */

export function getTodayDateStr(d = new Date()) {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getCurrentTimeStr(d = new Date()) {
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

/**
 * Parses time expressions like:
 * - "10:00", "10:30", "22:15"
 * - "10am", "10:00 AM", "7:30 pm", "10"
 * - "in 10 minutes", "in 1 hour", "in 30 mins", "in 45 seconds"
 * - "tomorrow at 10am"
 * - ISO string: "2026-08-19T10:00:00Z"
 * 
 * Returns a valid Date object or null if unparseable.
 */
export function parseTime(input, ref = new Date()) {
  if (!input) return null
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input

  const raw = String(input).trim()
  if (!raw) return null

  // 1. Direct ISO / standard date parse
  const direct = new Date(raw)
  if (!isNaN(direct.getTime()) && raw.includes('-') && raw.length >= 10) {
    return direct
  }

  const str = raw.toLowerCase()
  const now = new Date(ref.getTime())

  // 2. Relative offset: "in X minutes / hours / seconds"
  const relMatch = str.match(/^in\s+(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|s|sec|secs|second|seconds)?$/i)
  if (relMatch) {
    const val = parseInt(relMatch[1], 10)
    const unit = (relMatch[2] || 'm').toLowerCase()
    let ms = 0
    if (unit.startsWith('h')) ms = val * 60 * 60 * 1000
    else if (unit.startsWith('s')) ms = val * 1000
    else ms = val * 60 * 1000 // default minutes
    return new Date(now.getTime() + ms)
  }

  // 3. Check for "tomorrow" modifier
  let isTomorrow = false
  let cleanStr = str
  if (cleanStr.includes('tomorrow')) {
    isTomorrow = true
    cleanStr = cleanStr.replace('tomorrow', '').replace('at', '').trim()
  }

  // 4. Time expression: e.g. "10:30 am", "10am", "22:00", "7:15 pm", "10"
  const timeMatch = cleanStr.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i)
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10)
    const minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0
    const meridian = timeMatch[3] ? timeMatch[3].toLowerCase() : null

    if (meridian === 'pm' && hours < 12) hours += 12
    if (meridian === 'am' && hours === 12) hours = 0

    if (hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60) {
      const target = new Date(now)
      target.setHours(hours, minutes, 0, 0)

      if (isTomorrow || target.getTime() <= now.getTime()) {
        // If the parsed time has already passed today and no explicit date given, schedule for tomorrow
        target.setDate(target.getDate() + 1)
      }
      return target
    }
  }

  // 5. Fallback Date.parse
  const fallback = new Date(raw)
  return isNaN(fallback.getTime()) ? null : fallback
}

/**
 * Formats countdown string like "in 15m", "in 2h", "5m overdue", "due now"
 */
export function formatTimeRemaining(target, ref = new Date()) {
  if (!target) return ''
  const date = target instanceof Date ? target : new Date(target)
  if (isNaN(date.getTime())) return ''

  const diffMs = date.getTime() - ref.getTime()
  const diffMin = Math.round(diffMs / 60000)

  if (Math.abs(diffMin) <= 1) return 'due now'
  if (diffMin > 0) {
    if (diffMin < 60) return `in ${diffMin}m`
    const hours = Math.floor(diffMin / 60)
    const remMin = diffMin % 60
    return remMin > 0 ? `in ${hours}h ${remMin}m` : `in ${hours}h`
  } else {
    const overdueMin = Math.abs(diffMin)
    if (overdueMin < 60) return `${overdueMin}m overdue`
    const hours = Math.floor(overdueMin / 60)
    return `${hours}h overdue`
  }
}
