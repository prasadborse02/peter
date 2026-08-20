import assert from 'node:assert/strict'
import { chat } from './brain.js'
import { parseTime, formatTimeRemaining, getTodayDateStr } from './time.js'
import {
  addTask,
  addRoutine,
  completeTask,
  removeTask,
  snoozeTask,
  findTask,
  loadTasks,
  saveTasks,
} from './store.js'
import { checkSchedule } from './scheduler.js'
import { tools } from './tools.js'

// Clean test database setup
const resetTestStore = () => {
  saveTasks([])
}

console.log('--- 1. Testing Time Utilities ---')
{
  const ref = new Date('2026-08-19T09:00:00.000Z')

  // Relative parsing
  const in15m = parseTime('in 15 minutes', ref)
  assert.equal(in15m.getTime() - ref.getTime(), 15 * 60 * 1000)

  const in2h = parseTime('in 2 hours', ref)
  assert.equal(in2h.getTime() - ref.getTime(), 2 * 60 * 60 * 1000)

  // Absolute parsing
  const at10 = parseTime('10:00', ref)
  assert.ok(at10 instanceof Date)

  // Countdown formatting
  const futureDate = new Date(ref.getTime() + 25 * 60 * 1000)
  assert.equal(formatTimeRemaining(futureDate, ref), 'in 25m')

  const overdueDate = new Date(ref.getTime() - 10 * 60 * 1000)
  assert.equal(formatTimeRemaining(overdueDate, ref), '10m overdue')
}
console.log('✔ Time utilities passed')

console.log('--- 2. Testing Store Operations ---')
{
  resetTestStore()

  // Add reminder
  const task1 = addTask({ text: 'Have a coffee', time: 'in 10 minutes' })
  assert.equal(task1.text, 'Have a coffee')
  assert.equal(task1.status, 'pending')

  // Add routine
  const routine1 = addRoutine({ text: 'Go to gym', time_str: '07:00', days: 'daily' })
  assert.equal(routine1.text, 'Go to gym')
  assert.equal(routine1.type, 'routine')

  // Query / find task
  const found = findTask('coffee')
  assert.ok(found)
  assert.equal(found.id, task1.id)

  // Complete task
  const comp = completeTask('coffee')
  assert.ok(comp.ok)
  assert.equal(findTask('coffee').status, 'completed')

  // Snooze task
  const task2 = addTask({ text: 'Call Mom', time: 'in 5 minutes' })
  const snoozed = snoozeTask('Mom', 15)
  assert.ok(snoozed.ok)
  assert.equal(findTask('Mom').status, 'pending')

  // Remove task
  const removed = removeTask('gym')
  assert.ok(removed.ok)
  assert.equal(findTask('gym'), null)
}
console.log('✔ Store operations passed')

console.log('--- 3. Testing Proactive Scheduler & Follow-up ---')
{
  resetTestStore()
  const baseTime = new Date('2026-08-19T10:00:00.000Z')

  // Task due right now
  const task = addTask({ text: 'Take vitamins', time: 'in 0 minutes', follow_up_interval_min: 5 })
  task.due_at = baseTime.toISOString()
  saveTasks([task])

  // Run schedule check at baseTime -> should trigger reminder alarm
  const alarms = checkSchedule(baseTime)
  assert.equal(alarms.length, 1)
  assert.match(alarms[0].text, /Take vitamins/)
  assert.equal(alarms[0].isFollowUp, false)

  // Verify task status transitioned to 'reminded'
  const updatedTask = loadTasks()[0]
  assert.equal(updatedTask.status, 'reminded')

  // 6 minutes later -> should trigger proactive follow-up question
  const followUpTime = new Date(baseTime.getTime() + 6 * 60 * 1000)
  const followUps = checkSchedule(followUpTime)
  assert.equal(followUps.length, 1)
  assert.match(followUps[0].text, /did you finish Take vitamins/i)
  assert.equal(followUps[0].isFollowUp, true)
}
console.log('✔ Proactive scheduler passed')

console.log('--- 4. Testing LLM Brain & Tool Calling Loop ---')

const fake = (script) => {
  const seen = []
  let i = 0
  const call = async (messages) => { seen.push(structuredClone(messages)); return script[i++] }
  return { call, seen }
}

const toolCall = (name, args) => ({
  role: 'assistant',
  tool_calls: [{ id: 't1', type: 'function', function: { name, arguments: JSON.stringify(args) } }],
})

// 4.1 Plain reply without tools
{
  const { call } = fake([{ role: 'assistant', content: 'Hello Prasad.' }])
  const { reply } = await chat([], 'hi', call)
  assert.equal(reply, 'Hello Prasad.')
}

// 4.2 Tool call execution and feedback
{
  const { call, seen } = fake([
    toolCall('get_time', {}),
    { role: 'assistant', content: 'It is 10 AM.' },
  ])
  const { reply, messages } = await chat([], 'what time is it', call)
  assert.equal(reply, 'It is 10 AM.')
  const toolMsg = seen[1].find((m) => m.role === 'tool')
  assert.equal(toolMsg.tool_call_id, 't1')
  assert.ok(toolMsg.content.includes('Current time'))
}

// 4.3 Add reminder tool call
{
  const { call } = fake([
    toolCall('add_reminder', { text: 'Drink tea', time: 'in 15 minutes' }),
    { role: 'assistant', content: 'I have set a reminder for tea.' },
  ])
  const { reply } = await chat([], 'remind me to drink tea in 15 minutes', call)
  assert.equal(reply, 'I have set a reminder for tea.')
  assert.ok(findTask('tea'))
}

// 4.4 Add routine tool call
{
  const { call } = fake([
    toolCall('add_routine', { text: 'Morning stretch', time_str: '08:00', days: 'daily' }),
    { role: 'assistant', content: 'Added daily morning stretch routine.' },
  ])
  const { reply } = await chat([], 'add routine stretch every morning at 8', call)
  assert.equal(reply, 'Added daily morning stretch routine.')
  assert.ok(findTask('stretch'))
}

// 4.5 Complete task tool call
{
  const { call } = fake([
    toolCall('complete_task', { query: 'tea' }),
    { role: 'assistant', content: 'Marked tea as done.' },
  ])
  const { reply } = await chat([], 'i drank the tea', call)
  assert.equal(reply, 'Marked tea as done.')
  assert.equal(findTask('tea').status, 'completed')
}

// 4.6 Infinite tool loop safeguard
{
  const { call, seen } = fake(Array(20).fill(toolCall('get_time', {})))
  const { reply } = await chat([], 'loop test', call)
  assert.match(reply, /stuck/)
  assert.equal(seen.length, 5)
}

console.log('✔ Brain & Tool Loop tests passed')
console.log('\nALL TESTS PASSED SUCCESSFULLY! ✅')
