import {
  loadTasks,
  addTask,
  addRoutine,
  completeTask,
  removeTask,
  snoozeTask,
  getFormattedTasks,
} from './store.js'
import { controlPlayback, getPlaybackState } from './spotify.js'

export const tools = {
  get_time: {
    description: 'Get current local date, time, day of the week, and timezone.',
    parameters: { type: 'object', properties: {} },
    run: () => {
      const now = new Date()
      return `Current time: ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}, ${now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`
    },
  },

  add_reminder: {
    description: 'Add a one-time reminder or deadline for a specific time or duration (e.g. "10:00 AM", "in 15 minutes", "tomorrow at 3pm").',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What to be reminded of (e.g. "have a coffee", "call mom")' },
        time: { type: 'string', description: 'Time or delay (e.g. "10:00", "10am", "in 15 minutes", "2026-08-19T10:00:00")' },
        follow_up_interval_min: { type: 'integer', description: 'Minutes after reminder to follow up and ask if done (default 10)' },
      },
      required: ['text'],
    },
    run: ({ text, time, follow_up_interval_min }) => {
      const task = addTask({ text, time, follow_up_interval_min })
      let msg = `Reminder set: "${task.text}"`
      if (task.due_at) {
        msg += ` for ${new Date(task.due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      }
      return msg
    },
  },

  add_routine: {
    description: 'Add a recurring daily or scheduled routine (e.g. "shower every morning at 8:00", "go to gym at 7am", "journal my day at 10pm").',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The routine activity (e.g. "go to gym", "shower", "journal my day")' },
        time_str: { type: 'string', description: 'Time of day (e.g. "07:00", "7am", "22:00", "10:00 PM")' },
        days: { type: 'string', description: 'Recurrence frequency: "daily", "weekdays", "weekends" (default: "daily")' },
        follow_up_interval_min: { type: 'integer', description: 'Minutes after routine time to follow up and ask if finished (default 15)' },
      },
      required: ['text', 'time_str'],
    },
    run: ({ text, time_str, days, follow_up_interval_min }) => {
      const routine = addRoutine({ text, time_str, days, follow_up_interval_min })
      return `Routine added: "${routine.text}" ${routine.recurrence} at ${routine.time_str}.`
    },
  },

  list_tasks: {
    description: 'List all pending tasks, deadlines, and recurring daily routines.',
    parameters: { type: 'object', properties: {} },
    run: () => {
      const list = getFormattedTasks()
      return list.length ? list.join('\n') : 'No pending tasks or routines.'
    },
  },

  // Backwards compatibility alias for older prompts
  list_reminders: {
    description: 'List all pending reminders and routines.',
    parameters: { type: 'object', properties: {} },
    run: () => {
      const list = getFormattedTasks()
      return list.length ? list.join('\n') : 'No pending reminders.'
    },
  },

  complete_task: {
    description: 'Mark a reminder or routine as done/completed by index number or keyword.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Index number (e.g. "1") or name of the task (e.g. "coffee", "gym")' },
      },
      required: ['query'],
    },
    run: ({ query }) => {
      const res = completeTask(query)
      return res.message
    },
  },

  remove_task: {
    description: 'Remove or delete a reminder or routine by index number or keyword.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Index number (e.g. "1") or keyword/name of the task' },
      },
      required: ['query'],
    },
    run: ({ query }) => {
      const res = removeTask(query)
      return res.message
    },
  },

  // Backwards compatibility alias
  remove_reminder: {
    description: 'Remove a reminder by its index number.',
    parameters: {
      type: 'object',
      properties: { index: { type: 'integer' } },
      required: ['index'],
    },
    run: ({ index }) => {
      const res = removeTask(String(index))
      return res.message
    },
  },

  snooze_task: {
    description: 'Snooze the current or specified reminder for a number of minutes.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional task name or index. Defaults to the latest active reminder.' },
        minutes: { type: 'integer', description: 'Number of minutes to snooze (default 10)' },
      },
    },
    run: ({ query, minutes }) => {
      const res = snoozeTask(query, minutes)
      return res.message
    },
  },

  spotify_control: {
    description: 'Control Spotify playback (play song/artist/playlist, pause, resume, skip, previous, change volume, check what is playing).',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['play', 'pause', 'resume', 'next', 'previous', 'volume', 'status'],
          description: 'The playback action to perform.',
        },
        query: {
          type: 'string',
          description: 'Search query for play action (e.g. "lo-fi beats", "chill playlist", "Queen", "Bohemian Rhapsody")',
        },
        volume_percent: {
          type: 'integer',
          description: 'Volume level from 0 to 100 when action is "volume"',
        },
      },
      required: ['action'],
    },
    run: async ({ action, query, volume_percent }) => {
      return await controlPlayback({ action, query, volumePercent: volume_percent })
    },
  },
}

export const reminders = {
  load: loadTasks,
}

export const schemas = Object.entries(tools).map(([name, t]) => ({
  type: 'function',
  function: { name, description: t.description, parameters: t.parameters },
}))
